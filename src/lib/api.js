import { getToken, sessaoVencida } from "../auth.js";
import { lembrar } from "../memoria.js";

const BASE = import.meta.env.VITE_API_URL || "https://api.laautomoveis.com.br";

function token() {
  return getToken();
}

function headers(isFormData = false) {
  const h = { Authorization: `Bearer ${token()}` };
  if (!isFormData) h["Content-Type"] = "application/json";
  return h;
}

async function req(method, path, body, isFormData = false) {
  const tokenUsado = getToken();
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: headers(isFormData),
    body: body ? (isFormData ? body : JSON.stringify(body)) : undefined,
  });
  if (res.status === 401) {
    sessaoVencida(tokenUsado);
    return;
  }
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Erro na requisição");
  return data;
}

export const api = {
  login: (email, senha) =>
    req("POST", "/api/admin/login", { email, senha }),

  me: () => req("GET", "/api/admin/me"),

  // Veículos — rota de admin traz TODOS (inclusive ativo=false), a pública só traz ativos
  getVeiculos: () => lembrar("veiculos", req("GET", "/api/veiculos/admin/todos")),
  getContagensVeiculos: () => req("GET", "/api/veiculos/admin/contagens"),
  lerFotosVeiculo: (fotos) => req("POST", "/api/veiculos/admin/ler-fotos", { fotos }),
  getVeiculo: (id) => req("GET", `/api/veiculos/${id}`),
  criarVeiculo: (data) => req("POST", "/api/veiculos", data),
  editarVeiculo: (id, data) => req("PUT", `/api/veiculos/${id}`, data),
  removerVeiculo: (id, saida) => req("DELETE", `/api/veiculos/${id}`, saida),
  getVendaOpcoes: (loja, q, extra = {}) => req("GET", `/api/veiculos/admin/venda-opcoes?loja=${loja}&q=${encodeURIComponent(q || "")}&modelo=${encodeURIComponent(extra.modelo || "")}&saida=${extra.saida || ""}`),
  getVendasSemCliente: () => req("GET", "/api/veiculos/admin/vendas-sem-cliente"),
  vincularCliente: (saidaId, crmLeadId) => req("PATCH", `/api/veiculos/admin/saidas/${saidaId}/cliente`, { crm_lead_id: crmLeadId }),
  registrarVendaForaDoSite: (crmLeadId, carro, valor) => req("POST", "/api/veiculos/admin/venda-fora-do-site", { crm_lead_id: crmLeadId, carro, valor }),
  restaurarVeiculo: (id) => req("PATCH", `/api/veiculos/${id}/restaurar`),
  moverVeiculo: (id, direcao, site) => req("PATCH", `/api/veiculos/${id}/mover`, { direcao, site }),

  // Upload
  uploadFotos: (formData) => req("POST", "/api/upload/fotos", formData, true),

  // Leads
  getLeadsContato: () => req("GET", "/api/leads/contato"),
  getLeadsFinanciamento: () => req("GET", "/api/leads/financiamento"),
  marcarLidoContato: (id) => req("PATCH", `/api/leads/contato/${id}/lido`),
  marcarLidoFinanciamento: (id) => req("PATCH", `/api/leads/financiamento/${id}/lido`),

  // Equipe
  getUsers: () => req("GET", "/api/admin/users"),
  getAvisosStatus: () => req("GET", "/api/push/status"),
  testarAvisos: (id) => req("POST", `/api/push/teste/${id}`),
  setFunilPrazo: (id, ativo) => req("PATCH", `/api/admin/users/${id}/funil-prazo`, { ativo }),
  getUsoApp: (dias = 30) => req("GET", `/api/uso?dias=${dias}`),
  getSiteMapa: (q) => req("GET", `/api/site/mapa?${new URLSearchParams(q)}`),

  // Lojas — status de assinatura (admin_master)
  getLojas: () => req("GET", "/api/lojas"),
  atualizarLoja: (id, data) => req("PATCH", `/api/lojas/${id}`, data),
};
