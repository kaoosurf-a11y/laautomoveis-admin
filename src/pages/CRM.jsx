import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { getCRMKanban, getMovimentosLead, moverLead, criarLeadCRM, agendarVisita, agendarRetomada, atualizarLeadCRM, atualizarTemperatura, atualizarResponsavel, criarAgendamento, excluirLeadCRM, getLojas } from "../api.js";
import { api as veiculosApi } from "../lib/api.js";
import { lembrado } from "../memoria.js";
import { getRole } from "../auth.js";
import { LeadPhoneChatwoot } from "../components/ChatwootLink.jsx";
import { VendChip } from "../components/VendChip.jsx";
import BotaoLigar, { BotaoVerNumero, formatarTel } from "../components/BotaoLigar.jsx";
import BotaoFotosCarro from "../components/BotaoFotosCarro.jsx";
import BotaoRepassar from "../components/BotaoRepassar.jsx";
import MotivoBau from "../components/MotivoBau.jsx";
import { confirmDialog, alertDialog } from "../components/Dialog.jsx";
import { useVisivel } from "../lib/useVisivel.js";
import RedeIcone from "../components/RedeIcone.jsx";
import QualCarroComprou from "../components/QualCarroComprou.jsx";
import BotaoAtendiCelular from "../components/BotaoAtendiCelular.jsx";

// Rótulos pro badge "Follow-up ativo" no card/modal. Pra sem_credito/vai_pensar/
// nao_achou_carro/parou_responder o rótulo é o mesmo da coluna do Kanban (o tipo
// de follow-up É o estágio, ver redesenho 2026-07) — só pos_venda_satisfacao e
// match_estoque não são estágio, por isso têm rótulo próprio aqui.
const FOLLOWUP_LABEL={
  sem_credito:"Sem crédito",
  vai_pensar:"Vai pensar",
  nao_achou_carro:"Não achou o carro",
  parou_responder:"Parou de responder",
  pos_venda_satisfacao:"Pós-venda",
  match_estoque:"Veículo compatível chegou!",
  // match_carro_barato (2026-08-07): mesmo padrão de match_estoque, avisa quando
  // chega um veículo dentro da faixa de preço que o lead de "Carros baratos" procurava
  // (ver backend lib/estoqueMatch.js::notificarMatchCarroBarato).
  match_carro_barato:"Carro barato chegou!",
  // 2026-11-10: colunas com follow-up proprio que faltavam aqui (o title do card mostrava o codigo cru)
  feirao:"Feirão", fecha_mes:"Fecha mês", nao_qualificado:"Não qualificado",
};

// 2026-08-10 (pedido explicito do usuario, apos auditoria sem_credito/Priscila): rótulo
// pro selinho "sugestão da IA" no card — mesmos 5 estágios-motivo que o Observador
// pós-handoff pode sugerir (n8n workflow OBSERVADOR POS-HANDOFF, node "Decidir Acao").
// A IA nunca move esses estágios sozinha na hora mais — só sugere (grava
// sugestao_estagio/sugestao_estagio_em em crm_leads + nota privada no Chatwoot) e espera
// até 24 horas úteis (desde 07/10/2026; sugestão antiga: 14 dias) o vendedor mexer no card antes de promover automaticamente. Esse selinho é
// a mesma informação, só que visível direto no board (antes só aparecia na nota do
// Chatwoot — gap achado numa auditoria de sinergia estoque/agente/CRM/dashboard).
const SUGESTAO_LABEL={
  sem_credito:"Sem crédito",
  vai_pensar:"Vai pensar",
  nao_achou_carro:"Não achou o carro",
  negociando:"Em negociação",
  fechado_perdido:"Venda Perdida",
};

// Colunas do Kanban. Redesenho 2026-07: "Em contato"+"Negociando" viraram uma coluna
// só ("negociando"/"Em negociação" — eram só fases sequenciais sem gatilho). sem_credito/
// vai_pensar/nao_achou_carro/parou_responder são os "motivos pós-atendimento": arrastar
// o card pra uma delas JÁ dispara o follow-up automático correspondente no backend
// (routes/crm.js) — não tem passo separado de marcar tag.
// "fechado_perdido" (Venda Perdida, 2026-07-19): resgatada — cliente atendido que não
// fechou (comprou/achou o carro em outro lugar, ou desistiu). Manual (arrastar) ou
// automático (Lara detecta declaração explícita em tempo real, ou OBSERVADOR
// pós-handoff) — mesmo guard de prioridade vendedor>Lara de qualquer outro estágio.
// Cor #546E7A (slate azul-acinzentado) escolhida por ser a única família de tom ainda
// não usada em nenhuma coluna, pra não colidir visualmente com nenhuma outra.
// "bau" adicionada como novo catch-all genérico — vazia por
// padrão, o vendedor move pra lá manualmente quando fizer sentido.
// Paleta 2026-07: cada coluna tem uma cor própria e distinta (antes parou_responder/
// pos_venda/bau dividiam tons de cinza quase idênticos, difícil de diferenciar num
// piscar de olhos). Harmonizada com o tema escuro do admin — mesmo nível de saturação
// e brilho das cores já existentes (novo_lead/negociando/sem_credito/vai_pensar).
// 2026-07-16: 2º ajuste — nao_achou_carro/agendados usavam tons de azul quase iguais
// ao de novo_lead (3 colunas "azuis"). nao_achou_carro virou ciano, parou_responder
// saiu do verde-azulado (que ia colidir com o novo ciano) pra um verde-limão, feirao
// saiu do laranja (perto de sem_credito) pra amarelo puro. agendados virou lavanda
// primeiro, mas ainda ficava parecido com o azul de novo_lead (mesma família
// azul/roxo, luminosidade parecida) — trocado por um rosa neon bem saturado, bem
// longe na roda de cores de qualquer outro estágio.
// Essas 3 (nao_achou_carro/parou_responder/feirao) são compartilhadas com o
// TIPO_COR de FollowUps.jsx — qualquer mudança aqui precisa espelhar lá também.
// "pos_venda" removida como coluna (2026-07-16, pedido explícito): a comunicação de
// pós-venda já é 100% o follow-up pos_venda_satisfacao, disparado sozinho ao entrar
// em fechado_ganho (ver estagioLead.js) — não precisa de um estágio de Kanban à
// parte pra isso, só duplicava o conceito. Leads que estavam em pos_venda foram
// migrados pra fechado_ganho (backend routes/crm.js ALIAS cobre qualquer resquício).
const ESTAGIOS_ADMIN=[
  // 2026-09-14 (pedido Felipe, decisão 2 da auditoria de colunas): rótulo unificado
  // com ESTAGIOS_VENDEDOR — era "Novo lead" aqui e "Para atender" no painel do
  // vendedor pro MESMO estagio_db (novo_lead), confundindo quem olha os dois painéis.
  {key:"novo_lead",label:"Para atender",cor:"#7ba7e0"},
  {key:"lista_vip",label:"Lista Vip",cor:"#E6B422"},
  {key:"negociando",label:"Em negociação",cor:"#C8A84B"},
  // nao_qualificado (2026-09-08): lead que a IA conversou mas não conseguiu qualificar
  // nem transferir. Só aparece pro admin/gerente (fora do ESTAGIOS_VENDEDOR) — é métrica
  // de gestão da perda de leads desqualificados, não fila de trabalho pro vendedor.
  // Cinza neutro de propósito: coluna "estacionada", sem ação esperada.
  {key:"nao_qualificado",label:"Não qualificado",cor:"#6B7280"},
  {key:"sem_credito",label:"Sem crédito",cor:"#e67e22"},
  {key:"vai_pensar",label:"Vai pensar",cor:"#8E44AD"},
  {key:"nao_achou_carro",label:"Não achou o carro",cor:"#17A2B8"},
  // carros_baratos (2026-08-07, pedido explícito): balde manual pra lead que queria
  // carro até R$30mil (Gol, Celta etc.) e não tinha em estoque na hora — mesmo
  // espírito de "Não achou o carro", mas por faixa de preço. Sem gatilho de
  // follow-up automático ao entrar (backend não inclui em ESTAGIOS_GATILHO_FOLLOWUP,
  // igual "Baú") — só dispara aviso quando chega carro dentro da faixa no estoque.
  // Cor teal (#009688) escolhida por ser a única família ainda não usada.
  {key:"carros_baratos",label:"Carros baratos",cor:"#009688"},
  {key:"parou_responder",label:"Parou de responder",cor:"#82C91E"},
  {key:"feirao",label:"Feirão",cor:"#FFD43B"},
  {key:"fecha_mes",label:"Fecha mês",cor:"#E74C3C"},
  {key:"agendados",label:"Agendados",cor:"#FF3EC9"},
  {key:"fechado_ganho",label:"Venda concluída",cor:"#4caf7d"},
  {key:"fechado_perdido",label:"Venda Perdida",cor:"#546E7A"},
  {key:"bau",label:"Baú",cor:"#8d6e63"},
  // fornecedor (2026-10-23, pedido do Felipe): quem oferece carro pra loja (atacado,
  // locadora, outra revenda). A IA passa pro vendedor e põe aqui; aparece em todos os
  // boards, inclusive do vendedor. Sem follow-up e fora da conta de conversão.
  {key:"fornecedor",label:"Fornecedor",cor:"#5C6BC0"},
];
// Vendedor 2026-07: quando o lead chega, a Lara já atendeu e qualificou, cai em
// "Para atender" (= estagio novo_lead). Rótulo unificado com ESTAGIOS_ADMIN em
// 2026-09-14 — antes só existia aqui, agora é o mesmo nos dois painéis.
// 2026-07-16: "Em negociação" deixou de ser fundida em "Para atender" — agora é
// coluna própria também pro vendedor (igual já era pro admin), pra ficar visível
// quando a Lara ou o Observador identificam que o atendimento avançou pra negociação
// de verdade, e pro vendedor poder mover manualmente também.
const ESTAGIOS_VENDEDOR=[
  {key:"para_atender",label:"Para atender",cor:"#7ba7e0",estagiosDb:["novo_lead"]},
  {key:"lista_vip",label:"Lista Vip",cor:"#E6B422"},
  {key:"negociando",label:"Em negociação",cor:"#C8A84B"},
  {key:"sem_credito",label:"Sem crédito",cor:"#e67e22"},
  {key:"vai_pensar",label:"Vai pensar",cor:"#8E44AD"},
  {key:"nao_achou_carro",label:"Não achou o carro",cor:"#17A2B8"},
  {key:"carros_baratos",label:"Carros baratos",cor:"#009688"},
  {key:"parou_responder",label:"Parou de responder",cor:"#82C91E"},
  {key:"feirao",label:"Feirão",cor:"#FFD43B"},
  {key:"fecha_mes",label:"Fecha mês",cor:"#E74C3C"},
  {key:"agendados",label:"Agendados",cor:"#FF3EC9"},
  {key:"fechado_ganho",label:"Venda concluída",cor:"#4caf7d"},
  {key:"fechado_perdido",label:"Venda Perdida",cor:"#546E7A"},
  {key:"bau",label:"Baú",cor:"#8d6e63"},
  // fornecedor (2026-10-23, pedido do Felipe): quem oferece carro pra loja (atacado,
  // locadora, outra revenda). A IA passa pro vendedor e põe aqui; aparece em todos os
  // boards, inclusive do vendedor. Sem follow-up e fora da conta de conversão.
  {key:"fornecedor",label:"Fornecedor",cor:"#5C6BC0"},
];
function leadsDaColuna(est,kanban){
  return est.estagiosDb ? est.estagiosDb.flatMap(k=>kanban[k]||[]) : (kanban[est.key]||[]);
}
// 2026-07-15: leadBate quebrava a tela toda (crash React, sem error boundary) ao
// digitar qualquer coisa na busca — `l.veiculo_interesse.toLowerCase()` estourava
// TypeError pra qualquer lead sem veículo de interesse preenchido (15 de 58 leads
// reais hoje têm esse campo NULL), e telefone nem era comparado apesar do
// placeholder "Buscar..." sugerir que buscava por nome/telefone. `||""` cobre
// nome/veiculo_interesse/telefone null; telefone comparado sem formatação (só
// dígitos) já que o campo já vem só-dígitos do backend.
// 2026-11-23 (Felipe): "moni" não achava "Mônica Aguilar". Busca agora ignora acento
// e maiúscula dos dois lados (semAcento, definida mais abaixo junto do preço do card).
function leadBate(l,busca){
  if(!busca)return true;
  const q=semAcento(busca.trim());
  if(!q)return true;
  if(semAcento(l.nome).includes(q)||semAcento(l.veiculo_interesse).includes(q))return true;
  // 2026-12-09 (Felipe): busca por telefone. O banco guarda quase tudo como 55+DDD+8 dígitos
  // (sem o 9 do celular) e alguns com máscara "(49) 9...". Compara só dígitos e, no número
  // completo digitado, ignora o 55 e o 9 extra, pra "(49) 98858-9357" achar "554988589357".
  const dq=busca.replace(/\D/g,"");
  if(dq.length<3)return false;
  const dt=String(l.telefone||"").replace(/\D/g,"");
  if(!dt)return false;
  return dt.includes(dq)||telCurto(dt).includes(telCurto(dq));
}
// 2026-12-12 (Felipe): na busca, o card mais parecido vem na frente ("lio" trazia 210 Clio antes do
// cliente lioboi). Nota menor = mais parecido: nome ou telefone igual, palavra inteira do nome, nome que
// começa assim, outra palavra que começa assim, pedaço do nome ou telefone, e só depois o carro (palavra
// inteira, começo, pedaço: "gol" põe Gol antes de Golf). Empate: ordem das colunas.
function notaDaBusca(l,busca){
  const q=semAcento(busca.trim());
  if(!q)return 0;
  const nome=semAcento(l.nome).trim(),carro=semAcento(l.veiculo_interesse);
  const limpa=t=>" "+t.split(/[^a-z0-9]+/).filter(Boolean).join(" ")+" ";
  const inteira=t=>limpa(t).includes(limpa(q))&&limpa(q).trim()!=="";
  const comeca=t=>limpa(q).trim()!==""&&limpa(t).includes(limpa(q).trimEnd());
  const dq=busca.replace(/\D/g,"");
  if(nome===q||(dq.length>=8&&telCurto(String(l.telefone||"").replace(/\D/g,""))===telCurto(dq)))return 0;
  if(inteira(nome))return 1;
  if(nome.startsWith(q))return 2;
  if(comeca(nome))return 3;
  if(leadBate({...l,veiculo_interesse:""},busca))return 4;
  return inteira(carro)?5:comeca(carro)?6:7;
}
// Número sem 55 e sem o 9 do celular (DDD+8). Partes curtas ficam como estão.
function telCurto(d){
  if(d.length>=12&&d.startsWith("55"))d=d.slice(2);
  if(d.length===11&&d[2]==="9")d=d.slice(0,2)+d.slice(3);
  else if(d.length===9&&d[0]==="9")d=d.slice(1);
  return d;
}
function colunaVisual(estagios,estagioReal){
  return estagios.find(e=>e.key===estagioReal || e.estagiosDb?.includes(estagioReal));
}
// Ordem das colunas do board — só preferência visual, não é dado de negócio (por isso
// localStorage por navegador/role já basta, sem precisar de coluna nova no banco nem
// endpoint). Chave separada admin/vendedor porque os dois conjuntos de colunas são
// diferentes (ver ESTAGIOS_ADMIN/ESTAGIOS_VENDEDOR acima).
const ORDER_KEY=role=>`la_crm_col_order_${role==="vendedor"?"vendedor":"admin"}`;
function carregarOrdemColunas(role){
  try{const raw=localStorage.getItem(ORDER_KEY(role));return raw?JSON.parse(raw):null;}catch{return null;}
}
function salvarOrdemColunas(role,keys){
  try{localStorage.setItem(ORDER_KEY(role),JSON.stringify(keys));}catch{}
}
// Aplica a ordem salva sobre a lista base — colunas novas que não estavam salvas
// (ex: adicionadas depois) entram no final, na ordem original, em vez de sumir.
function ordenarColunas(base,savedKeys){
  if(!savedKeys||!savedKeys.length)return base;
  const porKey=Object.fromEntries(base.map(e=>[e.key,e]));
  const ordenadas=savedKeys.map(k=>porKey[k]).filter(Boolean);
  const faltantes=base.filter(e=>!savedKeys.includes(e.key));
  return[...ordenadas,...faltantes];
}

function Score({s}){const c=s>=70?"var(--danger)":s>=40?"var(--warning)":"#7ba7e0";return <span className="score-pill" style={{background:`${c}22`,color:c}}>{s}</span>;}
// Nota de qualificação da IA (la_leads.score_qualificacao, 0 a 100): pesquisando < 40, qualificado 40 a 74, pronto 75+.
const QUALIF_LABEL={pesquisando:"Pesquisando",qualificado:"Qualificado",pronto:"Pronto pra fechar"};
function Qualif({n,c}){if(n==null||n<40)return null;const cor=n>=75?"#4caf7d":"#e6a817";return <span className="badge" title={`Qualificação da IA: ${n} de 100${QUALIF_LABEL[c]?" ("+QUALIF_LABEL[c]+")":""}`} style={{background:`${cor}22`,color:cor,fontSize:10}}>Q {n}</span>;}
function Temp({t}){if(t==="quente")return <i className="ti ti-flame" style={{color:"var(--danger)",fontSize:12}}/>;if(t==="morno")return <i className="ti ti-sun" style={{color:"var(--warning)",fontSize:12}}/>;return <i className="ti ti-snowflake" style={{color:"#7ba7e0",fontSize:12}}/>;}
function Orig({o}){const m={anuncio:["#5b7bc4","Anún"],site:["#7ba7e0","Site"],organico:["#25D366","Org"],presencial:["#C8A84B","Loja"],reativacao:["#8E44AD","Reat"],particular:["#17A2B8","Part"]};const[c,l]=m[o]||["var(--muted)","?"];return <span className="badge" style={{background:`${c}22`,color:c,fontSize:10}}>{l}</span>;}
// Badge de responsável (IA/Humano/Pausado) — grava só em crm_leads.responsavel_atual,
// pra fins de indicador visual. Não controla de fato quem responde no WhatsApp (isso
// é la_leads.human_takeover_at, lido só pelo n8n) — ver aviso no seletor do modal.
const RESP_INFO={ia:["#25D366","IA"],humano:["#7ba7e0","Humano"],pausado:["#e05252","Pausado"]};
function Resp({r}){const[c,l]=RESP_INFO[r]||RESP_INFO.ia;return <span className="badge" style={{background:`${c}22`,color:c,fontSize:10}}>{l}</span>;}
// Tempo desde a última mudança no lead — proxy pro "tempo no estágio atual" (não existe
// histórico granular de transição por estágio ainda, ver achado da Fase 1).
// Historico de mudancas de coluna do card (2026-10-05, Felipe: "sempre fica identificado quem moveu").
// Fonte: GET /api/crm/leads/:id/movimentos (crm_estagio_log, gravado por gatilho no banco). So leitura.
function quemMoveuLabel(m){
  if(m.quem==="humano")return m.usuario_nome||"Pessoa da equipe";
  if(String(m.quem||"").startsWith("ia"))return "IA";
  if(m.quem==="sistema")return "Sistema";
  return "Automação";
}
function MovimentosLead({leadId}){
  const[mov,setMov]=useState(null);
  useEffect(()=>{
    let vivo=true;
    getMovimentosLead(leadId).then(r=>{if(vivo)setMov(r?.movimentos||[]);}).catch(()=>{if(vivo)setMov([]);});
    return()=>{vivo=false;};
  },[leadId]);
  if(!mov||!mov.length)return null;
  const nomeCol=k=>(ESTAGIOS_ADMIN.find(e=>e.key===k)||{}).label||k||"entrada";
  return(
    <div className="form-group">
      <label className="form-label">Movimentos do card</label>
      <div style={{background:"var(--surface2)",borderRadius:8,padding:"8px 12px",display:"flex",flexDirection:"column",gap:6}}>
        {mov.slice(0,8).map(m=>(
          <div key={m.id} style={{fontSize:12.5,color:"var(--fg)",lineHeight:1.35}}>
            <strong>{quemMoveuLabel(m)}</strong> moveu de {nomeCol(m.de)} para <strong>{nomeCol(m.para)}</strong>
            <span style={{color:"var(--muted)"}}> · há {tempoDesde(m.criado_em)}{m.motivo?` · ${m.motivo}`:""}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function tempoDesde(iso){
  if(!iso)return "";
  const ms=Date.now()-new Date(iso).getTime();
  const h=ms/3600000;
  if(h<1)return `${Math.max(1,Math.round(ms/60000))}min`;
  if(h<24)return `${Math.round(h)}h`;
  return `${Math.round(h/24)}d`;
}
function followupAtrasado(lead){return lead.followup_tipo&&lead.followup_horario&&new Date(lead.followup_horario)<new Date();}
// Lead presencial sem WhatsApp: o follow-up é criado normalmente (routes/crm.js não
// depende de telefone), mas ninguém consegue contatar automaticamente — sinaliza pro
// vendedor que esse acompanhamento precisa ser manual/presencial, não vai sair sozinho.
function followupSemContato(lead){return lead.followup_tipo&&!lead.telefone;}
// ── Card no padrão Kommo (2026-10-07, Felipe) ──
// Preço do card: o lead guarda o carro de interesse só como texto. O valor vem de
// crm_leads.valor quando alguém preencheu; senão é casado NA TELA com o estoque que o
// painel já carrega (mesma regra do backend em lib/estoqueMatch.js: modelo como palavra
// inteira, pra "Fox" não casar com "CrossFox"). Nada é gravado no lead. O estoque é
// compartilhado entre as lojas (decisão do Felipe), por isso casa com veículo de qualquer loja.
const semAcento=t=>String(t||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
const escRe=t=>t.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
function indexarEstoque(veiculos){
  return (veiculos||[]).map(v=>{
    const modelo=semAcento(v.modelo).trim();const preco=Number(v.preco);
    if(!modelo||!(preco>0))return null;
    return {re:new RegExp(`(^|[^a-z0-9])${escRe(modelo)}([^a-z0-9]|$)`),ano:String(v.ano||""),preco,tam:modelo.length};
  }).filter(Boolean);
}
// Devolve {valor, desde}: desde=true quando há mais de um veículo desse modelo com preços diferentes.
const VALOR_MINIMO=1000;
function precoDoLead(lead,indice){
  if(Number(lead.valor)>=VALOR_MINIMO)return {valor:Number(lead.valor),desde:false};
  const txt=semAcento(lead.veiculo_interesse);
  if(!txt||!indice.length)return null;
  let ms=indice.filter(v=>v.re.test(txt));
  if(!ms.length)return null;
  // "Onix Sedã" ganha de "Onix" quando os dois casam
  const maior=Math.max(...ms.map(v=>v.tam));ms=ms.filter(v=>v.tam===maior);
  const ano=(txt.match(/(19|20)\d{2}/)||[])[0];
  if(ano&&ms.some(v=>v.ano===ano))ms=ms.filter(v=>v.ano===ano);
  const precos=[...new Set(ms.map(v=>v.preco))];
  return {valor:Math.min(...precos),desde:precos.length>1};
}
const fmtR0=n=>"R$ "+Math.round(n).toLocaleString("pt-BR");
// Soma da coluna em formato curto, pra caber ao lado do título: R$ 7,1 mi · R$ 790 mil
const fmtRCurto=n=>n>=1e6?`R$ ${(n/1e6).toLocaleString("pt-BR",{maximumFractionDigits:1})} mi`:n>=1e3?`R$ ${Math.round(n/1e3).toLocaleString("pt-BR")} mil`:fmtR0(n);
function diaMesCurto(iso){if(!iso)return "";const d=new Date(iso);if(isNaN(d))return "";return String(d.getDate()).padStart(2,"0")+"/"+String(d.getMonth()+1).padStart(2,"0");}
const iniciaisDe=n=>String(n||"?").trim().split(/\s+/).map(x=>x[0]).slice(0,2).join("").toUpperCase();
// Foto de perfil do cliente (a que o Chatwoot já guarda; vem em lead.foto_url). Sem foto,
// ou se a imagem não abrir, mostra a inicial. Só baixa a foto do card que aparece (useVisivel).
function FotoLead({lead}){
  const[falhou,setFalhou]=useState(false);
  const[ref,visivel]=useVisivel();
  if(!lead.foto_url||falhou)return <div className="kc-ini">{iniciaisDe(lead.nome)}</div>;
  // Até o card chegar perto da tela fica só o círculo vazio (sem baixar a foto).
  if(!visivel)return <div ref={ref} className="kc-foto"/>;
  return <img className="kc-foto" src={lead.foto_url} alt="" loading="lazy" decoding="async" draggable={false} referrerPolicy="no-referrer" onError={()=>setFalhou(true)}/>;
}
// Status do follow-up no rodapé: bolinha vermelha (atrasado), verde (em dia). Sem follow-up não mostra nada.
// 2026-11-10 (Felipe: "no card quero que apareca quantas mensagens de follow-up foram mandadas e quem esta em follow-up").
// Enviados = todo envio automatico da IA pra esse lead (coluna, Recuperacao, carro que chegou). Em follow-up = tem mensagem
// agendada que ainda vai sair (verde, com a data da proxima) ou esta na Recuperacao de conversa. Sem nada, nao mostra.
function InfoFollowup({lead}){
  const n=Number(lead.fu_enviados)||0;
  const emFu=!!lead.fu_proximo||!!lead.fu_em_recuperacao;
  if(!n&&!emFu)return <div className="kc-linha"/>;
  const env=n===1?"1 follow-up enviado":`${n} follow-ups enviados`;
  if(emFu){
    const vencido=lead.fu_proximo&&new Date(lead.fu_proximo)<new Date();
    const prox=lead.fu_proximo?(vencido?`na fila desde ${diaMesCurto(lead.fu_proximo)}`:`próximo ${diaMesCurto(lead.fu_proximo)}`):"recuperando conversa";
    const tit=`Em follow-up${lead.fu_proximo?` (${FOLLOWUP_LABEL[lead.fu_proximo_tipo]||lead.fu_proximo_tipo}), próxima mensagem ${diaMesCurto(lead.fu_proximo)}`:" (Recuperação de conversa)"}. ${env}${lead.fu_ultimo_envio?`, último ${diaMesCurto(lead.fu_ultimo_envio)}`:""}.`;
    return <div className="kc-linha" style={{color:"var(--success)"}} title={tit}><i className="ti ti-send"/><span className="kc-txt">Em follow-up · {n?`${n} enviado${n===1?"":"s"} · `:""}{prox}</span></div>;
  }
  return <div className="kc-linha" style={{color:"var(--muted)"}} title={`${env}, último ${diaMesCurto(lead.fu_ultimo_envio)}. Sem follow-up agendado agora.`}><i className="ti ti-send"/><span className="kc-txt">{env} · último {diaMesCurto(lead.fu_ultimo_envio)}</span></div>;
}

function StatusFollowup({lead}){
  if(!lead.followup_tipo)return null;
  const atrasado=followupAtrasado(lead);
  return <span className={`kc-st ${atrasado?"late":"ok"}`} title={`Follow-up: ${FOLLOWUP_LABEL[lead.followup_tipo]||lead.followup_tipo}${atrasado?" (atrasado)":""}`}>{atrasado?`atrasado ${tempoDesde(lead.followup_horario)}`:diaMesCurto(lead.followup_horario)}</span>;
}
// DATE input precisa YYYY-MM-DD; Postgres/JSON costuma devolver ISO com hora.
function toDateInput(v){if(!v)return"";return String(v).slice(0,10);}
const ORIGEM_OPTS=[
  ["presencial","Presencial (loja)"],
  ["organico","Orgânico"],
  ["site","Site"],
  ["anuncio","Anúncio"],
  ["reativacao","Campanha de reativação"],
  ["particular","WhatsApp particular do vendedor"],
];
// Botão ✓ do padrão Observações — só aparece quando o campo está dirty.
function DirtySaveBtn({dirty,salvando,onSave,title}){
  if(!dirty)return null;
  return(
    <button className="btn btn-primary" style={{padding:"6px 12px"}} onClick={onSave} disabled={salvando} title={title||"Salvar"}>
      {salvando?<span className="spinner"/>:<i className="ti ti-check"/>}
    </button>
  );
}
// Status do agendamento assistido pela Lara (agendamento_ia_status, espelhado de
// la_leads). "solicitado"/"em_andamento" = ela ainda tá tentando; os outros 3 são
// desfechos finais (ver n8n "LA - Agente Agendamento Restrito").
const AGENDAMENTO_IA_LABEL={
  solicitado:"Lara tentando agendar...", em_andamento:"Lara conversando sobre horário...",
  confirmado:"Agendamento confirmado pela Lara", sem_resposta:"Lara não teve resposta",
  desviou_assunto:"Cliente mudou de assunto — Lara parou",
};
const AGENDAMENTO_IA_INFO={
  solicitado:{background:"var(--info-soft)",color:"var(--info)"}, em_andamento:{background:"var(--info-soft)",color:"var(--info)"},
  confirmado:{background:"var(--wa-soft)",color:"var(--wa)"}, sem_resposta:{background:"var(--danger-soft)",color:"var(--danger)"},
  desviou_assunto:{background:"var(--danger-soft)",color:"var(--danger)"},
};

function LeadModal({lead,onClose,onMover,onAtualizado,readOnly,estagios,role}){
  const[excluindo,setExcluindo]=useState(false);
  async function handleExcluir(){
    if(!await confirmDialog(`Excluir "${lead.nome}" do CRM? Isso remove o lead do Kanban (não aparece mais em nenhuma coluna). Use só pra lead de teste ou cadastrado por engano.`,{title:"Excluir lead?",confirmLabel:"Excluir"}))return;
    setExcluindo(true);
    try{
      await excluirLeadCRM(lead.id);
      onAtualizado?.();
      onClose();
    }catch{
      await alertDialog("Erro ao excluir o lead. Tente novamente.");
      setExcluindo(false);
    }
  }
  const[est,setEst]=useState(lead.estagio||"novo_lead"); // sempre o valor REAL de estagio
  const[agendando,setAgendando]=useState(false);
  const[agendado,setAgendado]=useState(false);
  const colAtual=colunaVisual(estagios,est);
  // Nome do cliente — editável (mesmo padrão do Veículo abaixo). Corrige o campo
  // real (crm_leads.nome); o backend já marca editado_manualmente=true nessa
  // gravação, e o "Sync CRM Lead" (n8n) já respeita essa trava — depois de editado
  // aqui, o nome nunca mais é sobrescrito pelo que a Lara captura no WhatsApp. O CRM
  // é sempre o dono da verdade pra esse campo a partir da primeira edição manual.
  const[nomeAtual,setNomeAtual]=useState(lead.nome||"");
  const[editandoNome,setEditandoNome]=useState(false);
  const[nomeInput,setNomeInput]=useState(nomeAtual);
  const[salvandoNome,setSalvandoNome]=useState(false);
  async function salvarNome(){
    const v=nomeInput.trim();
    if(!v){setNomeInput(nomeAtual);setEditandoNome(false);return;}
    if(v===nomeAtual){setEditandoNome(false);return;}
    setSalvandoNome(true);
    try{
      await atualizarLeadCRM(lead.id,{nome:v});
      setNomeAtual(v);
      setEditandoNome(false);
      onAtualizado?.();
    }catch{
      await alertDialog("Erro ao atualizar o nome. Tente novamente.");
    }
    setSalvandoNome(false);
  }
  // Veículo associado ao lead — editável (ex: caso Santos, veio pelo anúncio do Gol
  // mas fechou em outro carro). Corrige o campo real (crm_leads.veiculo_interesse),
  // então reflete em todo lugar que lê esse campo (card do Kanban, relatório do
  // Dashboard, agendamento de visita) — não é só um ajuste de exibição.
  const[veiculoAtual,setVeiculoAtual]=useState(lead.veiculo_interesse||"");
  const[editandoVeiculo,setEditandoVeiculo]=useState(false);
  const[veiculoInput,setVeiculoInput]=useState(veiculoAtual);
  const[salvandoVeiculo,setSalvandoVeiculo]=useState(false);
  async function salvarVeiculo(){
    const v=veiculoInput.trim();
    if(!v){setVeiculoInput(veiculoAtual);setEditandoVeiculo(false);return;}
    if(v===veiculoAtual){setEditandoVeiculo(false);return;}
    setSalvandoVeiculo(true);
    try{
      await atualizarLeadCRM(lead.id,{veiculo_interesse:v});
      setVeiculoAtual(v);
      setEditandoVeiculo(false);
      onAtualizado?.();
    }catch{
      await alertDialog("Erro ao atualizar o veículo. Tente novamente.");
    }
    setSalvandoVeiculo(false);
  }
  // Observações — mesmo campo do "Novo lead" (crm_leads.observacoes). Sempre
  // visível no modal pra anotar detalhes da conversa; grava via PATCH genérico
  // (atualizarLeadCRM), igual nome/veículo. Vazio é permitido (limpa a nota).
  // LA V1 20260809: se ainda não existe observação manual, o campo abre pré-preenchido
  // com o resumo que a própria IA já gerou no handoff (resumo_handoff, mesmo texto
  // mandado como nota privada no Chatwoot) — vendedor não precisa abrir a conversa
  // inteira pra saber o essencial, e pode editar/aceitar direto aqui. obsAtual continua
  // refletindo só o que já está REALMENTE salvo (vazio até o vendedor confirmar), então
  // o botão de salvar (dirty) já aparece habilitado nesse caso — um clique grava o
  // resumo da IA como observação de verdade, ou o vendedor edita antes de salvar.
  const[obsAtual,setObsAtual]=useState(lead.observacoes||"");
  const[obsInput,setObsInput]=useState(lead.observacoes||lead.resumo_handoff||"");
  const[salvandoObs,setSalvandoObs]=useState(false);
  async function salvarObs(){
    const v=obsInput;
    if(v===obsAtual)return;
    setSalvandoObs(true);
    try{
      await atualizarLeadCRM(lead.id,{observacoes:v.trim()?v:null});
      setObsAtual(v);
      onAtualizado?.();
    }catch{
      await alertDialog("Erro ao atualizar as observações. Tente novamente.");
    }
    setSalvandoObs(false);
  }
  // Campos complementares do "Novo lead" — mesmo PATCH /api/crm/leads/:id e ACL
  // (blockManagerEdit + podeEditar). Vazio grava NULL pra limpar. Origem salva no
  // onChange (igual temperatura); demais usam dirty + ✓.
  const[telAtual,setTelAtual]=useState(lead.telefone||"");
  const[telInput,setTelInput]=useState(lead.telefone||"");
  const[numeroVisto,setNumeroVisto]=useState(null);const[copiado,setCopiado]=useState(false);
  const[salvandoTel,setSalvandoTel]=useState(false);
  async function salvarTel(){
    if(telInput===telAtual)return;
    setSalvandoTel(true);
    try{
      await atualizarLeadCRM(lead.id,{telefone:telInput.trim()?telInput.trim():null});
      setTelAtual(telInput.trim());
      onAtualizado?.();
    }catch(e){
      await alertDialog(e?.message?.includes("409")||e?.status===409
        ?"Já existe um lead com esse telefone."
        :"Erro ao atualizar o telefone. Tente novamente.");
    }
    setSalvandoTel(false);
  }
  const[origemAtual,setOrigemAtual]=useState(lead.origem||"presencial");
  const[salvandoOrigem,setSalvandoOrigem]=useState(false);
  async function mudarOrigem(v){
    if(v===origemAtual)return;
    setSalvandoOrigem(true);
    try{await atualizarLeadCRM(lead.id,{origem:v});setOrigemAtual(v);onAtualizado?.();}
    catch{await alertDialog("Erro ao atualizar a origem. Tente novamente.");}
    setSalvandoOrigem(false);
  }
  const[nascAtual,setNascAtual]=useState(toDateInput(lead.data_nascimento));
  const[nascInput,setNascInput]=useState(toDateInput(lead.data_nascimento));
  const[salvandoNasc,setSalvandoNasc]=useState(false);
  async function salvarNasc(){
    if(nascInput===nascAtual)return;
    setSalvandoNasc(true);
    try{
      await atualizarLeadCRM(lead.id,{data_nascimento:nascInput.trim()?nascInput:null});
      setNascAtual(nascInput);
      onAtualizado?.();
    }catch{await alertDialog("Erro ao atualizar a data de nascimento. Tente novamente.");}
    setSalvandoNasc(false);
  }
  const[cidadeAtual,setCidadeAtual]=useState(lead.cidade||"");
  const[cidadeInput,setCidadeInput]=useState(lead.cidade||"");
  const[salvandoCidade,setSalvandoCidade]=useState(false);
  async function salvarCidade(){
    if(cidadeInput===cidadeAtual)return;
    setSalvandoCidade(true);
    try{
      await atualizarLeadCRM(lead.id,{cidade:cidadeInput.trim()?cidadeInput.trim():null});
      setCidadeAtual(cidadeInput.trim());
      onAtualizado?.();
    }catch{await alertDialog("Erro ao atualizar a cidade. Tente novamente.");}
    setSalvandoCidade(false);
  }
  const[emailAtual,setEmailAtual]=useState(lead.email||"");
  const[emailInput,setEmailInput]=useState(lead.email||"");
  const[salvandoEmail,setSalvandoEmail]=useState(false);
  async function salvarEmail(){
    if(emailInput===emailAtual)return;
    setSalvandoEmail(true);
    try{
      await atualizarLeadCRM(lead.id,{email:emailInput.trim()?emailInput.trim():null});
      setEmailAtual(emailInput.trim());
      onAtualizado?.();
    }catch{await alertDialog("Erro ao atualizar o e-mail. Tente novamente.");}
    setSalvandoEmail(false);
  }
  const[profAtual,setProfAtual]=useState(lead.profissao||"");
  const[profInput,setProfInput]=useState(lead.profissao||"");
  const[salvandoProf,setSalvandoProf]=useState(false);
  async function salvarProf(){
    if(profInput===profAtual)return;
    setSalvandoProf(true);
    try{
      await atualizarLeadCRM(lead.id,{profissao:profInput.trim()?profInput.trim():null});
      setProfAtual(profInput.trim());
      onAtualizado?.();
    }catch{await alertDialog("Erro ao atualizar a profissão. Tente novamente.");}
    setSalvandoProf(false);
  }
  const[temperaturaAtual,setTemperaturaAtual]=useState(lead.temperatura||"frio");
  const[salvandoTemp,setSalvandoTemp]=useState(false);
  async function mudarTemperatura(v){
    if(v===temperaturaAtual)return;
    setSalvandoTemp(true);
    try{await atualizarTemperatura(lead.id,v);setTemperaturaAtual(v);onAtualizado?.();}
    catch{await alertDialog("Erro ao atualizar temperatura. Tente novamente.");}
    setSalvandoTemp(false);
  }
  const[responsavelAtual,setResponsavelAtual]=useState(lead.responsavel_atual||"ia");
  const[salvandoResp,setSalvandoResp]=useState(false);
  async function mudarResponsavel(v){
    if(v===responsavelAtual)return;
    setSalvandoResp(true);
    try{await atualizarResponsavel(lead.id,v);setResponsavelAtual(v);onAtualizado?.();}
    catch{await alertDialog("Erro ao atualizar responsável. Tente novamente.");}
    setSalvandoResp(false);
  }
  async function handleAgendar(){
    if(!await confirmDialog(`A Lara vai tentar marcar um horário com ${nomeAtual} pelo WhatsApp (só pra agendar — não é uma retomada geral do atendimento). Confirma?`,{title:"Agendar via Lara",danger:false,confirmLabel:"Confirmar"}))return;
    setAgendando(true);
    try{await agendarVisita(lead.id);setAgendado(true);}catch{await alertDialog("Erro ao iniciar agendamento. Tente de novo.");}
    setAgendando(false);
  }
  const[manualAberto,setManualAberto]=useState(false);
  const[dataManual,setDataManual]=useState("");
  const[salvandoManual,setSalvandoManual]=useState(false);
  async function handleAgendarManual(){
    if(!dataManual)return;
    setSalvandoManual(true);
    try{
      await criarAgendamento({lead_id:lead.id,veiculo:veiculoAtual,tipo:"visita_patio",data_hora:`${dataManual}:00`});
      setManualAberto(false);
      onAtualizado?.();
    }catch{await alertDialog("Erro ao marcar agendamento. Tente de novo.");}
    setSalvandoManual(false);
  }
  // 2026-08-11: "retomar contato" — diferente de "Marcar manualmente" acima (que é
  // visita física na loja, com checagem de horário/agenda do vendedor) — aqui é só
  // "me lembra de chamar esse cliente de novo nesse dia", sem checagem de horário
  // (não consome vaga de agenda física). Move o lead pro estágio "Agendados" e
  // dispara 1 mensagem automática pro cliente no dia marcado.
  const[retomadaAberto,setRetomadaAberto]=useState(false);
  const[dataRetomada,setDataRetomada]=useState("");
  const[salvandoRetomada,setSalvandoRetomada]=useState(false);
  async function handleAgendarRetomada(){
    if(!dataRetomada)return;
    setSalvandoRetomada(true);
    try{
      await agendarRetomada(lead.id,`${dataRetomada}:00`);
      setRetomadaAberto(false);
      onAtualizado?.();
    }catch{await alertDialog("Erro ao agendar retomada de contato. Tente de novo.");}
    setSalvandoRetomada(false);
  }
  function handleEstagio(novoKey){
    const alvo=estagios.find(e=>e.key===novoKey);
    // Coluna virtual ("Para atender"): manda pro último estagio real do grupo
    // (negociando) — o vendedor já deve ter conversado se está movendo de volta.
    const real=alvo?.estagiosDb ? alvo.estagiosDb[alvo.estagiosDb.length-1] : novoKey;
    // 2026-10-28: Venda concluída abre "Qual carro ele comprou?" na página (handleMover).
    if(real==="fechado_ganho"){onMover(lead.id,real);return;}
    setEst(real);
    onMover(lead.id,real);
  }
  return(
    <div className="modal-overlay" onClick={onClose}>
      {/* 2026-10-07 (Felipe): janela larga com o conteúdo em colunas (.modal-cols), pra caber
          tudo sem rolagem no computador. data-autosave: ver lib/modalGuard.js. */}
      <div className="modal modal-lg" data-autosave onClick={e=>e.stopPropagation()}>
        <div className="modal-handle"/>
        <div className="modal-header">
          {editandoNome?(
            <div style={{display:"flex",gap:6,flex:1,marginRight:12}}>
              <input
                className="form-input" style={{marginBottom:0}} autoFocus
                value={nomeInput} onChange={e=>setNomeInput(e.target.value)}
                onKeyDown={e=>{if(e.key==="Enter")salvarNome();if(e.key==="Escape"){setNomeInput(nomeAtual);setEditandoNome(false);}}}
              />
              <button className="btn btn-primary" style={{padding:"6px 12px"}} onClick={salvarNome} disabled={salvandoNome}>
                {salvandoNome?<span className="spinner"/>:<i className="ti ti-check"/>}
              </button>
              <button className="btn btn-ghost" style={{padding:"6px 12px"}} onClick={()=>{setNomeInput(nomeAtual);setEditandoNome(false);}}>
                <i className="ti ti-x"/>
              </button>
            </div>
          ):(
            <h2 className="modal-title" style={{display:"flex",alignItems:"center",gap:8}}>
              {nomeAtual}
              {!readOnly&&
                <button onClick={()=>{setNomeInput(nomeAtual);setEditandoNome(true);}} title="Editar nome" className="lapis-toque"
                  style={{background:"none",border:"none",color:"var(--muted)",cursor:"pointer",fontSize:14,display:"flex"}}>
                  <i className="ti ti-pencil"/>
                </button>
              }
            </h2>
          )}
          <button className="modal-x" aria-label="Fechar" title="Fechar (Esc)" onClick={onClose}><i className="ti ti-x"/></button>
        </div>
        <div className="modal-cols">
        <div style={{marginBottom:14}}>
          <div style={{fontSize:13,color:"var(--muted)",marginBottom:4}}>Veículo</div>
          {editandoVeiculo?(
            <div style={{display:"flex",gap:6}}>
              <input
                className="form-input" style={{marginBottom:0}} autoFocus
                value={veiculoInput} onChange={e=>setVeiculoInput(e.target.value)}
                onKeyDown={e=>{if(e.key==="Enter")salvarVeiculo();if(e.key==="Escape"){setVeiculoInput(veiculoAtual);setEditandoVeiculo(false);}}}
              />
              <button className="btn btn-primary" style={{padding:"6px 12px"}} onClick={salvarVeiculo} disabled={salvandoVeiculo}>
                {salvandoVeiculo?<span className="spinner"/>:<i className="ti ti-check"/>}
              </button>
              <button className="btn btn-ghost" style={{padding:"6px 12px"}} onClick={()=>{setVeiculoInput(veiculoAtual);setEditandoVeiculo(false);}}>
                <i className="ti ti-x"/>
              </button>
            </div>
          ):(
            <div style={{display:"flex",alignItems:"center",gap:8}}>
              {veiculoAtual
                ?<div style={{fontSize:15,fontWeight:600,color:"var(--fg)"}}>{veiculoAtual}</div>
                :<div style={{fontSize:14,color:"var(--muted)"}}>Sem carro definido</div>}
              {!readOnly&&
                <button onClick={()=>{setVeiculoInput(veiculoAtual);setEditandoVeiculo(true);}} title="Trocar veículo" className="lapis-toque"
                  style={{background:"none",border:"none",color:"var(--muted)",cursor:"pointer",fontSize:14,display:"flex"}}>
                  <i className="ti ti-pencil"/>
                </button>
              }
            </div>
          )}
          {Number(lead.valor)>=VALOR_MINIMO&&<div style={{fontSize:14,color:"var(--fg)",fontWeight:700,fontVariantNumeric:"tabular-nums"}}>R$ {Number(lead.valor).toLocaleString("pt-BR")}</div>}
          {lead.veiculo_vendido_id&&
            <div style={{fontSize:12,color:"var(--success)",marginTop:4,display:"flex",alignItems:"center",gap:4}}>
              <i className="ti ti-check" style={{fontSize:13}}/> Vendido: {lead.veiculo_vendido_marca} {lead.veiculo_vendido_modelo} {lead.veiculo_vendido_ano}
            </div>
          }
        </div>
        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10,marginBottom:14}}>
          <div style={{background:"var(--surface2)",borderRadius:8,padding:"10px 12px"}}>
            {/* 2026-10-07 (Felipe): nota de qualificação da IA (0 a 100), no lugar do "score" que só repetia a temperatura. */}
            <div style={{fontSize:10,color:"var(--muted)",marginBottom:2}}>QUALIFICAÇÃO (IA)</div>
            {lead.nota_qualificacao==null
              ? <div style={{fontSize:13,fontWeight:600,color:"var(--muted)"}}>Sem nota</div>
              : <div style={{display:"flex",alignItems:"baseline",gap:6}}>
                  <span style={{fontSize:20,fontWeight:700,color:lead.nota_qualificacao>=75?"var(--success)":lead.nota_qualificacao>=40?"var(--warning)":"var(--muted)"}}>{lead.nota_qualificacao}</span>
                  <span style={{fontSize:11,color:"var(--muted)"}}>{QUALIF_LABEL[lead.classificacao_qualificacao]||""}</span>
                </div>}
          </div>
          <div style={{background:"var(--surface2)",borderRadius:8,padding:"10px 12px"}}>
            <div style={{fontSize:10,color:"var(--muted)",marginBottom:2}}>TEMPERATURA</div>
            {readOnly?(
              <div style={{fontSize:13,fontWeight:600,color:"var(--fg)",display:"flex",alignItems:"center",gap:4}}><Temp t={temperaturaAtual}/>{temperaturaAtual}</div>
            ):(
              <select className="form-input" style={{marginBottom:0,fontSize:13,padding:"4px 8px"}} value={temperaturaAtual} disabled={salvandoTemp} onChange={e=>mudarTemperatura(e.target.value)}>
                <option value="quente">Quente</option><option value="morno">Morno</option><option value="frio">Frio</option>
              </select>
            )}
          </div>
        </div>
        {!readOnly&&
          <div className="form-group">
            <label className="form-label">
              Responsável atual
              <i className="ti ti-info-circle" style={{fontSize:12,marginLeft:4,color:"var(--muted)"}}
                 title="Isso só atualiza o indicador no CRM. Não pausa a IA de verdade no WhatsApp — quem controla isso é a transferência real pro atendimento humano."/>
            </label>
            <select className="form-input" value={responsavelAtual} disabled={salvandoResp} onChange={e=>mudarResponsavel(e.target.value)}>
              <option value="ia">IA</option><option value="humano">Humano</option><option value="pausado">Pausado</option>
            </select>
          </div>
        }
        {/* 2026-11-06 (Felipe): vendedor ve o numero mascarado (****1234) e nao edita o telefone; liga pelo botao,
            que fica registrado. */}
        {getRole()==="vendedor"&&!telAtual&&
          <div style={{marginBottom:14}}><BotaoRepassar leadId={lead.id} estagio={lead.estagio} nome={lead.nome} onRepassado={()=>{onAtualizado?.();onClose?.();}}/></div>}
        {/* 2026-11-11 (Felipe): botao bem visivel pra mandar as fotos de um carro do estoque pro cliente (sem galeria). */}
        {telAtual&&!["fechado_ganho","pos_venda","fornecedor"].includes(lead.estagio)&&
          <BotaoFotosCarro leadId={lead.id} veiculoInteresse={lead.veiculo_interesse} className="btn btn-primary" style={{width:"100%",marginBottom:10}}>Mandar fotos do carro</BotaoFotosCarro>}
        {(readOnly||getRole()==="vendedor")?(
          telAtual&&<>
            <div className="lead-acoes">
              {/* Sempre Chatwoot — nunca wa.me / WhatsApp Web do vendedor. */}
              <LeadPhoneChatwoot lead={{...lead,telefone:telAtual}}>{numeroVisto?formatarTel(numeroVisto):telAtual}</LeadPhoneChatwoot>
              {getRole()==="vendedor"&&<BotaoLigar leadId={lead.id} telefone={telAtual} nome={lead.nome} origem="crm"
                onResultado={async r=>{if(r.tipo==="lig_atendeu"){await alertDialog(`Pronto. ${r.pontos?`+${r.pontos} pontos. `:""}O lead foi pra ${r.label}.`,{title:"Atendeu"});onAtualizado?.();onClose?.();}}}/>}
              {/* 2026-11-09 (Felipe): "Transferir" pro proximo vendedor da loja (limites no backend), na mesma linha do Ligar. */}
              <BotaoRepassar leadId={lead.id} estagio={lead.estagio} nome={lead.nome} onRepassado={()=>{onAtualizado?.();onClose?.();}}/>
            </div>
            {/* 2026-11-23 (Felipe): "Ver numero" pra o vendedor chamar lead antigo pelo proprio telefone (nao conta como ligacao). */}
            {/* 2026-11-23b (Felipe): o numero aparece no botao azul; depois de ver, o botao vira Copiar numero. */}
            {getRole()==="vendedor"&&(numeroVisto
              ?<button type="button" className="btn btn-ghost" style={{width:"100%",marginBottom:10}} onClick={async()=>{try{await navigator.clipboard.writeText(formatarTel(numeroVisto).replace(/\D/g,""));setCopiado(true);setTimeout(()=>setCopiado(false),2000);}catch{/* o numero ja esta na tela */}}}>
                  <i className={`ti ${copiado?"ti-check":"ti-copy"}`}/>{copiado?"Copiado":"Copiar número"}</button>
              :<BotaoVerNumero leadId={lead.id} telefone={telAtual} nome={lead.nome} origem="crm" onNumero={setNumeroVisto} className="btn btn-ghost" style={{width:"100%",marginBottom:10}}/>)}
            {/* 2026-11-09 (Felipe): ja falou pelo celular particular? escolhe a coluna e o lead sai de Responder agora. */}
            {!["fechado_ganho","fechado_perdido","bau","pos_venda","fornecedor"].includes(lead.estagio)&&
              <BotaoAtendiCelular leadId={lead.id} nome={lead.nome} className="btn btn-ghost rot-celular" style={{width:"100%",marginBottom:14}}
                onFeito={async r=>{await alertDialog(`Pronto. ${r.pontos?`+${r.pontos} pontos. `:""}O lead foi pra ${r.label}.`,{title:"Atendido"});onAtualizado?.();onClose?.();}}/>}
          </>
        ):(
          <div className="form-group">
            <label className="form-label">Telefone</label>
            <div style={{display:"flex",gap:6,alignItems:"center"}}>
              <input
                className="form-input" style={{marginBottom:0,flex:1}}
                value={telInput} onChange={e=>setTelInput(e.target.value)}
                placeholder="(49) 9 9999-9999 — deixe em branco se não tiver ainda"
                disabled={salvandoTel}
              />
              <DirtySaveBtn dirty={telInput!==telAtual} salvando={salvandoTel} onSave={salvarTel} title="Salvar telefone"/>
            </div>
            {telAtual&&
              <div style={{marginTop:8}}>
                <LeadPhoneChatwoot lead={{...lead,telefone:telAtual}}>{telAtual}</LeadPhoneChatwoot>
              </div>
            }
          </div>
        )}
        {readOnly?(
          origemAtual&&
            <div style={{marginBottom:14,display:"flex",gap:6,flexWrap:"wrap"}}>
              <Orig o={origemAtual}/>
            </div>
        ):(
          <div className="form-group">
            <label className="form-label">Origem</label>
            <select className="form-input" value={origemAtual} disabled={salvandoOrigem} onChange={e=>mudarOrigem(e.target.value)}>
              {ORIGEM_OPTS.map(([v,l])=><option key={v} value={v}>{l}</option>)}
            </select>
          </div>
        )}
        <div style={{display:"flex",gap:6,flexWrap:"wrap",marginBottom:16}}>
          {lead.troca&&<span className="badge badge-warning"><i className="ti ti-arrows-exchange" style={{fontSize:12}}/>Tem troca</span>}
          {lead.financiamento&&<span className="badge badge-brand"><i className="ti ti-credit-card" style={{fontSize:12}}/>Financiamento</span>}
        </div>
        {lead.followup_tipo&&
          <div style={{marginBottom:14,display:"flex",gap:6,flexWrap:"wrap"}}>
            <div className="badge badge-warning" style={{display:"inline-flex"}}>
              <i className="ti ti-bell" style={{fontSize:12}}/>&nbsp;Follow-up ativo: {FOLLOWUP_LABEL[lead.followup_tipo]}
            </div>
            {followupSemContato({...lead,telefone:telAtual})&&
              <div className="badge" style={{display:"inline-flex",background:"var(--danger)22",color:"var(--danger)"}} title="Sem telefone cadastrado — esse follow-up não sai automático, precisa ser feito manualmente">
                <i className="ti ti-phone-off" style={{fontSize:12}}/>&nbsp;Sem contato
              </div>
            }
          </div>
        }
        {lead.agendamento_ia_status&&
          <div style={{marginBottom:10}}>
            <span className="badge" style={{display:"inline-flex",...(AGENDAMENTO_IA_INFO[lead.agendamento_ia_status]||AGENDAMENTO_IA_INFO.solicitado)}}>
              <i className="ti ti-robot" style={{fontSize:12}}/>&nbsp;{AGENDAMENTO_IA_LABEL[lead.agendamento_ia_status]||lead.agendamento_ia_status}
            </span>
          </div>
        }
        {/* Dados complementares do "Novo lead" — editáveis (dirty+✓) pra completar
        depois do cadastro. Gerente (readOnly) só vê o que estiver preenchido. */}
        {readOnly?(
          (nascAtual||cidadeAtual||emailAtual||profAtual)&&
            <div style={{marginBottom:14,background:"var(--surface2)",borderRadius:8,padding:"10px 12px"}}>
              <div style={{fontSize:10,color:"var(--muted)",marginBottom:6,textTransform:"uppercase"}}>Dados adicionais</div>
              <div style={{display:"flex",flexDirection:"column",gap:4,fontSize:13,color:"var(--fg)"}}>
                {nascAtual&&<div><i className="ti ti-cake" style={{fontSize:13,color:"var(--muted)",marginRight:6}}/>{new Date(nascAtual).toLocaleDateString("pt-BR",{timeZone:"UTC"})}</div>}
                {cidadeAtual&&<div><i className="ti ti-map-pin" style={{fontSize:13,color:"var(--muted)",marginRight:6}}/>{cidadeAtual}</div>}
                {emailAtual&&<div><i className="ti ti-mail" style={{fontSize:13,color:"var(--muted)",marginRight:6}}/>{emailAtual}</div>}
                {profAtual&&<div><i className="ti ti-briefcase" style={{fontSize:13,color:"var(--muted)",marginRight:6}}/>{profAtual}</div>}
              </div>
            </div>
        ):(<>
          <div className="form-group">
            <label className="form-label">Data de nascimento</label>
            <div style={{display:"flex",gap:6,alignItems:"center"}}>
              <input type="date" className="form-input" style={{marginBottom:0,flex:1}} value={nascInput} onChange={e=>setNascInput(e.target.value)} disabled={salvandoNasc}/>
              <DirtySaveBtn dirty={nascInput!==nascAtual} salvando={salvandoNasc} onSave={salvarNasc} title="Salvar data de nascimento"/>
            </div>
          </div>
          <div className="form-group">
            <label className="form-label">Cidade</label>
            <div style={{display:"flex",gap:6,alignItems:"center"}}>
              <input className="form-input" style={{marginBottom:0,flex:1}} value={cidadeInput} onChange={e=>setCidadeInput(e.target.value)} placeholder="Ex: Curitibanos" disabled={salvandoCidade}/>
              <DirtySaveBtn dirty={cidadeInput!==cidadeAtual} salvando={salvandoCidade} onSave={salvarCidade} title="Salvar cidade"/>
            </div>
          </div>
          <div className="form-group">
            <label className="form-label">E-mail</label>
            <div style={{display:"flex",gap:6,alignItems:"center"}}>
              <input type="email" className="form-input" style={{marginBottom:0,flex:1}} value={emailInput} onChange={e=>setEmailInput(e.target.value)} placeholder="cliente@email.com" disabled={salvandoEmail}/>
              <DirtySaveBtn dirty={emailInput!==emailAtual} salvando={salvandoEmail} onSave={salvarEmail} title="Salvar e-mail"/>
            </div>
          </div>
          <div className="form-group">
            <label className="form-label">Profissão</label>
            <div style={{display:"flex",gap:6,alignItems:"center"}}>
              <input className="form-input" style={{marginBottom:0,flex:1}} value={profInput} onChange={e=>setProfInput(e.target.value)} placeholder="Ex: Motorista" disabled={salvandoProf}/>
              <DirtySaveBtn dirty={profInput!==profAtual} salvando={salvandoProf} onSave={salvarProf} title="Salvar profissão"/>
            </div>
          </div>
        </>)}
        <MovimentosLead leadId={lead.id}/>
        {readOnly?(
          (obsAtual||lead.resumo_handoff)&&
            <div className="form-group">
              <label className="form-label">Observações{!obsAtual&&lead.resumo_handoff?" (resumo da IA)":""}</label>
              <div style={{fontSize:13,color:"var(--fg)",whiteSpace:"pre-wrap",background:"var(--surface2)",borderRadius:8,padding:"10px 12px"}}>{obsAtual||lead.resumo_handoff}</div>
            </div>
        ):(
          <div className="form-group">
            <label className="form-label">Observações</label>
            <div style={{display:"flex",gap:6,alignItems:"flex-start"}}>
              <textarea
                className="form-input"
                style={{minHeight:60,resize:"vertical",marginBottom:0,flex:1}}
                value={obsInput}
                onChange={e=>setObsInput(e.target.value)}
                placeholder="Qualquer detalhe relevante sobre o cliente"
                disabled={salvandoObs}
              />
              <DirtySaveBtn dirty={obsInput!==obsAtual} salvando={salvandoObs} onSave={salvarObs} title="Salvar observações"/>
            </div>
          </div>
        )}
        {/* 2026-11-09 (Felipe): Lara tenta agendar, Marcar manualmente e Retomar contato depois ficam so pra gerente e dono;
            pro vendedor carregavam a ficha e quase nao eram usados (0, 1 e 0 usos na historia). */}
        {!readOnly&&getRole()!=="vendedor"&&lead.vendedor_id&&(
          <div style={{marginBottom:14}}>
            {agendado?(
              <span className="badge badge-success" style={{display:"inline-flex"}}><i className="ti ti-check" style={{fontSize:12}}/>&nbsp;Lara vai iniciar o agendamento</span>
            ):manualAberto?(
              <div style={{display:"flex",gap:6,alignItems:"center"}}>
                <input type="datetime-local" className="form-input" style={{marginBottom:0,flex:1}} value={dataManual} onChange={e=>setDataManual(e.target.value)}/>
                <button className="btn btn-primary" style={{padding:"6px 12px"}} onClick={handleAgendarManual} disabled={!dataManual||salvandoManual}>{salvandoManual?<span className="spinner"/>:<i className="ti ti-check"/>}</button>
                <button className="btn btn-ghost" style={{padding:"6px 12px"}} onClick={()=>setManualAberto(false)}><i className="ti ti-x"/></button>
              </div>
            ):(
              <div className="ficha-acoes">
                <button className="btn btn-ghost" onClick={handleAgendar} disabled={agendando||!telAtual} title={!telAtual?"Lead sem telefone":""}>
                  {agendando?<span className="spinner"/>:<><i className="ti ti-calendar-plus"/> Lara tenta agendar</>}
                </button>
                <button className="btn btn-ghost" onClick={()=>setManualAberto(true)}>
                  <i className="ti ti-calendar-event"/> Marcar manualmente
                </button>
              </div>
            )}
          </div>
        )}
        {!readOnly&&getRole()!=="vendedor"&&lead.vendedor_id&&!agendado&&!manualAberto&&(
          <div style={{marginBottom:14}}>
            {retomadaAberto?(
              <div style={{display:"flex",gap:6,alignItems:"center"}}>
                <input type="datetime-local" className="form-input" style={{marginBottom:0,flex:1}} value={dataRetomada} onChange={e=>setDataRetomada(e.target.value)}/>
                <button className="btn btn-primary" style={{padding:"6px 12px"}} onClick={handleAgendarRetomada} disabled={!dataRetomada||salvandoRetomada}>{salvandoRetomada?<span className="spinner"/>:<i className="ti ti-check"/>}</button>
                <button className="btn btn-ghost" style={{padding:"6px 12px"}} onClick={()=>setRetomadaAberto(false)}><i className="ti ti-x"/></button>
              </div>
            ):(
              <button className="btn btn-ghost" style={{width:"100%"}} onClick={()=>setRetomadaAberto(true)} disabled={!telAtual} title={!telAtual?"Lead sem telefone":"Cliente vai pensar/falar com a família — marca um dia pra retomar contato, o sistema manda uma mensagem sozinho nesse dia"}>
                <i className="ti ti-clock-pause"/> Retomar contato depois
              </button>
            )}
          </div>
        )}
        <div className="form-group">
          {/* 2026-11-09 (Felipe): o seletor de coluna parecia caixa de texto e os vendedores nao achavam. Agora tem a cor
              da coluna, bolinha, seta e o titulo diz o que fazer. */}
          <label className="form-label ficha-coluna-tit"><i className="ti ti-columns"/>{readOnly?"Coluna do lead":"Coluna do lead: toque para mudar"}</label>
          {readOnly?(
            <div className="tone" style={{fontSize:14,fontWeight:600,color:colAtual?.cor||"var(--fg)"}}>{colAtual?.label}</div>
          ):(
            <div className="ficha-coluna" style={{"--cor":colAtual?.cor||"var(--brand)"}}>
              <span className="ficha-coluna-dot" aria-hidden="true"/>
              <select aria-label="Mudar a coluna do lead" value={colAtual?.key||est} onChange={e=>handleEstagio(e.target.value)}>
                {estagios.map(e=><option key={e.key} value={e.key}>{e.label}</option>)}
              </select>
              <i className="ti ti-chevron-down ficha-coluna-seta" aria-hidden="true"/>
            </div>
          )}
        </div>
        {role==="admin_master"&&
          <button className="btn btn-ghost" style={{width:"100%",marginBottom:8,color:"var(--danger, #e05252)"}} onClick={handleExcluir} disabled={excluindo}>
            {excluindo?<span className="spinner"/>:<><i className="ti ti-trash" style={{marginRight:6}}/>Excluir lead (teste/erro)</>}
          </button>
        }
        <button className="btn btn-ghost" data-fechar onClick={onClose} style={{width:"100%"}}>Fechar</button>
        </div>
      </div>
    </div>
  );
}

function NovoModal({onClose,onCriado,campanhaVipAtiva}){
  // Default "presencial": o botão "Novo lead" existe justamente pro vendedor cadastrar
  // quem chega na loja — o telefone pode não existir ainda, sem WhatsApp coletado.
  const[form,setForm]=useState({nome:"",telefone:"",veiculo_interesse:"",origem:"presencial",email:"",lista_vip:false});
  const[loading,setLoading]=useState(false);
  const[erro,setErro]=useState(null);
  const set=(k,v)=>setForm(f=>({...f,[k]:v}));
  async function submit(){
    if(!form.nome)return;
    if(form.lista_vip){
      if(!form.email||!String(form.email).includes("@")){setErro("Lista VIP precisa de um e-mail. Cada e-mail entra uma vez.");return;}
    }else if(!form.veiculo_interesse){
      return;
    }
    setLoading(true);setErro(null);
    try{
      await criarLeadCRM({
        ...form,
        estagio: form.lista_vip ? "lista_vip" : undefined,
        veiculo_interesse: form.lista_vip ? (form.veiculo_interesse || "Operação L.A. 35") : form.veiculo_interesse,
      });
      onCriado();onClose();
    }
    catch(e){
      const s=String(e?.message||"");
      setErro(s==="409"?"Não foi possível incluir na Lista VIP. Confira o e-mail ou se esta loja tem campanha ativa.":"Erro ao criar lead. Tente novamente.");
    }
    setLoading(false);
  }
  return(
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal modal-lg" onClick={e=>e.stopPropagation()}>
        <div className="modal-handle"/>
        <div className="modal-header">
          <h2 className="modal-title">Novo lead</h2>
          <button className="modal-x" aria-label="Fechar" title="Fechar (Esc)" onClick={onClose}><i className="ti ti-x"/></button>
        </div>
        {campanhaVipAtiva!==false && (
        <div className="form-group form-check">
          <input type="checkbox" id="lista_vip_novo" checked={!!form.lista_vip} onChange={e=>set("lista_vip",e.target.checked)}/>
          <label htmlFor="lista_vip_novo">Lista VIP — Operação L.A. 35 (sem vendedor; o grupo informa o evento)</label>
        </div>
        )}
        <div className="modal-campos">
        <div className="form-group"><label className="form-label">Nome *</label><input className="form-input" value={form.nome} onChange={e=>set("nome",e.target.value)} placeholder="Nome do cliente"/></div>
        <div className="form-group"><label className="form-label">Telefone (opcional)</label><input className="form-input" value={form.telefone} onChange={e=>set("telefone",e.target.value)} placeholder="(49) 9 9999-9999 — deixe em branco se não tiver ainda"/></div>
        <div className="form-group"><label className="form-label">{form.lista_vip?"Veículo (opcional)":"Veículo *"}</label><input className="form-input" value={form.veiculo_interesse} onChange={e=>set("veiculo_interesse",e.target.value)} placeholder={form.lista_vip?"Operação L.A. 35":"Ex: HB20 2022"}/></div>
        <div className="form-group"><label className="form-label">Origem</label>
          <select className="form-input" value={form.origem} onChange={e=>set("origem",e.target.value)}>
            <option value="presencial">Presencial (loja)</option>
            <option value="organico">Orgânico</option><option value="site">Site</option><option value="anuncio">Anúncio</option>
            <option value="reativacao">Campanha de reativação</option>
            <option value="particular">WhatsApp particular do vendedor</option>
          </select>
        </div>
        {/* Campos adicionais (2026-07-27, todos opcionais) — cadastro mais completo
        pro vendedor anotar na hora, sem travar a criação do lead se não tiver a
        informação ainda. */}
        <div className="form-group"><label className="form-label">Data de nascimento</label><input type="date" className="form-input" value={form.data_nascimento||""} onChange={e=>set("data_nascimento",e.target.value)}/></div>
        <div className="form-group"><label className="form-label">Cidade</label><input className="form-input" value={form.cidade||""} onChange={e=>set("cidade",e.target.value)} placeholder="Ex: Curitibanos"/></div>
        <div className="form-group"><label className="form-label">{form.lista_vip?"E-mail *":"E-mail"}</label><input type="email" className="form-input" value={form.email||""} onChange={e=>set("email",e.target.value)} placeholder="cliente@email.com"/></div>
        <div className="form-group"><label className="form-label">Profissão</label><input className="form-input" value={form.profissao||""} onChange={e=>set("profissao",e.target.value)} placeholder="Ex: Motorista"/></div>
        </div>
        <div className="form-group"><label className="form-label">Observações</label><textarea className="form-input" style={{minHeight:60}} value={form.observacoes||""} onChange={e=>set("observacoes",e.target.value)} placeholder="Qualquer detalhe relevante sobre o cliente"/></div>
        {/* Validação humana (2026-07-16): cliente antigo da campanha de reativação que
        respondeu confirmando o número — o vendedor conferiu que é ele de verdade antes
        de marcar aqui. Vira "cliente validado" (tela Clientes) na hora, sem precisar
        esperar uma venda nova. */}
        <div className="form-group form-check">
          <input type="checkbox" id="validar_campanha" checked={form.validar_campanha||false} onChange={e=>set("validar_campanha",e.target.checked)}/>
          <label htmlFor="validar_campanha">Confirmei que é um cliente antigo real (marcar como cliente validado)</label>
        </div>
        {erro&&<div style={{color:"var(--danger)",fontSize:13,marginBottom:10}}>{erro}</div>}
        <div className="modal-actions">
          <button className="btn btn-ghost" data-fechar onClick={onClose}>Cancelar</button>
          <button className="btn btn-primary" onClick={submit} disabled={loading}>{loading?<span className="spinner"/>:"Adicionar"}</button>
        </div>
      </div>
    </div>
  );
}

export default function CRM(){
  const role=getRole();
  const readOnly=role==="gerente";
  // Vendedor vê "Para atender" fundido; admin_master/gerente continuam com o funil completo.
  const estagiosBase=role==="vendedor"?ESTAGIOS_VENDEDOR:ESTAGIOS_ADMIN;
  const[colOrder,setColOrder]=useState(()=>carregarOrdemColunas(role));
  // Reordenar coluna é preferência visual, não mutação de dado — liberado pra todo
  // mundo (inclusive manager/readOnly), diferente do drag de card entre estágios.
  const estagios=useMemo(()=>ordenarColunas(estagiosBase,colOrder),[estagiosBase,colOrder]);
  const[colArrastando,setColArrastando]=useState(null);
  function onColHeaderDragStart(e,key){
    e.dataTransfer.setData("application/x-kanban-col",key);
    e.dataTransfer.effectAllowed="move";
    setColArrastando(key);
  }
  function onColHeaderDragOver(e){
    if(e.dataTransfer.types.includes("application/x-kanban-col")){e.preventDefault();e.stopPropagation();}
  }
  function onColHeaderDrop(e,targetKey){
    if(!e.dataTransfer.types.includes("application/x-kanban-col"))return;
    e.preventDefault();e.stopPropagation();
    const srcKey=e.dataTransfer.getData("application/x-kanban-col");
    setColArrastando(null);
    if(!srcKey||srcKey===targetKey)return;
    const keys=estagios.map(e=>e.key);
    const from=keys.indexOf(srcKey),to=keys.indexOf(targetKey);
    if(from<0||to<0)return;
    keys.splice(from,1);keys.splice(to,0,srcKey);
    setColOrder(keys);
    salvarOrdemColunas(role,keys);
  }
  function onColHeaderDragEnd(){setColArrastando(null);}
  // "Grab to scroll": clicar e arrastar numa área vazia do board (não num card) rola
  // o board horizontalmente, tipo Miro/Trello mobile. Usa refs (não state) pro
  // mousemove não re-renderizar a cada pixel — só troca a classe CSS via DOM direto.
  const arrastandoBoard=useRef({ativo:false,startX:0,startScroll:0});
  function onBoardMouseDown(e){
    // Não inicia se o clique começou num card, no cabeçalho da coluna (que tem o
    // próprio drag de reordenar) ou não foi botão esquerdo do mouse.
    if(e.button!==0)return;
    if(e.target.closest(".kanban-card")||e.target.closest(".kanban-col-header"))return;
    // Clique na barra de rolagem (fica fora do clientWidth/clientHeight do elemento): deixa o
    // navegador rolar sozinho. Antes o arrastar do quadro brigava com a barra e ela tremia (Felipe 10/11).
    const el=e.target;
    if((el.clientWidth&&e.offsetX>=el.clientWidth)||(el.clientHeight&&e.offsetY>=el.clientHeight))return;
    const board=boardRef.current;
    if(!board)return;
    arrastandoBoard.current={ativo:true,startX:e.pageX,startScroll:board.scrollLeft};
    board.classList.add("grabbing");
  }
  function onBoardMouseMove(e){
    if(!arrastandoBoard.current.ativo)return;
    const board=boardRef.current;
    if(!board)return;
    board.scrollLeft=arrastandoBoard.current.startScroll-(e.pageX-arrastandoBoard.current.startX);
  }
  function onBoardMouseUpOrLeave(){
    arrastandoBoard.current.ativo=false;
    boardRef.current?.classList.remove("grabbing");
  }
  // Volta pra tela mostrando na hora o último Kanban (memoria.js) e atualiza por baixo.
  const[kanban,setKanban]=useState(()=>lembrado("kanban:")||{});
  const campanhaVipAtiva=kanban.__campanha_vip_ativa!==false;
  const estagiosKanban=campanhaVipAtiva?estagios:estagios.filter(e=>e.key!=="lista_vip");
  const[loading,setLoading]=useState(()=>!lembrado("kanban:"));
  const[busca,setBusca]=useState("");
  const[leadSel,setLeadSel]=useState(null);
  // 2026-10-28 (Felipe): tocar no aviso do app abre o lead (/crm?lead=ID) assim que o Kanban carrega.
  const[urlParams,setUrlParams]=useSearchParams();
  const leadDoAviso=urlParams.get("lead");
  useEffect(()=>{
    if(!leadDoAviso)return;
    const l=Object.values(kanban||{}).flat().find(x=>String(x?.id)===leadDoAviso);
    if(l){setLeadSel(l);setUrlParams({},{replace:true});}
  },[leadDoAviso,kanban]);
  const[novoModal,setNovoModal]=useState(false);
  const[isMobile,setIsMobile]=useState(window.innerWidth<768);
  const[erro,setErro]=useState(null);
  const[colunaSobre,setColunaSobre]=useState(null);
  const boardRef=useRef(null);

  // Filtro de loja (2026-07-27) — só admin_master (Felipe/Diana) vê as duas lojas por
  // padrão, então só eles precisam de um jeito de restringir a uma só. Vendedor/gerente
  // já são filtrados server-side pela própria loja (crm.js), sem precisar de UI nenhuma.
  const[lojas,setLojas]=useState([]);
  const[lojaFiltro,setLojaFiltro]=useState("");
  useEffect(()=>{if(role==="admin_master")getLojas().then(setLojas).catch(()=>{});},[role]);

  useEffect(()=>{const fn=()=>setIsMobile(window.innerWidth<768);window.addEventListener("resize",fn);return()=>window.removeEventListener("resize",fn);},[]);
  // Sempre abre no início do board (coluna "Novo lead") — sem isso o scroll horizontal
  // podia ficar parado numa posição do carregamento anterior e dar a impressão de que
  // colunas diferentes aparecem pra cada pessoa, quando é só a posição do scroll.
  useEffect(()=>{if(boardRef.current)boardRef.current.scrollLeft=0;},[loading,busca]);
  const load=useCallback((silent)=>{
    const k0=lembrado(`kanban:${lojaFiltro||""}`);
    if(k0){setKanban(k0);setLoading(false);}
    else if(!silent) setLoading(true);
    setErro(null);
    getCRMKanban(lojaFiltro||undefined).then(k=>{setKanban(k);setLoading(false);})
      .catch(()=>{setErro("Erro ao carregar dados. Tente novamente.");setLoading(false);});
  },[lojaFiltro]);
  useEffect(()=>{load();},[load]);
  // Estoque (compartilhado) só pra mostrar o preço no card; falha em silêncio: o card sai sem preço.
  const[estoqueCards,setEstoqueCards]=useState(()=>lembrado("veiculos")||[]);
  useEffect(()=>{veiculosApi.getVeiculos().then(v=>setEstoqueCards(Array.isArray(v)?v:[])).catch(()=>{});},[]);
  const indiceEstoque=useMemo(()=>indexarEstoque(estoqueCards),[estoqueCards]);

  // silent=true nos refreshes pós-ação: evita desmontar a página (e fechar o modal
  // aberto) toda vez que mover um card — antes voltava pro spinner de tela cheia
  // a cada clique. O follow-up automático (estágio-motivo) roda no backend, então
  // um PATCH de estágio já basta pra tudo — arrastar ou usar o dropdown têm o
  // mesmo efeito.
  // 2026-10-07 (Felipe): ao mover pra "Vai pensar" o vendedor escolhe quando a IA lembra o cliente
  // (amanhã, 3 dias ou 1 semana). O card só é movido depois da escolha; fechar o aviso cancela.
  const[lembreteVaiPensar,setLembreteVaiPensar]=useState(null);
  const[vendaCarro,setVendaCarro]=useState(null);
  // 2026-12-01 (Felipe): vendedor diz o motivo antes de mandar pro Baú; fechar o aviso cancela.
  const[motivoBau,setMotivoBau]=useState(null);
  async function handleMover(id,est,motivo,veiculo_vendido_id,lembrete_dias){
    if(est==="vai_pensar"&&!lembrete_dias){setLembreteVaiPensar({id,motivo});return;}
    if(est==="bau"&&!motivo&&getRole()==="vendedor"){
      const lead=Object.values(kanban||{}).flat().find(l=>String(l.id)===String(id));
      if(lead?.estagio!=="bau")setMotivoBau({id,nome:lead?.nome});
      return;
    }
    if(est==="fechado_ganho"&&!motivo){
      const lead=Object.values(kanban||{}).flat().find(l=>String(l.id)===String(id));
      if(lead?.estagio==="fechado_ganho")return;
      if(lead){setVendaCarro(lead);return;}
    }
    try{await moverLead(id,est,motivo,veiculo_vendido_id,undefined,lembrete_dias);}catch{}
    load(true);
  }

  const todos=estagios.flatMap(e=>leadsDaColuna(e,kanban));
  const filtrados=todos.filter(l=>leadBate(l,busca));

  // 2026-07-16: auto-scroll horizontal ao arrastar um card até perto da borda do board —
  // antes precisava soltar o card, rolar manualmente e pegar de novo pra alcançar uma
  // coluna fora da tela (ex: arrastar "Novo lead" até "Baú"/"Fechado" pulando o funil).
  // Duas tentativas anteriores não funcionaram: (1) requestAnimationFrame fica suspenso
  // durante um arraste HTML5 nativo na maioria dos navegadores — trocado pra setInterval,
  // timer de verdade, não preso ao ciclo de paint; (2) scroll-snap-type:x mandatory no
  // .kanban-board brigava com os incrementos de scrollLeft, o navegador puxava de volta
  // pro encaixe mais próximo — resolvido desativando o snap (classe .grabbing) durante o
  // auto-scroll, mesmo truque que a função de arrastar-pra-rolar com o mouse já usava.
  // 3ª correção: o onDragOver preso ao JSX do board dependia do bubbling passar
  // corretamente pelos cards/colunas filhos durante um drag nativo — troca por um
  // listener nativo em `document` (fora do React), o padrão mais robusto pra isso,
  // ligado só enquanto um card está sendo arrastado (dragstart→dragend).
  const autoScrollRef=useRef({dir:0,timer:null,docListener:null});
  function pararAutoScroll(){
    autoScrollRef.current.dir=0;
    if(autoScrollRef.current.timer){clearInterval(autoScrollRef.current.timer);autoScrollRef.current.timer=null;}
    boardRef.current?.classList.remove("grabbing");
    if(autoScrollRef.current.docListener){
      document.removeEventListener("dragover",autoScrollRef.current.docListener);
      autoScrollRef.current.docListener=null;
    }
  }
  function iniciarAutoScrollListener(){
    const handler=(e)=>{
      const board=boardRef.current;
      if(!board)return;
      const rect=board.getBoundingClientRect();
      const zona=80;
      let dir=0;
      if(e.clientX<rect.left+zona)dir=-1;
      else if(e.clientX>rect.right-zona)dir=1;
      autoScrollRef.current.dir=dir;
      if(dir!==0&&!autoScrollRef.current.timer){
        board.classList.add("grabbing");
        autoScrollRef.current.timer=setInterval(()=>{
          const b=boardRef.current;
          if(!b||autoScrollRef.current.dir===0)return;
          b.scrollLeft+=autoScrollRef.current.dir*18;
        },16);
      }else if(dir===0&&autoScrollRef.current.timer){
        clearInterval(autoScrollRef.current.timer);
        autoScrollRef.current.timer=null;
        board.classList.remove("grabbing");
      }
    };
    document.addEventListener("dragover",handler);
    autoScrollRef.current.docListener=handler;
  }

  function onCardDragStart(e,lead){
    e.dataTransfer.setData("text/plain",String(lead.id));
    e.dataTransfer.effectAllowed="move";
    iniciarAutoScrollListener();
  }
  function onColDragOver(e,estKey){
    e.preventDefault();
    if(colunaSobre!==estKey)setColunaSobre(estKey);
  }
  function onColDrop(e,estKey){
    e.preventDefault();
    setColunaSobre(null);
    pararAutoScroll();
    const leadId=e.dataTransfer.getData("text/plain");
    if(!leadId)return;
    // Coluna virtual ("Para atender", vendedor) não é um estagio real — arrastar de
    // volta pra ela manda pro último estagio do grupo (negociando).
    const alvo=estagios.find(e=>e.key===estKey);
    const realKey=alvo?.estagiosDb ? alvo.estagiosDb[alvo.estagiosDb.length-1] : estKey;
    handleMover(leadId,realKey);
  }

  if(erro)return <div className="empty-state"><i className="ti ti-alert-triangle"/><p>{erro}</p></div>;
  // 2026-12-09 (Felipe): card num lugar só, usado no quadro e na grade da busca.
  function cardDoLead(lead,preco,arrastavel){
    return(
    <div
      key={lead.id}
      className="kanban-card kc"
      draggable={!readOnly&&arrastavel}
      onDragStart={readOnly?undefined:e=>onCardDragStart(e,lead)}
      onDragEnd={readOnly?undefined:pararAutoScroll}
      onClick={()=>setLeadSel(lead)}
      style={{cursor:readOnly||!arrastavel?"pointer":"grab"}}
    >
      <div className="kc-av">
        <FotoLead lead={lead}/>
      </div>
      <div className="kc-main">
        <div className="kc-top"><span>{lead.nome}</span><span className="kc-top-r"><RedeIcone lead={lead}/><time>{diaMesCurto(lead.criado_em)}</time></span></div>
        <div className="kc-car">{lead.veiculo_interesse||"Sem carro definido"}</div>
      </div>
      {/* 2026-11-10 (Felipe): card padronizado. Cada informacao tem linha e lugar fixos; sem o dado, o espaco fica em branco. */}
      <div className="kc-meta">
        <span className="kc-slot kc-s-preco">{preco&&<span className="kc-price" title={preco.desde?"Há mais de um veículo desse modelo no estoque: este é o menor preço":undefined}>{preco.desde?"desde ":""}{fmtR0(preco.valor)}</span>}</span>
        <span className="kc-slot kc-s-q"><Qualif n={lead.nota_qualificacao} c={lead.classificacao_qualificacao}/></span>
      </div>
      <div className="kc-meta">
        <span className="kc-slot kc-s-temp">{lead.temperatura==="quente"?<span className="kc-tag hot">Quente</span>:lead.temperatura==="morno"?<span className="kc-tag">Morno</span>:null}</span>
        <span className="kc-slot kc-s-troca">{lead.troca&&<span className="kc-tag">Troca</span>}</span>
        {/* 2026-11-12 (Felipe): lead antigo que voltou a falar nos últimos 30 dias (depois de 7 dias calado), separado de lead novo. */}
        <span className="kc-slot kc-s-volta">{lead.voltou_em&&<span className="kc-tag volta" title={`Lead antigo que voltou a falar em ${diaMesCurto(lead.voltou_em)}, ${lead.voltou_via_followup?"depois de um follow-up da IA":"sem follow-up da IA antes"}`}>Voltou</span>}</span>
        <span className="kc-slot kc-s-vip">{lead.codigo_vip!=null&&<span className="kc-tag vip">VIP #{lead.codigo_vip}</span>}</span>
      </div>
      <div className="kc-linha" style={{color:"var(--info)"}}
        title={lead.sugestao_estagio&&lead.sugestao_estagio!==lead.estagio?`IA sugeriu mover pra "${SUGESTAO_LABEL[lead.sugestao_estagio]||lead.sugestao_estagio}" — move sozinha em 24 horas úteis se ninguém mexer nesse card antes disso`:undefined}>
        {lead.sugestao_estagio&&lead.sugestao_estagio!==lead.estagio&&<><i className="ti ti-bulb"/><span className="kc-txt">Sugestão: {SUGESTAO_LABEL[lead.sugestao_estagio]||lead.sugestao_estagio} (há {tempoDesde(lead.sugestao_estagio_em)})</span></>}
      </div>
      <div className="kc-linha" style={{color:lead.followup_tipo&&followupAtrasado(lead)?"var(--danger)":"var(--warning)"}}>
        {lead.followup_tipo&&<>
          <i className="ti ti-bell"/><span className="kc-txt">{FOLLOWUP_LABEL[lead.followup_tipo]}</span>
          {followupSemContato(lead)&&<i className="ti ti-phone-off" style={{color:"var(--danger)"}} title="Sem telefone — follow-up manual"/>}
          <span className="kc-dir"><StatusFollowup lead={lead}/></span>
        </>}
      </div>
      <InfoFollowup lead={lead}/>
      <div className="kc-foot">
        <span className="kc-slot kc-s-resp"><Resp r={lead.responsavel_atual}/></span>
        <span className="kc-slot kc-s-vend"><VendChip nome={lead.vendedor_nome} ini={lead.vendedor_iniciais}/></span>
        <span className="kc-slot kc-s-tempo kc-tempo" title="Tempo desde a última mudança no lead"><i className="ti ti-clock"/> {tempoDesde(lead.atualizado_em)}</span>
        <span className="kc-slot kc-s-ag">{lead.agendamento_ia_status&&(lead.agendamento_ia_status==="solicitado"||lead.agendamento_ia_status==="em_andamento")&&
          <i className="ti ti-calendar-time" style={{fontSize:13,color:"var(--info)"}} title="Lara tentando agendar"/>}</span>
        <span className="kc-dir">
          <LeadPhoneChatwoot lead={lead} compact onClick={e=>e.stopPropagation()}/>
        </span>
      </div>
    </div>
    );
  }

  if(loading)return <div className="empty-state"><i className="ti ti-loader" style={{animation:"spin 1s linear infinite"}}/><p>Carregando...</p></div>;

  return(
    <div>
      {/* 2026-10-07 (Felipe: menos espaço em branco): busca, loja e contador subiram pra
          linha do título; o quadro ganha a altura que essas duas linhas ocupavam. */}
      <div className="page-header">
        <h1 className="page-title"><i className="ti ti-target"/> CRM Pipeline</h1>
        <div className="crm-filtros">
          <input className="form-input" style={{maxWidth:220,marginBottom:0,fontSize:13,padding:"7px 12px"}} placeholder="Buscar..." value={busca} onChange={e=>setBusca(e.target.value)}/>
          {role==="admin_master"&&lojas.length>1&&
            <select className="form-input" style={{maxWidth:200,marginBottom:0,fontSize:13,padding:"7px 12px"}} value={lojaFiltro} onChange={e=>setLojaFiltro(e.target.value)}>
              <option value="">Todas as lojas</option>
              {lojas.map(l=><option key={l.id} value={l.id}>{l.nome}</option>)}
            </select>
          }
          <span className="crm-contador" title={!readOnly&&!isMobile?"Arraste o card pra mudar o estágio":undefined}>{todos.length} leads · {filtrados.length} exibidos</span>
        </div>
        {!readOnly&&<button className="btn btn-primary" onClick={()=>setNovoModal(true)}><i className="ti ti-plus" style={{fontSize:16}}/> Novo lead</button>}
      </div>

      {/* 2026-07-27: board único (colunas lado a lado + scroll horizontal) em qualquer
      viewport, mesmo padrão do Follow-ups (FollowUps.jsx .fu-kanban-board) — antes o
      mobile trocava pra uma lista vertical (.crm-list, removida daqui) que abandonava
      o board Kanban inteiro. .kanban-board já tinha overflow-x + touch-scroll nativo,
      só faltava não trocar de componente no mobile. Drag nativo HTML5 (arrastar card/
      coluna) segue exatamente igual ao desktop — mesma ressalva de suporte a touch que
      já existia antes dessa mudança, não é regressão nova. */}
      {/* 2026-12-09 (Felipe): com busca, todos os cards achados aparecem juntos logo no começo
          (grade, sem rolar pro lado), cada um com o nome da coluna em cima. Apagou a busca,
          volta o quadro normal. */}
      {busca.trim()?(
        <div className="crm-busca-grid">
          {filtrados.length===0&&<div className="empty-state"><p>Nenhum lead encontrado</p></div>}
          {estagiosKanban.flatMap(est=>leadsDaColuna(est,kanban).filter(l=>leadBate(l,busca)).map(l=>({l,est,nota:notaDaBusca(l,busca)})))
            .sort((a,b)=>a.nota-b.nota).map(({l,est})=>(
            <div key={l.id} className="crm-busca-item" style={{"--cor":est.cor}}>
              <div className="crm-busca-col"><span className="crm-busca-dot"/>{est.label}</div>
              {cardDoLead(l,precoDoLead(l,indiceEstoque),false)}
            </div>
          ))}
        </div>
      ):(
        <div
          className="kanban-board" ref={boardRef}
          onMouseDown={onBoardMouseDown} onMouseMove={onBoardMouseMove}
          onMouseUp={onBoardMouseUpOrLeave} onMouseLeave={onBoardMouseUpOrLeave}
        >
          {/* 2026-11-23 (Felipe): com busca, só aparecem as colunas que têm resultado,
          pra o cartão achado ficar na frente e não escondido lá na direita. */}
          {estagiosKanban.filter(est=>!busca.trim()||leadsDaColuna(est,kanban).some(l=>leadBate(l,busca))).map(est=>{
            const leads=leadsDaColuna(est,kanban).filter(l=>leadBate(l,busca));
            const precos=leads.map(l=>precoDoLead(l,indiceEstoque));
            const soma=precos.reduce((t,p)=>t+(p?p.valor:0),0);
            return(
              <div key={est.key} className="kanban-col" style={{"--cor":est.cor}}>
                <div
                  className="kanban-col-header"
                  style={{"--cor":est.cor,opacity:colArrastando===est.key?.4:1}}
                  draggable
                  onDragStart={e=>onColHeaderDragStart(e,est.key)}
                  onDragOver={onColHeaderDragOver}
                  onDrop={e=>onColHeaderDrop(e,est.key)}
                  onDragEnd={onColHeaderDragEnd}
                  title="Arraste pra reordenar as colunas"
                >
                  <span style={{display:"flex",alignItems:"center",gap:5,minWidth:0}}>
                    <i className="ti ti-grip-vertical" style={{fontSize:13,color:"var(--muted)",flexShrink:0}}/>
                    <span className="kanban-col-title">{est.label}</span>
                  </span>
                  <span className="kanban-col-count" title={soma>0?"Soma do valor dos carros de interesse com preço conhecido (preenchido no lead ou casado com o estoque)":undefined}>{leads.length}{soma>0?` · ${fmtRCurto(soma)}`:""}</span>
                </div>
                <div
                  className="kanban-cards"
                  style={{
                    ...(colunaSobre===est.key?{outline:`2px dashed ${est.cor}`,outlineOffset:-2}:{}),
                  }}
                  onDragOver={readOnly?undefined:e=>onColDragOver(e,est.key)}
                  onDragLeave={readOnly?undefined:()=>setColunaSobre(null)}
                  onDrop={readOnly?undefined:e=>onColDrop(e,est.key)}
                >
                  {leads.length===0&&<div style={{textAlign:"center",color:"var(--muted)",fontSize:12,padding:"12px 0"}}>—</div>}
                  {leads.map((lead,li)=>cardDoLead(lead,precos[li],true))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {leadSel&&<LeadModal lead={leadSel} onClose={()=>setLeadSel(null)} onMover={(id,est,motivo,veiculoVendidoId)=>{handleMover(id,est,motivo,veiculoVendidoId);setLeadSel(null);}} onAtualizado={()=>load(true)} readOnly={readOnly} estagios={estagiosKanban} role={role}/>}
      {lembreteVaiPensar&&(
        <div className="modal-overlay" onClick={()=>setLembreteVaiPensar(null)}>
          <div className="modal" onClick={e=>e.stopPropagation()} style={{maxWidth:420}}>
            <div className="modal-handle"/>
            <div className="modal-header">
              <h2 className="modal-title">Vai pensar</h2>
              <button onClick={()=>setLembreteVaiPensar(null)} aria-label="Fechar" style={{background:"none",border:"none",color:"var(--muted)",fontSize:22,cursor:"pointer"}}><i className="ti ti-x"/></button>
            </div>
            <p style={{color:"var(--muted)",margin:"0 0 14px"}}>Quando a IA deve lembrar o cliente?</p>
            <div style={{display:"flex",flexDirection:"column",gap:8}}>
              {[[1,"Amanhã"],[3,"Em 3 dias"],[7,"Em 1 semana"]].map(([dias,rotulo])=>(
                <button key={dias} className="btn btn-ghost" style={{minHeight:44,justifyContent:"center"}}
                  onClick={()=>{const p=lembreteVaiPensar;setLembreteVaiPensar(null);handleMover(p.id,"vai_pensar",p.motivo,null,dias);}}>{rotulo}</button>
              ))}
            </div>
          </div>
        </div>
      )}
      {motivoBau&&<MotivoBau nome={motivoBau.nome} onClose={()=>setMotivoBau(null)}
        onEscolher={async motivo=>{const id=motivoBau.id;await handleMover(id,"bau",motivo);setMotivoBau(null);}}/>}
      {vendaCarro&&<QualCarroComprou lead={vendaCarro} estoque={estoqueCards} onClose={()=>setVendaCarro(null)}
        onFeito={async motivo=>{const id=vendaCarro.id;setVendaCarro(null);
          if(motivo){try{await moverLead(id,"fechado_ganho",motivo);}catch{}}
          load(true);veiculosApi.getVeiculos().then(v=>setEstoqueCards(Array.isArray(v)?v:[])).catch(()=>{});}}/>}
      {!readOnly&&novoModal&&<NovoModal campanhaVipAtiva={campanhaVipAtiva} onClose={()=>setNovoModal(false)} onCriado={()=>{load();setNovoModal(false);}}/>}
    </div>
  );
}
