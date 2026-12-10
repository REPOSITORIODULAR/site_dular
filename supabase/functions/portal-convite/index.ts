// Convite do portal do representante DULAR.
//
// Quem chama: um gestor logado no portal. A plataforma confere a assinatura do JWT do usuário
// (verify_jwt ligado) antes de este código rodar.
// O que faz:
//   1) pede ao banco para liberar o convite. Quem decide é o banco: só passa gestor ativo,
//      com a verificação em duas etapas cumprida naquela sessão (função gestao_liberar_convite);
//   2) só então usa a chave secreta do projeto para criar a conta SEM senha e enviar o e-mail.
// A chave secreta vem do ambiente da função. Ela não está no código, no site nem no repositório.
// Sem dependências externas: só fetch.

const URL_PROJETO = Deno.env.get("SUPABASE_URL") ?? "";

function chave(nomeNovo: string, nomeAntigo: string): string {
  try {
    const dic = JSON.parse(Deno.env.get(nomeNovo) ?? "{}");
    if (dic && typeof dic.default === "string") return dic.default;
  } catch (_) { /* usa a chave antiga */ }
  return Deno.env.get(nomeAntigo) ?? "";
}
const PUBLICAVEL = chave("SUPABASE_PUBLISHABLE_KEYS", "SUPABASE_ANON_KEY");
const SECRETA = chave("SUPABASE_SECRET_KEYS", "SUPABASE_SERVICE_ROLE_KEY");

// Endereços do site autorizados a chamar a função, separados por vírgula (ex.: https://www.dular.com.br).
// Enquanto o domínio não estiver definido, a função responde a qualquer origem: quem protege é o JWT do gestor.
const ORIGENS = (Deno.env.get("PORTAL_ORIGENS") ?? "").split(",").map((s) => s.trim().replace(/\/$/, "")).filter(Boolean);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function cors(req: Request): Record<string, string> {
  const origem = req.headers.get("Origin") ?? "";
  const liberada = ORIGENS.length === 0 ? "*" : (ORIGENS.includes(origem) ? origem : ORIGENS[0]);
  return {
    "Access-Control-Allow-Origin": liberada,
    "Vary": "Origin",
    "Access-Control-Allow-Headers": "authorization, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Max-Age": "600",
  };
}

Deno.serve(async (req: Request) => {
  const c = cors(req);
  const responder = (status: number, corpo: unknown) =>
    new Response(JSON.stringify(corpo), { status, headers: { ...c, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });

  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: c });
  if (req.method !== "POST") return responder(405, { erro: "Método não permitido." });

  const autorizacao = req.headers.get("Authorization") ?? "";
  if (!/^Bearer\s+\S+$/.test(autorizacao)) return responder(401, { erro: "Entre no portal para continuar." });

  let id = "";
  try { id = String((await req.json())?.id ?? ""); } catch (_) { /* fica vazio */ }
  if (!UUID.test(id)) return responder(400, { erro: "Cadastro inválido." });
  if (!URL_PROJETO || !PUBLICAVEL || !SECRETA) return responder(500, { erro: "Função sem configuração." });

  // 1) O banco confere quem está pedindo e abre, por 10 minutos, a criação da conta deste e-mail.
  const comoUsuario = { apikey: PUBLICAVEL, Authorization: autorizacao, "Content-Type": "application/json" };
  const liberacao = await fetch(`${URL_PROJETO}/rest/v1/rpc/gestao_liberar_convite`, { method: "POST", headers: comoUsuario, body: JSON.stringify({ p_id: id }) });
  if (!liberacao.ok) {
    const e = await liberacao.json().catch(() => ({}));
    const restrito = liberacao.status === 401 || liberacao.status === 403;
    const msg = e?.code === "P0001" && typeof e?.message === "string" ? e.message
      : restrito ? "Acesso restrito à gestão da DULAR." : "Não foi possível preparar o convite.";
    return responder(restrito ? 403 : 400, { erro: msg });
  }
  const { email } = await liberacao.json();
  if (typeof email !== "string" || !email.includes("@")) return responder(500, { erro: "Não foi possível preparar o convite." });

  // 2) Cria a conta sem senha e envia o e-mail. Chave nova vai só em "apikey"; a antiga também em Authorization.
  const comoProjeto: Record<string, string> = { apikey: SECRETA, "Content-Type": "application/json" };
  if (!SECRETA.startsWith("sb_secret_")) comoProjeto.Authorization = `Bearer ${SECRETA}`;
  const origem = (req.headers.get("Origin") ?? "").replace(/\/$/, "");
  const destino = /^https:\/\/[^/]+$/.test(origem) && (ORIGENS.length === 0 || ORIGENS.includes(origem)) ? `${origem}/representante/` : "";
  const convite = await fetch(`${URL_PROJETO}/auth/v1/invite${destino ? `?redirect_to=${encodeURIComponent(destino)}` : ""}`, {
    method: "POST", headers: comoProjeto, body: JSON.stringify({ email }),
  });
  if (!convite.ok) {
    const e = await convite.json().catch(() => ({}));
    await fetch(`${URL_PROJETO}/rest/v1/rpc/gestao_fechar_convite`, { method: "POST", headers: comoUsuario, body: JSON.stringify({ p_id: id }) }).catch(() => null);
    const codigo = e?.error_code ?? e?.code ?? "";
    const msg = codigo === "over_email_send_rate_limit" ? "O limite de e-mails por hora foi atingido. Tente de novo mais tarde."
      : codigo === "email_exists" ? "Esta pessoa já ativou a conta. Se esqueceu a senha, ela deve usar \"Esqueci minha senha\" na tela de entrada."
      : codigo === "email_address_not_authorized" ? "O envio de e-mails do portal ainda não foi configurado no Supabase (SMTP próprio)."
      : "O e-mail de convite não pôde ser enviado. Tente de novo em alguns minutos.";
    console.error("convite recusado", convite.status, codigo);
    return responder(502, { erro: msg });
  }
  return responder(200, { ok: true });
});
