// Rotina de retenção do Trabalhe Conosco (LGPD): apaga currículos e cadastros com mais de 12 meses.
//
// Quem chama: o próprio banco, todo dia, com um token que só existe no cofre do banco (cabeçalho x-rotina).
// A função não recebe parâmetros e não devolve dados pessoais: só a contagem do que apagou.
// Os arquivos saem pela API de arquivos (apagar a linha direto no banco deixaria o arquivo órfão).
// Sem dependências externas: só fetch.

const URL_PROJETO = Deno.env.get("SUPABASE_URL") ?? "";

function chave(nomeNovo: string, nomeAntigo: string): string {
  try {
    const dic = JSON.parse(Deno.env.get(nomeNovo) ?? "{}");
    if (dic && typeof dic.default === "string") return dic.default;
  } catch (_) { /* usa a chave antiga */ }
  return Deno.env.get(nomeAntigo) ?? "";
}
const SECRETA = chave("SUPABASE_SECRET_KEYS", "SUPABASE_SERVICE_ROLE_KEY");

Deno.serve(async (req: Request) => {
  const responder = (status: number, corpo: unknown) =>
    new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });

  if (req.method !== "POST") return responder(405, { erro: "Método não permitido." });
  const token = req.headers.get("x-rotina") ?? "";
  if (!/^[0-9a-f]{64}$/.test(token)) return responder(401, { erro: "Não autorizado." });
  if (!URL_PROJETO || !SECRETA) return responder(500, { erro: "Função sem configuração." });

  const h: Record<string, string> = { apikey: SECRETA, "Content-Type": "application/json" };
  if (!SECRETA.startsWith("sb_secret_")) h.Authorization = `Bearer ${SECRETA}`;
  const rpc = (nome: string) => fetch(`${URL_PROJETO}/rest/v1/rpc/${nome}`, { method: "POST", headers: h, body: JSON.stringify({ p_token: token }) });

  // O banco confere o token e lista os arquivos vencidos.
  const lista = await rpc("rotina_retencao_lista");
  if (!lista.ok) return responder(lista.status === 401 || lista.status === 403 ? 401 : 500, { erro: "Não autorizado." });
  const arquivos: string[] = (await lista.json())?.arquivos ?? [];

  let apagados = 0;
  for (let i = 0; i < arquivos.length; i += 100) {
    const lote = arquivos.slice(i, i + 100);
    const r = await fetch(`${URL_PROJETO}/storage/v1/object/curriculos`, { method: "DELETE", headers: h, body: JSON.stringify({ prefixes: lote }) });
    if (!r.ok) { console.error("falha ao apagar arquivos", r.status); return responder(502, { erro: "Falha ao apagar arquivos.", arquivos: apagados }); }
    apagados += lote.length;
  }

  // Só depois dos arquivos saem os cadastros. Se algo falhar antes, a rotina repete amanhã.
  const fim = await rpc("rotina_retencao_apagar");
  if (!fim.ok) return responder(500, { erro: "Falha ao apagar cadastros.", arquivos: apagados });
  return responder(200, { arquivos: apagados, cadastros: await fim.json() });
});
