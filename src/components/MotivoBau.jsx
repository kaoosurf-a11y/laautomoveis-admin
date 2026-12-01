import { useState } from "react";

// 2026-12-01 (Felipe: "quando os vendedores forem mandar os lead para o bau eles devem especificar o motivo").
// Abre antes de mover pro Baú (CRM e Follow-ups). Sem motivo o cartão não é movido. O motivo vai no histórico do cartão
// (crm_leads.estagio_movido_motivo e crm_estagio_log.motivo). Só vendedor; Felipe e Diana movem direto.
export const MOTIVOS_BAU = [
  ["Golpe ou contato falso", "ti-alert-triangle"],
  ["Número errado ou engano", "ti-phone-off"],
  ["Tentei contato e não responde", "ti-message-circle"],
  ["Não quer mais comprar", "ti-circle-x"],
  ["Já comprou em outro lugar", "ti-car-off"],
  ["Sem condição de compra", "ti-credit-card"],
  ["Só queria vender o carro dele", "ti-coin"],
];

export default function MotivoBau({ nome, onEscolher, onClose }) {
  const [outro, setOutro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const texto = outro.replace(/\s+/g, " ").trim();
  async function escolher(motivo) {
    if (enviando) return;
    setEnviando(true);
    try { await onEscolher(`Baú: ${motivo}`); } finally { setEnviando(false); }
  }
  return (
    <div className="modal-overlay" data-dialog onClick={() => !enviando && onClose()}>
      <div className="modal" style={{ maxWidth: 420 }} onClick={e => e.stopPropagation()}>
        <div className="modal-handle" />
        <div className="modal-header">
          <h2 className="modal-title">Por que vai pro Baú?</h2>
          <button onClick={onClose} disabled={enviando} aria-label="Fechar" style={{ background: "none", border: "none", color: "var(--muted)", fontSize: 22, cursor: "pointer" }}><i className="ti ti-x" /></button>
        </div>
        <p style={{ color: "var(--muted)", margin: "0 0 12px", fontSize: 13, lineHeight: 1.5 }}>
          {nome ? `${nome} sai do funil` : "O cliente sai do funil"} e não recebe mais mensagem automática.
        </p>
        <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: "46vh", overflowY: "auto" }}>
          {MOTIVOS_BAU.map(([m, icone]) => (
            <button key={m} type="button" className="btn btn-ghost" disabled={enviando} style={{ minHeight: 44, justifyContent: "flex-start", gap: 10, textAlign: "left" }} onClick={() => escolher(m)}>
              <i className={`ti ${icone}`} />{m}
            </button>
          ))}
        </div>
        <form style={{ display: "flex", gap: 8, marginTop: 10 }} onSubmit={e => { e.preventDefault(); if (texto.length >= 5) escolher(texto); }}>
          <input className="form-input" aria-label="Outro motivo" placeholder="Outro motivo" maxLength={120} value={outro} onChange={e => setOutro(e.target.value)} style={{ flex: 1, minWidth: 0 }} />
          <button type="submit" className="btn btn-primary" disabled={enviando || texto.length < 5}>Mover</button>
        </form>
      </div>
    </div>
  );
}
