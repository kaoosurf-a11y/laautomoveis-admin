import { esquecerTudo } from "./memoria.js";
const API = import.meta.env.VITE_API_URL || "https://api.laautomoveis.com.br";
const TOKEN_KEY   = "la_token";
const USER_KEY    = "la_user";
const PERSIST_KEY = "la_persist"; // "1" = manter conectado
// "Ver como" (só o dono): a sessão do dono fica guardada nestas chaves enquanto ele
// olha o painel como outro usuário, e volta pro lugar em voltarParaMim().
const TOKEN_ORIG  = "la_token_dono";
const USER_ORIG   = "la_user_dono";

// Usa localStorage se "manter conectado", senão sessionStorage (apaga ao fechar aba)
function store() {
  return localStorage.getItem(PERSIST_KEY) === "1" ? localStorage : sessionStorage;
}
function saveSession(token, user, persist) {
  if (persist) localStorage.setItem(PERSIST_KEY, "1");
  else         localStorage.removeItem(PERSIST_KEY);
  store().setItem(TOKEN_KEY, token);
  store().setItem(USER_KEY, JSON.stringify(user));
}

export async function login(usuario, senha, persist = false) {
  const u = usuario.toLowerCase().trim();
  try {
    const res = await fetch(`${API}/api/admin/login`, {
      method:"POST", headers:{"Content-Type":"application/json"},
      body: JSON.stringify({ usuario: u, senha }),
    });
    const data = await res.json();
    if (!res.ok) return { ok:false, erro: data.error || "E-mail ou senha incorretos" };
    saveSession(data.token, data.user, persist);
    return { ok:true, user:data.user };
  } catch(_) {
    return { ok:false, erro:"Não foi possível conectar ao servidor. Tente novamente." };
  }
}

// Entrada por Face ID ou digital: o aparelho já confirmou a pessoa (src/lib/passkey.js); aqui só fecha com o servidor.
export async function entrarComPasskey(resposta, persist = false) {
  try {
    const res = await fetch(`${API}/api/admin/passkey/entrar`, {
      method:"POST", headers:{"Content-Type":"application/json"},
      body: JSON.stringify({ resposta }),
    });
    const data = await res.json();
    if (!res.ok) return { ok:false, erro: data.error || "Não deu para entrar. Use a senha." };
    saveSession(data.token, data.user, persist);
    return { ok:true, user:data.user };
  } catch(_) {
    return { ok:false, erro:"Não foi possível conectar ao servidor. Tente novamente." };
  }
}

// 2026-11-30 (Felipe: "não quero que expire o acesso"): o acesso se renova sozinho, sem pedir senha. Ao abrir o
// painel (1 vez por dia) e quando o servidor recusa um token vencido. Só sai se o servidor negar a renovação
// (conta desativada ou senha trocada). "Ver como" não renova.
function dadosToken() {
  try { return JSON.parse(atob(getToken().split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))); } catch { return null; }
}
// Resultado: "ok" (token novo guardado), "negado" (tem que entrar de novo) ou "falhou" (rede ou servidor fora).
let renovando = null;
function renovar() {
  if (renovando) return renovando;
  const usado = getToken();
  renovando = fetch(`${API}/api/admin/renovar`, { method:"POST", headers: authHeaders(), signal: AbortSignal.timeout?.(8000) })
    .then(async r => {
      if (!r.ok) return r.status >= 500 || r.status === 429 ? "falhou" : "negado";
      const d = await r.json();
      if (!d?.token) return "falhou";
      if (getToken() === usado && !estaVendoComo()) {
        store().setItem(TOKEN_KEY, d.token);
        store().setItem(USER_KEY, JSON.stringify(d.user));
      }
      return "ok";
    })
    .catch(() => "falhou")
    .finally(() => { renovando = null; });
  return renovando;
}
// Chamado ao abrir. Devolve promessa só quando o token já venceu (main.jsx espera por ela antes de desenhar).
export function renovarSePrecisa() {
  const p = dadosToken(), agora = Date.now() / 1000;
  if (!p || p.ator || !isLoggedIn() || estaVendoComo()) return null;
  const vencido = agora > p.exp;
  if (!vencido && agora - p.iat < 86400) return null;
  const pedido = renovar();
  return vencido ? pedido : null;
}

export function logout() {
  esquecerTudo();
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
  localStorage.removeItem(PERSIST_KEY);
  sessionStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(USER_KEY);
  [localStorage, sessionStorage].forEach(s => { s.removeItem(TOKEN_ORIG); s.removeItem(USER_ORIG); });
}

// Abre o painel como outro usuário (o backend só aceita do dono). Guarda a sessão do
// dono e troca pela do usuário escolhido; quem chama recarrega a página em seguida.
export async function verComo(id) {
  if (estaVendoComo()) return { ok:false, erro:"Volte para o seu usuário antes de ver como outro." };
  try {
    const res = await fetch(`${API}/api/admin/ver-como/${id}`, { method:"POST", headers: authHeaders() });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { ok:false, erro: data.error || "Não foi possível abrir como esse usuário." };
    const s = store();
    s.setItem(TOKEN_ORIG, s.getItem(TOKEN_KEY));
    s.setItem(USER_ORIG, s.getItem(USER_KEY));
    s.setItem(TOKEN_KEY, data.token);
    s.setItem(USER_KEY, JSON.stringify(data.user));
    return { ok:true, user:data.user };
  } catch(_) {
    return { ok:false, erro:"Não foi possível conectar ao servidor. Tente novamente." };
  }
}
export function estaVendoComo() { return !!store().getItem(TOKEN_ORIG); }
export function getDono()       { try { return JSON.parse(store().getItem(USER_ORIG)||""); } catch { return null; } }
export function voltarParaMim() {
  const s = store();
  const t = s.getItem(TOKEN_ORIG), u = s.getItem(USER_ORIG);
  if (!t || !u) return false;
  s.setItem(TOKEN_KEY, t); s.setItem(USER_KEY, u);
  s.removeItem(TOKEN_ORIG); s.removeItem(USER_ORIG);
  return true;
}
// 2026-10-18 (Felipe: foto de perfil): troca campos do usuário guardado na sessão (hoje só a foto),
// pra lateral e o "Meu perfil" mostrarem a foto nova sem precisar sair e entrar.
export function atualizarUsuario(changes) {
  const u = getUser(); if (!u) return null;
  const novo = { ...u, ...changes };
  store().setItem(USER_KEY, JSON.stringify(novo));
  return novo;
}
// Sessão aberta antes da foto existir (ou foto trocada em outro aparelho): busca a foto atual uma vez.
export async function sincronizarFoto() {
  try {
    const res = await fetch(`${API}/api/admin/me`, { headers: authHeaders() });
    if (!res.ok) return null;
    const { admin } = await res.json();
    const u = getUser();
    if (!admin || !u || admin.id !== u.id || (admin.foto_url || null) === (u.foto_url || null)) return null;
    return atualizarUsuario({ foto_url: admin.foto_url || null });
  } catch { return null; }
}
// 2026-11-29 (Felipe: Alex não conseguia acessar): token vencido (7 dias) ou inválido volta pro login em
// qualquer tela. Só age se o token recusado ainda é o atual (quem já entrou de novo não é derrubado).
// Em "Ver como" (2h) volta pro usuário do dono em vez de sair.
export async function sessaoVencida(tokenUsado) {
  if (!tokenUsado || tokenUsado !== getToken()) return;
  if (!estaVendoComo()) {
    const vencido = Date.now() / 1000 > (dadosToken()?.exp || 0);
    const r = await renovar();
    if (r === "falhou") return;                 // rede ou servidor fora: não derruba, tenta no próximo pedido
    if (r === "ok") {
      // Recarrega só se o token tinha mesmo vencido (401 de outra coisa, como senha atual errada, não recarrega)
      // e no máximo 1 vez por minuto.
      let ultimo = 0; try { ultimo = Number(sessionStorage.getItem("la_renovou")) || 0; sessionStorage.setItem("la_renovou", Date.now()); } catch {}
      if (vencido && Date.now() - ultimo > 60000) window.location.reload();
      return;
    }
    if (tokenUsado !== getToken()) return;
  }
  if (!estaVendoComo() || !voltarParaMim()) logout();
  window.location.href = "/";
}
export function getToken()   { return store().getItem(TOKEN_KEY); }
export function getUser()    { try { return JSON.parse(store().getItem(USER_KEY)||""); } catch { return null; } }
export function isLoggedIn() { return !!getToken() && !!getUser(); }
export function getRole()    { return getUser()?.role || "vendedor"; }
export function isOwner()    { return getRole() === "admin_master"; }
export function isManager()  { return ["admin_master","gerente"].includes(getRole()); }
export function authHeaders(){ return { "Content-Type":"application/json", "Authorization":`Bearer ${getToken()}` }; }
