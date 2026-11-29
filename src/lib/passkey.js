// 2026-11-29 (Felipe): entrar com Face ID, Touch ID, digital ou Windows Hello (passkey). A senha continua valendo.
import { browserSupportsWebAuthn, platformAuthenticatorIsAvailable, startAuthentication, startRegistration } from "@simplewebauthn/browser";
import { entrarComPasskey } from "../auth.js";
import { passkeyOpcoesAtivar, passkeyAtivar } from "../api.js";

const API = import.meta.env.VITE_API_URL || "https://api.laautomoveis.com.br";

// Só oferece se o próprio aparelho tem rosto, digital ou PIN configurado.
export async function suportaPasskey() {
  try { return browserSupportsWebAuthn() && await platformAuthenticatorIsAvailable(); } catch { return false; }
}

export function nomePasskey() {
  const ua = navigator.userAgent || "";
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "Face ID";
  if (/Macintosh/.test(ua)) return "Touch ID";
  if (/Android/.test(ua)) return "digital ou rosto";
  if (/Windows/.test(ua)) return "Windows Hello";
  return "digital ou rosto";
}
export const iconePasskey = () => nomePasskey() === "Face ID" ? "face-id" : "fingerprint"; // recorte de ícones: ti-face-id ti-fingerprint

export async function entrarPasskey(manter) {
  let opcoes, resposta;
  try {
    const r = await fetch(`${API}/api/admin/passkey/entrar/opcoes`, { method:"POST" });
    if (!r.ok) throw new Error();
    opcoes = await r.json();
  } catch { return { ok:false, erro:"Não foi possível conectar ao servidor. Tente novamente." }; }
  try { resposta = await startAuthentication({ optionsJSON: opcoes }); }
  catch { return { ok:false, erro:`Não deu para entrar com ${nomePasskey()}. Se ainda não ativou neste aparelho, entre com a senha e ative em Meu perfil.` }; }
  return entrarComPasskey(resposta, manter);
}

export async function ativarPasskey() {
  const opcoes = await passkeyOpcoesAtivar();
  let resposta;
  try { resposta = await startRegistration({ optionsJSON: opcoes }); }
  catch (e) {
    if (e?.name === "InvalidStateError") throw new Error("Este aparelho já está ativado.");
    throw new Error("Não foi ativado. Confira se o aparelho tem bloqueio de tela (no iPhone, também as Chaves do iCloud) e tente de novo.");
  }
  await passkeyAtivar(resposta);
}
