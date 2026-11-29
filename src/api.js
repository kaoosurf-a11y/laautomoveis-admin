import { authHeaders, getToken, getUser, sessaoVencida } from "./auth.js";
import { lembrar } from "./memoria.js";
const API = import.meta.env.VITE_API_URL || "https://api.laautomoveis.com.br";

async function req(path, opts={}) {
  const tokenUsado = getToken();
  const res = await fetch(`${API}${path}`, { ...opts, headers:{...authHeaders(),...(opts.headers||{})} });
  if (res.status === 401) sessaoVencida(tokenUsado);
  if (!res.ok) {
    // Antes descartava o corpo da resposta (erro virava só "409"/"500" sem
    // explicação nenhuma pro usuário) — agora o texto real do backend
    // (ex: "Esse horário está bloqueado") chega em e.message, e campos extras
    // (ex: fora_horario) ficam em e.body pra quem precisa reagir a eles.
    let body = null;
    try { body = await res.json(); } catch {}
    const err = new Error(body?.error || `${res.status}`);
    err.status = res.status;
    err.body = body;
    throw err;
  }
  return res.json();
}

// Normaliza veículo do backend real para o formato do admin
function normVeiculo(v) {
  return {
    id: v.id,
    nome: `${v.marca} ${v.modelo} ${v.ano}`,
    preco: parseFloat(v.preco),
    km: v.km,
    cambio: v.cambio,
    combustivel: v.combustivel,
    ano: v.ano,
    badge: v.badge,
    foto_url: v.fotos?.[0] || null,
    fotos: v.fotos || [],
    opcionais: v.opcionais || [],
    detalhe: v.detalhe,
    publicado: v.ativo,
    cor: v.cor,
  };
}

export async function getVeiculos() {
  try { const data = await req("/veiculos"); return Array.isArray(data) ? data.map(normVeiculo) : []; }
  catch { return MOCK_VEICULOS; }
}
export async function criarVeiculo(d)       { return req("/veiculos",{method:"POST",body:JSON.stringify(d)}); }
export async function atualizarVeiculo(id,d){ return req(`/veiculos/${id}`,{method:"PUT",body:JSON.stringify(d)}); }
export async function deletarVeiculo(id)    { return req(`/veiculos/${id}`,{method:"DELETE"}); }
export async function getLeads()            { try { return await req("/leads"); } catch { return {contato:MOCK_LEADS,financiamento:[]}; } }
export async function marcarLido(id,tipo)   { return req(`/leads/${id}/lido`,{method:"PATCH",body:JSON.stringify({tipo})}); }
export async function getCRMKanban(lojaId) {
  const u=getUser();
  const params=new URLSearchParams();
  if(u?.role==="vendedor")params.set("vendedor_id",u.id);
  // lojaId: filtro opcional só usado pelo admin_master (Felipe/Diana) — o backend
  // ignora esse param pra qualquer outro papel, que já é filtrado server-side pela
  // própria loja (ver crm.js).
  if(lojaId)params.set("loja_id",lojaId);
  const qs=params.toString();
  return lembrar(`kanban:${lojaId||""}`, req(`/api/crm/kanban${qs?`?${qs}`:""}`));
}
export async function getLojas() { return req("/api/lojas"); }
export async function moverLead(id,est,motivo,veiculo_vendido_id,data_hora_agendamento,lembrete_dias) { return req(`/api/crm/leads/${id}/estagio`,{method:"PATCH",body:JSON.stringify({estagio:est,motivo,veiculo_vendido_id,data_hora_agendamento,lembrete_dias})}); }
export async function getMovimentosLead(id) { return req(`/api/crm/leads/${id}/movimentos`); }
export async function criarLeadCRM(d)      { return req("/api/crm/leads",{method:"POST",body:JSON.stringify(d)}); }
export async function atualizarLeadCRM(id,d) { return req(`/api/crm/leads/${id}`,{method:"PATCH",body:JSON.stringify(d)}); }
export async function excluirLeadCRM(id) { return req(`/api/crm/leads/${id}`,{method:"DELETE"}); }
export async function getResultadoMensal() { return req("/api/dashboard/mensal"); }
// Rotina do dia (Felipe 29/10): o backend recorta por papel (vendedor, gerente, admin).
export async function buscarLeadsRotina(q, loja) { const p = new URLSearchParams({ q }); if (loja) p.set("loja", loja); return req(`/api/rotina/busca?${p}`); }
export async function getRotina(data, loja) { const q = new URLSearchParams({ data }); if (loja) q.set("loja", loja); return req(`/api/rotina?${q}`); }
// Toque em Mensagem/Ligar na rotina = missão de contato (backend só pontua o vendedor dono do lead, 1 por lead por dia).
// 2026-11-09 (Felipe): "Ja atendi pelo meu WhatsApp" com a coluna escolhida.
export async function atendiCelular(lead_id, estagio) { return req("/api/rotina/atendi-celular", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lead_id, estagio }) }); }
export async function registrarAcaoRotina(lead_id, tipo) { return req("/api/rotina/acao", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lead_id, tipo }) }); }
export async function getClientesValidados() { return req("/api/crm/clientes"); }
export async function getDisparador(params={}) {
  const qs = new URLSearchParams(params).toString();
  return req(`/api/crm/disparador${qs ? `?${qs}` : ""}`);
}
export async function getStatusLaraConfig()          { return req("/api/status-lara/config"); }
export async function atualizarStatusLaraConfig(pausado) { return req("/api/status-lara/config",{method:"PATCH",body:JSON.stringify({pausado})}); }
export async function getStatusLaraHistorico(limit=30) { return req(`/api/status-lara/historico?limit=${limit}`); }
export async function getStatusLaraFila()             { return req("/api/status-lara/fila"); }
export async function atualizarTemperatura(id,temperatura) { return req(`/api/crm/leads/${id}/temperatura`,{method:"PATCH",body:JSON.stringify({temperatura})}); }
export async function atualizarResponsavel(id,responsavel_atual) { return req(`/api/crm/leads/${id}/responsavel`,{method:"PATCH",body:JSON.stringify({responsavel_atual})}); }
export async function agendarVisita(id)    { return req(`/api/crm/leads/${id}/agendar`,{method:"POST"}); }
export async function agendarRetomada(id,data_hora,observacoes) { return req(`/api/crm/leads/${id}/agendar-retomada`,{method:"POST",body:JSON.stringify({data_hora,observacoes})}); }
// 2026-07-15: período "personalizado" (dia/mês/ano exatos escolhidos pelo usuário) manda
// desde/ate também — ignorados pelo backend pros presets (semana/mes/trimestre).
export async function getDashboard(p="mes",desde=null,ate=null,lojaId=null){
  const extra = p==="personalizado" && desde ? `&desde=${desde}&ate=${ate||""}` : "";
  const loja = lojaId ? `&loja_id=${lojaId}` : "";
  return req(`/api/dashboard?periodo=${p}${extra}${loja}`);
}
export async function getMetricasDashboard(periodo="mes",horas=24,desde=null,ate=null,lojaId=null){
  const extra = periodo==="personalizado" && desde ? `&desde=${desde}&ate=${ate||""}` : "";
  const loja = lojaId ? `&loja_id=${lojaId}` : "";
  return req(`/api/metrics/dashboard?periodo=${periodo}&horas=${horas}${extra}${loja}`);
}
export async function updateInvestimentoAnuncios(investimento_mensal, loja_id){
  return req("/api/dashboard/investimento",{method:"PATCH",body:JSON.stringify({investimento_mensal,loja_id})});
}
export async function updateMetaVendas(meta_vendas_mes, loja_id){
  return req("/api/dashboard/meta-vendas",{method:"PATCH",body:JSON.stringify({meta_vendas_mes,loja_id})});
}
export async function getMetricasVendedor(id){ return req(`/api/metrics/vendedor/${id}`); }
export async function getFollowups() {
  const u=getUser(); const q=u?.role==="vendedor"?`?vendedor_id=${u.id}`:"";
  return lembrar("followups", req(`/api/followups${q}`));
}
export async function marcarFollowupEnviado(id)   { return req(`/api/followups/${id}/enviado`,{method:"PATCH"}); }
export async function marcarFollowupRespondeu(id) { return req(`/api/followups/${id}/respondeu`,{method:"PATCH"}); }
export async function atualizarFluxoFollowup(id,status_fluxo) { return req(`/api/followups/${id}/fluxo`,{method:"PATCH",body:JSON.stringify({status_fluxo})}); }
export async function atualizarMensagemFollowup(id,d) { return req(`/api/followups/mensagens/${id}`,{method:"PATCH",body:JSON.stringify(d)}); }
export async function concluirFollowupAgendado(id) { return req(`/api/followups/agendados/${id}/concluir`,{method:"POST"}); }
export async function criarFollowup(lead_id,tipo,motivo) { return req("/api/followups",{method:"POST",body:JSON.stringify({lead_id,tipo,motivo})}); }
export async function atualizarLembreteAgendamento(id,d) { return req(`/api/agenda/${id}/lembrete`,{method:"PATCH",body:JSON.stringify(d)}); }
export async function getAgenda(data) {
  const u=getUser(); const q=new URLSearchParams(); if(data)q.set("data",data); if(u?.role==="vendedor")q.set("vendedor_id",u.id);
  return req(`/api/agenda?${q}`);
}
export async function criarAgendamento(d)             { return req("/api/agenda",{method:"POST",body:JSON.stringify(d)}); }
export async function atualizarStatusAgendamento(id,s,estagio,veiculo_vendido_id){ return req(`/api/agenda/${id}`,{method:"PATCH",body:JSON.stringify({status:s,...(estagio?{estagio}:{}),...(veiculo_vendido_id?{veiculo_vendido_id}:{})})}); }
export async function reagendarAgendamento(id,data_hora,ignorar_horario){ return req(`/api/agenda/${id}`,{method:"PATCH",body:JSON.stringify({data_hora,...(ignorar_horario?{ignorar_horario}:{})})}); }
export async function pedirReagendamentoLara(id){ return req(`/api/agenda/${id}/reagendar-lara`,{method:"POST"}); }
export async function getResumoMes(ano,mes){ return req(`/api/agenda/resumo-mes?ano=${ano}&mes=${mes}`); }
export async function getHorarios()        { return req("/api/agenda/horarios"); }
export async function criarHorario(d)       { return req("/api/agenda/horarios",{method:"POST",body:JSON.stringify(d)}); }
export async function removerHorario(id)    { return req(`/api/agenda/horarios/${id}`,{method:"DELETE"}); }
export async function getBloqueiosRecorrentes()      { return req("/api/agenda/bloqueios-recorrentes"); }
export async function criarBloqueioRecorrente(d)     { return req("/api/agenda/bloqueios-recorrentes",{method:"POST",body:JSON.stringify(d)}); }
export async function removerBloqueioRecorrente(id)  { return req(`/api/agenda/bloqueios-recorrentes/${id}`,{method:"DELETE"}); }
export async function getContatosNaoProcessados() { return req("/api/contatos/nao-processados"); }
export async function resolverContato(id) { return req(`/api/contatos/${id}/resolver`,{method:"PATCH"}); }
export async function getContatoChatwoot(id) { return req(`/api/contatos/${id}/chatwoot`); }
export async function getLeadChatwoot(id) { return req(`/api/crm/leads/${id}/chatwoot`); }
// 2026-11-06 (Felipe): vendedor ve o numero mascarado; o numero pra discar so vem daqui, e cada toque fica registrado.
// 2026-11-09 (Felipe): "Não posso atender", passa o lead pro próximo vendedor da loja (limites no backend).
export async function podemTransferir(ids) { return req(`/api/crm/repasse/podem?ids=${ids.join(",")}`); }
export async function repassarLead(id, motivo) { return req(`/api/crm/leads/${id}/repassar`, { method: "POST", body: JSON.stringify({ motivo }) }); }
// 2026-11-19d (Felipe: "ligacao com resultado"): depois de ligar, atendeu (com a coluna) ou nao atendeu.
export async function resultadoLigacao(lead_id, ligacao_id, resultado, estagio) { return req("/api/rotina/ligacao", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lead_id, ligacao_id, resultado, estagio }) }); }
export async function verNumeroLead(id, origem) { return req(`/api/crm/leads/${id}/numero${origem ? `?origem=${encodeURIComponent(origem)}` : ""}`); }
export async function ligarLead(id, origem) { return req(`/api/crm/leads/${id}/ligar`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ origem }) }); }

const MOCK_VEICULOS=[
  {id:1,nome:"HB20 2022 1.0T Comfort",preco:52900,km:28000,cambio:"Automático",combustivel:"Flex",ano:2022,badge:"DESTAQUE",foto_url:null,publicado:true},
  {id:2,nome:"Onix 2021 Plus Premier",preco:67500,km:41000,cambio:"Automático",combustivel:"Flex",ano:2021,badge:null,foto_url:null,publicado:true},
];
const MOCK_LEADS=[
  {id:1,nome:"Teste Site",telefone:"49977777777",email:null,mensagem:"teste integração completa",created_at:"2026-06-12T17:22:00",lido:true},
  {id:2,nome:"Felipe ortiz",telefone:"49988599357",email:"felipe@gmail.com",mensagem:"Oi, teste de mensagem",created_at:"2026-06-09T22:56:00",lido:true},
];
const MOCK_KANBAN={
  novo_lead:[
    {id:1,nome:"Carlos Mendes",veiculo_interesse:"HB20 2022",score:82,temperatura:"quente",vendedor_nome:"Dariana",vendedor_iniciais:"DA",vendedor_id:4,origem:"whatsapp",telefone:"(49) 99999-9999",valor:52900,troca:true},
    {id:2,nome:"Fernanda Lima",veiculo_interesse:"Onix Plus",score:28,temperatura:"frio",vendedor_nome:"Alex",vendedor_iniciais:"AL",vendedor_id:5,origem:"site"},
  ],
  em_contato:[{id:3,nome:"Ana Costa",veiculo_interesse:"Kwid 2023",score:71,temperatura:"quente",vendedor_nome:"Alex",vendedor_iniciais:"AL",vendedor_id:5,origem:"site"}],
  apresentacao:[],visita_agendada:[{id:4,nome:"Roberto Alves",veiculo_interesse:"Gol 2020",score:58,temperatura:"morno",vendedor_nome:"Wolni",vendedor_iniciais:"WO",vendedor_id:6,origem:"indicacao"}],
  proposta:[{id:7,nome:"Lucia Ferreira",veiculo_interesse:"Kwid 2023",score:58,temperatura:"morno",vendedor_nome:"Dariana",vendedor_iniciais:"DA",vendedor_id:4,origem:"facebook"}],
  credito_analise:[],negociando:[{id:5,nome:"Patrícia Souza",veiculo_interesse:"Argo 2022",score:64,temperatura:"quente",vendedor_nome:"Dariana",vendedor_iniciais:"DA",vendedor_id:4,origem:"whatsapp"}],
  fechado:[{id:6,nome:"Diego Martins",veiculo_interesse:"Gol 2020",score:91,temperatura:"quente",vendedor_nome:"Wolni",vendedor_iniciais:"WO",vendedor_id:6,origem:"indicacao"}],
  pos_venda:[],
};
const MOCK_DASH={
  /* ── aba Oportunidades ── */
  resumo:{total_leads:37,total_leads_delta:8,vendas:8,meta_vendas:12,conversao:21,conversao_delta:3,perdidas:6,resp_media_min:4,ticket_medio:38500,receita_total:308000},
  funil:[
    {estagio:"Leads recebidos",  total:37,pct:100},
    {estagio:"Primeiro contato", total:31,pct:84},
    {estagio:"Visita agendada",  total:18,pct:48},
    {estagio:"Proposta enviada", total:14,pct:38},
    {estagio:"Crédito análise",  total:10,pct:27},
    {estagio:"Negociando",       total:8, pct:21},
    {estagio:"Venda fechada",    total:8, pct:21},
  ],
  vendedores:[
    {nome:"Dariana",iniciais:"DA",total_leads:16,vendas:4},
    {nome:"Alex",   iniciais:"AL",total_leads:12,vendas:3},
    {nome:"Wolni",  iniciais:"WO",total_leads:9, vendas:1},
  ],
  // canais alinhados com tags Chatwoot: whatsapp | site | indicacao | facebook
  canais:[
    {nome:"WhatsApp", cor:"#25D366",total:18},
    {nome:"Site",     cor:"#7ba7e0",total:10},
    {nome:"Indicação",cor:"#C8A84B",total:6},
    {nome:"Facebook", cor:"#5b7bc4",total:3},
  ],
  // últimas oportunidades (alimentado por tags Chatwoot + estágio CRM)
  ultimas_oportunidades:[
    {nome:"Carlos Mendes",veiculo:"HB20 2022",canal:"whatsapp",estagio:"Negociando",vendedor:"Dariana",vendedor_iniciais:"DA",score:82},
    {nome:"Lucia Ferreira",veiculo:"Kwid 2023",canal:"facebook",estagio:"Proposta",vendedor:"Dariana",vendedor_iniciais:"DA",score:58},
    {nome:"Roberto Alves",veiculo:"Gol 2020",canal:"indicacao",estagio:"Visita",vendedor:"Wolni",vendedor_iniciais:"WO",score:55},
  ],

  /* ── aba Jornada ── */
  jornada:{
    ciclo_medio_dias:4.8,
    etapas:[
      {icone:"📋",nome:"1º contato",  tempo:"4min"},
      {icone:"🚗",nome:"Interesse",   tempo:"1.2h"},
      {icone:"📄",nome:"Proposta",    tempo:"3.5h"},
      {icone:"🤝",nome:"Negociação",  tempo:"2.1d"},
      {icone:"✅",nome:"Fechamento",  tempo:"0.8d"},
    ],
  },
  agente_ia:{
    leads_qualif:29, leads_quentes:12,
    tempo_qualif_min:3.2,
    score_quente:12,
    mornos_reat:4,
    taxa_resposta:78,
    handoffs:12,
    followups:18,
    nps_medio:72,
  },
  // follow-ups de hoje (D+1, D+3, D+7…) — tags Chatwoot mapeadas
  followups_hoje:[
    {cliente_nome:"Carlos Mendes", motivo:"proposta HB20", tipo:"D+1", horario:"09:00", vendedor_iniciais:"DA"},
    {cliente_nome:"Lucia Ferreira",motivo:"fotos Kwid",    tipo:"D+3", horario:"11:00", vendedor_iniciais:"DA"},
    {cliente_nome:"Diego Martins", motivo:"recuperar oportunidade",tipo:"D+7",horario:"14:00",vendedor_iniciais:"AL"},
    {cliente_nome:"Roberto Alves", motivo:"assinatura",    tipo:"D+1", horario:"16:30", vendedor_iniciais:"WO"},
  ],
  // gráfico barras leads 7 dias
  leads_7dias:[
    {dia:"Seg",total:4},{dia:"Ter",total:7},{dia:"Qua",total:5},
    {dia:"Qui",total:9},{dia:"Sex",total:6},{dia:"Sáb",total:3},{dia:"Dom",total:3},
  ],
  // motivos de perda (alimentado por tag "motivo_perda_*" no Chatwoot)
  motivos_perda:[
    {motivo:"Preço acima do esperado",total:3},
    {motivo:"Comprou em outra loja",  total:2},
    {motivo:"Desistiu da compra",     total:1},
  ],

  /* ── aba Estoque ── */
  estoque:{
    no_patio:34,novos_patio:3,
    tempo_medio_dias:22,meta_dias:18,
    views_hoje:312,views_delta:47,
    parados_30d:5,
    mais_visualizados:[
      {nome:"HB20 2022 1.0T Comfort",   views:142,dias:8},
      {nome:"Gol 2020 1.0 MPI Trendline",views:98, dias:12},
      {nome:"Onix 2021 Plus Premier",   views:87, dias:19},
      {nome:"Kwid 2023 Intense",        views:61, dias:5},
      {nome:"Fiat Argo 2022 Drive",     views:54, dias:24},
    ],
    parados_lista:[
      {nome:"Sandero 2019 Expression",views:18,dias:38},
      {nome:"Celta 2011 LS",          views:7, dias:45},
      {nome:"Palio 2015 Attractive",  views:12,dias:33},
    ],
    por_marca:[
      {marca:"Volkswagen",total:9},
      {marca:"Chevrolet", total:7},
      {marca:"Fiat",      total:6},
      {marca:"Hyundai",   total:5},
      {marca:"Outros",    total:7},
    ],
    sugestao_ia:"Republique o Sandero 2019 Expression com ajuste de preço (−R$ 2.500) — parado há 38 dias com poucas visualizações.",
  },
};
function hoje(h,off=0){const d=new Date();d.setDate(d.getDate()+off);const[hh,mm]=h.split(":");d.setHours(+hh,+mm,0,0);return d.toISOString();}
function emMin(m){const d=new Date();d.setMinutes(d.getMinutes()+m,0,0);return d.toISOString();}
const MOCK_AG=[
  {id:1,cliente_nome:"Carlos Mendes",cliente_tel:"49999991111",lead_id:1,veiculo:"HB20 2022",tipo:"test_drive",data_hora:hoje("09:00"),duracao_min:45,vendedor_nome:"Dariana",vendedor_id:4,vendedor_iniciais:"DA",status:"confirmado",observacoes:""},
  {id:2,cliente_nome:"Lucia Ferreira",cliente_tel:"49999995555",lead_id:5,veiculo:"Argo 2022",tipo:"visita_patio",data_hora:emMin(25),duracao_min:60,vendedor_nome:"Alex",vendedor_id:5,vendedor_iniciais:"AL",status:"confirmado",observacoes:""},
];
const MOCK_FU={
  hoje:[
    {id:1,cliente_nome:"Carlos Mendes",veiculo:"HB20 2022",vendedor_nome:"Dariana",vendedor_iniciais:"DA",tipo:"D+1",horario:"09:00",enviado:false,respondeu:false,telefone:"49999991111"},
    {id:2,cliente_nome:"Lucia Ferreira",veiculo:"Kwid 2023",vendedor_nome:"Dariana",vendedor_iniciais:"DA",tipo:"D+3",horario:"11:00",enviado:false,respondeu:false,telefone:"49999995555"},
  ],
  vencidos:[],
};

export async function getCampanha(lojaId) {
  const q = lojaId ? `?loja_id=${lojaId}` : "";
  return req(`/api/campanha${q}`);
}
export async function salvarCampanha(d) {
  return req("/api/campanha", { method: "PUT", body: JSON.stringify(d) });
}
export async function uploadFotoCampanha(file) {
  const headers = { ...authHeaders() };
  delete headers["Content-Type"];
  delete headers["content-type"];
  const fd = new FormData();
  fd.append("foto", file);
  const res = await fetch(`${API}/api/upload/foto`, { method: "POST", headers, body: fd });
  if (!res.ok) throw new Error(`${res.status}`);
  return res.json();
}

// 2026-10-18 (Felipe): foto de perfil do próprio usuário (Meu perfil). O backend recorta em 400px.
// Entrada por Face ID ou digital (Meu perfil)
export const passkeyOpcoesAtivar = ()  => req("/api/admin/passkey/ativar/opcoes",{method:"POST"});
export const passkeyAtivar       = (r) => req("/api/admin/passkey/ativar",{method:"POST",body:JSON.stringify({resposta:r})});
export const passkeyAparelhos    = ()  => req("/api/admin/passkey/aparelhos");
export const passkeyRemover      = (id)=> req(`/api/admin/passkey/aparelhos/${id}`,{method:"DELETE"});

export async function enviarMinhaFoto(file) {
  const headers = { ...authHeaders() };
  delete headers["Content-Type"];
  const fd = new FormData();
  fd.append("foto", file);
  const res = await fetch(`${API}/api/upload/minha-foto`, { method: "POST", headers, body: fd })
    .catch(() => { throw new Error("Sem conexão com o servidor. Tente de novo."); });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Não foi possível enviar a foto.");
  return data;
}
export async function removerMinhaFoto() {
  const res = await fetch(`${API}/api/upload/minha-foto`, { method: "DELETE", headers: authHeaders() })
    .catch(() => { throw new Error("Sem conexão com o servidor. Tente de novo."); });
  if (!res.ok) throw new Error("Não foi possível tirar a foto.");
  return res.json();
}
// 2026-11-11 (Felipe): botao "Fotos" (manda as fotos de um carro do estoque pro cliente). Backend: lib/fotosCarro.js.
export async function fotosCarroDoLead(id) { return req(`/api/crm/leads/${id}/fotos-carro`); }
export async function mandarFotosCarro(id, veiculo_id, forcar = false) { return req(`/api/crm/leads/${id}/fotos-carro`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ veiculo_id, forcar, origem: "painel" }) }); }
