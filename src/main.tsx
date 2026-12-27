import { createRoot } from 'react-dom/client';
import * as sintesis from './sintesis';
import * as acciones from './acciones';
import { App } from './App';
import { SoloTextos } from './SoloTextos';
import * as estado from './estado';
import * as lamina from './lamina';
import * as lineaLamina from './lineaLamina';
import * as L from '../shared/lamina.mjs';
import * as P from '../shared/pose-lamina.mjs';
import './estilos.css';

// Evitar que soltar un archivo fuera de las zonas preparadas abra el archivo en la ventana.
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => e.preventDefault());

// Proxies, ondas y miniaturas que van llegando del proceso principal.
window.film.alProgresoMedio(({ id, ...datos }) => {
  estado.medios.set((s) => {
    const prev = s[id] || {};
    return {
      ...s,
      [id]: {
        ...prev,
        ...datos,
        lookUrl: { ...prev.lookUrl, ...datos.lookUrl },
        lookPct: { ...prev.lookPct, ...datos.lookPct },
      },
    };
  });
});
window.film2.alProgresoTexto(({ clave, pct }) => estado.progresoTexto.set((s) => ({ ...s, [clave]: pct })));

// Gancho para las pruebas automáticas (CDP) y para depurar desde la consola.
(window as any).__film = { acciones, estado, sintesis, lamina: { ...lamina, L: { ...L, P }, tiempo: lineaLamina } };

if (location.hash === '#capa-textos') document.documentElement.classList.add('captura');
createRoot(document.getElementById('raiz')!).render(location.hash === '#capa-textos' ? <SoloTextos /> : <App />);
