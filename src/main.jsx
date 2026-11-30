import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App.jsx";
// Ícones Tabler recortados (só os usados), servidos com o painel. Ícone novo: scripts/icones.py
import "./assets/icones/tabler-recorte.css";
import "./index.css";
import { getTema, aplicarTema } from "./theme.js";
import { instalarModalGuard } from "./lib/modalGuard.js";
import { ouvirInstalacao } from "./lib/instalarApp.js";
import { registrarServiceWorker } from "./lib/avisos.js";
import { renovarSePrecisa } from "./auth.js";
import { iniciarUso } from "./lib/uso.js";

aplicarTema(getTema());
instalarModalGuard();
ouvirInstalacao();
registrarServiceWorker();

function desenhar() {
  iniciarUso();
  ReactDOM.createRoot(document.getElementById("root")).render(
    <BrowserRouter>
      <App />
    </BrowserRouter>
  );
}
// Acesso vencido com "Manter conectado": renova antes de abrir (src/auth.js). Nos outros casos abre na hora.
let espera = null;
try { espera = renovarSePrecisa(); } catch {}
if (espera) espera.finally(desenhar); else desenhar();
