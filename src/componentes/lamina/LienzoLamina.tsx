// El lienzo del editor de diseño: el dibujo (Lamina.tsx, el mismo que se exporta) sobre la foto del fotograma, y
// encima, en px de la pantalla, la selección, los tiradores, las guías y todo lo que se arrastra. Las cuentas son
// de shared/lamina.mjs; aquí solo se traduce el ratón.
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import * as L from '../../../shared/lamina.mjs';
import * as Pose from '../../../shared/pose-lamina.mjs';
import { ZONA_SEGURA_REEL } from '../../../shared/modelo.mjs';
import { almacen, crearAlmacen } from '../../estado';
import { abierta, aClaves, alCambiarHueco, alEscribir, cambiarDoc, duplicados, ed, editarPuntos, elegir, encajar, encima, enVivo, escribir, finEscribir, finGesto, fondo, llevarA, medir, moverA, moverPuntos, paso, ponerImagenes, ponerPuntos, traerImagenes, vista, ZOOM, type HerramientaL, type TrazosPx } from '../../lamina';
import { ahoraL, duracionL, fpsL, iniL, instanteL, posada, relojL, tiempo } from '../../lineaLamina';
import type { Lamina as Documento, Nodo, PuntoPluma } from '../../tipos';
import { Lamina } from './Lamina';
import { Trayectoria } from './Trayectoria';

type XY = [number, number];
type Caja = { x: number; y: number; w: number; h: number };
type Guia = { eje: 'x' | 'y'; en: number; de: number; a: number };
/** Lo que se ve mientras dura un gesto (no es del documento). */
const gestoVacio = { guias: [] as Guia[], marco: null as Caja | null, etiqueta: '' as string, moviendo: false, pluma: null as { puntos: PuntoPluma[]; raton: XY | null; cierra: boolean } | null };
export const gesto = crearAlmacen(gestoVacio);
const teclas = crearAlmacen({ alt: false, espacio: false });
/** ¿Se está dibujando con la pluma? (⌘Z y Supr quitan el último punto; Intro o Esc la acaban). */
export function teclaPluma(que: 'atras' | 'fin') {
  const p = gesto.get().pluma;
  if (!p) return false;
  if (que === 'fin') acabarPluma(false);
  else gesto.set((g) => ({ ...g, pluma: p.puntos.length > 1 ? { ...p, puntos: p.puntos.slice(0, -1) } : null }));
  return true;
}
export const ponerEspacio = (si: boolean) => teclas.set((t) => (t.espacio === si ? t : { ...t, espacio: si }));

const DIBUJAN: HerramientaL[] = ['marco', 'rect', 'elipse', 'poligono', 'estrella', 'linea', 'flecha', 'texto'];
/** ¿Es la segunda pulsación de un doble clic? (los pointerdown no lo dicen). Se pregunta una vez por pulsación. */
let ultima = { t: -1e9, x: 0, y: 0 };
function esDoble(ev: React.PointerEvent) {
  const si = ev.timeStamp - ultima.t < 420 && Math.hypot(ev.clientX - ultima.x, ev.clientY - ultima.y) < 5;
  ultima = si ? { t: -1e9, x: 0, y: 0 } : { t: ev.timeStamp, x: ev.clientX, y: ev.clientY };
  return si;
}
const enPantalla = (v: { x: number; y: number; z: number }, [x, y]: number[]): XY => [x * v.z + v.x, y * v.z + v.y];
const pts = (ps: number[][]) => ps.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
const num = (x: number) => String(L.red(x, 1)).replace('.', ',');

/** Acaba el trazado que se estaba dibujando y lo pone en el documento. */
function acabarPluma(cerrado: boolean) {
  const p = gesto.get().pluma;
  gesto.set((g) => ({ ...g, pluma: null }));
  if (!p || p.puntos.length < 2) return;
  const n = L.conPuntos(L.crearNodo('trazado', { ancho: 0, alto: 0 }), [{ cerrado, puntos: p.puntos }]) as Nodo;
  const q = p.puntos[0];
  cambiarDoc((l) => llevarA(L.insertar(l, [n]) as Documento, [n.id], L.marcoEn(posada(l), q.x, q.y) as string | null, Infinity, true), { sel: [n.id] });
}

export function LienzoLamina() {
  const caja = useRef<HTMLDivElement>(null);
  const v = useSyncExternalStore(vista.suscribir, vista.get);
  const e = useSyncExternalStore(ed.suscribir, ed.get);
  const f = useSyncExternalStore(fondo.suscribir, fondo.get);
  const a = useSyncExternalStore(abierta.suscribir, abierta.get)!;
  const tk = useSyncExternalStore(teclas.suscribir, teclas.get);
  const g = useSyncExternalStore(gesto.suscribir, gesto.get);
  const { l } = e;
  // El instante que se enseña (null: el diseño tal cual). En marcha, solo se repinta Reproduce.
  useSyncExternalStore(tiempo.suscribir, () => tiempo.get().abierta);
  const graba = useSyncExternalStore(tiempo.suscribir, () => tiempo.get().graba);
  const enTiempo = instanteL(l) !== null;
  const t = useSyncExternalStore(relojL.suscribir, () => (e.reproduce || !enTiempo ? null : relojL.get()));
  const lp = e.reproduce ? l : posada(l);

  // Al abrir, el lienzo entero a la vista.
  useLayoutEffect(() => {
    encajar('todo');
    const ro = new ResizeObserver(alCambiarHueco);
    ro.observe(caja.current!);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    const el = caja.current!;
    const rueda = (ev: WheelEvent) => {
      ev.preventDefault();
      const b = el.getBoundingClientRect();
      if (ev.ctrlKey || ev.metaKey) {
        // Con ⌘ o pellizcando, hacia el puntero.
        const k = Math.exp(-Math.max(-60, Math.min(60, ev.deltaY)) * (ev.ctrlKey && !ev.metaKey ? 0.012 : 0.006));
        const [x, y] = [ev.clientX - b.left, ev.clientY - b.top];
        vista.set((w) => {
          const z = Math.min(ZOOM.max, Math.max(ZOOM.min, w.z * k));
          return { z, x: x - ((x - w.x) / w.z) * z, y: y - ((y - w.y) / w.z) * z };
        });
      } else vista.set((w) => ({ ...w, x: w.x - (ev.shiftKey && !ev.deltaX ? ev.deltaY : ev.deltaX), y: w.y - (ev.shiftKey && !ev.deltaX ? 0 : ev.deltaY) }));
    };
    el.addEventListener('wheel', rueda, { passive: false });
    const alt = (ev: KeyboardEvent) => teclas.set((t) => (t.alt === ev.altKey ? t : { ...t, alt: ev.altKey }));
    const fuera = () => teclas.set({ alt: false, espacio: false });
    window.addEventListener('keydown', alt, true);
    window.addEventListener('keyup', alt, true);
    window.addEventListener('blur', fuera);
    return () => {
      el.removeEventListener('wheel', rueda);
      window.removeEventListener('keydown', alt, true);
      window.removeEventListener('keyup', alt, true);
      window.removeEventListener('blur', fuera);
      gesto.set(gestoVacio);
      fuera();
    };
  }, []);

  const doc = (ev: { clientX: number; clientY: number }): XY => {
    const b = caja.current!.getBoundingClientRect();
    const w = vista.get();
    return [(ev.clientX - b.left - w.x) / w.z, (ev.clientY - b.top - w.y) / w.z];
  };
  const tol = () => 4 / vista.get().z;
  const limpiarGesto = () => gesto.set((x) => ({ ...x, guias: [], marco: null, etiqueta: '', moviendo: false }));
  /** Sigue el ratón hasta soltarlo: `alMover(P, ev, dP)` en px del diseño, a partir de 3 px de pantalla. */
  const seguir = (ev: React.PointerEvent, alMover: (P: XY, m: PointerEvent, d: XY) => void, alSoltar?: (movido: boolean, m: PointerEvent) => void, umbral = 3) => {
    const P0 = doc(ev);
    let movido = false;
    let ultimo: PointerEvent | null = null;
    let raf = 0;
    const dar = () => {
      raf = 0;
      if (!ultimo) return;
      const P = doc(ultimo);
      alMover(P, ultimo, [P[0] - P0[0], P[1] - P0[1]]);
    };
    const mm = (m: PointerEvent) => {
      if (!movido && Math.hypot(m.clientX - ev.clientX, m.clientY - ev.clientY) < umbral) return;
      movido = true;
      ultimo = m;
      // Una cuenta por fotograma, aunque el ratón mande más.
      if (!raf) raf = requestAnimationFrame(dar);
    };
    // Soltar o tocar ⇧ y ⌥ a mitad del arrastre se nota sin mover el ratón.
    const tecla = (k: KeyboardEvent) => {
      if (!movido || !ultimo || !['Shift', 'Alt', 'Meta', 'Control'].includes(k.key)) return;
      const u = ultimo;
      ultimo = new PointerEvent('pointermove', { clientX: u.clientX, clientY: u.clientY, shiftKey: k.shiftKey, altKey: k.altKey, metaKey: k.metaKey, ctrlKey: k.ctrlKey });
      if (!raf) raf = requestAnimationFrame(dar);
    };
    const fin = (m: PointerEvent) => {
      window.removeEventListener('pointermove', mm);
      window.removeEventListener('pointerup', fin);
      window.removeEventListener('pointercancel', fin);
      window.removeEventListener('keydown', tecla);
      window.removeEventListener('keyup', tecla);
      if (raf) {
        cancelAnimationFrame(raf);
        dar();
      }
      limpiarGesto();
      alSoltar?.(movido, m);
    };
    window.addEventListener('pointermove', mm);
    window.addEventListener('pointerup', fin);
    window.addEventListener('pointercancel', fin);
    window.addEventListener('keydown', tecla);
    window.addEventListener('keyup', tecla);
  };

  // ── Mover ──────────────────────────────────────────────────────────
  const marcoPadre = (d: Documento, id: string | null): string | null => {
    let x = id ? L.indice(d).get(id) : null;
    while (x && x.n.tipo !== 'marco') x = x.padre ? L.indice(d).get(x.padre) : null;
    return x?.n.id ?? null;
  };
  const arrastrar = (ev: React.PointerEvent, alSoltarQuieto?: () => void) => {
    let base: { l: Documento; lp: Documento; ids: string[]; caja: Caja; padre: string | null; copia: boolean; claves: boolean } | null = null;
    const l0 = ed.get().l;
    const sel0 = L.raices(l0, ed.get().sel) as string[];
    const preparar = (copia: boolean) => {
      const [d, ids] = copia ? duplicados(l0, sel0) : [l0, sel0];
      base = { l: d, lp: posada(d), ids, caja: L.cajaDe(posada(l0), sel0)!, padre: L.indice(l0).get(sel0[0])!.padre, copia, claves: aClaves(d, ids) };
    };
    seguir(
      ev,
      (P, m, [dx, dy]) => {
        if (!sel0.length) return;
        if (!base) paso();
        if (!base || base.copia !== m.altKey) preparar(m.altKey);
        const b = base!;
        const recto = m.shiftKey ? (Math.abs(dx) > Math.abs(dy) ? 'x' : 'y') : '';
        if (recto === 'x') dy = 0;
        if (recto === 'y') dx = 0;
        let guias: Guia[] = [];
        const puesta = { ...b.caja, x: b.caja.x + dx, y: b.caja.y + dy };
        if (!m.metaKey) {
          const i = L.imanes(b.lp, b.ids, puesta, 6 / vista.get().z);
          const enX = i.guias.some((q: Guia) => q.eje === 'x');
          const enY = i.guias.some((q: Guia) => q.eje === 'y');
          // Sin imán, a píxeles enteros.
          dx += enX ? i.dx : Math.round(puesta.x) - puesta.x;
          dy += enY ? i.dy : Math.round(puesta.y) - puesta.y;
          guias = i.guias as Guia[];
          if (recto === 'x') dy = 0;
          if (recto === 'y') dx = 0;
        }
        let q = moverA(b.l, b.ids, dx, dy);
        // Se suelta en el marco que haya debajo; con auto layout, en su sitio entre los hermanos. Lo que se mueve con
        // keyframes sigue siendo de quien es: pasar por encima de un marco no lo mete dentro.
        const destino = b.claves ? marcoPadre(b.l, b.padre) : (L.marcoEn(posada(q), P[0], P[1], b.ids) as string | null);
        const suyo = marcoPadre(b.l, b.padre);
        const marco = destino ? (L.buscar(q, destino) as Nodo) : null;
        const suelto = b.ids.every((id) => (L.buscar(b.l, id) as Nodo).suelto);
        if (!b.claves && marco?.auto && !suelto) {
          q = llevarA(q, b.ids, destino, L.sitioEnAuto(posada(q), destino, b.ids, P) as number);
          guias = [];
        } else if (!b.claves && destino !== suyo) q = llevarA(q, b.ids, destino);
        enVivo(q, b.ids);
        gesto.set((x) => ({ ...x, guias, moviendo: true }));
      },
      (movido) => {
        if (movido && base) finGesto();
        else if (!movido) alSoltarQuieto?.();
      },
    );
  };

  // ── Estirar, girar, radio y extremos ───────────────────────────────
  const estirar = (ev: React.PointerEvent, ax: number, ay: number) => {
    ev.stopPropagation();
    const l0 = ed.get().l;
    const lp0 = posada(l0);
    const en = ahoraL(l0);
    const ids = L.raices(l0, ed.get().sel) as string[];
    const uno = ids.length === 1 ? L.indice(lp0).get(ids[0])! : null;
    const caja0 = uno ? null : L.cajaDe(lp0, ids);
    const recto = !uno || (!uno.M[1] && uno.M[0] > 0 && uno.M[3] > 0);
    const c0 = caja0 ?? L.cajaMundo(lp0, ids[0])!;
    // Al animar la escala, una letra, una foto o un grupo no se deforman (⇧, sí).
    const entero = !!uno && (uno.n.fijaRazon || ((en.graba || L.tieneClave(uno.n, 'escala')) && ['texto', 'imagen', 'grupo'].includes(uno.n.tipo)));
    let hecho = false;
    seguir(
      ev,
      (_P, m, [dx, dy]) => {
        if (!hecho) paso();
        hecho = true;
        const op = { proporcion: m.shiftKey !== entero, centro: m.altKey, escalar: ed.get().herramienta === 'escalar' };
        let guias: Guia[] = [];
        if (recto && !m.metaKey && !op.proporcion && !op.escalar) {
          // El borde que se mueve, a los imanes o a píxeles enteros.
          const borde = { x: c0.x + (ax === 1 ? c0.w : 0) + dx, y: c0.y + (ay === 1 ? c0.h : 0) + dy, w: 0, h: 0 };
          const i = L.imanes(lp0, ids, borde, 6 / vista.get().z, { x: ax === 0.5 ? [] : [0], y: ay === 0.5 ? [] : [0] });
          guias = i.guias as Guia[];
          dx += guias.some((q) => q.eje === 'x') ? i.dx : Math.round(borde.x) - borde.x;
          dy += guias.some((q) => q.eje === 'y') ? i.dy : Math.round(borde.y) - borde.y;
        }
        enVivo((lp0 === l0 && !en.graba ? L.estirar(l0, ids, ax, ay, dx, dy, op) : Pose.estirarEn(l0, lp0, ids, ax, ay, dx, dy, op, en)) as Documento);
        gesto.set((x) => ({ ...x, guias }));
      },
      (movido) => movido && finGesto(),
    );
  };
  const girar = (ev: React.PointerEvent) => {
    ev.stopPropagation();
    const l0 = ed.get().l;
    const lp0 = posada(l0);
    const en = ahoraL(l0);
    const ids = L.raices(l0, ed.get().sel) as string[];
    const c = Pose.centroGiro(lp0, ids);
    const [x0, y0] = doc(ev);
    const a0 = Math.atan2(y0 - c[1], x0 - c[0]);
    const g0 = ids.length === 1 ? (Pose.vistaNodo(L.buscar(l0, ids[0]), en.T) as Nodo).giro ?? 0 : 0;
    let dAntes = 0;
    let hecho = false;
    seguir(
      ev,
      (P, m) => {
        if (!hecho) paso();
        hecho = true;
        let d = ((Math.atan2(P[1] - c[1], P[0] - c[0]) - a0) * 180) / Math.PI;
        // Animando, dar más de una vuelta con el ratón son más de 360°.
        d += Math.round((dAntes - d) / 360) * 360;
        dAntes = d;
        d = m.shiftKey ? Math.round((g0 + d) / 15) * 15 - g0 : Math.round((g0 + d) * 10) / 10 - g0;
        enVivo((lp0 === l0 && !en.graba && !L.buscar(l0, ids[0])?.ancla ? L.girar(l0, ids, d, c) : Pose.girarEn(l0, lp0, ids, d, c, en)) as Documento);
        const x = en.T !== null ? g0 + d : (((g0 + d + 180) % 360) + 360) % 360 - 180;
        gesto.set((q) => ({ ...q, etiqueta: `${num(x)}°` }));
      },
      (movido) => movido && finGesto(),
    );
  };
  const radio = (ev: React.PointerEvent, esquina: number) => {
    ev.stopPropagation();
    const l0 = ed.get().l;
    const id = ed.get().sel[0];
    const { n, M } = L.indice(posada(l0)).get(id)!;
    const Mi = L.inversa(M);
    let hecho = false;
    seguir(ev, (P, m) => {
      if (!hecho) paso();
      hecho = true;
      const [x, y] = L.punto(Mi, ...P);
      const [a, b] = [esquina === 1 || esquina === 2 ? n.ancho - x : x, esquina > 1 ? n.alto - y : y];
      const r = Math.round(Math.max(0, Math.min(Math.min(a, b), Math.min(n.ancho, n.alto) / 2)));
      const antes = L.radiosQueCaben(n.radio ?? 0, n.ancho, n.alto) as number[];
      const nuevo = m.altKey ? antes.map((q, i) => (i === esquina ? r : q)) : r;
      enVivo(Pose.cambiarEnVista(l0, [id], ahoraL(l0), (q: Nodo) => L.poner(q, { radio: nuevo || undefined })) as Documento);
      gesto.set((q) => ({ ...q, etiqueta: `Radio ${r}` }));
    }, (movido) => movido && finGesto());
  };
  const extremo = (ev: React.PointerEvent, cual: number) => {
    ev.stopPropagation();
    const l0 = ed.get().l;
    const id = ed.get().sel[0];
    const lp0 = posada(l0);
    const en = ahoraL(l0);
    const ex = L.extremos(lp0, id)! as XY[];
    let hecho = false;
    seguir(ev, (P, m) => {
      if (!hecho) paso();
      hecho = true;
      const otro = ex[1 - cual];
      const q = m.shiftKey ? aCuarenta(otro, P) : ([Math.round(P[0]), Math.round(P[1])] as XY);
      const [a1, b1] = (cual ? [otro, q] : [q, otro]) as [XY, XY];
      enVivo((lp0 === l0 && !en.graba ? L.ponerExtremos(l0, id, a1, b1) : Pose.ponerExtremosEn(l0, lp0, id, a1, b1, en)) as Documento);
    }, (movido) => movido && finGesto());
  };

  // ── Dibujar ────────────────────────────────────────────────────────
  const dibujar = (ev: React.PointerEvent, h: HerramientaL) => {
    const l0 = ed.get().l;
    const lp0 = posada(l0);
    const padre = L.marcoEn(lp0, ...doc(ev)) as string | null;
    const tipo = h === 'flecha' ? 'linea' : (h as Nodo['tipo']);
    let P0 = doc(ev);
    const i0 = L.imanes(lp0, [], { x: P0[0], y: P0[1], w: 0, h: 0 }, 5 / vista.get().z, { x: [0], y: [0] });
    P0 = [Math.round(P0[0] + i0.dx), Math.round(P0[1] + i0.dy)];
    const id = L.idNodo();
    const poner = (n: Nodo) => {
      enVivo(llevarA(L.insertar(l0, [n]) as Documento, [n.id], padre, Infinity, true), [n.id]);
    };
    let hecho = false;
    seguir(
      ev,
      (P, m) => {
        if (!hecho) paso();
        hecho = true;
        if (tipo === 'linea') {
          const q = m.shiftKey ? aCuarenta(P0, P) : ([Math.round(P[0]), Math.round(P[1])] as XY);
          const n = L.crearNodo('linea', { id, ...(h === 'flecha' ? { puntaFin: 'flecha' } : {}) }) as Nodo;
          const d = L.ponerExtremos(L.insertar(l0, [n]), id, P0, q);
          enVivo(llevarA(d as Documento, [id], padre, Infinity, true), [id]);
          return;
        }
        let guias: Guia[] = [];
        let [x, y] = [Math.round(P[0]), Math.round(P[1])];
        if (!m.metaKey && !m.shiftKey) {
          const i = L.imanes(lp0, [], { x: P[0], y: P[1], w: 0, h: 0 }, 6 / vista.get().z, { x: [0], y: [0] });
          guias = i.guias as Guia[];
          if (guias.some((q) => q.eje === 'x')) x = P[0] + i.dx;
          if (guias.some((q) => q.eje === 'y')) y = P[1] + i.dy;
        }
        let [dx, dy] = [x - P0[0], y - P0[1]];
        if (m.shiftKey && tipo !== 'texto') {
          const s = Math.max(Math.abs(dx), Math.abs(dy));
          [dx, dy] = [Math.sign(dx || 1) * s, Math.sign(dy || 1) * s];
        }
        const [w, al] = [Math.max(1, Math.abs(dx) * (m.altKey ? 2 : 1)), Math.max(1, Math.abs(dy) * (m.altKey ? 2 : 1))];
        const [X, Y] = m.altKey ? [P0[0] - w / 2, P0[1] - al / 2] : [Math.min(P0[0], P0[0] + dx), Math.min(P0[1], P0[1] + dy)];
        poner(L.crearNodo(tipo, { id, x: X, y: Y, ancho: w, alto: al, ...(tipo === 'texto' ? { modo: 'fijo', texto: '' } : {}) }) as Nodo);
        gesto.set((q) => ({ ...q, guias }));
      },
      (movido) => {
        if (!movido) {
          // Un clic: la figura a su tamaño de fábrica.
          paso();
          if (tipo === 'linea') {
            const d = L.ponerExtremos(L.insertar(l0, [L.crearNodo('linea', { id, ...(h === 'flecha' ? { puntaFin: 'flecha' } : {}) })]), id, P0, [P0[0] + 200, P0[1]]);
            enVivo(llevarA(d as Documento, [id], padre, Infinity, true), [id]);
          } else poner(L.crearNodo(tipo, { id, x: P0[0], y: tipo === 'texto' ? P0[1] - 38 : P0[1], ...(tipo === 'texto' ? {} : { ancho: 200, alto: 200 }) }) as Nodo);
        } else if (tipo === 'marco') {
          // Un marco dibujado alrededor de algo se lo queda dentro.
          const d = ed.get().l;
          const k = L.cajaMundo(posada(d), id)!;
          const suyos = (L.hermanos(l0, padre) as Nodo[]).filter((h) => {
            const c = L.cajaMundo(lp0, h.id)!;
            return !h.bloqueado && c.x >= k.x - 0.01 && c.y >= k.y - 0.01 && c.x + c.w <= k.x + k.w + 0.01 && c.y + c.h <= k.y + k.h + 0.01;
          }).map((h) => h.id);
          if (suyos.length && !(padre && (L.buscar(d, padre) as Nodo).auto)) enVivo(llevarA(d, suyos, id), [id]);
        } else if (tipo === 'texto') enVivo(L.cambiarProps(ed.get().l, [id], { modo: 'alto' }) as Documento, [id]);
        ed.set((x) => ({ ...x, herramienta: 'mover' }));
        if (tipo === 'texto') escribir(id);
        finGesto();
      },
    );
  };
  const pluma = (ev: React.PointerEvent) => {
    const P = doc(ev);
    const p = gesto.get().pluma;
    const v0 = vista.get();
    const cierra = !!p && p.puntos.length > 1 && Math.hypot(P[0] - p.puntos[0].x, P[1] - p.puntos[0].y) < 8 / v0.z;
    const u = p?.puntos[p.puntos.length - 1];
    const [x, y] = cierra ? [p!.puntos[0].x, p!.puntos[0].y] : ev.shiftKey && u ? aCuarenta([u.x, u.y], P) : [Math.round(P[0]), Math.round(P[1])];
    const puntos = cierra ? p!.puntos : [...(p?.puntos ?? []), { x, y, ax: 0, ay: 0, bx: 0, by: 0 }];
    if (!p) elegir([]);
    gesto.set((q) => ({ ...q, pluma: { puntos, raton: null, cierra } }));
    const i = cierra ? 0 : puntos.length - 1;
    // Arrastrar al poner un punto saca sus tiradores.
    seguir(
      ev,
      (Q, m) => {
        const [bx, by] = m.shiftKey ? ((c) => [c[0] - x, c[1] - y])(aCuarenta([x, y], Q)) : [Q[0] - x, Q[1] - y];
        const b = gesto.get().pluma;
        if (!b) return;
        gesto.set((q) => ({ ...q, pluma: { ...b, puntos: b.puntos.map((k, j) => (j === i ? { ...k, ax: -bx, ay: -by, ...(cierra ? {} : { bx, by }) } : k)) } }));
      },
      () => cierra && acabarPluma(true),
    );
  };

  // ── Elegir ─────────────────────────────────────────────────────────
  const alPulsar = (ev: React.PointerEvent) => {
    if (ev.button === 1 || (ev.button === 0 && (teclas.get().espacio || ed.get().herramienta === 'mano'))) {
      const v0 = vista.get();
      const [x0, y0] = [ev.clientX, ev.clientY];
      const mm = (m: PointerEvent) => vista.set({ ...v0, x: v0.x + m.clientX - x0, y: v0.y + m.clientY - y0 });
      const fin = () => {
        window.removeEventListener('pointermove', mm);
        window.removeEventListener('pointerup', fin);
      };
      window.addEventListener('pointermove', mm);
      window.addEventListener('pointerup', fin);
      return;
    }
    if (ev.button !== 0) return;
    if (ed.get().escribe) finEscribir();
    if (ed.get().reproduce) ed.set((x) => ({ ...x, reproduce: false }));
    (document.activeElement as HTMLElement | null)?.blur?.();
    ev.preventDefault();
    const { herramienta: h, puntos, sel } = ed.get();
    if (h === 'pluma') return pluma(ev);
    if (DIBUJAN.includes(h)) return dibujar(ev, h);
    const d = posada(ed.get().l);
    const P = doc(ev);
    const dos = esDoble(ev);
    if (puntos) {
      if (dos) {
        // Doble clic en la línea: un punto nuevo ahí.
        const x = L.indice(d).get(puntos.id)!;
        const [a0, b0] = L.punto(L.inversa(x.M), ...P);
        const c = L.tramoCerca(x.n, a0, b0);
        if (c && c.d < 8 / vista.get().z) {
          const trazos = L.puntosPx(x.n).map((t, k) => (k === c.t ? L.meterPunto(t, c.i, c.u) : t));
          cambiarDoc((q) => ponerPuntos(q, puntos.id, trazos as TrazosPx));
          ed.set((q) => ({ ...q, puntos: { id: puntos.id, sel: [`${c.t}.${c.i + 1}`] } }));
          return;
        }
      }
      return marquesina(ev, (r) => {
        const x = L.indice(posada(ed.get().l)).get(puntos.id)!;
        const s = L.puntosPx(x.n).flatMap((t, k) => t.puntos.map((p, i) => ({ k: `${k}.${i}`, q: L.punto(x.M, p.x, p.y) }))).filter(({ q }) => q[0] >= r.x && q[0] <= r.x + r.w && q[1] >= r.y && q[1] <= r.y + r.h);
        ed.set((q) => ({ ...q, puntos: { id: puntos.id, sel: s.map((y) => y.k) } }));
      }, () => {
        // Un clic fuera del trazado sale de editarlo.
        const x = L.indice(d).get(puntos.id)!;
        const [a0, b0] = L.punto(L.inversa(x.M), ...P);
        const c = L.tramoCerca(x.n, a0, b0);
        ed.set((q) => ({ ...q, puntos: c && c.d < 12 / vista.get().z ? { ...puntos, sel: [] } : null }));
      });
    }
    const ruta = L.rutaEn(d, ...P, tol()) as string[];
    const id = L.elegible(d, ruta, sel, ev.metaKey) as string | null;
    if (dos && ruta.length && !ev.metaKey && !ev.shiftKey) {
      // Doble clic: un nivel más adentro; en el fondo, a escribir o a tocar los puntos.
      const nivel = ruta.findIndex((x) => sel.includes(x));
      const dentro = ruta[nivel + 1];
      const n = L.buscar(d, ruta[Math.max(0, nivel)]) as Nodo;
      if (nivel >= 0 && dentro) {
        elegir([dentro]);
        return arrastrar(ev);
      }
      if (n.tipo === 'texto') return escribir(n.id);
      if (n.tipo === 'trazado') return editarPuntos(n.id);
    }
    if (!id) {
      // Lo elegido se arrastra también por sus huecos (un grupo, un texto entre letras).
      const k = sel.length && !ev.shiftKey ? L.cajaDe(d, sel) : null;
      if (k && sel.length === 1 && dentroDeCaja(d, sel[0], P)) return arrastrar(ev, () => elegir([]));
      const antes = ev.shiftKey ? sel : [];
      if (!ev.shiftKey) elegir([]);
      // Si se empieza dentro de donde se estaba trabajando, coge lo de ahí; si no, lo de fuera.
      const padre = sel.length ? L.indice(d).get(sel[0])?.padre ?? null : null;
      const contenedor = padre && dentroDeCaja(d, padre, P) ? padre : null;
      return marquesina(ev, (r, m) => {
        const s = L.enRectangulo(d, r, contenedor, m.metaKey) as string[];
        elegir([...new Set([...antes, ...s])]);
      });
    }
    if (ev.shiftKey) {
      elegir(sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]);
      return;
    }
    const estaba = sel.includes(id) || (sel.length === 1 && ruta.includes(sel[0]) && !ev.metaKey);
    if (!estaba) elegir([id]);
    // Con varios elegidos, un clic sin arrastrar se queda con ese.
    arrastrar(ev, () => estaba && sel.length > 1 && elegir([id]));
  };
  const marquesina = (ev: React.PointerEvent, alElegir: (r: Caja, m: PointerEvent) => void, quieto?: () => void) => {
    const P0 = doc(ev);
    seguir(ev, (P, m) => {
      const r = { x: Math.min(P0[0], P[0]), y: Math.min(P0[1], P[1]), w: Math.abs(P[0] - P0[0]), h: Math.abs(P[1] - P0[1]) };
      gesto.set((q) => ({ ...q, marco: r }));
      alElegir(r, m);
    }, (movido) => !movido && quieto?.());
  };
  const alPasar = (ev: React.PointerEvent) => {
    if (ev.buttons) return;
    const { herramienta: h, puntos, sel, escribe } = ed.get();
    const P = doc(ev);
    const p = gesto.get().pluma;
    if (p) {
      const cierra = p.puntos.length > 1 && Math.hypot(P[0] - p.puntos[0].x, P[1] - p.puntos[0].y) < 8 / vista.get().z;
      const u = p.puntos[p.puntos.length - 1];
      gesto.set((q) => ({ ...q, pluma: { ...p, raton: cierra ? [p.puntos[0].x, p.puntos[0].y] : ev.shiftKey ? aCuarenta([u.x, u.y], P) : P, cierra } }));
    }
    const id = (h !== 'mover' && h !== 'escalar') || puntos || escribe ? null : (L.elegible(posada(ed.get().l), L.rutaEn(posada(ed.get().l), ...P, tol()), sel, ev.metaKey) as string | null);
    if (id !== encima.get()) encima.set(id);
  };

  const soltarArchivos = async (ev: React.DragEvent) => {
    ev.preventDefault();
    const P = doc(ev);
    const rutas = [...ev.dataTransfer.files].map((x) => window.film.rutaDeArchivo(x)).filter((r) => /\.(jpe?g|png|webp|heic)$/i.test(r));
    ponerImagenes(await traerImagenes(rutas), P);
  };

  const cursor = tk.espacio || e.herramienta === 'mano' ? 'grab' : e.herramienta === 'pluma' || DIBUJAN.includes(e.herramienta) ? 'crosshair' : 'default';
  const zona = f.zona && almacen.get().proyecto.formato === '9:16' ? ZONA_SEGURA_REEL : null;
  return (
    <div ref={caja} className={`lm-lienzo${graba ? ' graba' : ''}`} style={{ cursor }} onPointerDown={alPulsar} onPointerMove={alPasar} onPointerLeave={() => encima.set(null)} onDragOver={(ev) => ev.preventDefault()} onDrop={soltarArchivos}>
      <div className="lm-escena" style={{ width: l.ancho, height: l.alto, transform: `translate(${v.x}px, ${v.y}px) scale(${v.z})` }}>
        <div className={`lm-papel${a.foto && f.visible ? '' : ' damero'}`} style={{ backgroundSize: a.foto && f.visible ? undefined : `${16 / v.z}px ${16 / v.z}px` }}>
          {a.foto && f.visible && <img src={a.foto} alt="" draggable={false} style={{ opacity: f.opacidad }} />}
        </div>
        {e.reproduce ? <Reproduce l={l} /> : <Lamina l={l} t={t} dur={duracionL()} ini={iniL()} sin={e.escribe} />}
        {zona && (
          <div className="lm-zona">
            <div style={{ left: 0, right: 0, top: 0, height: zona.arriba }} />
            <div style={{ left: 0, right: 0, bottom: 0, height: zona.abajo }} />
            <div style={{ right: 0, width: zona.derecha, top: zona.arriba, bottom: zona.abajo }} />
          </div>
        )}
        {e.escribe && <Escribe l={lp} id={e.escribe} />}
      </div>
      {!e.reproduce && (
        <Encima l={lp} v={v} g={g} alt={tk.alt} estirar={estirar} girar={girar} radio={radio} extremo={extremo} seguir={seguir} doc={doc} />
      )}
      {graba && !e.reproduce && (
        <span className="lm-grabando">
          <i /> Grabando keyframes en {t === null ? '' : t.toFixed(2).replace('.', ',')} s · G para parar
        </span>
      )}
    </div>
  );
}

const dentroDeCaja = (l: Documento, id: string, P: XY) => {
  const x = L.indice(l).get(id);
  if (!x) return false;
  const [a, b] = L.punto(L.inversa(x.M), ...P);
  const k = (x.n.pose?.caja ?? { x: 0, y: 0, w: x.n.ancho, h: x.n.alto }) as Caja;
  return a >= k.x && b >= k.y && a <= k.x + k.w && b <= k.y + k.h;
};
/** El punto P llevado a la recta más cercana de 45° en 45° desde O. */
function aCuarenta(O: XY, P: XY): XY {
  const [dx, dy] = [P[0] - O[0], P[1] - O[1]];
  const a = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
  const d = dx * Math.cos(a) + dy * Math.sin(a);
  return [L.red(O[0] + Math.cos(a) * d, 2), L.red(O[1] + Math.sin(a) * d, 2)];
}

/** El diseño en marcha, en bucle, desde el cabezal: solo se repinta esto. */
function Reproduce({ l }: { l: Documento }) {
  const dur = duracionL();
  const [t, setT] = useState(() => (instanteL(l) === null || relojL.get() >= dur - 1.5 / fpsL() ? 0 : relojL.get()));
  const desde = useRef(t);
  useEffect(() => {
    let raf = 0;
    const t0 = performance.now() - desde.current * 1000;
    const fps = fpsL();
    const andar = (ahora: number) => {
      raf = requestAnimationFrame(andar);
      const q = Math.floor((((ahora - t0) / 1000) % dur) * fps + 1e-6) / fps;
      setT(q);
      if (q !== relojL.get()) relojL.set(q);
    };
    raf = requestAnimationFrame(andar);
    return () => cancelAnimationFrame(raf);
  }, [dur]);
  return <Lamina l={l} t={t} dur={dur} ini={iniL()} />;
}

/** El texto que se está escribiendo, en su sitio y con su letra. */
function Escribe({ l, id }: { l: Documento; id: string }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const x = L.indice(l).get(id);
  useLayoutEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, [id]);
  if (!x) return null;
  const n = x.n as Nodo;
  const css = L.letraCss(n) as React.CSSProperties;
  const p = n.rellenos?.find((r) => !r.oculta);
  const color = p?.tipo === 'solido' ? p.color! : p?.paradas?.[0]?.color ?? '#FFFFFF';
  // En una caja fija, el texto mide lo suyo y la caja lo alinea.
  const alto = n.modo === 'fijo' ? medir({ ...n, modo: 'alto' }).alto : n.alto;
  return (
    <div style={{ position: 'absolute', left: 0, top: 0, width: n.ancho, height: n.alto, transformOrigin: '0 0', transform: `matrix(${x.M.join(',')})`, display: 'flex', flexDirection: 'column', justifyContent: { arriba: 'flex-start', medio: 'center', abajo: 'flex-end' }[n.alinearV ?? 'arriba'] }}>
      <textarea
        ref={ref}
        className="lm-escribe"
        spellCheck={false}
        value={n.texto || ''}
        rows={1}
        style={{ ...css, width: '100%', height: alto, color, caretColor: color, opacity: n.opacidad }}
        onPointerDown={(ev) => ev.stopPropagation()}
        onChange={(ev) => alEscribir(ev.target.value)}
        onBlur={() => ed.get().escribe === id && finEscribir()}
      />
    </div>
  );
}

// ── Lo de encima ──────────────────────────────────────────────────────
const ASAS: [number, number][] = [[0, 0], [0.5, 0], [1, 0], [1, 0.5], [1, 1], [0.5, 1], [0, 1], [0, 0.5]];
const cursorEstirar = (ax: number, ay: number, M: number[]) => {
  const [dx, dy] = L.vector(M, ax - 0.5, ay - 0.5);
  const a = ((Math.round((Math.atan2(dy, dx) * 4) / Math.PI) % 4) + 4) % 4;
  return ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize'][a];
};
const CURSOR_GIRO = `url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M5 14a7 7 0 0114 0M2.500 11.500L5 14.500l3-2.500M21.500 11.500L19 14.500l-3-2.500" stroke="#fff" stroke-width="4"/><path d="M5 14a7 7 0 0114 0M2.500 11.500L5 14.500l3-2.500M21.500 11.500L19 14.500l-3-2.500" stroke="#111" stroke-width="1.800"/></svg>')}") 12 12, crosshair`;

type Seguir = (ev: React.PointerEvent, alMover: (P: XY, m: PointerEvent, d: XY) => void, alSoltar?: (movido: boolean, m: PointerEvent) => void, umbral?: number) => void;
function Encima({ l, v, g, alt, estirar, girar, radio, extremo, seguir, doc }: { l: Documento; v: { x: number; y: number; z: number }; g: typeof gestoVacio; alt: boolean; estirar: (ev: React.PointerEvent, ax: number, ay: number) => void; girar: (ev: React.PointerEvent) => void; radio: (ev: React.PointerEvent, i: number) => void; extremo: (ev: React.PointerEvent, i: number) => void; seguir: Seguir; doc: (ev: { clientX: number; clientY: number }) => XY }) {
  const { sel, puntos, escribe, degradado, herramienta } = useSyncExternalStore(ed.suscribir, ed.get);
  const sobre = useSyncExternalStore(encima.suscribir, encima.get);
  const I = L.indice(l);
  const S = (q: number[]) => enPantalla(v, q);
  const cuadro = (id: string) => {
    const x = I.get(id);
    return x ? (L.esquinasNodo(x.M, x.n).map(S) as XY[]) : null;
  };
  const vivos = sel.filter((id) => I.has(id));
  const uno = vivos.length === 1 ? I.get(vivos[0])! : null;
  const contorno = (id: string) => {
    // El contorno de verdad al pasar por encima; de lo elegido, su caja.
    const x = I.get(id);
    if (!x) return '';
    return L.aD(L.figura(x.n).map((t) => ({ ...t, s: t.s.map((s) => { const r: number[] = []; for (let i = 0; i < 8; i += 2) r.push(...S(L.punto(x.M, s[i], s[i + 1]))); return r; }) })));
  };
  const M = uno ? uno.M : L.ID2;
  const caja = uno ? null : vivos.length ? L.cajaDe(l, vivos) : null;
  const esq = (uno ? L.esquinasNodo(uno.M, uno.n) : caja ? [[caja.x, caja.y], [caja.x + caja.w, caja.y], [caja.x + caja.w, caja.y + caja.h], [caja.x, caja.y + caja.h]] : []).map(S) as XY[];
  const linea = uno?.n.tipo === 'linea';
  const conAsas = esq.length > 0 && !escribe && !puntos && !g.moviendo && !degradado && (herramienta === 'mover' || herramienta === 'escalar');
  const W = esq.length ? Math.hypot(esq[1][0] - esq[0][0], esq[1][1] - esq[0][1]) : 0;
  const H = esq.length ? Math.hypot(esq[3][0] - esq[0][0], esq[3][1] - esq[0][1]) : 0;
  const enEsq = (ax: number, ay: number): XY => [esq[0][0] + (esq[1][0] - esq[0][0]) * ax + (esq[3][0] - esq[0][0]) * ay, esq[0][1] + (esq[1][1] - esq[0][1]) * ax + (esq[3][1] - esq[0][1]) * ay];
  const abajo = esq.length ? esq.reduce((a, b) => (b[1] > a[1] ? b : a)) : null;
  const medio = esq.length ? (esq[0][0] + esq[2][0]) / 2 : 0;
  const suya = uno?.n.pose?.caja as Caja | undefined;
  const tam = suya ? [suya.w, suya.h] : uno ? [uno.n.ancho, uno.n.alto] : caja ? [caja.w, caja.h] : [0, 0];
  // ⌥: las distancias de lo elegido a lo que hay debajo del ratón (o a su marco).
  const distancias = alt && vivos.length && !g.moviendo && !puntos
    ? (() => {
        const de = L.cajaDe(l, vivos)!;
        const otro = sobre && !vivos.includes(sobre) ? L.cajaMundo(l, sobre) : uno?.padre ? L.cajaMundo(l, uno.padre) : { x: 0, y: 0, w: l.ancho, h: l.alto };
        return otro ? { ms: L.medidas(de, otro), otro } : null;
      })()
    : null;
  const conRadio = uno && conAsas && ['rect', 'marco', 'imagen'].includes(uno.n.tipo) && Math.min(W, H) > 44 && herramienta === 'mover';
  return (
    <svg className="lm-encima">
      {uno && !escribe && !puntos && <Trayectoria id={uno.n.id} v={v} seguir={seguir} moviendo={g.moviendo} />}
      {sobre && !vivos.includes(sobre) && !g.moviendo && !g.marco && <path className="lm-sobre" d={contorno(sobre)} />}
      {vivos.length > 1 && vivos.map((id) => <polygon key={id} className="lm-uno" points={pts(cuadro(id)!)} />)}
      {uno?.padre && !escribe && !g.moviendo && <polygon className="lm-padre" points={pts(cuadro(uno.padre)!)} />}
      {esq.length > 0 && !puntos && !linea && <polygon className="lm-caja" points={pts(esq)} />}
      {conAsas && !linea && (
        <>
          {/* Fuera de las esquinas se gira. */}
          {([[0, 0], [1, 0], [1, 1], [0, 1]] as [number, number][]).map(([ax, ay]) => {
            const p = enEsq(ax, ay);
            const c = enEsq(0.5, 0.5);
            const d = Math.hypot(p[0] - c[0], p[1] - c[1]) || 1;
            return <circle key={`g${ax}${ay}`} data-asa={`giro${ax}${ay}`} className="lm-zona-asa" cx={p[0] + ((p[0] - c[0]) / d) * 11} cy={p[1] + ((p[1] - c[1]) / d) * 11} r={12} style={{ cursor: CURSOR_GIRO }} onPointerDown={girar} />;
          })}
          {ASAS.map(([ax, ay]) => {
            const esquina = ax !== 0.5 && ay !== 0.5;
            const cursor = cursorEstirar(ax, ay, M);
            if (!esquina) {
              const [a, b] = ax === 0.5 ? [enEsq(0, ay), enEsq(1, ay)] : [enEsq(ax, 0), enEsq(ax, 1)];
              return <line key={`${ax}${ay}`} data-asa={`${ax},${ay}`} className="lm-lado" x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} style={{ cursor }} onPointerDown={(ev) => ev.button === 0 && estirar(ev, ax, ay)} />;
            }
            return null;
          })}
          {ASAS.filter(([ax, ay]) => (ax !== 0.5 && ay !== 0.5) || (ax === 0.5 ? W : H) > 90).map(([ax, ay]) => {
            const p = enEsq(ax, ay);
            const giro = (Math.atan2(esq[1][1] - esq[0][1], esq[1][0] - esq[0][0]) * 180) / Math.PI;
            return <rect key={`a${ax}${ay}`} data-asa={`${ax},${ay}`} className="lm-asa" x={p[0] - 3.5} y={p[1] - 3.5} width={7} height={7} transform={`rotate(${giro.toFixed(1)} ${p[0].toFixed(1)} ${p[1].toFixed(1)})`} style={{ cursor: cursorEstirar(ax, ay, M) }} onPointerDown={(ev) => ev.button === 0 && estirar(ev, ax, ay)} />;
          })}
        </>
      )}
      {conRadio &&
        [0, 1, 2, 3].map((i) => {
          const r = (L.radiosQueCaben(uno!.n.radio ?? 0, uno!.n.ancho, uno!.n.alto) as number[])[i];
          const d = Math.min(Math.max(r, 14 / v.z), Math.min(uno!.n.ancho, uno!.n.alto) / 2);
          const p = S(L.punto(uno!.M, i === 1 || i === 2 ? uno!.n.ancho - d : d, i > 1 ? uno!.n.alto - d : d));
          return <circle key={`r${i}`} data-asa={`radio${i}`} className="lm-radio" cx={p[0]} cy={p[1]} r={4} onPointerDown={(ev) => ev.button === 0 && radio(ev, i)} />;
        })}
      {linea && !escribe && !g.moviendo && (
        <>
          <line className="lm-caja" x1={esq[0][0]} y1={esq[0][1]} x2={esq[1][0]} y2={esq[1][1]} />
          {[esq[0], esq[1]].map((p, i) => (
            <circle key={i} data-asa={`extremo${i}`} className="lm-asa" cx={p[0]} cy={p[1]} r={4.5} onPointerDown={(ev) => ev.button === 0 && extremo(ev, i)} />
          ))}
        </>
      )}
      {puntos && I.has(puntos.id) && <Puntos l={l} id={puntos.id} sel={puntos.sel} S={S} v={v} seguir={seguir} />}
      {degradado && I.has(degradado.id) && <AsaDegradado l={l} S={S} d={degradado} seguir={seguir} />}
      {g.pluma && <Pluma p={g.pluma} S={S} v={v} />}
      {g.guias.map((q, i) => {
        const [a, b] = q.eje === 'x' ? [S([q.en, q.de]), S([q.en, q.a])] : [S([q.de, q.en]), S([q.a, q.en])];
        return <line key={i} className="lm-guia" x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} />;
      })}
      {distancias && (
        <>
          <rect className="lm-medida-caja" x={S([distancias.otro.x, 0])[0]} y={S([0, distancias.otro.y])[1]} width={distancias.otro.w * v.z} height={distancias.otro.h * v.z} />
          {distancias.ms.map((m, i) => {
            const [a, b] = m.eje === 'x' ? [S([m.de, m.en]), S([m.a, m.en])] : [S([m.en, m.de]), S([m.en, m.a])];
            return (
              <g key={i}>
                <line className="lm-medida" x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} />
                <Rotulo x={(a[0] + b[0]) / 2 + (m.eje === 'y' ? 18 : 0)} y={(a[1] + b[1]) / 2 + (m.eje === 'x' ? 12 : 0)} t={num(m.px)} clase="medida" />
              </g>
            );
          })}
        </>
      )}
      {abajo && !puntos && !escribe && !distancias && <Rotulo x={linea ? (esq[0][0] + esq[1][0]) / 2 : medio} y={abajo[1] + 16} t={g.etiqueta || (linea ? num(tam[0]) : `${num(tam[0])} × ${num(tam[1])}`)} clase="tam" />}
      {g.marco && <rect className="lm-marquesina" x={g.marco.x * v.z + v.x} y={g.marco.y * v.z + v.y} width={g.marco.w * v.z} height={g.marco.h * v.z} />}
    </svg>
  );
}

function Rotulo({ x, y, t, clase }: { x: number; y: number; t: string; clase: string }) {
  const w = t.length * 6.3 + 10;
  return (
    <g className={`lm-rotulo ${clase}`}>
      <rect x={x - w / 2} y={y - 8} width={w} height={16} rx={3} />
      <text x={x} y={y + 3.6} textAnchor="middle">
        {t}
      </text>
    </g>
  );
}

/** Los puntos y tiradores de un trazado que se está tocando. */
function Puntos({ l, id, sel, S, v, seguir }: { l: Documento; id: string; sel: string[]; S: (q: number[]) => XY; v: { z: number }; seguir: Seguir }) {
  const x = L.indice(l).get(id)!;
  const trazos = L.puntosPx(x.n) as { cerrado: boolean; puntos: PuntoPluma[] }[];
  const P = (a: number, b: number) => S(L.punto(x.M, a, b));
  const ver = new Set(sel);
  const d = L.aD(L.figura(x.n).map((t) => ({ ...t, s: t.s.map((s) => { const r: number[] = []; for (let i = 0; i < 8; i += 2) r.push(...P(s[i], s[i + 1])); return r; }) })));
  const arrastrarPunto = (ev: React.PointerEvent, k: number, i: number) => {
    if (ev.button !== 0) return;
    ev.stopPropagation();
    const clave = `${k}.${i}`;
    if (esDoble(ev)) {
      cambiarDoc((q) => ponerPuntos(q, id, trazos.map((t, j) => (j === k ? L.alternarPunto(t, i) : t)) as TrazosPx));
      return;
    }
    const s = ev.shiftKey ? (ver.has(clave) ? sel.filter((y) => y !== clave) : [...sel, clave]) : ver.has(clave) ? sel : [clave];
    ed.set((q) => ({ ...q, puntos: { id, sel: s } }));
    const l0 = ed.get().l;
    let hecho = false;
    seguir(ev, (_P, m, [dx, dy]) => {
      if (!hecho) paso();
      hecho = true;
      if (m.shiftKey) Math.abs(dx) > Math.abs(dy) ? (dy = 0) : (dx = 0);
      enVivo(moverPuntos(l0, id, new Set(s), dx, dy));
    }, (movido) => movido && finGesto());
  };
  const arrastrarTirador = (ev: React.PointerEvent, k: number, i: number, lado: 'a' | 'b') => {
    if (ev.button !== 0) return;
    ev.stopPropagation();
    const l0 = ed.get().l;
    const Mi = L.inversa(x.M);
    const p = trazos[k].puntos[i];
    let hecho = false;
    seguir(ev, (Q, m) => {
      if (!hecho) paso();
      hecho = true;
      const [a, b] = L.punto(Mi, ...Q);
      const [dx, dy] = [a - p.x, b - p.y];
      // El otro tirador le sigue si iban en línea; con ⌥, cada uno por su lado.
      const [ox, oy] = lado === 'a' ? [p.bx, p.by] : [p.ax, p.ay];
      const [mx, my] = lado === 'a' ? [p.ax, p.ay] : [p.bx, p.by];
      const enLinea = !m.altKey && (ox || oy) && Math.abs(mx * oy - my * ox) < 0.02 * Math.hypot(mx, my) * Math.hypot(ox, oy) && mx * ox + my * oy < 0;
      const f = enLinea ? Math.hypot(ox, oy) / (Math.hypot(dx, dy) || 1) : 0;
      const otro = enLinea ? [-dx * f, -dy * f] : [ox, oy];
      const q = lado === 'a' ? { ...p, ax: dx, ay: dy, bx: otro[0], by: otro[1] } : { ...p, bx: dx, by: dy, ax: otro[0], ay: otro[1] };
      enVivo(ponerPuntos(l0, id, trazos.map((t, j) => (j === k ? { ...t, puntos: t.puntos.map((y, w) => (w === i ? q : y)) } : t))));
    }, (movido) => movido && finGesto());
  };
  void v;
  return (
    <>
      <path className="lm-trazo" d={d} />
      {trazos.flatMap((t, k) =>
        t.puntos.flatMap((p, i) => {
          const c = P(p.x, p.y);
          const activo = ver.has(`${k}.${i}`);
          const n = t.puntos.length;
          const vecino = [i - 1, i + 1].some((j) => ver.has(`${k}.${(j + n) % n}`));
          const tiradores = activo || vecino ? ([['a', p.ax, p.ay], ['b', p.bx, p.by]] as ['a' | 'b', number, number][]).filter(([, a, b]) => a || b) : [];
          return [
            ...tiradores.map(([lado, a, b]) => {
              const q = P(p.x + a, p.y + b);
              return (
                <g key={`${k}.${i}${lado}`}>
                  <line className="lm-tirador" x1={c[0]} y1={c[1]} x2={q[0]} y2={q[1]} />
                  <circle data-asa={`tirador${k}.${i}${lado}`} className="lm-punta" cx={q[0]} cy={q[1]} r={3.5} onPointerDown={(ev) => arrastrarTirador(ev, k, i, lado)} />
                </g>
              );
            }),
            <circle key={`${k}.${i}`} data-asa={`punto${k}.${i}`} className={`lm-punto${activo ? ' activo' : ''}`} cx={c[0]} cy={c[1]} r={4.5} onPointerDown={(ev) => arrastrarPunto(ev, k, i)} />,
          ];
        }),
      )}
    </>
  );
}

/** El degradado sobre la figura: de dónde sale y hasta dónde llega. */
function AsaDegradado({ l, S, d, seguir }: { l: Documento; S: (q: number[]) => XY; d: { id: string; lista: 'rellenos' | 'bordes'; i: number }; seguir: Seguir }) {
  const x = L.indice(l).get(d.id)!;
  const p = (x.n as Nodo)[d.lista]?.[d.i];
  if (!p || !['lineal', 'radial', 'angular'].includes(p.tipo)) return null;
  const [x1, y1, x2, y2] = L.lineaDegradado(p, x.n.ancho, x.n.alto);
  const [a, b] = [S(L.punto(x.M, x1, y1)), S(L.punto(x.M, x2, y2))];
  const mover = (ev: React.PointerEvent, cual: 1 | 2) => {
    if (ev.button !== 0) return;
    ev.stopPropagation();
    const l0 = ed.get().l;
    const Mi = L.inversa(x.M);
    let hecho = false;
    seguir(ev, (P, m) => {
      if (!hecho) paso();
      hecho = true;
      const otro = cual === 1 ? L.punto(x.M, x2, y2) : L.punto(x.M, x1, y1);
      const [u, w] = L.punto(Mi, ...(m.shiftKey ? aCuarenta(otro as XY, P) : P));
      const q = { x1: x1 / (x.n.ancho || 1), y1: y1 / (x.n.alto || 1), x2: x2 / (x.n.ancho || 1), y2: y2 / (x.n.alto || 1), [`x${cual}`]: L.red(u / (x.n.ancho || 1), 4), [`y${cual}`]: L.red(w / (x.n.alto || 1), 4) };
      enVivo(L.cambiarNodos(l0, [d.id], (n) => ({ ...n, [d.lista]: n[d.lista].map((k, i) => (i === d.i ? { ...k, ...q } : k)) })) as Documento);
    }, (movido) => movido && finGesto(), 0);
  };
  return (
    <>
      <line className="lm-grad" x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} />
      <line className="lm-grad dentro" x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} />
      <circle data-asa="grad1" className="lm-parada" cx={a[0]} cy={a[1]} r={6} style={{ fill: L.paradasDe(p)[0].color }} onPointerDown={(ev) => mover(ev, 1)} />
      <circle data-asa="grad2" className="lm-parada" cx={b[0]} cy={b[1]} r={6} style={{ fill: L.paradasDe(p).at(-1)!.color }} onPointerDown={(ev) => mover(ev, 2)} />
    </>
  );
}

/** Lo que se lleva dibujado con la pluma y el tramo que saldría al pulsar. */
function Pluma({ p, S, v }: { p: { puntos: PuntoPluma[]; raton: XY | null; cierra: boolean }; S: (q: number[]) => XY; v: { z: number } }) {
  const trazo = (puntos: PuntoPluma[], cerrado = false) => L.aD(L.trazosPluma([{ cerrado, puntos: puntos.map((q) => { const [x, y] = S([q.x, q.y]); return { x, y, ax: q.ax * v.z, ay: q.ay * v.z, bx: q.bx * v.z, by: q.by * v.z }; }) }], 1, 1));
  const u = p.puntos[p.puntos.length - 1];
  return (
    <>
      {p.puntos.length > 1 && <path className="lm-trazo" d={trazo(p.puntos)} />}
      {p.raton && <path className="lm-trazo previa" d={trazo([u, p.cierra ? p.puntos[0] : { x: p.raton[0], y: p.raton[1], ax: 0, ay: 0, bx: 0, by: 0 }])} />}
      {(u.bx || u.by || u.ax || u.ay) ? ([[u.ax, u.ay], [u.bx, u.by]] as XY[]).filter(([a, b]) => a || b).map(([a, b], i) => {
        const [c, q] = [S([u.x, u.y]), S([u.x + a, u.y + b])];
        return (
          <g key={i}>
            <line className="lm-tirador" x1={c[0]} y1={c[1]} x2={q[0]} y2={q[1]} />
            <circle className="lm-punta" cx={q[0]} cy={q[1]} r={3.5} />
          </g>
        );
      }) : null}
      {p.puntos.map((q, i) => {
        const [x, y] = S([q.x, q.y]);
        return <circle key={i} className={`lm-punto${i === p.puntos.length - 1 || (i === 0 && p.cierra) ? ' activo' : ''}`} cx={x} cy={y} r={i === 0 && p.cierra ? 6 : 4} />;
      })}
    </>
  );
}
