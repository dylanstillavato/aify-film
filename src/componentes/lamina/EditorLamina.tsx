// El editor de diseño, a ventana completa: capas a la izquierda, lienzo en el centro, propiedades a la derecha y la
// barra de herramientas abajo. Con él abierto, el teclado es suyo: nada llega a la línea de tiempo.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import * as L from '../../../shared/lamina.mjs';
import { useEstado, useMedios } from '../../estado';
import * as A from '../../lamina';
import type { HerramientaL } from '../../lamina';
import type { Lamina, Nodo, PropNodo } from '../../tipos';
import { CapasLamina } from './CapasLamina';
import { ElementosLamina } from './ElementosLamina';
import { Ic } from './IconosLamina';
import { borrarElegidas, copiarElegidas, curvaElegidas, duplicarElegidas, empujarElegidas, grabar, hayCopia, irAL, irAVecina, pegarCopia, vivas } from '../../clavesLamina';
import { clavesL, duracionL, fpsL, iniL, relojL, tiempo } from '../../lineaLamina';
import { LienzoLamina, ponerEspacio, teclaPluma } from './LienzoLamina';
import { LineaLamina } from './LineaLamina';
import { aTrazadoSel, PropiedadesLamina } from './PropiedadesLamina';
import './lamina.css';

/** Se monta solo cuando hay un diseño abierto. */
export function EditorLamina() {
  const a = useSyncExternalStore(A.abierta.suscribir, A.abierta.get);
  // Si el clip desaparece (se abre otro proyecto), se cierra sin tocar nada.
  const existe = useEstado((e) => e.pantalla === 'editor' && !!a && e.proyecto.clips.some((c) => c.id === a.clip));
  useEffect(() => {
    if (a && !existe) A.abierta.set(null);
  }, [a, existe]);
  return a && existe ? <Pantalla /> : null;
}

const HERRAMIENTAS: { id: HerramientaL; nombre: string; tecla: string }[][] = [
  [
    { id: 'mover', nombre: 'Mover', tecla: 'V' },
    { id: 'escalar', nombre: 'Escalar (letra y bordes incluidos)', tecla: 'K' },
    { id: 'mano', nombre: 'Mano', tecla: 'H' },
  ],
  [{ id: 'marco', nombre: 'Marco', tecla: 'F' }],
  [
    { id: 'rect', nombre: 'Rectángulo', tecla: 'R' },
    { id: 'elipse', nombre: 'Elipse', tecla: 'O' },
    { id: 'poligono', nombre: 'Polígono', tecla: '' },
    { id: 'estrella', nombre: 'Estrella', tecla: '' },
    { id: 'linea', nombre: 'Línea', tecla: 'L' },
    { id: 'flecha', nombre: 'Flecha', tecla: '⇧L' },
  ],
  [{ id: 'pluma', nombre: 'Pluma', tecla: 'P' }],
  [{ id: 'texto', nombre: 'Texto', tecla: 'T' }],
];

function Pantalla() {
  const [lado, setLado] = useState<'capas' | 'elementos'>('capas');
  const [imagen, setImagen] = useState(false);
  useEffect(() => {
    window.filmDiseno.abierto(true);
    return () => window.filmDiseno.abierto(false);
  }, []);
  useEffect(() => {
    const pulsa = (e: KeyboardEvent) => tecla(e, () => setImagen(true));
    const suelta = (e: KeyboardEvent) => {
      if (e.code === 'Space') ponerEspacio(false);
      if (!enCampo(e)) e.stopImmediatePropagation();
    };
    // El teclado es de la línea de tiempo si es lo último que se ha pulsado.
    const foco = (e: PointerEvent) => {
      const si = !!(e.target as HTMLElement).closest?.('.lt.abierta');
      if (si !== tiempo.get().foco) tiempo.set((t) => ({ ...t, foco: si }));
      if (si) (document.activeElement as HTMLElement | null)?.blur?.();
    };
    window.addEventListener('pointerdown', foco, true);
    window.addEventListener('keydown', pulsa, true);
    window.addEventListener('keyup', suelta, true);
    return () => {
      window.removeEventListener('pointerdown', foco, true);
      window.removeEventListener('keydown', pulsa, true);
      window.removeEventListener('keyup', suelta, true);
    };
  }, []);
  return (
    <div
      className="lm"
      role="dialog"
      aria-label="Editor de diseño"
      onChange={(ev) => {
        // Elegido algo en una lista, el teclado vuelve al lienzo (si no, la siguiente letra cambiaría la lista).
        const el = ev.target as HTMLElement;
        if (el.tagName === 'SELECT') requestAnimationFrame(() => el.blur());
      }}
    >
      <Barra />
      <aside className="lm-izq">
        <div className="pestanas">
          <button className={lado === 'capas' ? 'activa' : ''} onClick={() => setLado('capas')}>
            Capas
          </button>
          <button className={lado === 'elementos' ? 'activa' : ''} onClick={() => setLado('elementos')}>
            Elementos
          </button>
        </div>
        {lado === 'capas' ? <CapasLamina /> : <ElementosLamina />}
      </aside>
      <main className="lm-centro">
        <LienzoLamina />
        <Herramientas imagen={imagen} setImagen={setImagen} />
      </main>
      <aside className="lm-der">
        <PropiedadesLamina />
      </aside>
      <LineaLamina />
    </div>
  );
}

function Barra() {
  const e = useSyncExternalStore(A.ed.suscribir, A.ed.get);
  const z = useSyncExternalStore(A.vista.suscribir, () => A.vista.get().z);
  return (
    <header className="lm-barra">
      <span className="lm-titulo">
        <b>Diseño</b>
        <span className="lm-tenue">{e.sel.length === 1 ? L.nombreNodo(L.buscar(e.l, e.sel[0])!) : e.sel.length ? `${e.sel.length} elegidos` : ''}</span>
      </span>
      <span className="lm-iconos">
        <button title="Deshacer (⌘Z)" disabled={!e.hayPasado} onClick={A.deshacerL}>
          <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 7V3L3 9l6 6v-4h5a4 4 0 010 8h-2v2h2a6 6 0 000-12z" fill="currentColor" /></svg>
        </button>
        <button title="Rehacer (⇧⌘Z)" disabled={!e.hayFuturo} onClick={A.rehacerL}>
          <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 7V3l6 6-6 6v-4h-5a4 4 0 000 8h2v2h-2a6 6 0 010-12z" fill="currentColor" /></svg>
        </button>
      </span>
      <span className="lm-hueco" />
      <button className={`lm-boton${e.reproduce ? ' activo' : ''}`} title="Ver la animación en bucle (⌥Espacio)" onClick={A.reproducirL}>
        <Ic n={e.reproduce ? 'parar' : 'play'} t={13} /> {e.reproduce ? <Segundo /> : 'Reproducir'}
      </button>
      <span className="lm-zoom">
        <button title="Alejar (⌘−)" onClick={() => A.zoomEn(z / 1.25)}>
          <Ic n="menos" t={13} />
        </button>
        <button title="Ver el lienzo entero (⇧1)" onClick={() => A.encajar('todo')}>
          {Math.round(z * 100)} %
        </button>
        <button title="Acercar (⌘+)" onClick={() => A.zoomEn(z * 1.25)}>
          <Ic n="mas" t={13} />
        </button>
      </span>
      <button className="boton" title="Volver al montaje (Esc sin nada elegido)" onClick={A.cerrarLamina}>
        Hecho
      </button>
    </header>
  );
}
function Segundo() {
  const t = useSyncExternalStore(relojL.suscribir, relojL.get);
  return <span className="lm-mono">{t.toFixed(2).replace('.', ',')} / {duracionL().toFixed(2).replace('.', ',')} s</span>;
}
function Herramientas({ imagen, setImagen }: { imagen: boolean; setImagen: (si: boolean) => void }) {
  const h = useSyncExternalStore(A.ed.suscribir, () => A.ed.get().herramienta);
  return (
    <div className="lm-herramientas" onPointerDown={(ev) => ev.stopPropagation()}>
      {HERRAMIENTAS.map((g, i) => (
        <span key={i}>
          {g.map((x) => (
            <button key={x.id} className={h === x.id ? 'activo' : ''} title={x.tecla ? `${x.nombre} (${x.tecla})` : x.nombre} onClick={() => elegirHerramienta(x.id)}>
              <Ic n={x.id} t={18} />
            </button>
          ))}
        </span>
      ))}
      <span>
        <button className={imagen ? 'activo' : ''} title="Imagen (⇧⌘K)" onClick={() => setImagen(!imagen)}>
          <Ic n="imagen" t={18} />
        </button>
        {imagen && <ElegirImagen cerrar={() => setImagen(false)} />}
      </span>
    </div>
  );
}
function ElegirImagen({ cerrar }: { cerrar: () => void }) {
  const proyecto = useEstado((e) => e.proyecto);
  const ms = useMedios();
  const raiz = useRef<HTMLDivElement>(null);
  const lista = A.imagenesDelProyecto(proyecto);
  const delMac = async () => {
    cerrar();
    A.ponerImagenes(await A.traerImagenes(await window.filmDiseno.elegirImagenes()));
  };
  useEffect(() => {
    const fuera = (ev: PointerEvent) => !raiz.current?.parentElement?.contains(ev.target as Node) && cerrar();
    window.addEventListener('pointerdown', fuera, true);
    return () => window.removeEventListener('pointerdown', fuera, true);
  });
  return (
    <div className="lm-globo" ref={raiz}>
      {lista.length > 0 && (
        <div className="lm-imagenes">
          {lista.map(([id, m]) => (
            <button key={id} title={m.nombre} style={{ backgroundImage: `url("${ms[id]?.urlProxy ?? ''}")` }} onClick={() => (cerrar(), A.ponerImagenes([id]))} />
          ))}
        </div>
      )}
      <button className="lm-boton ancho" onClick={() => void delMac()}>
        Una imagen de este Mac…
      </button>
      <p className="lm-ayuda">También puedes soltarla encima del lienzo.</p>
    </div>
  );
}

function elegirHerramienta(h: HerramientaL) {
  teclaPluma('fin');
  if (A.ed.get().escribe) A.finEscribir();
  A.ed.set((e) => ({ ...e, herramienta: h, puntos: null, degradado: null, reproduce: false }));
}

// ── Teclado ───────────────────────────────────────────────────────────
const enCampo = (e: KeyboardEvent) => {
  const el = e.target as HTMLElement | null;
  return !!el?.closest?.('input:not([type=range]):not([type=checkbox]), textarea, select');
};
const LETRAS: Record<string, HerramientaL> = { KeyV: 'mover', KeyK: 'escalar', KeyH: 'mano', KeyF: 'marco', KeyR: 'rect', KeyO: 'elipse', KeyL: 'linea', KeyP: 'pluma', KeyT: 'texto' };
const ALINEAR: Record<string, string> = { KeyA: 'izq', KeyD: 'der', KeyW: 'arriba', KeyS: 'abajo', KeyH: 'centro', KeyV: 'medio' };
let cifra = { n: 0, t: 0 };

function tecla(e: KeyboardEvent, alPonerImagen: () => void) {
  // En un campo del panel, copiar, pegar y cortar son del texto; lo demás con ⌘ (deshacer, agrupar, zoom…), del diseño.
  // Escribiendo en el lienzo, solo el zoom: deshacer es de lo que se escribe.
  const cmd = e.metaKey || e.ctrlKey;
  const delCampo = !cmd || ((e.target as HTMLElement).tagName === 'TEXTAREA' ? !/^[-+=0]$/.test(e.key) : ['KeyC', 'KeyV', 'KeyX', 'KeyA'].includes(e.code));
  if (enCampo(e) && delCampo) {
    // Escribiendo en el lienzo: Esc (o ⌘Intro) acaba. En los campos, cada uno sabe lo suyo.
    if (A.ed.get().escribe && (e.target as HTMLElement).classList.contains('lm-escribe') && (e.key === 'Escape' || (e.key === 'Enter' && e.metaKey))) {
      e.preventDefault();
      e.stopImmediatePropagation();
      A.finEscribir();
    }
    return;
  }
  // Con el selector de color abierto, Esc es suyo.
  if (e.key === 'Escape' && document.querySelector('.selector-color')) return;
  const hecho = teclaTiempo(e) || atajo(e, alPonerImagen);
  e.stopImmediatePropagation();
  if (hecho) e.preventDefault();
}

const SOLO: Record<string, PropNodo[]> = { KeyP: ['mx', 'my'], KeyS: ['escala', 'escalaX', 'escalaY'], KeyR: ['giro'], KeyT: ['opacidad'] };
/** Las teclas de los keyframes. Casi todas, solo con la línea de tiempo pulsada: en el lienzo siguen siendo las de siempre. */
function teclaTiempo(e: KeyboardEvent): boolean {
  const cmd = e.metaKey || e.ctrlKey;
  const { code: c, shiftKey: may, altKey: alt, key } = e;
  const t = tiempo.get();
  if (!cmd && !alt && !may && c === 'KeyG') return grabar(), true;
  if (!cmd && !alt && !may && c === 'KeyY') return tiempo.set((x) => ({ ...x, ancla: !x.ancla })), true;
  if (key === 'Escape' && t.ancla) return tiempo.set((x) => ({ ...x, ancla: false })), true;
  const elegidas = vivas().length > 0;
  if (key === 'F9') return elegidas && curvaElegidas(may && cmd ? 'suaveSalir' : may ? 'suaveEntrar' : 'suave'), true;
  if (!t.foco || !t.abierta) return false;
  if (c === 'Space') return A.reproducirL(), true;
  if (cmd) {
    if (alt || may) return false;
    if (c === 'KeyC' && elegidas) return copiarElegidas(), true;
    if (c === 'KeyX' && elegidas) return copiarElegidas(), borrarElegidas(), true;
    if (c === 'KeyV' && hayCopia()) return pegarCopia(), true;
    if (c === 'KeyD' && elegidas) return duplicarElegidas(), true;
    if (c === 'KeyA') return elegirTodas(), true;
    return false;
  }
  if (key.startsWith('Arrow')) {
    if (key === 'ArrowUp' || key === 'ArrowDown') return false;
    const d = (key === 'ArrowLeft' ? -1 : 1) * (may ? 10 : 1);
    // Con ⌥, los keyframes elegidos; sola, el cabezal.
    if (alt) empujarElegidas(d);
    else irAL(relojL.get() + d / fpsL());
    return true;
  }
  if (alt) return false;
  if (SOLO[c] && !may) {
    const igual = t.solo?.[0] === SOLO[c][0];
    tiempo.set((x) => ({ ...x, solo: igual ? null : SOLO[c], plegados: [] }));
    return true;
  }
  if (c === 'KeyU') {
    // Todas las que tienen keyframes; otra vez, solo los elementos.
    const { l } = A.ed.get();
    const con = [...L.indice(l).values()].map((x) => x.n).filter((n) => L.propsConClavesNodo(n).length).map((n) => n.id as string);
    tiempo.set((x) => ({ ...x, solo: null, plegados: x.solo || con.some((id) => x.plegados.includes(id)) ? [] : con }));
    return true;
  }
  if (c === 'KeyJ' || c === 'KeyK') return irAVecina(c === 'KeyJ' ? -1 : 1), true;
  if (key === 'Home' || key === 'End') return irAL(key === 'Home' ? 0 : duracionL()), true;
  if ((key === 'Backspace' || key === 'Delete') && elegidas) return borrarElegidas(), true;
  if (key === 'Escape') {
    if (elegidas) clavesL.set([]);
    else if (t.solo) tiempo.set((x) => ({ ...x, solo: null }));
    else {
      tiempo.set((x) => ({ ...x, foco: false }));
      return false;
    }
    return true;
  }
  return false;
}
/** ⌘A en la línea de tiempo: los keyframes de lo elegido (o todos). */
function elegirTodas() {
  const { l, sel } = A.ed.get();
  const nodos = [...L.indice(l).values()].map((x) => x.n as Nodo).filter((n) => !sel.length || sel.includes(n.id));
  const [a, b] = [iniL() - 1e-3, iniL() + duracionL() + 1e-3];
  clavesL.set(nodos.flatMap((n) => (L.propsConClavesNodo(n) as PropNodo[]).flatMap((prop) => L.clavesDe(n, prop).filter((k: { t: number }) => k.t >= a && k.t <= b).map((k: { t: number }) => ({ id: n.id, prop, t: k.t })))));
}

function atajo(e: KeyboardEvent, alPonerImagen: () => void): boolean {
  const cmd = e.metaKey || e.ctrlKey;
  const { code: c, shiftKey: may, altKey: alt, key } = e;
  const x = A.ed.get();
  const k = key.toLowerCase();
  if (c === 'Space') {
    if (alt) A.reproducirL();
    else ponerEspacio(true);
    return true;
  }
  if (cmd) {
    if (c === 'KeyZ') {
      if (!may && teclaPluma('atras')) return true;
      if (may) A.rehacerL();
      else A.deshacerL();
      return true;
    }
    if (c === 'KeyC') return alt ? (A.copiarAspecto(), true) : (A.copiarSel(), true);
    if (c === 'KeyV') return alt ? (A.pegarAspecto(), true) : (A.pegar(may), true);
    if (c === 'KeyX') {
      if (A.copiarSel()) A.borrarSel();
      return true;
    }
    if (c === 'KeyD') return A.duplicarSel(), true;
    if (c === 'KeyA') return may ? A.elegir([]) : A.todos(), true;
    if (c === 'KeyG') return may ? A.desagruparSel() : A.agruparSel(alt ? 'marco' : 'grupo'), true;
    if (c === 'KeyE') return aTrazadoSel(), true;
    if (c === 'KeyK' && may) return alPonerImagen(), true;
    if (c === 'KeyH' && may) return A.cambiarSel((n) => L.poner(n, { oculto: n.oculto ? undefined : true }) as Nodo), true;
    if (c === 'KeyL' && may) return A.cambiarSel((n) => L.poner(n, { bloqueado: n.bloqueado ? undefined : true }) as Nodo), true;
    if (key === ']' || c === 'BracketRight') return A.ordenarSel(alt ? 'frente' : 'delante'), true;
    if (key === '[' || c === 'BracketLeft') return A.ordenarSel(alt ? 'fondo' : 'detras'), true;
    if (key === '+' || key === '=' || c === 'NumpadAdd') return A.zoomEn(A.vista.get().z * 1.25), true;
    if (key === '-' || c === 'NumpadSubtract') return A.zoomEn(A.vista.get().z / 1.25), true;
    if (key === '0') return A.zoomEn(1), true;
    if (c === 'Backspace') return A.desagruparSel(), true;
    // ⌘S, ⌘Q, ⌘W…: del menú de la app.
    return false;
  }
  if (alt && !may && ALINEAR[c]) return A.alinearSel(ALINEAR[c]), true;
  if (alt && !key.startsWith('Arrow')) return true;
  if (may && c === 'Digit1') return A.encajar('todo'), true;
  if (may && c === 'Digit2') return A.encajar('seleccion'), true;
  if (may && c === 'Digit0') return A.zoomEn(1), true;
  if (may && c === 'KeyA') return A.autoSel(), true;
  if (may && c === 'KeyH') return A.cambiarDoc((l) => L.voltear(l, x.sel, 'h') as Lamina), true;
  if (may && c === 'KeyV') return A.cambiarDoc((l) => L.voltear(l, x.sel, 'v') as Lamina), true;
  if (may && c === 'KeyL') return elegirHerramienta('flecha'), true;
  if (k === 'escape') {
    if (teclaPluma('fin')) return true;
    if (x.reproduce) A.reproducirL();
    else if (x.degradado || x.puntos) A.ed.set((q) => ({ ...q, puntos: null, degradado: null }));
    else if (x.herramienta !== 'mover') elegirHerramienta('mover');
    else if (x.sel.length) A.elegir([]);
    else A.cerrarLamina();
    return true;
  }
  if (k === 'enter') {
    if (teclaPluma('fin')) return true;
    if (x.puntos) A.ed.set((q) => ({ ...q, puntos: null }));
    else if (may) A.salirAlPadre();
    else A.entrar();
    return true;
  }
  if (k === 'backspace' || k === 'delete') {
    if (!teclaPluma('atras')) A.borrarSel();
    return true;
  }
  if (key.startsWith('Arrow')) {
    const d = may ? 10 : 1;
    const [dx, dy] = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, -d], ArrowDown: [0, d] }[key]!;
    if (x.sel.length) A.empujar(dx, dy);
    return true;
  }
  if (k === 'tab') {
    // Al siguiente (o al anterior) de sus hermanos.
    if (x.sel.length === 1) {
      const n = L.indice(x.l).get(x.sel[0])!;
      const hs = L.hermanos(x.l, n.padre) as Nodo[];
      A.elegir([hs[(n.i + (may ? 1 : -1) + hs.length) % hs.length].id]);
    }
    return true;
  }
  if (/^[0-9]$/.test(key) && !may) {
    if (!x.sel.length) return true;
    // Dos cifras seguidas afinan (4 y 5: 45 %).
    const ahora = performance.now();
    const n = Number(key);
    const v = ahora - cifra.t < 450 ? cifra.n * 10 + n : n === 0 ? 100 : n * 10;
    cifra = { n, t: ahora };
    A.ponerSel({ opacidad: v >= 100 ? undefined : v / 100 });
    return true;
  }
  if (!may && LETRAS[c]) return elegirHerramienta(LETRAS[c]), true;
  return true;
}
