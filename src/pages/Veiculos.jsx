import { useEffect, useState } from "react";
import { api } from "../lib/api.js";
import { lembrado } from "../memoria.js";

// Foto do próprio servidor sai reduzida (?w=, redimensionador do backend, guardada 1 ano
// no aparelho) em vez do original de ~400 KB. Foto de fora fica como está.
const mini = (url, w) => (url && url.includes("/uploads/") && !url.includes("?")) ? `${url}?w=${w}` : url;
import { getUser } from "../auth.js";
import { alertDialog } from "../components/Dialog.jsx";

// Editor inline de preço (2026-07-17) + exibição condicional de histórico: reaproveita
// PUT /api/veiculos/:id (mesma rota do modal, enviando o veículo inteiro com só o
// preço trocado) — toda a lógica de "quando guardar preco_anterior" mora no backend,
// aqui só decide COMO mostrar o resultado. Clique no preço (tabela ou card mobile)
// vira input; Enter ou blur salva, Esc cancela.
function PrecoInline({ v, brl, onSalvo }) {
  const [editando, setEditando] = useState(false);
  const [valor, setValor] = useState(String(v.preco));
  const [salvando, setSalvando] = useState(false);

  async function salvar() {
    const novo = Number(valor);
    if (!novo || novo <= 0) { setEditando(false); setValor(String(v.preco)); return; }
    if (novo === Number(v.preco)) { setEditando(false); return; }
    setSalvando(true);
    try {
      await api.editarVeiculo(v.id, { ...v, preco: novo });
      await onSalvo();
      setEditando(false);
    } catch (e) { await alertDialog("Erro ao salvar preço: " + e.message); }
    finally { setSalvando(false); }
  }

  if (editando) {
    return (
      <input
        autoFocus
        className="form-input"
        type="number"
        value={valor}
        disabled={salvando}
        style={{ padding: "4px 8px", fontSize: 14, width: 130 }}
        onChange={e => setValor(e.target.value)}
        onBlur={salvar}
        onKeyDown={e => {
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "Escape") { setValor(String(v.preco)); setEditando(false); }
        }}
        onClick={e => e.stopPropagation()}
      />
    );
  }

  const baixou = v.preco_anterior != null && Number(v.preco_anterior) > Number(v.preco);
  return (
    <span
      title="Clique pra editar o preço"
      style={{ cursor: "pointer", display: "inline-flex", alignItems: "baseline", gap: 6, flexWrap: "wrap" }}
      onClick={() => setEditando(true)}
    >
      {baixou && <span style={{ fontSize: 12, color: "var(--muted)", textDecoration: "line-through" }}>{brl(v.preco_anterior)}</span>}
      <span>{brl(v.preco)}</span>
      <i className="ti ti-pencil" style={{ fontSize: 11, color: "var(--muted)" }} />
    </span>
  );
}

const CAMBIOS = ["Automático", "Manual", "CVT"];
const COMBUSTIVEIS = ["Flex", "Gasolina", "Diesel", "Elétrico", "Híbrido"];
const BADGES = ["", "Destaque", "Seminovo", "Oportunidade", "Novo"];
const TIPOS = ["Hatch", "Sedan", "SUV", "Picape", "Perua"];

const CAMPOS_LEITURA = {
  marca: "Marca", modelo: "Modelo", versao: "Versão", tipo: "Categoria", cor: "Cor",
  portas: "Portas", cambio: "Câmbio", combustivel: "Combustível", motorizacao: "Motorização", km: "Km",
};
const VALORIZA = [
  { id: "chave", item: "Chave reserva", dica: "As duas chaves juntas" },
  { id: "manual", item: "Manual do proprietário", dica: "Capa do manual" },
  { id: "estepe", item: "Estepe e macaco", dica: "Dentro do porta-malas" },
];

function pistaLeitura(leituras, campo) {
  const l = leituras?.[campo];
  if (!l) return null;
  if (l.leitura === "lido") return "lido na foto";
  if (l.leitura === "provavel") return "confere";
  return "não deu para ler";
}

const empty = {
  marca:"", modelo:"", versao:"", tipo:"", ano:new Date().getFullYear(), preco:"",
  km:"", cambio:"Automático", combustivel:"Flex", motorizacao:"", cor:"",
  portas:4, fotos:[], opcionais:[], badge:"", detalhe:"", ativo:true, valor_fipe:"",
};

// Dia/mês no fuso da loja (data em que o carro saiu do estoque).
const fmtDia = d => d ? new Date(d).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" }) : "";

// 2026-10-28 (Felipe): escolha do lead que comprou, a mesma na venda e no "Vincular
// cliente". Abre com até 3 leads prováveis prontos pra um toque (o servidor ordena por
// telefone do comprador, modelo, card já em Venda feita e leads do vendedor); a busca
// por nome ou telefone fica embaixo pra quando não for nenhum deles.
function EscolherLead({ loja, modelo, saidaId, lead, onLead }) {
  const [busca, setBusca] = useState("");
  const [op, setOp] = useState({ leads: [], sugeridos: [] });
  useEffect(() => {
    let vivo = true;
    const t = setTimeout(() => {
      api.getVendaOpcoes(loja, busca, { modelo, saida: saidaId })
        .then(d => { if (vivo && d) setOp({ leads: d.leads || [], sugeridos: d.sugeridos || [] }); }).catch(() => {});
    }, busca ? 300 : 0);
    return () => { vivo = false; clearTimeout(t); };
  }, [loja, busca, modelo, saidaId]);

  if (lead) return (
    <div style={{display:"flex",alignItems:"center",gap:8,padding:"10px 12px",border:"1px solid var(--brand-line)",background:"var(--brand-soft)",borderRadius:10}}>
      <div style={{flex:1,minWidth:0,fontSize:14,color:"var(--fg)"}}>
        <strong>{lead.nome}</strong>
        <span style={{color:"var(--muted)"}}> · final {lead.telefone_final}</span>
      </div>
      <button type="button" className="btn btn-ghost btn-icon" title="Trocar" onClick={()=>onLead(null)}><i className="ti ti-x"/></button>
    </div>
  );
  const buscando = busca.trim().length >= 2;
  const itens = buscando ? op.leads : op.sugeridos;
  return (
    <>
      {!buscando && itens.length > 0 && <div style={{fontSize:12,color:"var(--muted)",marginBottom:6}}>Prováveis</div>}
      {(buscando || itens.length > 0) && (
        <div style={{marginBottom:8,maxHeight:190,overflowY:"auto",border:"1px solid var(--border)",borderRadius:10}}>
          {itens.length === 0 && <div style={{padding:"10px 12px",fontSize:13,color:"var(--muted)"}}>Nenhum lead encontrado nesta loja.</div>}
          {itens.map(l => (
            <button type="button" key={l.id} onClick={()=>onLead(l)}
              style={{display:"block",width:"100%",textAlign:"left",padding:"10px 12px",minHeight:44,background:"none",border:"none",borderBottom:"1px solid var(--border)",cursor:"pointer",color:"var(--fg)",fontSize:14}}>
              <strong>{l.nome}</strong> <span style={{color:"var(--muted)"}}>· final {l.telefone_final}</span>
              <div style={{fontSize:12,color:"var(--muted)"}}>{[l.veiculo_interesse, l.vendedor].filter(Boolean).join(" · ")}</div>
            </button>
          ))}
        </div>
      )}
      <input className="form-input" placeholder={itens.length && !buscando ? "Não é nenhum? Buscar por nome ou telefone" : "Buscar por nome ou telefone"}
        value={busca} onChange={e=>setBusca(e.target.value)}/>
    </>
  );
}

export default function Veiculos() {
  const [veiculos, setVeiculos] = useState(() => lembrado("veiculos") || []);
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState(empty);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [fotosPequenas, setFotosPequenas] = useState(0);
  const [arrastando, setArrastando] = useState(null);
  const [soltando, setSoltando] = useState(null);
  const [leituras, setLeituras] = useState({});
  const [releituras, setReleituras] = useState([]);
  const [sugeridos, setSugeridos] = useState([]);
  const [lendo, setLendo] = useState(false);
  const [vendidos, setVendidos] = useState(null);
  const [tagInput, setTagInput] = useState("");
  const [erro, setErro] = useState("");
  const [confirmarDel, setConfirmarDel] = useState(null);
  // Saída do veículo (2026-10-07, Felipe): ao excluir, o painel pergunta se foi venda,
  // ou erro de cadastro; se foi venda, por quanto e qual lead comprou. Vai junto no DELETE e fica
  // guardado em veiculos_saidas, que não é apagada na purga dos 7 dias.
  // 2026-10-18 (Felipe): a venda fica sempre com quem removeu e confirmou (o servidor
  // grava req.admin.id); por isso não há mais escolha de vendedor, só a confirmação.
  // 2026-10-28 (Felipe): "não está no CRM" pede o telefone do comprador.
  const SAIDA_VAZIA = { motivo:"", valor:"", loja:"1", lead:null, semLead:false, telefone:"", nome:"", confirmo:false };
  const [saida, setSaida] = useState(SAIDA_VAZIA);
  const souMaster = getUser()?.role === "admin_master";

  function abrirExcluir(v) {
    const eu = getUser();
    setSaida({
      ...SAIDA_VAZIA,
      valor: String(Math.round(Number(v.preco) || 0) || ""),
      loja: String(eu?.loja_id || v.loja_id || 1),
    });
    setConfirmarDel(v);
  }

  const vendaCompleta = saida.motivo === "erro" ||
    (saida.motivo === "vendido" && Number(saida.valor) > 0 && saida.confirmo && (saida.lead || (saida.semLead && saida.telefone.length >= 10)));

  // 2026-10-28 (Felipe): vendas novas sem cliente apontado. O servidor só devolve as que
  // quem está logado pode vincular (vendedor as dele, gerente a loja, dono todas); a
  // lista fica no topo mesmo depois que a linha do carro some da lixeira.
  const [semCliente, setSemCliente] = useState([]);
  const [vincular, setVincular] = useState(null);
  const [semClienteAberto, setSemClienteAberto] = useState(false);
  const [vincularLead, setVincularLead] = useState(null);
  const [vinculando, setVinculando] = useState(false);
  function abrirVincular(venda) { setVincularLead(null); setVincular(venda); }
  async function confirmarVincular() {
    if (!vincular || !vincularLead) return;
    setVinculando(true);
    try { await api.vincularCliente(vincular.id, vincularLead.id); setVincular(null); await load(); }
    catch (e) { await alertDialog("Erro ao vincular: " + e.message); }
    finally { setVinculando(false); }
  }

  async function load() {
    const data = await api.getVeiculos().catch(() => []);
    setVeiculos(data);
    api.getContagensVeiculos().then(c => setVendidos(Number(c?.vendidos))).catch(() => setVendidos(null));
    api.getVendasSemCliente().then(l => setSemCliente(Array.isArray(l) ? l : [])).catch(() => {});
  }
  useEffect(() => { load(); }, []);
  useEffect(() => {
    if (!modal) return;
    function onKey(e) { if (e.key === "Escape") setModal(null); }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [modal]);
  useEffect(() => {
    const editarId = new URLSearchParams(window.location.search).get("editar");
    if (!editarId || !veiculos.length) return;
    const v = veiculos.find(v => String(v.id) === editarId);
    if (v) abrirEditar(v);
  }, [veiculos]);

  function limparLeitura() {
    setLeituras({});
    setReleituras([]);
    setSugeridos([]);
  }
  function abrirCriar() { setForm(empty); limparLeitura(); setFotosPequenas(0); setErro(""); setModal("criar"); }
  function abrirEditar(v) { setFotosPequenas(0); setForm({...v, valor_fipe: v.valor_fipe != null ? String(Number(v.valor_fipe)) : "", opcionais: v.opcionais || [], fotos: v.fotos || []}); limparLeitura(); setErro(""); setModal(v); }
  function fechar() { setModal(null); }
  function set(k, v) { setForm(f => ({...f, [k]:v})); }

  // 2026-10-19 (Felipe/Diana): o catalogo do Meta pede foto com 1080 px ou mais no lado
  // menor. Foto que veio pelo WhatsApp normal chega com 960 px: so avisa, nao bloqueia.
  async function ladoMenor(file) {
    if (typeof createImageBitmap !== "function") return null;
    const b = await createImageBitmap(file).catch(() => null);
    if (!b) return null;
    const m = Math.min(b.width, b.height);
    b.close?.();
    return m;
  }

  async function otimizarFoto(file) {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type) || typeof createImageBitmap !== "function") return file;
    const bitmap = await createImageBitmap(file).catch(() => null);
    if (!bitmap) return file;
    const maior = Math.max(bitmap.width, bitmap.height);
    if (maior <= 1920 && file.size <= 700 * 1024 && file.type === "image/jpeg") {
      bitmap.close?.();
      return file;
    }
    const escala = Math.min(1, 1920 / maior);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * escala));
    canvas.height = Math.max(1, Math.round(bitmap.height * escala));
    canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close?.();
    const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", 0.86));
    if (!blob) return file;
    return new File([blob], "foto.jpeg", { type: "image/jpeg" });
  }

  async function uploadFotos(files) {
    let lista = [...(files || [])].filter(Boolean);
    if (!lista.length) return;
    const cabe = 12 - (form.fotos?.length || 0);
    if (cabe <= 0) {
      await alertDialog("Este anúncio já tem 12 fotos.");
      return;
    }
    if (lista.length > cabe) {
      lista = lista.slice(0, cabe);
      await alertDialog(`O anúncio aceita 12 fotos. Vou enviar ${cabe}.`);
    }
    setUploading(true);
    try {
      const lados = await Promise.all(lista.map(ladoMenor));
      setFotosPequenas(n => n + lados.filter(m => m != null && m < 1080).length);
      for (let i = 0; i < lista.length; i += 8) {
        const parte = lista.slice(i, i + 8);
        const prontas = await Promise.all(parte.map(otimizarFoto));
        const fd = new FormData();
        prontas.forEach(f => fd.append("fotos", f));
        const { urls } = await api.uploadFotos(fd);
        if (urls?.length) setForm(f => ({ ...f, fotos: [...(f.fotos || []), ...urls].slice(0, 12) }));
      }
    } catch(e) { await alertDialog("Erro no upload: " + e.message); }
    finally { setUploading(false); }
  }

  function removerFoto(idx) {
    setForm(f => ({ ...f, fotos: f.fotos.filter((_, i) => i !== idx) }));
  }

  function moverFoto(de, para) {
    setForm(f => {
      const fotos = [...(f.fotos || [])];
      if (de < 0 || para < 0 || de >= fotos.length || para >= fotos.length || de === para) return f;
      const [item] = fotos.splice(de, 1);
      fotos.splice(para, 0, item);
      return { ...f, fotos };
    });
  }

  function aplicarLeitura(f, data) {
    const criando = modal === "criar";
    const next = { ...f };
    const preencher = (key, valor) => {
      if (valor === "" || valor == null) return;
      if (!criando && String(f[key] ?? "").trim() !== "") return;
      next[key] = valor;
    };
    for (const key of ["marca", "modelo", "versao", "tipo", "cor", "cambio", "combustivel", "motorizacao"]) {
      preencher(key, data.campos?.[key]?.valor);
    }
    preencher("portas", data.campos?.portas?.valor);
    preencher("km", data.campos?.km?.valor);
    const novos = (data.opcionais || []).map(o => o.nome);
    const manuais = (f.opcionais || []).filter(o => !sugeridos.includes(o));
    next.opcionais = [...new Set([...manuais, ...novos])];
    return { next, novos };
  }

  async function lerFotos() {
    const fotos = (form.fotos || []).slice(0, 12).map((url, i) => ({ id: `foto-${i + 1}`, url }));
    if (!fotos.length) return;
    setLendo(true);
    setErro("");
    try {
      const data = await api.lerFotosVeiculo(fotos);
      const { next, novos } = aplicarLeitura(form, data);
      setForm(next);
      setLeituras(data.campos || {});
      setReleituras(data.releituras || []);
      setSugeridos(novos);
    } catch (e) { setErro(e.message); }
    finally { setLendo(false); }
  }

  function toggleValor(item) {
    const ligado = (form.opcionais || []).includes(item);
    set("opcionais", ligado ? form.opcionais.filter(o => o !== item) : [...(form.opcionais || []), item]);
  }

  function addOpcional(e) {
    if (e.key==="Enter" && tagInput.trim()) {
      e.preventDefault();
      set("opcionais", [...form.opcionais, tagInput.trim()]);
      setTagInput("");
    }
  }
  function removerOpcional(idx) { set("opcionais", form.opcionais.filter((_,i) => i!==idx)); }

  async function salvar() {
    setErro("");
    if (!form.marca||!form.modelo||!form.tipo||!form.preco||!form.km) {
      setErro("Preencha: marca, modelo, categoria, preço e km.");
      return;
    }
    setLoading(true);
    try {
      // publicar_site1/2 (2026-07-21): recurso de publicação por site pausado por
      // pedido do Felipe (3 checkboxes confundiam) — as duas colunas continuam existindo
      // no banco pra retomar depois, mas por ora andam sempre junto com "Publicado no
      // site" (form.ativo): os dois sites publicam ou despublicam sempre juntos, sem
      // curadoria por loja.
      const payload = {...form, preco:Number(form.preco), km:Number(form.km), ano:Number(form.ano), portas:Number(form.portas), publicar_site1: form.ativo, publicar_site2: form.ativo};
      if (modal==="criar") await api.criarVeiculo(payload);
      else await api.editarVeiculo(modal.id, payload);
      await load(); fechar();
    } catch(e) { setErro(e.message); }
    finally { setLoading(false); }
  }

  async function confirmarRemover() {
    if (!confirmarDel) return;
    if (!vendaCompleta) return;
    const vendido = saida.motivo === "vendido";
    await api.removerVeiculo(confirmarDel.id, {
      motivo: saida.motivo,
      valor_venda: vendido ? Number(saida.valor) || null : null,
      loja_venda_id: vendido ? Number(saida.loja) : null,
      crm_lead_id: vendido && saida.lead ? saida.lead.id : null,
      comprador_sem_lead: vendido && !saida.lead && saida.semLead,
      comprador_telefone: vendido && !saida.lead && saida.semLead ? saida.telefone : null,
      comprador_nome: vendido && !saida.lead && saida.semLead ? saida.nome : null,
    }).catch(() => {});
    setConfirmarDel(null);
    await load();
  }

  // Lixeira reversível (2026-07-17): qualquer usuário logado no admin pode restaurar,
  // não só quem excluiu. Purga automática definitiva depois de 7 dias sem restauração
  // é feita pelo workflow n8n "LA - Purga Veiculos Excluidos" (roda 1x por dia), não
  // por nada aqui no front — isso só mostra a contagem regressiva.
  const [restaurando, setRestaurando] = useState(null);
  async function restaurar(v) {
    setRestaurando(v.id);
    try { await api.restaurarVeiculo(v.id); await load(); }
    catch (e) { await alertDialog("Erro ao restaurar: " + e.message); }
    finally { setRestaurando(null); }
  }

  // Reordenar manual (2026-07-21, ajustado no mesmo dia pra ordem por site): setas
  // cima/baixo trocam a posição de exibição do PRÓPRIO site de quem está logado com o
  // vizinho imediato — loja 2 mexe em ordem_site2, qualquer outra (incl. admin_master
  // sem loja) mexe em ordem_site1. Lista já vem do backend na mesma ordem efetiva que
  // o site correspondente usa.
  const meuSite = getUser()?.loja_id === 2 ? "2" : "1";
  const [movendo, setMovendo] = useState(null);
  async function mover(v, direcao) {
    setMovendo(v.id);
    try { await api.moverVeiculo(v.id, direcao, meuSite); await load(); }
    catch (e) { await alertDialog("Erro ao reordenar: " + e.message); }
    finally { setMovendo(null); }
  }
  // 2026-10-18 (Felipe): a capa do site (laautomoveis.com.br) é o veículo mais novo
  // publicado no site 1 e com foto. Mesma regra de getUltimoVeiculo no frontend do site.
  const capaId = veiculos
    .filter(v => v.ativo && v.publicar_site1 !== false && (v.fotos || []).some(Boolean))
    .reduce((m, v) => (!m || Date.parse(v.criado_em) > Date.parse(m.criado_em) ? v : m), null)?.id;

  function diasRestantes(v) {
    if (!v.excluido_em) return null;
    const passados = (Date.now() - new Date(v.excluido_em).getTime()) / 86400000;
    return Math.max(0, Math.ceil(7 - passados));
  }

  const brl = n => Number(n).toLocaleString("pt-BR", {style:"currency", currency:"BRL", maximumFractionDigits:0});
  const disponiveis = veiculos.filter(v => v.ativo).length;
  const temFotos = (form.fotos || []).length > 0;

  function CampoLabel({ children, campo }) {
    const p = pistaLeitura(leituras, campo);
    const cor = p === "não deu para ler" ? "var(--danger)" : p === "confere" ? "var(--warning, #b8860b)" : "var(--success, #2e7d32)";
    return (
      <label className="form-label" style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
        <span>{children}</span>
        {p && <span style={{ fontWeight: 500, color: cor }}>{p}</span>}
      </label>
    );
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title"><i className="ti ti-car"/> Veículos</h1>
          <div style={{ display: "flex", gap: 16, marginTop: 4, fontSize: 13, color: "var(--muted)" }}>
            <span>Disponíveis <strong style={{ color: "var(--fg)" }}>{disponiveis}</strong></span>
            <span>Vendidos <strong style={{ color: "var(--fg)" }}>{vendidos == null ? "…" : vendidos}</strong></span>
          </div>
        </div>
        <button className="btn btn-primary" onClick={abrirCriar}>
          <i className="ti ti-plus"/> Novo veículo
        </button>
      </div>

      {semCliente.length > 0 && (
        // Felipe 08/12: a lista ocupava a tela inteira; agora fica recolhida e abre no clique.
        <div className="card" style={{marginBottom:16,padding:"0 16px",border:"1px solid var(--warning)",background:"var(--warning-soft)"}}>
          <button type="button" aria-expanded={semClienteAberto} onClick={() => setSemClienteAberto(a => !a)}
            style={{width:"100%",minHeight:48,background:"none",border:"none",padding:0,cursor:"pointer",fontFamily:"inherit",fontSize:14,fontWeight:700,color:"var(--fg)",display:"flex",alignItems:"center",gap:6,textAlign:"left"}}>
            <i className="ti ti-link" style={{color:"var(--warning)"}}/>
            <span style={{flex:1}}>{semCliente.length === 1 ? "1 venda sem cliente vinculado" : `${semCliente.length} vendas sem cliente vinculado`}</span>
            <span style={{fontSize:12,fontWeight:600,color:"var(--muted)"}}>{semClienteAberto ? "Fechar" : "Ver"}</span>
            <i className="ti ti-chevron-down" style={{color:"var(--muted)",transition:"transform .15s",transform:semClienteAberto?"rotate(180deg)":"none"}}/>
          </button>
          {semClienteAberto && <div style={{paddingBottom:8}}>{semCliente.map(x => (
            <div key={x.id} style={{display:"flex",alignItems:"center",gap:10,padding:"6px 0",borderTop:"1px solid var(--border)",flexWrap:"wrap"}}>
              <div style={{flex:1,minWidth:180,fontSize:14,color:"var(--fg)"}}>
                <strong>{x.marca} {x.modelo}{x.ano ? " " + x.ano : ""}</strong>
                <span style={{color:"var(--muted)"}}> · {x.vendedor || "sem vendedor"} · {fmtDia(x.saiu_em)}{x.telefone_final ? ` · comprador final ${x.telefone_final}` : ""}</span>
              </div>
              <button className="btn btn-primary" style={{padding:"6px 14px",fontSize:13,minHeight:38}} onClick={() => abrirVincular(x)}>
                <i className="ti ti-link"/> Vincular
              </button>
            </div>
          ))}</div>}
        </div>
      )}

      {/* DESKTOP: tabela */}
      <div className="card d-desktop" style={{padding:0,overflow:"hidden"}}>
        {veiculos.length===0 ? <div className="empty-state"><i className="ti ti-car"/><p>Nenhum veículo cadastrado.</p></div> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th></th><th>Foto</th><th>Veículo</th><th>Ano</th><th>Preço</th><th>KM</th><th>Badge</th><th></th></tr></thead>
              <tbody>
                {veiculos.map((v,i) => (
                  <tr key={v.id} className={!v.ativo ? "linha-apagada" : undefined}>
                    <td style={{width:56}}>
                      <div style={{display:"flex",flexDirection:"column",gap:2}}>
                        <button className="btn btn-ghost btn-icon" style={{padding:2,minHeight:0,height:20}} onClick={() => mover(v,"cima")} disabled={i===0 || movendo===v.id} title="Mover pra cima"><i className="ti ti-chevron-up"/></button>
                        <button className="btn btn-ghost btn-icon" style={{padding:2,minHeight:0,height:20}} onClick={() => mover(v,"baixo")} disabled={i===veiculos.length-1 || movendo===v.id} title="Mover pra baixo"><i className="ti ti-chevron-down"/></button>
                      </div>
                    </td>
                    <td className="td-foto" style={{width:136}}>
                      <div className={"foto-veiculo" + (!v.ativo && v.removido_motivo==="vendido" ? " vendido" : "")}>
                        {v.fotos?.[0]
                          ? <img src={mini(v.fotos[0],320)} alt="" loading="lazy" decoding="async"/>
                          : <div className="foto-vazia"/>}
                      </div>
                    </td>
                    <td>
                      <div style={{fontWeight:600,color:"var(--fg)",display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}}>
                        {v.marca} {v.modelo}{v.versao ? " " + v.versao : ""}
                        {/* 2026-11-11 (Felipe): codigo do carro pro atalho /codigo no Chatwoot e pro botao Fotos. */}
                        <span className="badge badge-brand" style={{fontSize:11}} title={`No Chatwoot, nota privada /${v.id} manda as fotos deste carro`}>Cód. {v.id}</span>
                        {v.id===capaId && (
                          <span className="badge badge-brand" style={{fontSize:10}} title="Último carro cadastrado: é a foto da capa do site">
                            <i className="ti ti-photo-star" style={{fontSize:11}}/> Capa do site
                          </span>
                        )}
                        {!v.ativo && (
                          <span className="badge badge-muted" style={{fontSize:10}}>
                            <i className="ti ti-trash" style={{fontSize:10}}/> Excluído · some em {diasRestantes(v)}d
                          </span>
                        )}
                        {!v.ativo && v.removido_por_nome && (
                          <span style={{marginLeft:"auto",fontSize:13,fontWeight:600,color:"var(--fg)",display:"inline-flex",alignItems:"center",gap:4}}>
                            <i className="ti ti-user" style={{fontSize:13}}/> {v.removido_motivo==="vendido" ? "Vendido por" : "Removido por"} {v.removido_por_nome}{v.removido_em ? ` · ${fmtDia(v.removido_em)}` : ""}
                          </span>
                        )}
                        {!v.ativo && semCliente.some(x => x.id === v.saida_pendente_id) && (
                          <button type="button" className="badge badge-warning" style={{fontSize:11,border:"none",cursor:"pointer"}}
                            onClick={() => abrirVincular(semCliente.find(x => x.id === v.saida_pendente_id))}>
                            <i className="ti ti-link" style={{fontSize:11}}/> Vincular cliente
                          </button>
                        )}
                      </div>
                      <div style={{color:"var(--muted)",fontSize:12}}>{v.motorizacao ? v.motorizacao + " · " : ""}{v.cambio} · {v.combustivel} · {v.cor}</div>
                    </td>
                    <td style={{color:"var(--muted)"}}>{v.ano}</td>
                    <td style={{fontWeight:700,color:"var(--brand)"}}><PrecoInline v={v} brl={brl} onSalvo={load}/></td>
                    <td style={{color:"var(--muted)"}}>{Number(v.km).toLocaleString("pt-BR")} km</td>
                    <td>{v.badge ? <span className="badge badge-brand">{v.badge}</span> : <span className="badge badge-muted">—</span>}</td>
                    <td>
                      <div style={{display:"flex",gap:6}}>
                        {v.ativo ? (
                          <>
                            <button className="btn btn-ghost btn-icon" onClick={() => abrirEditar(v)} title="Editar"><i className="ti ti-edit"/></button>
                            <button className="btn" style={{background:"var(--success-soft)",color:"var(--success)",border:"1px solid var(--success-line)",fontWeight:600,padding:"6px 12px",fontSize:13}} onClick={() => abrirExcluir(v)} title="Marcar como vendido"><i className="ti ti-check"/> Vendido</button>
                          </>
                        ) : (
                          <button className="btn btn-primary btn-icon" onClick={() => restaurar(v)} disabled={restaurando===v.id} title="Restaurar">
                            {restaurando===v.id ? <span className="spinner"/> : <i className="ti ti-rotate-2"/>}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* MOBILE: cards */}
      <div className="d-mobile" style={{gap:12}}>
        {veiculos.length===0 ? <div className="empty-state"><i className="ti ti-car"/><p>Nenhum veículo cadastrado.</p></div>
        : veiculos.map((v,i) => (
          <div key={v.id} style={{background:"var(--surface)",border:"1px solid var(--border)",borderRadius:16,overflow:"hidden",marginBottom:0,opacity:v.ativo?1:.45}}>
            {/* Foto capa */}
            <div style={{position:"relative"}}>
              <div style={{position:"absolute",bottom:10,left:10,zIndex:1,display:"flex",gap:4,background:"rgba(0,0,0,.55)",borderRadius:8,padding:2}}>
                <button className="btn btn-ghost btn-icon" style={{padding:"4px 8px",minHeight:38,minWidth:42}} onClick={() => mover(v,"cima")} disabled={i===0 || movendo===v.id} title="Mover pra cima"><i className="ti ti-chevron-up"/></button>
                <button className="btn btn-ghost btn-icon" style={{padding:"4px 8px",minHeight:38,minWidth:42}} onClick={() => mover(v,"baixo")} disabled={i===veiculos.length-1 || movendo===v.id} title="Mover pra baixo"><i className="ti ti-chevron-down"/></button>
              </div>
              {v.fotos?.[0]
                ? <img src={mini(v.fotos[0],720)} alt="" loading="lazy" decoding="async" style={{width:"100%",height:200,objectFit:"cover",display:"block"}}/>
                : <div style={{width:"100%",height:v.badge||!v.ativo?60:0,background:"var(--surface2)"}}/>}
              {!v.ativo && v.removido_motivo==="vendido" && v.fotos?.[0] && <div className="pelicula-vendido"><i className="ti ti-check"/></div>}
              {v.badge && <span className="badge badge-brand" style={{position:"absolute",top:10,right:10,fontSize:11}}>{v.badge}</span>}
              {v.id===capaId && (
                <span className="badge badge-brand" style={{position:"absolute",top:10,left:10,fontSize:11}}>
                  <i className="ti ti-photo-star" style={{fontSize:11}}/> Capa do site
                </span>
              )}
              {!v.ativo && (
                <span className="badge badge-muted" style={{position:"absolute",top:10,left:10}}>
                  <i className="ti ti-trash" style={{fontSize:10}}/> Excluído · some em {diasRestantes(v)}d{v.removido_por_nome ? ` · ${v.removido_motivo==="vendido" ? "vendido" : "removido"} por ${v.removido_por_nome}${v.removido_em ? " em " + fmtDia(v.removido_em) : ""}` : ""}
                </span>
              )}
            </div>
            <div style={{padding:"14px 14px 16px"}}>
              <div style={{display:"flex",alignItems:"flex-start",justifyContent:"space-between",gap:8,marginBottom:8}}>
                <div style={{flex:1,minWidth:0}}>
                  <div style={{fontSize:17,fontWeight:700,color:"var(--fg)",lineHeight:1.2}}>{v.marca} {v.modelo}{v.versao ? " " + v.versao : ""} <span className="badge badge-brand" style={{fontSize:11,verticalAlign:"middle"}} title={`No Chatwoot, nota privada /${v.id} manda as fotos deste carro`}>Cód. {v.id}</span></div>
                  <div style={{fontSize:13,color:"var(--muted)",marginTop:4}}>{v.ano} · {v.motorizacao ? v.motorizacao + " · " : ""}{v.cambio} · {v.combustivel}</div>
                  {v.cor && <div style={{fontSize:12,color:"var(--muted)",marginTop:2}}>Cor: {v.cor}</div>}
                </div>
              </div>
              {/* 2026-10-28 (Felipe): preço e km numa linha; Editar e Vendido dividem a largura
                  do card embaixo, do mesmo tamanho (alvo de 44px pro dedo). */}
              <div style={{display:"flex",alignItems:"baseline",justifyContent:"space-between",gap:8,marginBottom:12}}>
                <div style={{fontSize:20,fontWeight:800,color:"var(--brand)"}}><PrecoInline v={v} brl={brl} onSalvo={load}/></div>
                <div style={{fontSize:13,color:"var(--muted)",whiteSpace:"nowrap"}}>{Number(v.km).toLocaleString("pt-BR")} km</div>
              </div>
              <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8}}>
                  {v.ativo ? (
                    <>
                      <button className="btn btn-ghost" style={{fontSize:14}} onClick={() => abrirEditar(v)}>
                        <i className="ti ti-edit"/> Editar
                      </button>
                      <button className="btn" style={{background:"var(--success-soft)",color:"var(--success)",border:"1px solid var(--success-line)",fontWeight:600,fontSize:14}} onClick={() => abrirExcluir(v)}>
                        <i className="ti ti-check"/> Vendido
                      </button>
                    </>
                  ) : (
                    <button className="btn btn-primary" style={{fontSize:14,gridColumn:"1 / -1"}} onClick={() => restaurar(v)} disabled={restaurando===v.id}>
                      {restaurando===v.id ? <span className="spinner"/> : <><i className="ti ti-rotate-2"/> Restaurar</>}
                    </button>
                  )}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Modal editar/criar */}
      {modal && (
        <div className="modal-overlay" onClick={e => e.target===e.currentTarget && fechar()}>
          {/* 2026-10-07: ficha em blocos. A grade de 5 colunas cortava o combustível (Flex virava um pedaço). */}
          <div className="modal modal-lg modal-form">
            <div className="modal-handle"/>
            <div className="modal-header">
              <h2 className="modal-title">{modal==="criar" ? "Novo veículo" : "Editar veículo"}</h2>
              <button type="button" className="modal-x" aria-label="Fechar" title="Fechar (Esc)" onClick={fechar}><i className="ti ti-x"/></button>
            </div>

            <div className="ficha-scroll">
            <div className="ficha-corpo">
            <aside className="ficha-fotos-lado">
              <div className="ficha-titulo">Fotos</div>
              <div className="ficha-lote">
                <label>
                  <i className="ti ti-photo"/> {uploading ? "Enviando..." : "Enviar fotos"}
                  <input type="file" accept="image/*" multiple disabled={!!uploading || lendo} onChange={e => { uploadFotos(e.target.files); e.target.value = ""; }}/>
                </label>
                <button type="button" className="btn btn-primary" disabled={!temFotos || lendo || !!uploading} onClick={lerFotos}>
                  {lendo ? <span className="spinner"/> : <><i className="ti ti-sparkles"/> Ler</>}
                </button>
              </div>
              {temFotos && (
                <>
                <p className="ficha-nota">Até 12 fotos, todas no site. Arraste para ordenar. A primeira é a capa.</p>
                {fotosPequenas > 0 && (
                  <p className="ficha-aviso-foto" role="status">
                    {fotosPequenas === 1 ? "1 foto pequena" : `${fotosPequenas} fotos pequenas`} (menos de 1080 px). Para o anúncio no Facebook/Instagram, envie a foto original da galeria ou mande pelo WhatsApp como documento.
                  </p>
                )}
                <div className="foto-grid ficha-minis">
                  {form.fotos.map((url, i) => (
                    <div
                      key={url}
                      className={"foto-item" + (arrastando === i ? " arrastando" : "") + (soltando === i ? " soltando" : "")}
                      draggable
                      onDragStart={e => { setArrastando(i); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", String(i)); }}
                      onDragOver={e => { e.preventDefault(); setSoltando(i); }}
                      onDragLeave={() => setSoltando(s => s === i ? null : s)}
                      onDrop={e => { e.preventDefault(); moverFoto(Number(e.dataTransfer.getData("text/plain")), i); setArrastando(null); setSoltando(null); }}
                      onDragEnd={() => { setArrastando(null); setSoltando(null); }}
                    >
                      <img src={mini(url,320)} alt="" loading="lazy" decoding="async" draggable={false}/>
                      {i === 0
                        ? <div className="ficha-capa">Capa</div>
                        : <button type="button" className="ficha-capa ficha-virar-capa" onClick={() => moverFoto(i, 0)}>Capa</button>}
                      <div className="ficha-ordem">
                        <button type="button" aria-label="Mover para trás" disabled={i === 0} onClick={() => moverFoto(i, i - 1)}>‹</button>
                        <button type="button" aria-label="Mover para frente" disabled={i === form.fotos.length - 1} onClick={() => moverFoto(i, i + 1)}>›</button>
                      </div>
                      <button type="button" className="foto-remove" onClick={() => removerFoto(i)}>×</button>
                    </div>
                  ))}
                </div>
                </>
              )}
              {releituras.length > 0 && (
                <p className="ficha-nota">{releituras.map(r => `${CAMPOS_LEITURA[r.slot] || r.slot}: ${r.motivo}`).join(" · ")}</p>
              )}
            </aside>
            <div className="ficha-campos">
            <section className="ficha-bloco">
              <div className="ficha-titulo">Veículo</div>
              <div className="ficha-grade">
                <div className="form-group"><CampoLabel campo="marca">Marca *</CampoLabel><input className="form-input" value={form.marca} onChange={e=>set("marca",e.target.value)} placeholder="Ex: Volkswagen"/></div>
                <div className="form-group"><CampoLabel campo="modelo">Modelo *</CampoLabel><input className="form-input" value={form.modelo} onChange={e=>set("modelo",e.target.value)} placeholder="Ex: Nivus Highline"/></div>
                <div className="form-group"><CampoLabel campo="versao">Versão</CampoLabel><input className="form-input" value={form.versao} onChange={e=>set("versao",e.target.value)} placeholder="Ex: LT, Highline, Titanium"/></div>
                <div className="form-group">
                  <CampoLabel campo="tipo">Categoria *</CampoLabel>
                  <select className="form-input" value={form.tipo} onChange={e=>set("tipo",e.target.value)}>
                    <option value="" disabled>Selecione...</option>
                    {TIPOS.map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
              </div>
            </section>

            <section className="ficha-bloco">
              <div className="ficha-titulo">Ficha técnica</div>
              <div className="ficha-grade ficha-grade-7">
                <div className="form-group"><label className="form-label">Ano *</label><input className="form-input" type="number" value={form.ano} onChange={e=>set("ano",e.target.value)}/></div>
                <div className="form-group"><CampoLabel campo="km">KM *</CampoLabel><input className="form-input" type="number" value={form.km} onChange={e=>set("km",e.target.value)} placeholder="18500"/></div>
                <div className="form-group"><CampoLabel campo="cambio">Câmbio</CampoLabel><select className="form-input" value={form.cambio} onChange={e=>set("cambio",e.target.value)}>{CAMBIOS.map(c=><option key={c}>{c}</option>)}</select></div>
                <div className="form-group"><CampoLabel campo="combustivel">Combustível</CampoLabel><select className="form-input" value={form.combustivel} onChange={e=>set("combustivel",e.target.value)}>{COMBUSTIVEIS.map(c=><option key={c}>{c}</option>)}</select></div>
                <div className="form-group"><CampoLabel campo="motorizacao">Motorização</CampoLabel><input className="form-input" value={form.motorizacao} onChange={e=>set("motorizacao",e.target.value)} placeholder="Ex: 1.0, 1.6, 2.0 Turbo"/></div>
                <div className="form-group"><CampoLabel campo="cor">Cor</CampoLabel><input className="form-input" value={form.cor} onChange={e=>set("cor",e.target.value)} placeholder="Ex: Prata"/></div>
                <div className="form-group"><CampoLabel campo="portas">Portas</CampoLabel><input className="form-input" type="number" min="2" max="5" value={form.portas ?? 4} onChange={e=>set("portas",e.target.value)}/></div>
              </div>
            </section>

            <section className="ficha-bloco">
              <div className="ficha-titulo">Anúncio</div>
              <div className="ficha-grade ficha-grade-3">
                <div className="form-group"><label className="form-label">Preço (R$) *</label><input className="form-input" type="number" value={form.preco} onChange={e=>set("preco",e.target.value)} placeholder="119900"/></div>
                {/* 2026-10-19 (Felipe/Diana): FIPE do carro, vai pro catalogo do Meta (abaixo da FIPE). */}
                <div className="form-group"><label className="form-label">FIPE (R$)</label><input className="form-input" type="number" value={form.valor_fipe ?? ""} onChange={e=>set("valor_fipe",e.target.value)} placeholder="Ex: 125000"/></div>
                <div className="form-group"><label className="form-label">Badge</label><select className="form-input" value={form.badge} onChange={e=>set("badge",e.target.value)}>{BADGES.map(b=><option key={b} value={b}>{b||"Sem badge"}</option>)}</select></div>
                <div className="form-group"><label className="form-label">Detalhe</label><input className="form-input" value={form.detalhe} onChange={e=>set("detalhe",e.target.value)} placeholder="Ex: Único dono"/></div>
              </div>
            </section>

            <div className="ficha-opcionais">
              <div className="form-group">
                <label className="form-label">Opcionais (Enter para adicionar)</label>
                <div className="tag-input-wrap">
                  {form.opcionais.map((op,i) => (
                    <span key={i} className="tag">{op}<button type="button" onClick={()=>removerOpcional(i)}>×</button></span>
                  ))}
                  <input className="tag-input" value={tagInput} onChange={e=>setTagInput(e.target.value)} onKeyDown={addOpcional} placeholder="Ex: Câmera de ré..."/>
                </div>
              </div>
              <div className="ficha-checks">
                {VALORIZA.map(v => {
                  const ligado = (form.opcionais || []).includes(v.item);
                  return (
                    <label key={v.id}>
                      <input type="checkbox" checked={ligado} onChange={() => toggleValor(v.item)}/>
                      {v.item}
                    </label>
                  );
                })}
                <label>
                  <input type="checkbox" checked={form.ativo} onChange={e=>set("ativo",e.target.checked)}/>
                  Publicado no site
                </label>
              </div>
            </div>

            </div>
            </div>
            </div>

            {erro && <div className="ficha-erro" role="alert">{erro}</div>}
            <div className="modal-acoes">
              <button type="button" className="btn btn-ghost" onClick={fechar}>Cancelar</button>
              <button type="button" className="btn btn-primary" onClick={salvar} disabled={loading}>
                {loading ? <span className="spinner"/> : <><i className="ti ti-device-floppy"/> Salvar</>}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal confirmação excluir */}
      {confirmarDel && (
        <div className="modal-overlay" onClick={() => setConfirmarDel(null)}>
          <div className="modal" style={{maxWidth:400,maxHeight:"92vh",overflowY:"auto"}} onClick={e=>e.stopPropagation()}>
            <div className="modal-handle"/>
            <div className="modal-header" style={{marginBottom:0}}><span/><button className="modal-x" aria-label="Fechar" title="Fechar (Esc)" onClick={() => setConfirmarDel(null)}><i className="ti ti-x"/></button></div>
            <div style={{textAlign:"center",padding:"0 0 16px"}}>
              <i className="ti ti-alert-triangle" style={{fontSize:52,color:"var(--danger)",marginBottom:12,display:"block"}}/>
              <h2 style={{fontSize:17,fontWeight:700,color:"var(--fg)",marginBottom:8}}>{saida.motivo==="vendido" ? "Registrar venda?" : "Excluir veículo?"}</h2>
              <p style={{fontSize:14,color:"var(--muted)",lineHeight:1.5}}>
                <strong style={{color:"var(--fg)"}}>{confirmarDel.marca} {confirmarDel.modelo} {confirmarDel.ano}</strong><br/>
                será removido do estoque e do site.<br/>
                <span style={{fontSize:13}}>Fica na lixeira por 7 dias — qualquer pessoa no painel pode restaurar nesse período. Depois disso é apagado de vez.</span>
              </p>
            </div>
            <div style={{display:"flex",gap:8,marginBottom:14}}>
              <button type="button" className={saida.motivo==="vendido"?"btn btn-primary":"btn btn-ghost"} style={{flex:1}} onClick={()=>setSaida(s=>({...s,motivo:"vendido"}))}>Venda feita</button>
              <button type="button" className={saida.motivo==="erro"?"btn btn-primary":"btn btn-ghost"} style={{flex:1}} onClick={()=>setSaida(s=>({...s,motivo:"erro"}))}>Erro</button>
            </div>
            {saida.motivo==="erro" && (
              <p style={{fontSize:13,color:"var(--muted)",marginBottom:14,textAlign:"center"}}>Cadastro errado ou duplicado. Não conta como venda.</p>
            )}
            {saida.motivo==="vendido" && (
              <div style={{textAlign:"left"}}>
                <div className="form-group">
                  <label className="form-label">Valor da venda (R$) *</label>
                  <input className="form-input" inputMode="numeric" placeholder="Ex: 89.900"
                    value={saida.valor ? Number(saida.valor).toLocaleString("pt-BR") : ""}
                    onChange={e=>setSaida(s=>({...s,valor:e.target.value.replace(/\D/g,"").slice(0,9)}))}/>
                </div>
                {souMaster && (
                  <div className="form-group">
                    <label className="form-label">Loja que vendeu *</label>
                    <select className="form-input" value={saida.loja} onChange={e=>setSaida(s=>({...s,loja:e.target.value,lead:null}))}>
                      <option value="1">Curitibanos</option>
                      <option value="2">Campos Novos</option>
                    </select>
                  </div>
                )}
                <div className="form-group">
                  <label className="form-label">Lead que comprou *</label>
                  {!saida.semLead && (
                    <EscolherLead loja={saida.loja} modelo={confirmarDel.modelo} lead={saida.lead} onLead={l=>setSaida(s=>({...s,lead:l}))}/>
                  )}
                  {saida.lead && <div style={{fontSize:12,color:"var(--muted)",marginTop:6}}>O card deste lead vai para Venda feita no Kanban, com este valor.</div>}
                  {!saida.lead && (
                    <label style={{display:"flex",alignItems:"center",gap:8,marginTop:8,fontSize:13,color:"var(--muted)",cursor:"pointer"}}>
                      <input type="checkbox" checked={saida.semLead} onChange={e=>setSaida(s=>({...s,semLead:e.target.checked,telefone:""}))}/>
                      Comprador não está no CRM
                    </label>
                  )}
                  {saida.semLead && (
                    <div style={{marginTop:8}}>
                      <label className="form-label">Telefone do comprador *</label>
                      <input className="form-input" inputMode="tel" placeholder="(49) 99999-9999"
                        value={saida.telefone} onChange={e=>setSaida(s=>({...s,telefone:e.target.value.replace(/\D/g,"").slice(0,13)}))}/>
                      <label className="form-label" style={{marginTop:10}}>Nome do comprador</label>
                      <input className="form-input" placeholder="Nome e sobrenome"
                        value={saida.nome} onChange={e=>setSaida(s=>({...s,nome:e.target.value.slice(0,120)}))}/>
                      <div style={{fontSize:12,color:"var(--muted)",marginTop:6}}>O card deste cliente vai para Venda feita no Kanban. Se ele ainda não tem card, o painel cria um no seu nome.</div>
                    </div>
                  )}
                </div>
                <label style={{display:"flex",alignItems:"flex-start",gap:10,padding:"12px",marginBottom:14,border:`1px solid ${saida.confirmo?"var(--primary)":"var(--border)"}`,borderRadius:10,cursor:"pointer",fontSize:14,color:"var(--fg)",lineHeight:1.4}}>
                  <input type="checkbox" style={{marginTop:3}} checked={saida.confirmo} onChange={e=>setSaida(s=>({...s,confirmo:e.target.checked}))}/>
                  <span>Confirmo que este carro foi <strong>vendido</strong>. A venda fica registrada no nome de <strong>{getUser()?.nome || "quem está logado"}</strong>.</span>
                </label>
              </div>
            )}
            <div style={{display:"flex",gap:10}}>
              <button className="btn btn-ghost" onClick={() => setConfirmarDel(null)} style={{flex:1}}>Cancelar</button>
              <button className={saida.motivo==="vendido"?"btn btn-primary":"btn btn-danger"} onClick={confirmarRemover} disabled={!vendaCompleta} style={{flex:1,...(saida.motivo==="vendido"?{}:{background:"var(--danger)",color:"white"}),opacity:vendaCompleta?1:.45}}>
                {saida.motivo==="vendido" ? <><i className="ti ti-check"/> Confirmar venda</> : <><i className="ti ti-trash"/> Excluir</>}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal vincular cliente (2026-10-28, Felipe) */}
      {vincular && (
        <div className="modal-overlay" onClick={() => setVincular(null)}>
          <div className="modal" style={{maxWidth:400,maxHeight:"92vh",overflowY:"auto"}} onClick={e=>e.stopPropagation()}>
            <div className="modal-handle"/>
            <div className="modal-header">
              <h2 className="modal-title">Vincular cliente</h2>
              <button className="modal-x" aria-label="Fechar" title="Fechar (Esc)" onClick={() => setVincular(null)}><i className="ti ti-x"/></button>
            </div>
            <p style={{fontSize:14,color:"var(--muted)",marginBottom:14,lineHeight:1.5}}>
              <strong style={{color:"var(--fg)"}}>{vincular.marca} {vincular.modelo}{vincular.ano ? " " + vincular.ano : ""}</strong><br/>
              Vendido por {vincular.vendedor || "?"} em {fmtDia(vincular.saiu_em)}{vincular.valor_venda ? ` por R$ ${Number(vincular.valor_venda).toLocaleString("pt-BR")}` : ""}
            </p>
            <div className="form-group">
              <label className="form-label">Lead que comprou *</label>
              <EscolherLead loja={String(vincular.loja_venda_id || 1)} saidaId={vincular.id} lead={vincularLead} onLead={setVincularLead}/>
              {vincularLead && <div style={{fontSize:12,color:"var(--muted)",marginTop:6}}>O card deste lead vai para Venda feita no Kanban, com o valor da venda.</div>}
            </div>
            <div style={{display:"flex",gap:10}}>
              <button className="btn btn-ghost" onClick={() => setVincular(null)} style={{flex:1}}>Cancelar</button>
              <button className="btn btn-primary" onClick={confirmarVincular} disabled={!vincularLead || vinculando} style={{flex:1,opacity:vincularLead?1:.45}}>
                {vinculando ? <span className="spinner"/> : <><i className="ti ti-link"/> Vincular</>}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
