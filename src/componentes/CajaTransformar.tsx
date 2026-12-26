// Transformación libre en el visor (como Ctrl+T de Photoshop). Con un vídeo, una imagen, un texto o
// un gráfico seleccionado aparece su caja: asas para escalar (esquinas proporcionales, ⇧ libre; lados
// en un eje, ⇧ proporcional; ⌥ desde el centro), girar (justo fuera de una esquina, ⇧ de 15 en 15°),
// perspectiva (⌘ o Ctrl + esquina) y recortar (modo recorte, tecla C). Al tocar un asa (o con ⌘T)
// se entra en «Transformación libre»: Intro o clic fuera acepta, Esc lo deja como estaba, las
// flechas mueven 1 px (⇧ 10 px). Un paso de deshacer por gesto. La matemática es la de la
// exportación: shared/transformar.mjs.
//
// Con varios clips seleccionados, una sola caja abraza a todos (CajaGrupo): escalar, estirar, mover,
// girar, recortar y la perspectiva se hacen a todos a la vez, desde el centro del grupo, y cada uno
// guarda su sitio respecto a los demás. Un paso de deshacer para todo el grupo.
import { esAjuste } from '../../shared/pila.mjs';
import { alCentro, quitarGuias } from '../guias';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { encuadreTexto, escalaDeCapa, escalaPorDentro, matrizEscena, matrizMovimiento, parametrosAnimado } from '../../shared/animar-texto.mjs';
import { claveEn, encuadreEn, fin, FORMATOS, fuenteEn, medioFotograma, ponerClave, quitarClave, valorEn } from '../../shared/modelo.mjs';
import {
  aplicar,
  encadenar,
  invertir,
  aContenido,
  anguloDesde,
  cajaGrupo,
  transformarEnGrupo,
  valoresEnGrupo,
  dentro,
  escalarConAsa,
  esquinasConPunto,
  esquinasVisibles,
  libre,
  matrizLibre,
  normalizarGrados,
  parametrosMedio,
  parametrosTexto,
  rectVisible,
  recorteDe,
} from '../../shared/transformar.mjs';
import { almacen, cambiar, cambiarSinPaso, crearAlmacen, marcarPaso, palabrasSel, reloj, useEstado } from '../estado';
import { CajaPalabras, palabrasElegidas, teclaPalabras } from './CajaPalabra';
import { esEfecto } from './Efectos';
import { esRotuloDocumental } from './Documental';
import { pivoteTexto } from './Graficos';
import { edicion } from '../mascaras';
import { movido } from '../movimientoVisor';
import { eligiendo } from '../seguir';
import type { Clip, Proyecto } from '../tipos';

type Caja = { x: number; y: number; w: number; h: number };
type Tipo = 'medio' | 'texto';
type Geo = { tipo: Tipo; c: Clip; p: NonNullable<ReturnType<typeof parametrosTexto>>; M: number[]; rect: { u0: number; u1: number; v0: number; v1: number }; caja?: Caja; E?: number[] | null }; // E = zoom de la escena que sigue un texto (lienzo sin él → lienzo)

/** Estado de la caja: activa = en «Transformación libre» (teclado, aceptar/cancelar). */
export const transformar = crearAlmacen<{ activa: boolean; recorte: boolean; clip: string | null; antes: Clip | null; grupo: string[] | null; antesGrupo: Clip[] }>({
  activa: false,
  recorte: false,
  clip: null,
  antes: null,
  grupo: null,
  antesGrupo: [],
});
const useTransformar = () => useSyncExternalStore(transformar.suscribir, transformar.get);

const PROPS_LIBRES = ['escala', 'x', 'y', 'giro', 'escalaX', 'escalaY', 'recorte', 'esquinas', 'cajaTexto', 'claves'] as const;

/** Lo que se puede transformar: vídeo o imagen, texto o gráfico (no los efectos de pantalla completa). */
export function tipoTransformable(p: Proyecto, c: Clip | undefined): Tipo | null {
  if (!c) return null;
  const pista = p.pistas.find((t) => t.id === c.pista);
  if (!pista || pista.oculta) return null;
  if (pista.tipo === 'video') return ['video', 'imagen'].includes(p.medios[c.medio]?.tipo as string) && !esAjuste(p.medios[c.medio]) ? 'medio' : null;
  if (pista.tipo === 'texto') {
    if (c.grafico) return esEfecto(c.grafico) && !esRotuloDocumental(c.grafico) ? null : 'texto';
    return c.texto ? 'texto' : null;
  }
  return null;
}

/** El clip seleccionado que se puede transformar y se ve en el cabezal. */
function elegido(t: number) {
  // Con el audio enlazado también seleccionado, cuenta solo lo que se puede transformar.
  const cs = seleccionTransformable();
  if (cs.length !== 1) return null;
  const c = cs[0];
  if (t < c.start - 1e-4 || t >= fin(c) - 1e-4) return null;
  return c;
}

/**
 * Recuadro del contenido de un texto o gráfico en el visor (fracciones del lienzo, sin su x/y):
 * la unión de sus letras y de sus piezas sin hijos (imágenes, emojis, formas), en todas las capas.
 */
export function medirTexto(id: string): Caja | null {
  const lienzo = document.querySelector<HTMLElement>('.visor .lienzo');
  if (!lienzo) return null;
  const L = lienzo.getBoundingClientRect();
  if (!L.width || !L.height) return null;
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  const sumar = (r: DOMRect) => {
    if (r.width < 0.5 || r.height < 0.5) return;
    x0 = Math.min(x0, r.left);
    y0 = Math.min(y0, r.top);
    x1 = Math.max(x1, r.right);
    y1 = Math.max(y1, r.bottom);
  };
  for (const raiz of lienzo.querySelectorAll<HTMLElement>(`[data-clip="${CSS.escape(id)}"]`)) {
    // Sin lo que pone la capa del clip (sitio, escala, giro, zoom de la escena): se mide el
    // contenido tal cual y se deja todo como estaba, sin llegar a pintarse.
    const puesto = raiz.style.transform;
    raiz.style.transform = 'none';
    // Un diseño dice él mismo qué ocupa (sus sombras y lo que lleva dentro del SVG no cuentan).
    const suya = raiz.querySelector('[data-caja]');
    if (suya) {
      sumar(suya.getBoundingClientRect());
      raiz.style.transform = puesto;
      continue;
    }
    const tw = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    for (let n = tw.nextNode(); n; n = tw.nextNode()) {
      if (n.nodeType === Node.TEXT_NODE) {
        if (!n.textContent?.trim()) continue;
        const r = document.createRange();
        r.selectNodeContents(n);
        sumar(r.getBoundingClientRect());
      } else if (!(n as Element).firstElementChild && !(n as Element).textContent?.trim() && !(n as Element).hasAttribute('data-sin-medida')) sumar((n as Element).getBoundingClientRect());
    }
    raiz.style.transform = puesto;
  }
  if (!Number.isFinite(x0)) return null;
  return { x: (x0 - L.left) / L.width, y: (y0 - L.top) / L.height, w: (x1 - x0) / L.width, h: (y1 - y0) / L.height };
}

/** El clip con sus valores en el cabezal (con keyframes, los de ese instante). */
function ahoraDe(p: Proyecto, c: Clip, t: number): Clip {
  const local = Math.min(c.dur, Math.max(0, t - c.start));
  return (tipoTransformable(p, c) === 'medio' ? encuadreEn(c, local) : encuadreTexto(c, local)) as Clip;
}
/** Punto del lienzo por el zoom de la escena, y al revés. */
const conEscena = (E: number[] | null | undefined, q: number[][]) => (E ? q.map(([x, y]) => aplicar(E, x, y)) : q);
const sinEscena = (E: number[] | null | undefined, P: [number, number]) => (E ? (aplicar(invertir(E)!, P[0], P[1]) as [number, number]) : P);

const centroDe = (q: number[][]) => [q.reduce((s, p) => s + p[0], 0) / q.length, q.reduce((s, p) => s + p[1], 0) / q.length];
/** Centro de lo que se ve de un clip en el segundo `t` (px del proyecto), o null si no se sabe. */
export function centroVisible(p: Proyecto, c: Clip, t: number): number[] | null {
  const geo = geometria(p, c, t, null);
  return geo ? centroDe(esquinasVisibles(geo.M, geo.rect)) : null;
}
/** ¿Se ve el vídeo o la imagen `c` en el punto [x, y] (px del proyecto) en el segundo `t`? */
export function ocupaPunto(p: Proyecto, c: Clip, t: number, punto: [number, number]) {
  const geo = geometria(p, c, t, null);
  return !!geo && dentro(esquinasVisibles(geo.E ? encadenar(geo.E, geo.M) : geo.M, geo.rect), punto);
}
/** Geometría del clip en el cabezal (píxeles del proyecto). */
function geometria(p: Proyecto, c: Clip, t: number, medida: Caja | null): Geo | null {
  const { w: W, h: H } = FORMATOS[p.formato];
  const tipo = tipoTransformable(p, c);
  if (tipo === 'medio') {
    const m = p.medios[c.medio];
    if (!m?.ancho) return null;
    const ahora = encuadreEn(c, Math.min(c.dur, Math.max(0, t - c.start))) as Clip;
    const pm = parametrosMedio(m, ahora, W, H);
    // Con una entrada, una salida o el zoom de la escena, la caja va con lo que se ve.
    return { tipo, c: ahora, p: pm, M: matrizLibre(pm), rect: rectVisible(ahora), E: movido(p, c, m, t - c.start, W, H)?.M };
  }
  if (tipo === 'texto') {
    // Los rótulos documentales se miden en cada fotograma (los de la cabeza la siguen).
    const caja = (vivoRotulo(c) ? medida : null) ?? c.cajaTexto ?? medida;
    if (!caja) return null;
    const v = ahoraDe(p, c, t);
    const pt = parametrosAnimado(c, v, caja, escalaDeCapa(p, c, v), W, H, vivoRotulo(c) ? null : pivoteTexto(p, c))! as NonNullable<ReturnType<typeof parametrosTexto>>;
    const M = matrizLibre(pt);
    const E = matrizEscena(p, c, t, W, H);
    const Mov = matrizMovimiento(c, t, aplicar(M, 0.5, 0.5) as [number, number], W, H);
    return { tipo, c: v, p: pt, M, rect: rectVisible(v), caja, E: E && Mov ? encadenar(E, Mov) : E ?? Mov };
  }
  return null;
}

type Libre = 'recorte' | 'esquinas';
/** Un keyframe a menos de medio fotograma del cabezal es el del cabezal. */
const tolClave = () => medioFotograma(almacen.get().proyecto.fps);
/** Cambia una propiedad del encuadre (o el recorte o la perspectiva): con keyframes de esa propiedad, en el cabezal. */
function poner<K extends 'escala' | 'x' | 'y' | 'giro' | Libre>(c: Clip, prop: K, v: NonNullable<Clip[K]>, t: number): Clip {
  if (c.claves?.[prop]?.length) return ponerClave(c, prop, fuenteEn(c, Math.min(c.dur, Math.max(0, t - c.start))), v, tolClave()) as Clip;
  return { ...c, [prop]: v };
}

function editarClip(id: string, fn: (c: Clip) => Clip, conPaso: boolean) {
  const f = (p: Proyecto) => ({ ...p, clips: p.clips.map((c) => (c.id === id ? fn(c) : c)) });
  if (conPaso) cambiar(f);
  else cambiarSinPaso(f);
}
/** Varios clips en un solo cambio (un paso de deshacer si `conPaso`). */
function editarVarios(nuevos: Map<string, Clip>, conPaso: boolean) {
  if (!nuevos.size) return;
  const f = (p: Proyecto) => ({ ...p, clips: p.clips.map((c) => nuevos.get(c.id) ?? c) });
  if (conPaso) cambiar(f);
  else cambiarSinPaso(f);
}

/** Los clips seleccionados que se pueden transformar (con varios seleccionados). */
function seleccionTransformable(): Clip[] {
  const e = almacen.get();
  return e.seleccion.map((id) => e.proyecto.clips.find((c) => c.id === id)).filter((c): c is Clip => !!c && !!tipoTransformable(e.proyecto, c));
}
/** Entra en «Transformación libre» con varios clips a la vez. */
function abrirGrupo() {
  const cs = seleccionTransformable();
  if (cs.length < 2) return false;
  const ids = cs.map((c) => c.id);
  const s = transformar.get();
  if (s.activa && s.grupo && s.grupo.join() === ids.join()) return true;
  transformar.set({ activa: true, recorte: false, clip: null, antes: null, grupo: ids, antesGrupo: cs });
  return true;
}

/** Entra en «Transformación libre» sobre el clip (guarda cómo estaba para Esc). */
export function abrirTransformar(id?: string) {
  // El clip entero (desde el inspector): se dejan de elegir sus palabras.
  if (id && palabrasSel.get().idx.length) palabrasSel.set({ clip: '', idx: [] });
  const e = almacen.get();
  const cs = seleccionTransformable();
  if (!id && cs.length > 1) return abrirGrupo();
  const cid = id ?? cs[0]?.id;
  const c = e.proyecto.clips.find((x) => x.id === cid);
  const t = reloj.get().t;
  if (!c || (!id && cs.length !== 1) || !tipoTransformable(e.proyecto, c) || t < c.start - 1e-4 || t >= fin(c) - 1e-4) return false;
  const s = transformar.get();
  if (s.activa && s.clip === cid) return true;
  transformar.set({ activa: true, recorte: false, clip: cid, antes: c, grupo: null, antesGrupo: [] });
  return true;
}
export function aceptarTransformar() {
  if (transformar.get().activa) transformar.set({ activa: false, recorte: false, clip: null, antes: null, grupo: null, antesGrupo: [] });
}
export function cancelarTransformar() {
  const s = transformar.get();
  if (s.activa && s.grupo) {
    const ahora = almacen.get().proyecto.clips;
    const nuevos = new Map<string, Clip>();
    for (const antes of s.antesGrupo) {
      const c = ahora.find((x) => x.id === antes.id);
      if (!c || !PROPS_LIBRES.some((k) => JSON.stringify(c[k]) !== JSON.stringify(antes[k]))) continue;
      const r: Clip = { ...c };
      for (const k of PROPS_LIBRES) (r as any)[k] = antes[k];
      nuevos.set(c.id, r);
    }
    editarVarios(nuevos, true);
    return aceptarTransformar();
  }
  if (!s.activa || !s.antes) return aceptarTransformar();
  const antes = s.antes;
  const ahora = almacen.get().proyecto.clips.find((c) => c.id === s.clip);
  if (ahora && PROPS_LIBRES.some((k) => JSON.stringify(ahora[k]) !== JSON.stringify(antes[k]))) {
    editarClip(
      antes.id,
      (c) => {
        const r: Clip = { ...c };
        for (const k of PROPS_LIBRES) (r as any)[k] = antes[k];
        return r;
      },
      true,
    );
  }
  aceptarTransformar();
}

/** Rótulo de «Vlog documental»: su recuadro se mide siempre en el visor (gira y escala sobre lo pintado). */
const vivoRotulo = (c: Clip) => esRotuloDocumental(c.grafico);

/** Para un texto o gráfico, el recuadro con el que se transforma (se mide la primera vez). */
export function conCaja(c: Clip): Clip {
  if ((c.cajaTexto && !vivoRotulo(c)) || tipoTransformable(almacen.get().proyecto, c) !== 'texto') return c;
  const caja = medirTexto(c.id);
  return caja ? { ...c, cajaTexto: redondearCaja(caja) } : c;
}
const redondearCaja = (k: Caja): Caja => ({ x: +k.x.toFixed(5), y: +k.y.toFixed(5), w: +k.w.toFixed(5), h: +k.h.toFixed(5) });

/** Mover en píxeles del proyecto (flechas): un paso de deshacer por pulsación. */
function moverPx(dx: number, dy: number) {
  const s = transformar.get();
  const p = almacen.get().proyecto;
  if (s.grupo) {
    const { w: W, h: H } = FORMATOS[p.formato];
    const t = reloj.get().t;
    const nuevos = new Map<string, Clip>();
    for (const id of s.grupo) {
      const c0 = p.clips.find((c) => c.id === id);
      if (!c0) continue;
      const ahora = ahoraDe(p, c0, t);
      nuevos.set(id, poner(poner(c0, 'x', (ahora.x ?? 0) + dx / W, t), 'y', (ahora.y ?? 0) + dy / H, t));
    }
    return editarVarios(nuevos, true);
  }
  const c0 = p.clips.find((c) => c.id === s.clip);
  if (!c0) return;
  const { w: W, h: H } = FORMATOS[p.formato];
  const t = reloj.get().t;
  const ahora = ahoraDe(p, c0, t);
  editarClip(c0.id, (c) => poner(poner(conCaja(c), 'x', Math.round(((ahora.x ?? 0) + dx / W) * W) / W, t), 'y', Math.round(((ahora.y ?? 0) + dy / H) * H) / H, t), true);
}

/** Cursor de girar (flecha curva) y cursores de escalar según hacia dónde apunta el asa. */
export const CURSOR_GIRAR = `url("data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path d="M5 12a7 7 0 1 1 3 5.7" fill="none" stroke="white" stroke-width="4"/><path d="M5 12a7 7 0 1 1 3 5.7" fill="none" stroke="black" stroke-width="1.8"/><path d="M2 9l3 4 3.5-3.5z" fill="black" stroke="white" stroke-width="1"/></svg>')}") 12 12, crosshair`;
export function cursorEscalar(angulo: number) {
  const a = ((angulo % 180) + 180) % 180;
  return a < 22.5 || a >= 157.5 ? 'ew-resize' : a < 67.5 ? 'nwse-resize' : a < 112.5 ? 'ns-resize' : 'nesw-resize';
}

export function CajaTransformar() {
  const raiz = useRef<HTMLDivElement>(null);
  const proyecto = useEstado((e) => e.proyecto);
  const seleccion = useEstado((e) => e.seleccion);
  const estado = useTransformar();
  // Solo con el vídeo parado: el tiempo del cabezal (o -1 reproduciendo).
  const t = useSyncExternalStore(reloj.suscribir, () => (reloj.get().reproduciendo ? -1 : reloj.get().t));
  const [medida, setMedida] = useState<Caja | null>(null);
  const [pantalla, setPantalla] = useState(1); // px de pantalla por px del lienzo (vista media o baja)
  const [teclas, setTeclas] = useState({ cmd: false });
  useSyncExternalStore(palabrasSel.suscribir, palabrasSel.get);
  // Editando una máscara o eligiendo el punto a seguir, el visor es suyo (CajaMascara.tsx, SeguirPunto.tsx).
  const editando = useSyncExternalStore(edicion.suscribir, () => !!edicion.get());
  const conMascara = useSyncExternalStore(eligiendo.suscribir, eligiendo.get) || editando;
  const clip = t >= 0 && !conMascara ? elegido(t) : null;
  const tipo = clip ? tipoTransformable(proyecto, clip) : null;

  // Si cambia la selección, lo que estaba en marcha se acepta.
  useEffect(() => {
    const s = transformar.get();
    const ids = seleccionTransformable().map((c) => c.id);
    if (s.activa && !s.grupo && (ids.length !== 1 || ids[0] !== s.clip)) aceptarTransformar();
    if (s.activa && s.grupo && ids.join() !== s.grupo.join()) aceptarTransformar();
  }, [seleccion]);

  // Texto sin recuadro guardado: se mide lo que se ve (después de pintarse).
  useEffect(() => {
    if (!clip || tipo !== 'texto' || (clip.cajaTexto && !vivoRotulo(clip))) return setMedida(null);
    let vivo = true;
    const id = requestAnimationFrame(() => {
      if (!vivo) return;
      const k = medirTexto(clip.id);
      setMedida((m) => (k && m && Math.abs(k.x - m.x) + Math.abs(k.y - m.y) + Math.abs(k.w - m.w) + Math.abs(k.h - m.h) < 1e-4 ? m : k));
    });
    return () => {
      vivo = false;
      cancelAnimationFrame(id);
    };
  });

  useEffect(() => {
    const el = raiz.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (el.offsetWidth && r.width) setPantalla(r.width / el.offsetWidth);
  });

  // Teclado: ⌘T abre; activa, Intro / Esc / C / flechas. Antes que los atajos de la línea de tiempo.
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Meta' || e.key === 'Control') setTeclas({ cmd: e.type === 'keydown' });
      if (e.type !== 'keydown') return;
      const el = e.target as HTMLElement;
      if (el?.closest?.('input, select, textarea, [contenteditable="true"]')) return;
      if (almacen.get().pantalla !== 'editor' || almacen.get().exportando) return;
      const cmd = e.metaKey || e.ctrlKey;
      const k = e.key.toLowerCase();
      const parar = () => {
        e.preventDefault();
        e.stopPropagation();
      };
      // Con palabras de un subtítulo elegidas, ⌘T va con ellas (CajaPalabra.tsx).
      if (teclaPalabras(e)) return parar();
      if (cmd && !e.altKey && !e.shiftKey && (k === 't' || e.code === 'KeyT')) {
        if (abrirTransformar()) parar();
        return;
      }
      const s = transformar.get();
      if (!s.activa) return;
      if (k === 'enter') {
        parar();
        aceptarTransformar();
      } else if (k === 'escape') {
        parar();
        cancelarTransformar();
      } else if (!cmd && (k === 'c' || e.code === 'KeyC')) {
        parar();
        transformar.set({ ...s, recorte: !s.recorte });
      } else if (!cmd && k.startsWith('arrow')) {
        parar();
        const d = e.shiftKey ? 10 : 1;
        moverPx(k === 'arrowleft' ? -d : k === 'arrowright' ? d : 0, k === 'arrowup' ? -d : k === 'arrowdown' ? d : 0);
      }
    };
    const fuera = () => setTeclas({ cmd: false });
    window.addEventListener('keydown', tecla, true);
    window.addEventListener('keyup', tecla, true);
    window.addEventListener('blur', fuera);
    return () => {
      window.removeEventListener('keydown', tecla, true);
      window.removeEventListener('keyup', tecla, true);
      window.removeEventListener('blur', fuera);
    };
  }, []);

  const { w: W, h: H } = FORMATOS[proyecto.formato];
  if (conMascara) return null;
  if (seleccionTransformable().length > 1) return t >= 0 ? <CajaGrupo t={t} /> : null;
  const palabras = t >= 0 ? palabrasElegidas(t) : null;
  if (palabras) return <CajaPalabras c={palabras.c} idx={palabras.idx} t={t} />;
  const geo = clip ? geometria(proyecto, clip, t, medida) : null;
  if (!clip || !geo) return null;
  const activa = estado.activa && estado.clip === clip.id;
  const recortando = activa && estado.recorte;
  // Los gestos se calculan en el lienzo sin el zoom de la escena (`aPx` lo deshace) y la caja se
  // dibuja con él, encima de lo que se ve.
  const qSin = esquinasVisibles(geo.M, geo.rect);
  const q = conEscena(geo.E, qSin);
  const completo = recortando ? conEscena(geo.E, esquinasVisibles(geo.M, { u0: 0, u1: 1, v0: 0, v1: 1 })) : null;
  const centroSin = [geo.p.cx, geo.p.cy];
  const medioSin = centroDe(qSin);
  const centro = conEscena(geo.E, [centroSin])[0];
  const asa = 9 / pantalla;
  const aPx = (ev: { clientX: number; clientY: number }) => {
    const r = raiz.current!.getBoundingClientRect();
    return sinEscena(geo.E, [((ev.clientX - r.left) / r.width) * W, ((ev.clientY - r.top) / r.height) * H]);
  };

  /** Un gesto: un paso de deshacer al primer movimiento y luego cambios sin paso, siempre desde el clip de partida. */
  const gesto = (ev: React.PointerEvent, aplicarMov: (c0: Clip, P: [number, number], m: PointerEvent) => Clip | null) => {
    if (ev.button !== 0) return;
    ev.stopPropagation();
    ev.preventDefault();
    abrirTransformar(clip.id);
    const base = conCaja(almacen.get().proyecto.clips.find((c) => c.id === clip.id)!);
    const P0 = aPx(ev);
    let movido = false;
    try {
      (ev.target as HTMLElement).setPointerCapture(ev.pointerId);
    } catch {}
    const mover = (m: PointerEvent) => {
      const P = aPx(m);
      if (!movido && Math.hypot((P[0] - P0[0]) * pantalla, (P[1] - P0[1]) * pantalla) < 2) return;
      const nuevo = aplicarMov(base, P, m);
      if (!nuevo) return;
      if (!movido) marcarPaso();
      movido = true;
      editarClip(clip.id, () => nuevo, false);
    };
    const soltar = () => {
      quitarGuias();
      window.removeEventListener('pointermove', mover);
      window.removeEventListener('pointerup', soltar);
    };
    window.addEventListener('pointermove', mover);
    window.addEventListener('pointerup', soltar);
  };

  const tc = reloj.get().t;
  const esMedio = geo.tipo === 'medio';
  // Valores de partida (con keyframes, los del cabezal).
  const v0 = geo.c;

  const moverDentro = (ev: React.PointerEvent) => {
    const P0 = aPx(ev);
    gesto(ev, (c0, P, m) => {
      let x = (v0.x ?? 0) + (P[0] - P0[0]) / W;
      let y = (v0.y ?? 0) + (P[1] - P0[1]) / H;
      // Imán al centro (a 12 px de pantalla), salvo con ⌥: el de la parte que se ve, no el del bruto.
      const [ix, iy] = alCentro([medioSin[0] + P[0] - P0[0], medioSin[1] + P[1] - P0[1]], W, H, pantalla, m.altKey);
      x += ix / W;
      y += iy / H;
      return poner(poner(c0, 'x', Math.round(x * W) / W, tc), 'y', Math.round(y * H) / H, tc);
    });
  };

  const escalar = (i: number) => (ev: React.PointerEvent) => {
    if (ev.metaKey || ev.ctrlKey) {
      if (i > 3) return;
      // Perspectiva: la esquina sola.
      return gesto(ev, (c0, P) => {
        // Desde las esquinas del cabezal (con keyframes de perspectiva, las de ese momento).
        const esquinas = esquinasConPunto(v0, geo.p, i, P);
        return esquinas ? poner(c0, 'esquinas', esquinas, tc) : null;
      });
    }
    gesto(ev, (c0, P, m) => {
      const lado = i >= 4;
      const r = escalarConAsa(geo.M, geo.p, geo.rect, i, P, { proporcional: lado ? m.shiftKey : !m.shiftKey, centro: m.altKey });
      let c = c0;
      // (un texto con keyframes de escala, como un vídeo: la escala va a su keyframe del cabezal)
      if ((esMedio || c0.claves?.escala?.length) && r.fx === r.fy) c = poner(c, 'escala', Math.max(0.01, (v0.escala ?? 1) * r.fx), tc);
      else c = { ...c, escalaX: +((v0.escalaX ?? 1) * r.fx).toFixed(5), escalaY: +((v0.escalaY ?? 1) * r.fy).toFixed(5) };
      return poner(poner(c, 'x', (v0.x ?? 0) + r.dx / W, tc), 'y', (v0.y ?? 0) + r.dy / H, tc);
    });
  };

  const girar = (ev: React.PointerEvent) => {
    if (dentro(qSin, aPx(ev))) return moverDentro(ev);
    const a0 = anguloDesde(centroSin[0], centroSin[1], aPx(ev));
    gesto(ev, (c0, P, m) => {
      let g = (v0.giro ?? 0) + anguloDesde(centroSin[0], centroSin[1], P) - a0;
      if (m.shiftKey) g = Math.round(g / 15) * 15;
      if (!c0.claves?.giro?.length) g = normalizarGrados(g);
      return poner(c0, 'giro', Math.round(g * 100) / 100, tc);
    });
  };

  const recortar = (i: number) => (ev: React.PointerEvent) =>
    gesto(ev, (c0, P) => {
      const u = aContenido(geo.M, P);
      if (!u) return null;
      const r = { ...recorteDe(v0) };
      const lim = (x: number, otro: number) => Math.max(0, Math.min(0.98 - otro, x));
      const izq = i === 0 || i === 3 || i === 7;
      const der = i === 1 || i === 2 || i === 5;
      const arriba = i === 0 || i === 1 || i === 4;
      const abajo = i === 2 || i === 3 || i === 6;
      if (izq) r.izq = lim(u[0], r.der);
      if (der) r.der = lim(1 - u[0], r.izq);
      if (arriba) r.arriba = lim(u[1], r.abajo);
      if (abajo) r.abajo = lim(1 - u[1], r.arriba);
      const redondo = (x: number) => Math.round(x * 1e4) / 1e4;
      return poner(c0, 'recorte', { izq: redondo(r.izq), der: redondo(r.der), arriba: redondo(r.arriba), abajo: redondo(r.abajo) }, tc);
    });

  const puntos = [...q, ...q.map((p, i) => [(p[0] + q[(i + 1) % 4][0]) / 2, (p[1] + q[(i + 1) % 4][1]) / 2])];
  const pct = (p: number[]) => ({ left: `${(p[0] / W) * 100}%`, top: `${(p[1] / H) * 100}%` });
  const poligono = (pts: number[][]) => pts.map((p) => `${p[0]},${p[1]}`).join(' ');
  return (
    <div
      ref={raiz}
      className={`caja-transformar${activa ? ' activa' : ''}`}
      style={{ ['--asa' as string]: `${asa}px` }}
      onPointerDown={(ev) => {
        // Solo llega aquí con la transformación activa (si no, el fondo no recibe el ratón).
        if (ev.button !== 0) return;
        if (dentro(qSin, aPx(ev))) return moverDentro(ev);
        ev.stopPropagation();
        aceptarTransformar();
      }}
    >
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
        {completo && <polygon points={poligono(completo)} className="contenido" style={{ strokeWidth: 1 / pantalla }} />}
        <polygon points={poligono(q)} className="borde" style={{ strokeWidth: 1.5 / pantalla }} />
      </svg>
      {!recortando &&
        q.map((p, i) => (
          <div
            key={`g${i}`}
            className="zona-girar"
            title="Girar (⇧ de 15 en 15°)"
            style={{ ...pct(p), cursor: CURSOR_GIRAR }}
            onPointerDown={girar}
          />
        ))}
      {puntos.map((p, i) => {
        const ang = (Math.atan2(p[1] - centro[1], p[0] - centro[0]) * 180) / Math.PI;
        const esquina = i < 4;
        const persp = !recortando && esquina && teclas.cmd;
        return (
          <div
            key={i}
            className={`asa${recortando ? ' recorte' : ''}${persp ? ' perspectiva' : ''}`}
            title={recortando ? 'Recortar' : esquina ? 'Escalar (⇧ libre, ⌥ desde el centro, ⌘ perspectiva)' : 'Escalar en un eje (⇧ proporcional, ⌥ desde el centro)'}
            style={{ ...pct(p), cursor: persp ? 'crosshair' : cursorEscalar(ang) }}
            onPointerDown={recortando ? recortar(i) : escalar(i)}
          />
        );
      })}
      {activa && (
        <div className="barra-transformar" onPointerDown={(e) => e.stopPropagation()} style={{ transform: `scale(${1 / pantalla})` }}>
          <span>{recortando ? 'Recortar' : 'Transformación libre'}</span>
          <button className={recortando ? 'en' : ''} title="Recortar por los lados (C)" onClick={() => transformar.set({ ...transformar.get(), recorte: !recortando })}>
            Recortar
          </button>
          <button title="Aceptar (Intro)" onClick={aceptarTransformar}>
            Aceptar
          </button>
          <button title="Dejarlo como estaba (Esc)" onClick={cancelarTransformar}>
            Cancelar
          </button>
        </div>
      )}
    </div>
  );
}

/** Para el inspector: valores de la transformación del clip en el cabezal. */
export function valoresTransformar(p: Proyecto, c: Clip) {
  const t = reloj.get().t;
  const v = ahoraDe(p, c, t);
  return { escala: v.escala ?? 1, x: v.x ?? 0, y: v.y ?? 0, giro: v.giro ?? 0, escalaX: v.escalaX ?? 1, escalaY: v.escalaY ?? 1, recorte: recorteDe(v), esquinas: (v.esquinas ?? []).length ? v.esquinas! : null, perspectiva: (!!v.esquinas && libre({ esquinas: v.esquinas })) || !!c.claves?.esquinas?.length };
}

/** Cambia la transformación de un clip desde el inspector (un paso de deshacer). */
export function editarTransformacion(id: string, cambios: Partial<Pick<Clip, 'escala' | 'x' | 'y' | 'giro' | 'escalaX' | 'escalaY' | 'recorte' | 'esquinas'>>) {
  const t = reloj.get().t;
  editarClip(
    id,
    (c0) => {
      let c = conCaja(c0);
      // Un texto que no se ve en el cabezal no se puede medir: sin recuadro, solo se mueve.
      if (tipoTransformable(almacen.get().proyecto, c) === 'texto' && !c.cajaTexto && Object.keys(cambios).some((k) => k !== 'x' && k !== 'y')) return c0;
      for (const [k, v] of Object.entries(cambios)) {
        if (k === 'escala' || k === 'x' || k === 'y' || k === 'giro') c = poner(c, k, v as number, t);
        else if ((k === 'recorte' || k === 'esquinas') && v !== undefined) c = poner(c, k, v as never, t);
        else if (k === 'esquinas' && c.claves?.esquinas) {
          // «Quitar perspectiva» con keyframes: fuera también sus keyframes.
          const { esquinas: _e, ...resto } = c.claves;
          c = { ...c, esquinas: undefined, claves: Object.keys(resto).length ? resto : undefined };
        }
        else c = { ...c, [k]: v };
      }
      return c;
    },
    true,
  );
}

/** «Restablecer transformación»: como estaba antes de tocarlo (sin zoom, posición, giro libre, estirado, recorte ni perspectiva). */
export function restablecerTransformacion(id: string | string[]) {
  const p = almacen.get().proyecto;
  if (Array.isArray(id)) {
    const nuevos = new Map<string, Clip>();
    for (const x of id) {
      const c = p.clips.find((k) => k.id === x);
      if (c && tipoTransformable(p, c)) nuevos.set(x, sinTransformar(p, c));
    }
    return editarVarios(nuevos, true);
  }
  const c0 = p.clips.find((c) => c.id === id);
  if (!c0) return;
  editarClip(id, (c) => sinTransformar(p, c), true);
}
function sinTransformar(p: Proyecto, c: Clip): Clip {
  // En los textos normales sin keyframes de escala, la escala es su tamaño (se cambia en su panel): se queda.
  const medio = tipoTransformable(p, c) === 'medio' || !escalaPorDentro(p, c) || !!c.claves?.escala?.length;
  const claves = { ...(c.claves || {}) };
  for (const k of ['escala', 'x', 'y', 'giro', 'recorte', 'esquinas'] as const) if (medio || k !== 'escala') delete claves[k];
  const r: Clip = { ...c, x: undefined, y: undefined, giro: undefined, escalaX: undefined, escalaY: undefined, recorte: undefined, esquinas: undefined, cajaTexto: undefined, claves: Object.keys(claves).length ? claves : undefined };
  if (medio) r.escala = undefined;
  return r;
}

/** Segundo del bruto bajo el cabezal para el clip (si el cabezal está fuera, el borde más cercano). */
const fuenteCabezal = (c: Clip) => fuenteEn(c, Math.min(c.dur, Math.max(0, reloj.get().t - c.start)));

/** Rombo del recorte o de la perspectiva: pone un keyframe en el cabezal con lo que se ve, o lo quita si ya hay uno ahí. */
export function alternarClaveLibre(id: string, prop: Libre) {
  editarClip(
    id,
    (c) => {
      const f = fuenteCabezal(c);
      const hay = claveEn(c, prop, f, tolClave());
      return (hay ? quitarClave(c, prop, f, tolClave()) : ponerClave(c, prop, f, valorEn(c, prop, f), tolClave())) as Clip;
    },
    true,
  );
}
/** Quita los keyframes del recorte o de la perspectiva y deja lo que se ve en el cabezal. */
export function quitarClavesLibre(id: string, prop: Libre) {
  editarClip(
    id,
    (c) => {
      const v = valorEn(c, prop, fuenteCabezal(c));
      const { [prop]: _q, ...resto } = c.claves || {};
      return { ...c, [prop]: v, claves: Object.keys(resto).length ? resto : undefined } as Clip;
    },
    true,
  );
}

const ESQUINAS = ['Arriba izq.', 'Arriba dcha.', 'Abajo dcha.', 'Abajo izq.'];
/** Keyframes del recorte y de la perspectiva, y las 4 esquinas en números (% del ancho y del alto del contenido). */
function ClavesLibres({ clip, v, ed }: { clip: Clip; v: ReturnType<typeof valoresTransformar>; ed: (c: Parameters<typeof editarTransformacion>[1]) => void }) {
  const f = fuenteCabezal(clip);
  const dentroClip = reloj.get().t >= clip.start - 1e-3 && reloj.get().t <= fin(clip) + 1e-3;
  const fila = (prop: Libre, etiqueta: string) => {
    const ks = clip.claves?.[prop] || [];
    const en = !!claveEn(clip, prop, f, tolClave());
    return (
      <div className="fila-animable" key={prop}>
        <span className="mini" style={{ flex: 1 }}>
          {etiqueta}
          {ks.length ? ` · ${ks.length} keyframe${ks.length > 1 ? 's' : ''}` : ''}
        </span>
        {ks.length > 0 && (
          <button className="boton-sec mini" title={`Quita los keyframes de ${etiqueta.toLowerCase()} y deja lo que se ve ahora`} onClick={() => quitarClavesLibre(clip.id, prop)}>
            Quitar keyframes
          </button>
        )}
        <button
          className={`rombo-boton${en ? ' en' : ks.length ? ' animado' : ''}`}
          disabled={!dentroClip}
          title={en ? 'Quitar este keyframe' : `Poner un keyframe de ${etiqueta.toLowerCase()} en el cabezal`}
          onClick={() => alternarClaveLibre(clip.id, prop)}
        />
      </div>
    );
  };
  const esq = v.esquinas ?? [0, 1, 2, 3].map(() => ({ x: 0, y: 0 }));
  const ponerEsquina = (i: number, eje: 'x' | 'y', pct: number) => ed({ esquinas: esq.map((e, j) => (j === i ? { ...e, [eje]: Math.round(pct * 1000) / 100000 } : { ...e })) });
  return (
    <>
      {fila('recorte', 'Recorte')}
      {fila('esquinas', 'Perspectiva')}
      <details className="esquinas-numeros">
        <summary className="mini">Esquinas de la perspectiva en números</summary>
        <div className="campos-transformar">
          {ESQUINAS.map((et, i) => (
            <div key={i} style={{ display: 'contents' }}>
              <Numero etiqueta={`${et} X`} valor={esq[i].x * 100} dec={1} sufijo="%" min={-200} max={200} onAplicar={(x) => ponerEsquina(i, 'x', x)} titulo="Cuánto se mueve la esquina en horizontal (% del ancho del clip)" />
              <Numero etiqueta={`${et} Y`} valor={esq[i].y * 100} dec={1} sufijo="%" min={-200} max={200} onAplicar={(x) => ponerEsquina(i, 'y', x)} titulo="Cuánto se mueve la esquina en vertical (% del alto del clip)" />
            </div>
          ))}
        </div>
      </details>
    </>
  );
}

/** Número con coma que se aplica al pulsar Intro o al salir (admite negativos). */
export function Numero({ etiqueta, valor, dec = 0, sufijo = '', min = -Infinity, max = Infinity, onAplicar, titulo }: { etiqueta: string; valor: number; dec?: number; sufijo?: string; min?: number; max?: number; onAplicar: (v: number) => void; titulo?: string }) {
  const fmt = (v: number) => String(Math.round(v * 10 ** dec) / 10 ** dec).replace('.', ',');
  const [txt, setTxt] = useState(fmt(valor));
  useEffect(() => setTxt(fmt(valor)), [valor, dec]); // eslint-disable-line react-hooks/exhaustive-deps
  const aplicar = () => {
    const v = Number(txt.replace(',', '.').replace(/[^\d.+-]/g, ''));
    if (!Number.isFinite(v)) return setTxt(fmt(valor));
    const r = Math.min(max, Math.max(min, v));
    if (Math.abs(r - valor) > 1e-9) onAplicar(r);
    else setTxt(fmt(valor));
  };
  return (
    <label title={titulo}>
      {etiqueta}
      <span>
        <input
          inputMode="decimal"
          value={txt}
          onChange={(e) => setTxt(e.target.value)}
          onBlur={aplicar}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
            if (e.key === 'Escape') setTxt(fmt(valor));
            e.stopPropagation(); // que las teclas no lleguen a los atajos
          }}
        />
        {sufijo}
      </span>
    </label>
  );
}

/** Inspector: escala, posición, rotación, estirado y recorte en números, y «Restablecer transformación». */
export function PanelTransformar({ clip, ids }: { clip: Clip; ids?: string[] }) {
  const proyecto = useEstado((e) => e.proyecto);
  useSyncExternalStore(reloj.suscribir, () => (reloj.get().reproduciendo ? -1 : reloj.get().t)); // valores del cabezal
  const estado = useTransformar();
  const tipo = tipoTransformable(proyecto, clip);
  if (!tipo) return null;
  const { w: W, h: H } = FORMATOS[proyecto.formato];
  const v = valoresTransformar(proyecto, clip);
  const varios = !!ids && ids.length > 1;
  const ed = (cambios: Parameters<typeof editarTransformacion>[1]) => (varios ? editarTransformacionVarios(ids!, cambios, v) : editarTransformacion(clip.id, cambios));
  const rec = (lado: 'izq' | 'der' | 'arriba' | 'abajo', pctv: number) => {
    const r = { ...v.recorte, [lado]: pctv / 100 };
    const otro = { izq: 'der', der: 'izq', arriba: 'abajo', abajo: 'arriba' }[lado] as keyof typeof r;
    r[lado] = Math.max(0, Math.min(0.98 - r[otro], r[lado]));
    ed({ recorte: r });
  };
  const activa = estado.activa && (varios ? !!estado.grupo : estado.clip === clip.id);
  return (
    <>
      <h4 className="seccion-editor">Transformar{varios ? ` · ${ids!.length} clips` : ''}</h4>
      {varios && <p className="ayuda">Se ven los números del primero; lo que cambies se aplica a todos a la vez (la escala, el ancho y el alto en proporción; la rotación, la posición y el recorte, lo mismo a cada uno).</p>}
      <div className="campos-transformar">
        {tipo === 'medio' && <Numero etiqueta="Escala" valor={v.escala * 100} sufijo="%" min={1} max={2000} onAplicar={(x) => ed({ escala: x / 100 })} titulo="Zoom (proporcional)" />}
        <Numero etiqueta="Rotación" valor={v.giro} dec={1} sufijo="°" min={-3600} max={3600} onAplicar={(x) => ed({ giro: x })} titulo="Giro libre, en el sentido de las agujas" />
        <Numero etiqueta="Ancho" valor={v.escalaX * 100} sufijo="%" min={1} max={2000} onAplicar={(x) => ed({ escalaX: x / 100 })} titulo="Estirar en horizontal" />
        <Numero etiqueta="Alto" valor={v.escalaY * 100} sufijo="%" min={1} max={2000} onAplicar={(x) => ed({ escalaY: x / 100 })} titulo="Estirar en vertical" />
        <Numero etiqueta="X" valor={v.x * W} sufijo="px" onAplicar={(x) => ed({ x: x / W })} titulo="Posición horizontal (0 = centrado)" />
        <Numero etiqueta="Y" valor={v.y * H} sufijo="px" onAplicar={(x) => ed({ y: x / H })} titulo="Posición vertical (0 = centrado)" />
      </div>
      <div className="campos-transformar">
        <Numero etiqueta="Recorte izq." valor={v.recorte.izq * 100} dec={1} sufijo="%" min={0} max={98} onAplicar={(x) => rec('izq', x)} />
        <Numero etiqueta="Recorte dcha." valor={v.recorte.der * 100} dec={1} sufijo="%" min={0} max={98} onAplicar={(x) => rec('der', x)} />
        <Numero etiqueta="Recorte arriba" valor={v.recorte.arriba * 100} dec={1} sufijo="%" min={0} max={98} onAplicar={(x) => rec('arriba', x)} />
        <Numero etiqueta="Recorte abajo" valor={v.recorte.abajo * 100} dec={1} sufijo="%" min={0} max={98} onAplicar={(x) => rec('abajo', x)} />
        {tipo === 'medio' && (
          <Numero
            etiqueta="Esquinas"
            valor={clip.radio ?? 0}
            sufijo="px"
            min={0}
            max={540}
            titulo="Radio de las esquinas (px a 1080, en el lado corto): el clip encogido con ⌘T, con las esquinas redondeadas"
            onAplicar={(x) => {
              const cuales = new Set(varios ? ids : [clip.id]);
              const r = Math.max(0, Math.round(x * 10) / 10);
              cambiar((p) => ({ ...p, clips: p.clips.map((c) => (cuales.has(c.id) ? (r > 0 ? { ...c, radio: r } : (({ radio: _r, ...o }) => o)(c)) : c)) }));
            }}
          />
        )}
      </div>
      <div className="fila-botones">
        <button
          className={`boton-sec mini${activa ? ' activo' : ''}`}
          title="Caja de transformación en el visor (⌘T). Pon el cabezal dentro del clip."
          onClick={() => (activa ? aceptarTransformar() : abrirTransformar(varios ? undefined : clip.id))}
        >
          {activa ? 'Aceptar (Intro)' : 'Transformar (⌘T)'}
        </button>
        <button
          className="boton-sec mini"
          title="Recortar por los lados en el visor (C con la caja abierta)"
          onClick={() => {
            if (abrirTransformar(varios ? undefined : clip.id)) transformar.set({ ...transformar.get(), recorte: !(activa && estado.recorte) });
          }}
        >
          Recortar (C)
        </button>
        {v.perspectiva && (
          <button className="boton-sec mini" title="Quita la perspectiva (las esquinas vuelven a su sitio)" onClick={() => ed({ esquinas: undefined })}>
            Quitar perspectiva
          </button>
        )}
        <button className="boton-sec mini" title="Sin zoom, posición, giro libre, estirado, recorte ni perspectiva" onClick={() => restablecerTransformacion(varios ? ids! : clip.id)}>
          Restablecer transformación
        </button>
      </div>
      {tipo === 'medio' && !varios && <ClavesLibres clip={clip} v={v} ed={ed} />}
      <p className="ayuda">
        En el visor: arrastra dentro para mover, las asas para escalar (esquinas proporcionales, ⇧ libre; lados en un eje, ⇧ proporcional; ⌥ desde el centro), justo fuera de una esquina para girar (⇧ de 15 en 15°) y ⌘ o Ctrl + esquina para la perspectiva. Con la caja abierta: C recorta, las flechas mueven 1 px (⇧ 10 px), Intro acepta y Esc lo deja como estaba.
        {clip.claves && Object.values(clip.claves).some((x) => x?.length) ? ' Con keyframes, la escala, la posición, la rotación, el recorte y la perspectiva que los tengan se guardan en el cabezal.' : ''}
        {tipo === 'texto' && !clip.cajaTexto ? ' Pon el cabezal donde se ve el texto para girarlo, estirarlo o recortarlo.' : ''}
      </p>
    </>
  );
}

// ── Varios clips a la vez ──────────────────────────────────────────────
type Miembro = { c: Clip; geo: Geo; q: number[][]; prestada?: Caja };

/**
 * Los clips del grupo con su geometría en el cabezal (los textos, con su recuadro guardado o medido).
 * Los textos seleccionados que no se ven en el cabezal (p. ej. todos los subtítulos) no se pueden
 * medir: toman prestado el recuadro de un texto que sí se ve (de su misma pista si lo hay), para que
 * el cambio del grupo les llegue igual a todos.
 */
function miembrosGrupo(p: Proyecto, ids: string[], t: number, medidas: Record<string, Caja | null>): Miembro[] {
  const out: Miembro[] = [];
  const sinMedir: Clip[] = [];
  for (const id of ids) {
    const c = p.clips.find((x) => x.id === id);
    if (!c || !tipoTransformable(p, c)) continue;
    const geo = geometria(p, c, t, medidas[id] ?? null);
    if (geo) out.push({ c, geo, q: conEscena(geo.E, esquinasVisibles(geo.M, geo.rect)) });
    else if (tipoTransformable(p, c) === 'texto') sinMedir.push(c);
  }
  const textos = out.filter((m) => m.geo.tipo === 'texto' && m.geo.caja);
  for (const c of sinMedir) {
    const de = textos.find((m) => m.c.pista === c.pista) ?? textos[0];
    if (!de) continue;
    const k = de.geo.caja!;
    const caja = { x: k.x, y: k.y, w: k.w, h: k.h };
    const geo = geometria(p, { ...c, cajaTexto: caja }, t, null);
    if (geo) out.push({ c, geo, q: conEscena(geo.E, esquinasVisibles(geo.M, geo.rect)), prestada: caja });
  }
  return out;
}

/** Lo que le pasa a un clip con la operación del grupo (desde cómo estaba al empezar el gesto). */
function aplicarGrupo(base: Clip, m: Miembro, op: Parameters<typeof transformarEnGrupo>[1], W: number, H: number, tc: number): Clip {
  // Con el zoom de la escena puesto, la operación se pasa al lienzo sin él.
  const E = m.geo.E;
  if (E) op = { ...op, pivote: sinEscena(E, op.pivote), dx: (op.dx ?? 0) / E[0], dy: (op.dy ?? 0) / E[0] };
  const n = valoresEnGrupo(m.geo.c, m.geo.p, m.geo.tipo === 'medio' || !!base.claves?.escala?.length, op, W, H) as Partial<Record<'escala' | 'escalaX' | 'escalaY' | 'giro' | 'x' | 'y', number>>;
  // Texto fuera del cabezal: se queda con el recuadro prestado (sin él, la exportación no lo transforma).
  let c = m.prestada && !base.cajaTexto ? { ...base, cajaTexto: m.prestada } : base;
  if (n.escala !== undefined) c = poner(c, 'escala', n.escala, tc);
  if (n.escalaX !== undefined) c = { ...c, escalaX: n.escalaX, escalaY: n.escalaY };
  if (n.giro !== undefined) {
    const g = c.claves?.giro?.length ? n.giro : normalizarGrados(n.giro);
    c = poner(c, 'giro', Math.round(g * 100) / 100, tc);
  }
  return poner(poner(c, 'x', n.x!, tc), 'y', n.y!, tc);
}

function CajaGrupo({ t }: { t: number }) {
  const raiz = useRef<HTMLDivElement>(null);
  const proyecto = useEstado((e) => e.proyecto);
  const seleccion = useEstado((e) => e.seleccion);
  const estado = useTransformar();
  const [medidas, setMedidas] = useState<Record<string, Caja | null>>({});
  const [pantalla, setPantalla] = useState(1);
  const [cmd, setCmd] = useState(false);
  const { w: W, h: H } = FORMATOS[proyecto.formato];

  // Los textos sin recuadro guardado se miden en el visor (los que se ven en el cabezal).
  useEffect(() => {
    let vivo = true;
    const id = requestAnimationFrame(() => {
      if (!vivo) return;
      const p = almacen.get().proyecto;
      const nuevas: Record<string, Caja | null> = {};
      let cambio = false;
      for (const sid of seleccion) {
        const c = p.clips.find((x) => x.id === sid);
        if (!c || (c.cajaTexto && !vivoRotulo(c)) || tipoTransformable(p, c) !== 'texto') continue;
        const k = t >= c.start - 1e-4 && t < fin(c) - 1e-4 ? medirTexto(c.id) : null;
        nuevas[sid] = k;
        const m = medidas[sid];
        if (!k !== !m || (k && m && Math.abs(k.x - m.x) + Math.abs(k.y - m.y) + Math.abs(k.w - m.w) + Math.abs(k.h - m.h) > 1e-4)) cambio = true;
      }
      if (cambio) setMedidas(nuevas);
    });
    return () => {
      vivo = false;
      cancelAnimationFrame(id);
    };
  });
  useEffect(() => {
    const el = raiz.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (el.offsetWidth && r.width) setPantalla(r.width / el.offsetWidth);
  });
  useEffect(() => {
    const k = (e: KeyboardEvent) => (e.key === 'Meta' || e.key === 'Control') && setCmd(e.type === 'keydown');
    const fuera = () => setCmd(false);
    window.addEventListener('keydown', k, true);
    window.addEventListener('keyup', k, true);
    window.addEventListener('blur', fuera);
    return () => {
      window.removeEventListener('keydown', k, true);
      window.removeEventListener('keyup', k, true);
      window.removeEventListener('blur', fuera);
    };
  }, []);

  const miembros = miembrosGrupo(proyecto, seleccion, t, medidas);
  if (miembros.length < 2) return null;
  const caja = cajaGrupo(miembros.map((m) => m.q))!;
  const M = matrizLibre(caja);
  const rectTodo = { u0: 0, u1: 1, v0: 0, v1: 1 };
  const q = esquinasVisibles(M, rectTodo);
  const activa = estado.activa && !!estado.grupo;
  const recortando = activa && estado.recorte;
  const asa = 9 / pantalla;
  const tc = reloj.get().t;
  const pivote: [number, number] = [caja.cx, caja.cy];
  const aPx = (ev: { clientX: number; clientY: number }) => {
    const r = raiz.current!.getBoundingClientRect();
    return [((ev.clientX - r.left) / r.width) * W, ((ev.clientY - r.top) / r.height) * H] as [number, number];
  };

  /** Un gesto sobre todo el grupo: un paso de deshacer al primer movimiento, siempre desde cómo estaban. */
  const gesto = (ev: React.PointerEvent, aplicarMov: (base: Map<string, Clip>, P: [number, number], m: PointerEvent) => Map<string, Clip> | null) => {
    if (ev.button !== 0) return;
    ev.stopPropagation();
    ev.preventDefault();
    abrirGrupo();
    const p = almacen.get().proyecto;
    const base = new Map(miembros.map((m) => [m.c.id, conCaja(p.clips.find((c) => c.id === m.c.id)!)]));
    const P0 = aPx(ev);
    let movido = false;
    try {
      (ev.target as HTMLElement).setPointerCapture(ev.pointerId);
    } catch {}
    const mover = (m: PointerEvent) => {
      const P = aPx(m);
      if (!movido && Math.hypot((P[0] - P0[0]) * pantalla, (P[1] - P0[1]) * pantalla) < 2) return;
      const nuevos = aplicarMov(base, P, m);
      if (!nuevos) return;
      if (!movido) marcarPaso();
      movido = true;
      editarVarios(nuevos, false);
    };
    const soltar = () => {
      window.removeEventListener('pointermove', mover);
      window.removeEventListener('pointerup', soltar);
    };
    window.addEventListener('pointermove', mover);
    window.addEventListener('pointerup', soltar);
  };
  const conOp = (op: Omit<Parameters<typeof transformarEnGrupo>[1], 'pivote'> & { pivote?: [number, number] }) => (base: Map<string, Clip>) =>
    new Map(miembros.map((m) => [m.c.id, aplicarGrupo(base.get(m.c.id)!, m, { pivote, ...op }, W, H, tc)]));

  const moverDentro = (ev: React.PointerEvent) => {
    const P0 = aPx(ev);
    gesto(ev, (base, P) => conOp({ dx: P[0] - P0[0], dy: P[1] - P0[1] })(base));
  };

  const escalar = (i: number) => (ev: React.PointerEvent) => {
    if (ev.metaKey || ev.ctrlKey) {
      if (i > 3) return;
      // Perspectiva: la misma esquina de cada uno se mueve lo mismo que la del grupo.
      return gesto(ev, (base, P) => {
        const v = [P[0] - q[i][0], P[1] - q[i][1]];
        const nuevos = new Map<string, Clip>();
        for (const m of miembros) {
          const c0 = base.get(m.c.id)!;
          const esquinas = esquinasConPunto(m.geo.c, m.geo.p, i, sinEscena(m.geo.E, [m.q[i][0] + v[0], m.q[i][1] + v[1]]));
          if (esquinas) nuevos.set(m.c.id, poner(c0, 'esquinas', esquinas, reloj.get().t));
        }
        return nuevos;
      });
    }
    gesto(ev, (base, P, m) => {
      const lado = i >= 4;
      const r = escalarConAsa(M, caja, rectTodo, i, P, { proporcional: lado ? m.shiftKey : !m.shiftKey, centro: m.altKey });
      // El grupo se escala alrededor de su centro y el centro se mueve r.dx, r.dy.
      return conOp({ fx: r.fx, fy: r.fy, dx: r.dx, dy: r.dy })(base);
    });
  };

  const girar = (ev: React.PointerEvent) => {
    if (dentro(q, aPx(ev))) return moverDentro(ev);
    const a0 = anguloDesde(pivote[0], pivote[1], aPx(ev));
    gesto(ev, (base, P, m) => {
      let g = anguloDesde(pivote[0], pivote[1], P) - a0;
      if (m.shiftKey) g = Math.round(g / 15) * 15;
      return conOp({ giro: g })(base);
    });
  };

  // Recortar el grupo: cada uno se recorta lo mismo en píxeles por ese lado (en sus ejes).
  const recortar = (i: number) => (ev: React.PointerEvent) =>
    gesto(ev, (base, P) => {
      const izq = i === 0 || i === 3 || i === 7;
      const der = i === 1 || i === 2 || i === 5;
      const arriba = i === 0 || i === 1 || i === 4;
      const abajo = i === 2 || i === 3 || i === 6;
      const x0 = caja.cx - caja.bw / 2;
      const y0 = caja.cy - caja.bh / 2;
      const d = { izq: P[0] - x0, der: x0 + caja.bw - P[0], arriba: P[1] - y0, abajo: y0 + caja.bh - P[1] };
      const nuevos = new Map<string, Clip>();
      const redondo = (x: number) => Math.round(x * 1e4) / 1e4;
      const lim = (x: number, otro: number) => Math.max(0, Math.min(0.98 - otro, x));
      for (const m of miembros) {
        const c0 = base.get(m.c.id)!;
        const r = { ...recorteDe(m.geo.c) };
        const anchoPx = Math.abs(m.geo.p.bw * m.geo.p.sx * (m.geo.E?.[0] ?? 1));
        const altoPx = Math.abs(m.geo.p.bh * m.geo.p.sy * (m.geo.E?.[0] ?? 1));
        if (izq) r.izq = lim(r.izq + d.izq / anchoPx, r.der);
        if (der) r.der = lim(r.der + d.der / anchoPx, r.izq);
        if (arriba) r.arriba = lim(r.arriba + d.arriba / altoPx, r.abajo);
        if (abajo) r.abajo = lim(r.abajo + d.abajo / altoPx, r.arriba);
        nuevos.set(m.c.id, poner(c0, 'recorte', { izq: redondo(r.izq), der: redondo(r.der), arriba: redondo(r.arriba), abajo: redondo(r.abajo) }, reloj.get().t));
      }
      return nuevos;
    });

  const puntos = [...q, ...q.map((p, i) => [(p[0] + q[(i + 1) % 4][0]) / 2, (p[1] + q[(i + 1) % 4][1]) / 2])];
  const pct = (p: number[]) => ({ left: `${(p[0] / W) * 100}%`, top: `${(p[1] / H) * 100}%` });
  const poligono = (pts: number[][]) => pts.map((p) => `${p[0]},${p[1]}`).join(' ');
  return (
    <div
      ref={raiz}
      className={`caja-transformar${activa ? ' activa' : ''}`}
      style={{ ['--asa' as string]: `${asa}px` }}
      onPointerDown={(ev) => {
        if (ev.button !== 0) return;
        if (dentro(q, aPx(ev))) return moverDentro(ev);
        ev.stopPropagation();
        aceptarTransformar();
      }}
    >
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
        {miembros.map((m) => (
          <polygon key={m.c.id} points={poligono(m.q)} className="contenido" style={{ strokeWidth: 1 / pantalla }} />
        ))}
        <polygon points={poligono(q)} className="borde" style={{ strokeWidth: 1.5 / pantalla }} />
      </svg>
      {!recortando &&
        q.map((p, i) => <div key={`g${i}`} className="zona-girar" title="Girar todo (⇧ de 15 en 15°)" style={{ ...pct(p), cursor: CURSOR_GIRAR }} onPointerDown={girar} />)}
      {puntos.map((p, i) => {
        const ang = (Math.atan2(p[1] - pivote[1], p[0] - pivote[0]) * 180) / Math.PI;
        const esquina = i < 4;
        const persp = !recortando && esquina && cmd;
        return (
          <div
            key={i}
            className={`asa${recortando ? ' recorte' : ''}${persp ? ' perspectiva' : ''}`}
            title={recortando ? 'Recortar todos' : esquina ? 'Escalar todos (⇧ libre, ⌥ desde el centro, ⌘ perspectiva)' : 'Estirar todos en un eje (⇧ proporcional, ⌥ desde el centro)'}
            style={{ ...pct(p), cursor: persp ? 'crosshair' : cursorEscalar(ang) }}
            onPointerDown={recortando ? recortar(i) : escalar(i)}
          />
        );
      })}
      {activa && (
        <div className="barra-transformar" onPointerDown={(e) => e.stopPropagation()} style={{ transform: `scale(${1 / pantalla})` }}>
          <span>{recortando ? `Recortar ${miembros.length}` : `Transformación libre · ${miembros.length} clips`}</span>
          <button className={recortando ? 'en' : ''} title="Recortar por los lados (C)" onClick={() => transformar.set({ ...transformar.get(), recorte: !recortando })}>
            Recortar
          </button>
          <button title="Aceptar (Intro)" onClick={aceptarTransformar}>
            Aceptar
          </button>
          <button title="Dejarlo como estaba (Esc)" onClick={cancelarTransformar}>
            Cancelar
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * Inspector con varios seleccionados: el cambio del número se aplica a todos en relativo (la escala,
 * el ancho y el alto se multiplican; la rotación, la posición y el recorte se suman). Un paso de
 * deshacer. `v` = los valores del primero (los que se ven en los campos).
 */
export function editarTransformacionVarios(ids: string[], cambios: Partial<Pick<Clip, 'escala' | 'x' | 'y' | 'giro' | 'escalaX' | 'escalaY' | 'recorte' | 'esquinas'>>, v: ReturnType<typeof valoresTransformar>) {
  const p = almacen.get().proyecto;
  const t = reloj.get().t;
  const nuevos = new Map<string, Clip>();
  // Los textos que no se ven en el cabezal no se pueden medir: toman el recuadro de uno medido
  // (de su misma pista si lo hay), para que el cambio les llegue a todos (p. ej. todos los subtítulos).
  const medidos = ids.map((id) => p.clips.find((c) => c.id === id)).filter((c): c is Clip => !!c && tipoTransformable(p, c) === 'texto').map(conCaja).filter((c) => c.cajaTexto);
  for (const id of ids) {
    const c0 = p.clips.find((c) => c.id === id);
    if (!c0 || !tipoTransformable(p, c0)) continue;
    let c = conCaja(c0);
    if (tipoTransformable(p, c) === 'texto' && !c.cajaTexto) {
      const de = medidos.find((m) => m.pista === c.pista) ?? medidos[0];
      if (de?.cajaTexto) c = { ...c, cajaTexto: { ...de.cajaTexto } };
    }
    if (tipoTransformable(p, c) === 'texto' && !c.cajaTexto && Object.keys(cambios).some((k) => k !== 'x' && k !== 'y')) continue;
    const w = valoresTransformar(p, c);
    for (const [k, val] of Object.entries(cambios)) {
      if (k === 'escala') c = poner(c, 'escala', Math.max(0.01, w.escala * ((val as number) / (v.escala || 1))), t);
      else if (k === 'giro') c = poner(c, 'giro', Math.round((w.giro + (val as number) - v.giro) * 100) / 100, t);
      else if (k === 'x') c = poner(c, 'x', w.x + (val as number) - v.x, t);
      else if (k === 'y') c = poner(c, 'y', w.y + (val as number) - v.y, t);
      else if (k === 'escalaX') c = { ...c, escalaX: +(w.escalaX * ((val as number) / (v.escalaX || 1))).toFixed(5) };
      else if (k === 'escalaY') c = { ...c, escalaY: +(w.escalaY * ((val as number) / (v.escalaY || 1))).toFixed(5) };
      else if (k === 'recorte') {
        const r = val as ReturnType<typeof recorteDe>;
        const lim = (x: number) => Math.max(0, Math.min(0.98, x));
        const n = { izq: lim(w.recorte.izq + r.izq - v.recorte.izq), der: lim(w.recorte.der + r.der - v.recorte.der), arriba: lim(w.recorte.arriba + r.arriba - v.recorte.arriba), abajo: lim(w.recorte.abajo + r.abajo - v.recorte.abajo) };
        c = poner(c, 'recorte', recorteDe({ recorte: n }), t);
      } else c = { ...c, [k]: val };
    }
    nuevos.set(id, c);
  }
  editarVarios(nuevos, true);
}
