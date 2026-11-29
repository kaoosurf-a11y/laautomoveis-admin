import { useState, useEffect } from "react";
import { passkeyAparelhos, passkeyRemover } from "../api.js";
import { suportaPasskey, nomePasskey, iconePasskey, ativarPasskey } from "../lib/passkey.js";

// 2026-11-29 (Felipe): "Meu perfil" ativa a entrada por Face ID ou digital neste aparelho e mostra os já ativados.
const dia = d => new Date(d).toLocaleDateString("pt-BR", { day:"2-digit", month:"2-digit", year:"2-digit" });

export default function PasskeyPerfil() {
  const [suporta, setSuporta] = useState(false);
  const [lista, setLista] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const [remover, setRemover] = useState(null);
  const [msg, setMsg] = useState(null);

  useEffect(() => {
    suportaPasskey().then(setSuporta);
    passkeyAparelhos().then(setLista).catch(() => setMsg({ tipo:"erro", texto:"Não deu para buscar os aparelhos. Feche e abra de novo." }));
  }, []);

  async function fazer(acao, texto) {
    setMsg(null); setOcupado(true);
    try { await acao(); setLista(await passkeyAparelhos()); setMsg({ tipo:"ok", texto }); }
    catch (e) { setMsg({ tipo:"erro", texto: e.message }); }
    setRemover(null); setOcupado(false);
  }

  if (!suporta && !lista?.length) return null;
  return (
    <div className="passkey-perfil">
      <div className="passkey-titulo">Entrar sem senha</div>
      {lista?.map(a => (
        <div key={a.id} className="passkey-linha">
          <div>
            <div className="passkey-nome">{a.aparelho || "Aparelho"}</div>
            <div className="passkey-data">Ativado em {dia(a.criado_em)}{a.ultimo_uso ? `, usado em ${dia(a.ultimo_uso)}` : ""}</div>
          </div>
          {remover === a.id
            ? <button type="button" className="btn btn-danger btn-sm" disabled={ocupado} onClick={() => fazer(() => passkeyRemover(a.id), "Aparelho removido.")}>Confirmar</button>
            : <button type="button" className="btn btn-ghost btn-sm" disabled={ocupado} onClick={() => setRemover(a.id)} aria-label={`Remover ${a.aparelho || "aparelho"}`}><i className="ti ti-trash"/> Remover</button>}
        </div>
      ))}
      {suporta && lista && (
        <button type="button" className="btn btn-ghost" style={{width:"100%"}} disabled={ocupado}
          onClick={() => fazer(ativarPasskey, "Pronto. Na próxima vez, entre sem digitar a senha.")}>
          {ocupado ? <span className="spinner"/> : <i className={`ti ti-${iconePasskey()}`}/>} Ativar {nomePasskey()} neste aparelho
        </button>
      )}
      {msg && <div className="passkey-msg" style={{color: msg.tipo === "erro" ? "var(--danger)" : "var(--success)"}} role="status">{msg.texto}</div>}
    </div>
  );
}
