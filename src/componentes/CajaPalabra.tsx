// ⌘T de una o varias palabras de un subtítulo en bloque: con palabras elegidas en el visor (clic en
// una; ⇧ o ⌘ + clic suma más), la caja de siempre (CajaTransformar.tsx) abraza solo a esas palabras.
// Mover, escalar (en proporción) y girar: una sola, alrededor de su centro; varias, en grupo o, con
// «Cada una», cada una alrededor del suyo. Intro acepta, Esc lo deja como estaba, las flechas mueven
// 1 px (⇧ 10 px). Un paso de deshacer por gesto.
//
// Lo que se guarda va en `clip.desplazaPalabras` (shared/palabras.mjs) y lo pinta Bloques.tsx, la misma
// capa que fotografía la exportación. Aquí solo se mide dónde está cada palabra: sin lo que le hace al
// subtítulo su capa (zoom, giro, escena), que va aparte en `C` y se deshace con el puntero.
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { fin, FORMATOS, tiemposDePalabras } from '../../shared/modelo.mjs';
import { devolverPalabras, ESCALA_MAX, ESCALA_MIN, palabraDe, ponerPalabras, transformarPalabras } from '../../shared/palabras.mjs';
import { colgada } from '../../shared/profundidad.mjs';
import { anguloDesde, aplicar, cajaGrupo, dentro, encadenar, escalado, escalarConAsa, esquinasVisibles, IDENTIDAD, invertir, matrizLibre, normalizarGrados, traslacion } from '../../shared/transformar.mjs';
import { almacen, cambiar, cambiarSinPaso, crearAlmacen, marcarPaso, palabrasSel, reloj, useEstado } from '../estado';
import { alCentro, quitarGuias } from '../guias';
import type { Clip } from '../tipos';
import { CURSOR_GIRAR, cursorEscalar, Numero, tipoTransformable } from './CajaTransformar';

type Punto = [number, number];
interface Medida {
  i: number;
  centro: Punto; // px del lienzo, sin la capa del clip
  q: Punto[]; // sus cuatro esquinas
  w: number; // tamaño con el que se ve
  h: number;
  giro: number; // grados
  sigue: number; // px que se mueve en pantalla por cada px que se la desplaza
}
interface Medidas {
  ps: Medida[];
  C: number[]; // la capa del clip: de ahí al lienzo
}

/** Estado de la caja de palabras: activa = con ⌘T (o tras tocar un asa); `antes` = cómo estaba, para Esc. */
const caja = crearAlmacen<{ activa: boolean; antes: Clip | null; cadaUna: boolean }>({ activa: false, antes: null, cadaUna: false });
const useCaja = () => useSyncExternalStore(caja.suscribir, caja.get);
const TODO = { u0: 0, u1: 1, v0: 0, v1: 1 };

/** El subtítulo con palabras elegidas y las que son, si se ve en el segundo `t` y es lo único elegido. */
export function palabrasElegidas(t: number): { c: Clip; idx: number[] } | null {
  const { clip, idx } = palabrasSel.get();
  if (!clip || !idx.length) return null;
  const e = almacen.get();
  if (e.seleccion.length !== 1 || e.seleccion[0] !== clip) return null;
  const c = e.proyecto.clips.find((x) => x.id === clip);
  if (!c?.diseno || c.grafico || tipoTransformable(e.proyecto, c) !== 'texto' || t < c.start - 1e-4 || t >= fin(c) - 1e-4) return null;
  const n = tiemposDePalabras(c).length;
  const suyas = idx.filter((i) => i < n);
  return suyas.length ? { c, idx: suyas } : null;
}

const deCss = (el: Element) => {
  const t = getComputedStyle(el).transform;
  const m = new DOMMatrix(t === 'none' ? '' : t);
  return [m.m11, m.m21, m.m41, m.m12, m.m22, m.m42, m.m14, m.m24, m.m44];
};

/** Mide en el visor las palabras `idx` del clip, ya en su sitio (sin lo que les hace la entrada). */
function medir(c: Clip, idx: number[], t: number): Medidas | null {
  const lienzo = document.querySelector<HTMLElement>('.visor .lienzo');
  const L = lienzo?.getBoundingClientRect();
  if (!lienzo || !L?.width || !L.height) return null;
  const { w: W, h: H } = FORMATOS[almacen.get().proyecto.formato];
  const raices = [...lienzo.querySelectorAll<HTMLElement>(`[data-clip="${CSS.escape(c.id)}"]`)];
  const palabra = (r: HTMLElement, i: number) => [...r.querySelectorAll<HTMLElement>(`[data-palabra="${i}"]`)].find((x) => x.offsetWidth > 0);
  const raiz = raices.find((r) => idx.some((i) => palabra(r, i)));
  if (!raiz || !raiz.offsetWidth) return null;
  const k = raiz.offsetWidth / W;
  const [ox, oy] = getComputedStyle(raiz).transformOrigin.split(' ').map(parseFloat);
  const C = encadenar(escalado(1 / k, 1 / k), traslacion(ox, oy), deCss(raiz), traslacion(-ox, -oy), escalado(k, k));
  const ws = tiemposDePalabras(c) as { s: number }[];
  const local = t - c.start;
  const puesto = raiz.style.transform;
  raiz.style.transform = 'none';
  const ps: Medida[] = [];
  for (const i of idx) {
    const el = palabra(raiz, i);
    if (!el) continue;
    const suyo = el.style.transform;
    el.style.transform = 'none';
    const r0 = el.getBoundingClientRect();
    el.style.transform = el.dataset.reposo ?? suyo;
    const r1 = el.getBoundingClientRect();
    const [a, b, , d, e] = deCss(el);
    el.style.transform = suyo;
    const [w, h] = [(r0.width / L.width) * W, (r0.height / L.height) * H];
    const centro: Punto = [(((r1.left + r1.right) / 2 - L.left) / L.width) * W, (((r1.top + r1.bottom) / 2 - L.top) / L.height) * H];
    const q = ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as Punto[]).map(([x, y]) => [centro[0] + (a * x * w + b * y * h) / 2, centro[1] + (d * x * w + e * y * h) / 2] as Punto);
    // La línea entera, encogida o crecida (al salir): lo que se desplaza la palabra también.
    const linea = el.parentElement ? Math.hypot(deCss(el.parentElement)[0], deCss(el.parentElement)[3]) || 1 : 1;
    const camino = c.profundidad?.camino;
    const calle = camino && local > ws[i].s ? colgada(camino, i, ws[i].s, local).escala : 1;
    ps.push({ i, centro, q, w: w * Math.hypot(a, d), h: h * Math.hypot(b, e), giro: (Math.atan2(d, a) * 180) / Math.PI, sigue: linea * calle });
  }
  raiz.style.transform = puesto;
  return ps.length ? { ps, C } : null;
}

/** Caja de lo elegido: la de una palabra gira con ella; la de varias las abraza a todas. */
const cajaDe = (ps: Medida[]) => (ps.length === 1 ? { bw: Math.max(1, ps[0].w), bh: Math.max(1, ps[0].h), cx: ps[0].centro[0], cy: ps[0].centro[1], sx: 1, sy: 1, giro: ps[0].giro, hom: IDENTIDAD } : cajaGrupo(ps.map((p) => p.q))!);

type Op = Parameters<typeof transformarPalabras>[2];
/** El clip `c` con la operación hecha a las palabras medidas. */
function conOp(c: Clip, m: Medidas, op: Op): Clip {
  const { w: W, h: H } = FORMATOS[almacen.get().proyecto.formato];
  return transformarPalabras(c, Object.fromEntries(m.ps.map((p) => [p.i, p.centro])), op, W, H, Object.fromEntries(m.ps.map((p) => [p.i, p.sigue]))) as Clip;
}
const guardar = (c: Clip, conPaso: boolean) => (conPaso ? cambiar : cambiarSinPaso)((p) => ({ ...p, clips: p.clips.map((x) => (x.id === c.id ? c : x)) }));

/** Del puntero al lienzo sin la capa del clip (px del proyecto). */
function puntero(ev: { clientX: number; clientY: number }, C: number[]): Punto {
  const L = document.querySelector('.visor .lienzo')!.getBoundingClientRect();
  const { w: W, h: H } = FORMATOS[almacen.get().proyecto.formato];
  const Ci = invertir(C) ?? IDENTIDAD;
  return aplicar(Ci, ((ev.clientX - L.left) / L.width) * W, ((ev.clientY - L.top) / L.height) * H) as Punto;
}

/**
 * Un gesto: un paso de deshacer al primer movimiento y luego cambios sin paso, siempre desde cómo
 * estaban. Si se suelta sin haber movido nada, `alClic`.
 */
function gesto(ev: React.PointerEvent, c: Clip, m: Medidas, hacer: (P: Punto, P0: Punto, e: PointerEvent) => Op, alEmpezar?: () => void, alClic?: () => void) {
  const P0 = puntero(ev, m.C);
  let movido = false;
  try {
    (ev.target as HTMLElement).setPointerCapture(ev.pointerId);
  } catch {}
  const mover = (e: PointerEvent) => {
    if (!movido && Math.hypot(e.clientX - ev.clientX, e.clientY - ev.clientY) < 3) return;
    if (!movido) {
      alEmpezar?.();
      marcarPaso();
    }
    movido = true;
    guardar(conOp(c, m, hacer(puntero(e, m.C), P0, e)), false);
  };
  const soltar = () => {
    quitarGuias();
    window.removeEventListener('pointermove', mover);
    window.removeEventListener('pointerup', soltar);
    if (!movido) alClic?.();
  };
  window.addEventListener('pointermove', mover);
  window.addEventListener('pointerup', soltar);
}

/** Arrastrar palabras elegidas sin haber pulsado ⌘T (MoverEnVisor). false si no se pueden medir. */
export function arrastrarPalabras(ev: React.PointerEvent, c: Clip, idx: number[]) {
  const m = medir(c, idx, reloj.get().t);
  if (!m) return false;
  gesto(ev, c, m, (P, P0) => ({ dx: P[0] - P0[0], dy: P[1] - P0[1] }));
  return true;
}

function abrir() {
  const el = palabrasElegidas(reloj.get().t);
  if (!el || reloj.get().reproduciendo) return false;
  if (!caja.get().activa) caja.set((s) => ({ ...s, activa: true, antes: el.c }));
  return true;
}
const aceptar = () => caja.get().activa && caja.set((s) => ({ ...s, activa: false, antes: null }));
function cancelar() {
  const { antes } = caja.get();
  const c = antes && almacen.get().proyecto.clips.find((x) => x.id === antes.id);
  if (antes && c && (JSON.stringify(c.desplazaPalabras) !== JSON.stringify(antes.desplazaPalabras) || JSON.stringify(c.profundidad) !== JSON.stringify(antes.profundidad))) {
    const r: Clip = { ...c, desplazaPalabras: antes.desplazaPalabras, profundidad: antes.profundidad };
    if (!r.desplazaPalabras) delete r.desplazaPalabras;
    if (!r.profundidad) delete r.profundidad;
    guardar(r, true);
  }
  aceptar();
}

/** Teclas con palabras elegidas (antes que las de la caja del clip). true = ya está atendida. */
export function teclaPalabras(e: KeyboardEvent): boolean {
  const k = e.key.toLowerCase();
  const cmd = e.metaKey || e.ctrlKey;
  if (cmd && !e.altKey && !e.shiftKey && (k === 't' || e.code === 'KeyT')) return abrir();
  if (cmd) return false;
  const el = palabrasElegidas(reloj.get().t);
  if (!el) return false;
  if (!caja.get().activa) {
    // Sin la caja abierta, Esc deja de elegir las palabras y el subtítulo sigue elegido.
    if (k === 'escape') palabrasSel.set({ clip: '', idx: [] });
    return k === 'escape';
  }
  if (k === 'enter') aceptar();
  else if (k === 'escape') cancelar();
  else if (k.startsWith('arrow')) {
    const m = medir(el.c, el.idx, reloj.get().t);
    const d = e.shiftKey ? 10 : 1;
    if (m) {
      // Píxeles del lienzo, también con el subtítulo ampliado o girado.
      const [x, y] = m.ps[0].centro;
      const [X, Y] = aplicar(m.C, x, y);
      const [nx, ny] = aplicar(invertir(m.C) ?? IDENTIDAD, X + (k === 'arrowleft' ? -d : k === 'arrowright' ? d : 0), Y + (k === 'arrowup' ? -d : k === 'arrowdown' ? d : 0));
      guardar(conOp(el.c, m, { dx: nx - x, dy: ny - y }), true);
    }
  } else return false;
  return true;
}

/** Elige la palabra del subtítulo que hay bajo el puntero (`sumar`: la suma o la quita de las elegidas). */
function elegirPalabra(ev: { clientX: number; clientY: number }, c: Clip, sumar: boolean) {
  for (const x of document.querySelectorAll<HTMLElement>(`.visor .lienzo [data-clip="${CSS.escape(c.id)}"] [data-palabra]`)) {
    const b = x.getBoundingClientRect();
    if (!b.width || ev.clientX < b.left || ev.clientX > b.right || ev.clientY < b.top || ev.clientY > b.bottom) continue;
    const i = Number(x.dataset.palabra);
    const { idx } = palabrasSel.get();
    const nuevas = !sumar ? [i] : idx.includes(i) ? idx.filter((y) => y !== i) : [...idx, i];
    if (nuevas.length) palabrasSel.set({ clip: c.id, idx: nuevas });
    return true;
  }
  return false;
}

export function CajaPalabras({ c, idx, t }: { c: Clip; idx: number[]; t: number }) {
  const raiz = useRef<HTMLDivElement>(null);
  const proyecto = useEstado((e) => e.proyecto);
  const { activa, cadaUna } = useCaja();
  const [m, setM] = useState<Medidas | null>(null);
  const [pantalla, setPantalla] = useState(1);
  const { w: W, h: H } = FORMATOS[proyecto.formato];

  // Después de cada cambio, con el texto ya colocado y antes de que se vea.
  useLayoutEffect(() => {
    const n = medir(c, idx, t);
    if (JSON.stringify(n) !== JSON.stringify(m)) setM(n);
    const el = document.querySelector<HTMLElement>('.visor .lienzo');
    const r = el?.getBoundingClientRect();
    if (el?.offsetWidth && r?.width) setPantalla(r.width / el.offsetWidth);
  });
  // Al dejar de elegir palabras (o cambiar de subtítulo), lo que estaba en marcha se acepta.
  useEffect(() => () => void aceptar(), [c.id]);

  if (!m) return <div ref={raiz} className="caja-transformar caja-palabras" />;
  const p = cajaDe(m.ps);
  const M = matrizLibre(p);
  const q = esquinasVisibles(M, TODO) as Punto[];
  const alLienzo = (pts: number[][]) => pts.map(([x, y]) => aplicar(m.C, x, y));
  const Q = alLienzo(q);
  const centro = alLienzo([[p.cx, p.cy]])[0];
  const asa = 9 / pantalla;
  const pivote = cadaUna && m.ps.length > 1 ? null : ([p.cx, p.cy] as Punto);

  const empezar = (ev: React.PointerEvent, hacer: Parameters<typeof gesto>[3]) => {
    if (ev.button !== 0) return;
    ev.stopPropagation();
    ev.preventDefault();
    // Las asas de una palabra pequeña pisan a las de al lado: un clic sin mover es para la de debajo.
    const P = { clientX: ev.clientX, clientY: ev.clientY };
    gesto(ev, c, m, hacer, abrir, () => !dentro(q, puntero(P, m.C)) && elegirPalabra(P, c, ev.shiftKey || ev.metaKey));
  };
  const mover = (ev: React.PointerEvent) =>
    empezar(ev, (P, P0, e) => {
      let [dx, dy] = [P[0] - P0[0], P[1] - P0[1]];
      // Imán al centro del lienzo (a 12 px de pantalla), salvo con ⌥.
      const [x, y] = aplicar(m.C, p.cx + dx, p.cy + dy);
      const [ix, iy] = alCentro([x, y], W, H, pantalla, e.altKey);
      if (ix || iy) {
        const [nx, ny] = aplicar(invertir(m.C) ?? IDENTIDAD, x + ix, y + iy);
        [dx, dy] = [nx - p.cx, ny - p.cy];
      }
      return { dx, dy };
    });
  const escalar = (i: number) => (ev: React.PointerEvent) =>
    empezar(ev, (P, _P0, e) => {
      const r = escalarConAsa(M, p, TODO, i, P, { proporcional: true, centro: e.altKey || !pivote });
      return { pivote, f: r.fx, dx: pivote ? r.dx : 0, dy: pivote ? r.dy : 0 };
    });
  const girar = (ev: React.PointerEvent) => {
    const P = puntero(ev, m.C);
    if (dentro(q, P)) return mover(ev);
    const a0 = anguloDesde(p.cx, p.cy, P);
    empezar(ev, (P1, _P0, e) => {
      let g = anguloDesde(p.cx, p.cy, P1) - a0;
      if (e.shiftKey) g = Math.round((g + p.giro) / 15) * 15 - p.giro;
      return { pivote, giro: normalizarGrados(g) };
    });
  };

  const pct = (x: number[]) => ({ left: `${(x[0] / W) * 100}%`, top: `${(x[1] / H) * 100}%` });
  const poligono = (pts: number[][]) => pts.map((x) => `${x[0]},${x[1]}`).join(' ');
  const ws = tiemposDePalabras(c) as { t: string }[];
  return (
    <div
      ref={raiz}
      className={`caja-transformar caja-palabras${activa ? ' activa' : ''}`}
      style={{ ['--asa' as string]: `${asa}px` }}
      onPointerDown={(ev) => {
        // Solo llega aquí con la transformación activa (si no, el fondo no recibe el ratón).
        if (ev.button !== 0) return;
        if ((ev.shiftKey || ev.metaKey) && elegirPalabra(ev, c, true)) return ev.stopPropagation();
        if (dentro(q, puntero(ev, m.C))) return mover(ev);
        ev.stopPropagation();
        aceptar();
      }}
    >
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
        {m.ps.length > 1 && m.ps.map((x) => <polygon key={x.i} points={poligono(alLienzo(x.q))} className="contenido" style={{ strokeWidth: 1 / pantalla }} />)}
        <polygon points={poligono(Q)} className="borde" style={{ strokeWidth: 1.5 / pantalla }} />
      </svg>
      {Q.map((x, i) => (
        <div key={`g${i}`} className="zona-girar" title="Girar (⇧ de 15 en 15°)" style={{ ...pct(x), cursor: CURSOR_GIRAR }} onPointerDown={girar} />
      ))}
      {Q.map((x, i) => (
        <div key={i} className="asa" title="Escalar (⌥ desde el centro)" style={{ ...pct(x), cursor: cursorEscalar((Math.atan2(x[1] - centro[1], x[0] - centro[0]) * 180) / Math.PI) }} onPointerDown={escalar(i)} />
      ))}
      {activa && (
        <div className="barra-transformar" onPointerDown={(e) => e.stopPropagation()} style={{ transform: `scale(${1 / pantalla})` }}>
          <span>{m.ps.length === 1 ? `«${ws[m.ps[0].i]?.t.replace(/\*/g, '')}»` : `${m.ps.length} palabras`}</span>
          {m.ps.length > 1 && (
            <button className={cadaUna ? 'en' : ''} title="Escalar y girar cada palabra alrededor de su centro, en vez de todas juntas" onClick={() => caja.set((s) => ({ ...s, cadaUna: !s.cadaUna }))}>
              Cada una
            </button>
          )}
          <button title="Aceptar (Intro)" onClick={aceptar}>
            Aceptar
          </button>
          <button title="Dejarlo como estaba (Esc)" onClick={cancelar}>
            Cancelar
          </button>
        </div>
      )}
    </div>
  );
}

/** En el editor del bloque: tamaño, giro y sitio de las palabras elegidas en números (con varias, los de la primera; el cambio va a todas). */
export function NumerosPalabra({ c }: { c: Clip }) {
  const sel = useSyncExternalStore(palabrasSel.suscribir, palabrasSel.get);
  const formato = useEstado((e) => e.proyecto.formato);
  const n = tiemposDePalabras(c).length;
  const idx = sel.clip === c.id ? sel.idx.filter((i) => i < n) : [];
  if (!idx.length) return null;
  const { w: W, h: H } = FORMATOS[formato];
  const v = palabraDe(c, idx[0]);
  const poner = (de: (d: ReturnType<typeof palabraDe>) => Partial<ReturnType<typeof palabraDe>>) => guardar(ponerPalabras(c, Object.fromEntries(idx.map((i) => [i, de(palabraDe(c, i))]))) as Clip, true);
  return (
    <>
      <div className="campos-transformar">
        <Numero etiqueta="Tamaño" valor={v.escala * 100} sufijo="%" min={ESCALA_MIN * 100} max={ESCALA_MAX * 100} titulo="Tamaño de la palabra (100 % = el del bloque)" onAplicar={(x) => poner((d) => ({ escala: (d.escala * x) / 100 / v.escala }))} />
        <Numero etiqueta="Rotación" valor={v.giro} dec={1} sufijo="°" min={-360} max={360} titulo="Giro de la palabra, en el sentido de las agujas" onAplicar={(x) => poner((d) => ({ giro: d.giro + x - v.giro }))} />
        <Numero etiqueta="X" valor={v.x * W} sufijo="px" titulo="Cuánto se aparta de su sitio en horizontal" onAplicar={(x) => poner((d) => ({ x: d.x + x / W - v.x }))} />
        <Numero etiqueta="Y" valor={v.y * H} sufijo="px" titulo="Cuánto se aparta de su sitio en vertical" onAplicar={(y) => poner((d) => ({ y: d.y + y / H - v.y }))} />
      </div>
      {idx.some((i) => c.desplazaPalabras?.[i]) && (
        <button className="boton-sec mini" title="A su sitio, a su tamaño y sin giro" onClick={() => guardar(devolverPalabras(c, idx.map(String)) as Clip, true)}>
          Restablecer {idx.length > 1 ? 'las elegidas' : 'esta palabra'}
        </button>
      )}
    </>
  );
}
