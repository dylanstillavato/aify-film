import { colocarIncluido, reemplazarPorIncluido } from '../incluidos';
import { esAjuste, hayFusion, hayPila } from '../../shared/pila.mjs';
import { nuevaCapaAjuste } from '../pila';
import './pila-efectos.css';
import { soltarIncluido } from './Incluidos';
import { TIPOS_GRAFICO } from './Graficos';
import { abrirLamina } from '../lamina';
import { FACTOR_MAX, FACTOR_MIN, velocidadEn, velocidadVariable } from '../../shared/modelo.mjs';
import { MenuClip } from './MenuClip';
import { Mezclador } from './Mezclador';
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, Fragment } from 'react';
import { aFotograma, duracionProyecto, enlazados, fin, localDeFuente, RAMPAS, valorEn, sobrescribir, timecode, esConstante, factorConstante, finFuente, fuenteEn } from '../../shared/modelo.mjs';
import { deseleccionar, pegarIzquierda, conTextos, ponerFundido } from '../acciones';
import { moverPalabra, moverTiemposGrafico } from '../../shared/parametros-documental.mjs';
import './palabras-linea.css';
import { moverPista, renombrarPista, anadirSubtitulo, anadirPista, bordesSubtitulo, borrarPista, brollArriba, brollConIA, sfxDelVideo, igualarVolumen, mejorarVoz, ajustarZoomATodo, colocar, colocarRuta, cortarEn, importar, seleccionar } from '../acciones';
import { ajustar, almacen, cambiar, cambiarSinPaso, irA, marcarPaso, reloj, reproducir, useEstado, useMedios } from '../estado';
import type { Clip, EstadoMedio, Medio, Pista, Proyecto } from '../tipos';
import { Icono } from './Iconos';
import { LineaTrozos } from './Trozos';
import './claves.css';
import { FilasClaves, RombosClip } from './ClavesLinea';
import { separarSeleccion } from '../acciones';
import { empezarDeslizar, reemplazarCon, reemplazarConRuta, type InfoDeslizar } from '../reemplazo';
import { medioCompatible } from '../../shared/reemplazar.mjs';
import { medioDe } from '../../shared/secuencias.mjs';
import { conMezclaPista, pistasEnSolo } from '../../shared/mezcla.mjs';
import { enPista, nombrePista } from '../../shared/pistas.mjs';
import { VentanaReemplazar } from './Reemplazar';
import { durArrastrada, pulsarConCmd, soltarTramo } from '../montaje';
import { CortesPista, MarcadoresRegla, RangoRegla } from './Montaje';
import { abrirDentro } from '../secuencias';
import { BotonSecuencia, PestanasSecuencias } from './Secuencias';
import { deslizadorZoom, limitarZoom, porPista, tramoVisible, zoomDeslizador, trozoDeClip, ventanaDe, type VentanaLinea } from '../../shared/ventana-linea.mjs';

const CAB = 156;
const ALTO = { video: 68, audio: 52, texto: 46 } as const;
const ALTO_COMPACTA = { video: 26, audio: 26, texto: 26 } as const;
const REGLA = 28;
const BORDE = 7;

type TipoArrastre = 'mover' | 'izq' | 'der';
interface Arrastre {
  tipo: TipoArrastre;
  principal: string;
  ids: Set<string>;
  x0: number;
  dx: number; // segundos
  dp: number; // desplazamiento de pista
  movido: boolean;
}

/** Aplica el arrastre en curso a los clips (sin sobrescribir), para pintarlo. */
function aplicar(p: Proyecto, a: Arrastre): Clip[] {
  const princ = p.clips.find((c) => c.id === a.principal)!;
  const tipoPista = p.pistas.find((t) => t.id === princ.pista)!.tipo;
  const mismas = p.pistas.filter((t) => t.tipo === tipoPista);
  return p.clips.map((c) => {
    if (!a.ids.has(c.id)) return c;
    if (a.tipo === 'mover') {
      const idx = mismas.findIndex((t) => t.id === c.pista);
      const nueva = a.dp && idx >= 0 ? mismas[idx + a.dp] : undefined;
      // Un texto o gráfico puede ir a cualquier pista de texto o de gráficos: se lleva su papel y se ve igual.
      const q = nueva && !nueva.bloqueada && nueva.id !== c.pista ? (enPista(p, c, nueva.id) as Clip) : c;
      return { ...q, start: c.start + a.dx };
    }
    // Con velocidad, el borde izquierdo cae en el segundo del bruto que se veía ahí (las claves de
    // velocidad van pegadas al bruto, así que lo demás del clip no cambia de sitio).
    // Los subtítulos de la cabeza guardan cuándo entra cada palabra: se quedan donde se dicen.
    if (a.tipo === 'izq') return { ...c, start: c.start + a.dx, in: fuenteEn(c, a.dx), dur: c.dur - a.dx, ...(c.grafico ? { grafico: moverTiemposGrafico(c.grafico, -a.dx, c.dur - a.dx) } : {}) };
    return { ...c, dur: c.dur + a.dx };
  });
}

/** «×1,5», «×0,25»: el factor de una velocidad constante. */
export const formatoFactor = (k: number) => `×${String(Math.round(k * 100) / 100).replace('.', ',')}`;

/** Límite de dx para que ningún clip se salga de su medio ni de 0. */
function limitar(p: Proyecto, a: Arrastre, dx: number) {
  const f = 1 / p.fps;
  for (const c of p.clips) {
    if (!a.ids.has(c.id)) continue;
    const m = p.medios[c.medio];
    const fija = !m || m.tipo === 'imagen' || !!c.congelado; // fotos, textos y congelados se estiran sin límite
    if (a.tipo === 'mover') dx = Math.max(dx, -c.start);
    else if (a.tipo === 'izq') {
      dx = Math.max(dx, -c.start);
      if (!fija) dx = Math.max(dx, localDeFuente(c, 0));
      dx = Math.min(dx, c.dur - f);
    } else {
      dx = Math.max(dx, f - c.dur);
      if (!fija && m) dx = Math.min(dx, localDeFuente(c, m.duracion) - c.dur);
    }
  }
  return dx;
}

export function Linea() {
  const proyecto = useEstado((e) => e.proyecto);
  const zoom = useEstado((e) => e.zoom);
  const seleccion = useEstado((e) => e.seleccion);
  const herramienta = useEstado((e) => e.herramienta);
  const iman = useEstado((e) => e.iman);
  const compactas = useEstado((e) => e.compactas);
  const altos = compactas ? ALTO_COMPACTA : ALTO;
  const med = useMedios();
  const scroll = useRef<HTMLDivElement>(null);
  const contenido = useRef<HTMLDivElement>(null);
  const [arr, setArr] = useState<Arrastre | null>(null);
  const arrRef = useRef<Arrastre | null>(null);
  arrRef.current = arr;
  const [fantasma, setFantasma] = useState<{ pista: string; t: number; dur: number; reemplaza?: string } | null>(null);
  const [infoDesliz, setInfoDesliz] = useState<InfoDeslizar | null>(null);
  const [avisoLinea, setAvisoLinea] = useState<string | null>(null);
  const soloVoz = proyecto.pistas.some((t) => t.tipo === 'video' && t.id !== 'v1' && t.oculta);
  const vozMejorada = useMemo(() => {
    const voz = new Set(proyecto.pistas.filter((t) => t.tipo === 'audio' && t.papel === 'voz').map((t) => t.id));
    const ids = new Set(proyecto.clips.filter((c) => voz.has(c.pista) && c.medio).map((c) => c.medio));
    return ids.size > 0 && [...ids].every((id) => proyecto.medios[id]?.vozLimpia);
  }, [proyecto.pistas, proyecto.clips, proyecto.medios]);
  const [menu, setMenu] = useState<{ x: number; y: number; pista: string } | null>(null);
  const cerrarMenu = useCallback(() => setMenu(null), []);
  // Pista que se está recolocando y el hueco donde caería.
  const [ordena, setOrdena] = useState<{ id: string; hueco: number } | null>(null);
  // Recuadro de selección (arrastrar en una zona vacía de la línea de tiempo)
  const [caja, setCaja] = useState<{ x0: number; y0: number; x1: number; y1: number; sumar: boolean; base: string[] } | null>(null);

  const haySolo = pistasEnSolo(proyecto).length > 0;
  const total = duracionProyecto(proyecto);
  const anchoCont = Math.max((total + 30) * zoom, 2000);
  const sel = useMemo(() => new Set(seleccion), [seleccion]);
  const clipsVista = useMemo(() => (arr ? aplicar(proyecto, arr) : proyecto.clips), [proyecto, arr]);
  const clipsDe = useMemo(() => porPista(clipsVista), [clipsVista]);
  // Solo se dibujan los clips cercanos a lo que se ve: con el vlog de Gonzalo (1.486 clips) la ventana
  // tenía 13.000 elementos y mover el cabezal costaba más que pintar el vídeo.
  const vista = useVentanaLinea(scroll, zoom);

  const tiempoDe = useCallback(
    (clientX: number) => {
      const r = contenido.current!.getBoundingClientRect();
      return Math.max(0, (clientX - r.left - CAB) / zoom);
    },
    [zoom],
  );

  /** Puntos a los que se pega: bordes de clips (menos los que se mueven), cabezal y 0. */
  const puntosIman = useCallback(
    (excluir: Set<string>) => {
      const pts = [0, aFotograma(reloj.get().t, proyecto.fps)];
      for (const c of proyecto.clips) if (!excluir.has(c.id)) pts.push(c.start, fin(c));
      for (const k of proyecto.marcadores ?? []) pts.push(k.t);
      return pts;
    },
    [proyecto],
  );

  const pegar = useCallback(
    (t: number, excluir: Set<string>) => {
      if (!iman) return t;
      const umbral = 8 / zoom;
      let mejor = t;
      let dist = umbral;
      for (const q of puntosIman(excluir)) {
        if (Math.abs(q - t) < dist) {
          dist = Math.abs(q - t);
          mejor = q;
        }
      }
      return mejor;
    },
    [iman, zoom, puntosIman],
  );

  // ── Arrastre de clips ───────────────────────────────────────────
  useEffect(() => {
    if (!arr) return;
    const mover = (e: PointerEvent) => {
      const a = arrRef.current!;
      const p = almacen.get().proyecto;
      const princ = p.clips.find((c) => c.id === a.principal)!;
      let dx = (e.clientX - a.x0) / zoom;
      // Imán sobre el borde que manda
      if (iman) {
        const umbral = 8 / zoom;
        const bordes = a.tipo === 'mover' ? [princ.start, fin(princ)] : a.tipo === 'izq' ? [princ.start] : [fin(princ)];
        let mejor: number | null = null;
        for (const b of bordes) {
          for (const q of puntosIman(a.ids)) {
            const d = q - (b + dx);
            if (Math.abs(d) < umbral && (mejor === null || Math.abs(d) < Math.abs(mejor))) mejor = d;
          }
        }
        if (mejor !== null) dx += mejor;
      }
      dx = aFotograma(limitar(p, a, dx), p.fps);
      let dp = 0;
      if (a.tipo === 'mover') {
        const fila = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.closest('[data-pista]') as HTMLElement | null;
        const tipo = p.pistas.find((t) => t.id === princ.pista)!.tipo;
        const mismas = p.pistas.filter((t) => t.tipo === tipo);
        const destino = fila && mismas.findIndex((t) => t.id === fila.dataset.pista);
        if (destino !== null && destino !== undefined && destino >= 0) dp = destino - mismas.findIndex((t) => t.id === princ.pista);
        else dp = a.dp;
      }
      const movido = a.movido || Math.abs(e.clientX - a.x0) > 3 || dp !== 0;
      setArr({ ...a, dx, dp, movido });
    };
    const soltar = () => {
      const a = arrRef.current!;
      setArr(null);
      if (!a.movido || (a.dx === 0 && a.dp === 0)) return;
      // Un subtítulo estirado o encogido por un borde: el de al lado cede o recoge el tiempo.
      const p0 = almacen.get().proyecto;
      const pr = p0.clips.find((c) => c.id === a.principal);
      if (pr && a.tipo !== 'mover' && a.ids.size === 1 && p0.pistas.find((t) => t.id === pr.pista)?.tipo === 'texto') {
        const n = aplicar(p0, a).find((c) => c.id === pr.id)!;
        bordesSubtitulo(pr.id, n.start, n.start + n.dur);
        return;
      }
      cambiar((p) => {
        const nuevos = aplicar(p, a).map((c) => (a.ids.has(c.id) ? { ...c, start: aFotograma(c.start, p.fps), in: !c.medio && (c.claves || c.grafico?.lamina) ? c.in : Math.max(0, c.in), dur: aFotograma(c.dur, p.fps) } : c));
        let clips = nuevos;
        for (const c of nuevos.filter((x) => a.ids.has(x.id))) clips = sobrescribir(clips, c.pista, c.start, fin(c), a.ids);
        // Los textos de los vídeos movidos o recortados se quedan encima de su vídeo (los que se
        // arrastran a mano pasan a ser del vídeo que tengan debajo).
        return conTextos(p, clips, a.ids);
      });
    };
    window.addEventListener('pointermove', mover);
    window.addEventListener('pointerup', soltar, { once: true });
    return () => {
      window.removeEventListener('pointermove', mover);
      window.removeEventListener('pointerup', soltar);
    };
  }, [arr !== null, zoom, iman, puntosIman]); // eslint-disable-line react-hooks/exhaustive-deps

  /**
   * Arrastrar la cabecera de una pista: la lleva a otro sitio, y con él a otra altura en pantalla (lo de
   * arriba tapa lo de abajo). Vídeo, texto y gráficos se mezclan como se quiera; el audio, siempre abajo.
   */
  const arrastrarPista = (e: React.PointerEvent, pista: Pista) => {
    if (e.button !== 0 || e.ctrlKey || (e.target as HTMLElement).closest('button, input')) return;
    const y0 = e.clientY;
    let hueco: number | null = null;
    const mover = (ev: PointerEvent) => {
      if (hueco === null && Math.abs(ev.clientY - y0) < 5) return;
      const filas = [...contenido.current!.querySelectorAll<HTMLElement>('[data-fila]')].map((el) => el.getBoundingClientRect());
      hueco = filas.filter((b) => ev.clientY > b.top + b.height / 2).length;
      const visuales = almacen.get().proyecto.pistas.filter((t) => t.tipo !== 'audio').length;
      hueco = pista.tipo === 'audio' ? Math.max(visuales, hueco) : Math.min(visuales, hueco);
      setOrdena({ id: pista.id, hueco });
    };
    const quitar = () => {
      window.removeEventListener('pointermove', mover);
      window.removeEventListener('pointerup', soltar);
      window.removeEventListener('keydown', tecla, true);
      setOrdena(null);
    };
    const soltar = () => {
      quitar();
      if (hueco !== null) moverPista(pista.id, hueco);
    };
    // Esc: se deja donde estaba.
    const tecla = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape' || hueco === null) return;
      ev.stopPropagation();
      quitar();
    };
    window.addEventListener('pointermove', mover);
    window.addEventListener('pointerup', soltar);
    window.addEventListener('keydown', tecla, true);
  };

  /** Clic derecho o control + clic: el menú del clip (si no estaba seleccionado, se selecciona solo él). */
  const abrirMenu = (e: React.MouseEvent, c: Clip, pista: Pista) => {
    e.preventDefault();
    e.stopPropagation();
    if (!sel.has(c.id)) seleccionar(c.id);
    setMenu({ x: e.clientX, y: e.clientY, pista: pista.id });
  };

  /** Recuadro: lo que toque queda seleccionado (con ⇧ o ⌘ se suma a lo que ya había). */
  const empezarCaja = (e: React.PointerEvent) => {
    if (e.button !== 0 || e.ctrlKey) return;
    const sumar = e.shiftKey || e.metaKey;
    if (!sumar) seleccionar(null);
    const base = sumar ? almacen.get().seleccion : [];
    setCaja({ x0: e.clientX, y0: e.clientY, x1: e.clientX, y1: e.clientY, sumar, base });
    const mover = (ev: PointerEvent) => {
      setCaja((k) => (k ? { ...k, x1: ev.clientX, y1: ev.clientY } : k));
      const x0 = Math.min(e.clientX, ev.clientX), x1 = Math.max(e.clientX, ev.clientX);
      const y0 = Math.min(e.clientY, ev.clientY), y1 = Math.max(e.clientY, ev.clientY);
      if (x1 - x0 < 3 && y1 - y0 < 3) return;
      const dentro: string[] = [];
      contenido.current!.querySelectorAll<HTMLElement>('[data-clip]').forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.right > x0 && r.left < x1 && r.bottom > y0 && r.top < y1) dentro.push(el.dataset.clip!);
      });
      const todos = new Set([...base, ...dentro]);
      ajustar({ seleccion: [...enlazados(almacen.get().proyecto.clips, todos)] });
    };
    const soltar = () => {
      window.removeEventListener('pointermove', mover);
      setCaja(null);
    };
    window.addEventListener('pointermove', mover);
    window.addEventListener('pointerup', soltar, { once: true });
  };

  const alPulsarClip = (e: React.PointerEvent, c: Clip, pista: Pista) => {
    if (e.button !== 0 || e.ctrlKey) return; // control + clic = menú (lo abre onContextMenu)
    e.stopPropagation();
    if (pista.bloqueada) return;
    if (herramienta === 'cuchilla') {
      let t = aFotograma(tiempoDe(e.clientX), proyecto.fps);
      const cab = reloj.get().t;
      if (Math.abs(cab - t) * zoom < 6) t = aFotograma(cab, proyecto.fps);
      cortarEn(t, e.altKey ? new Set([c.id]) : enlazados(proyecto.clips, new Set([c.id])));
      return;
    }
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const x = e.clientX - r.left;
    const borde = r.width > 60 ? BORDE + 4 : BORDE; // los 4 px pegados a un corte son del propio corte
    const tipo: TipoArrastre = x < borde ? 'izq' : x > r.width - borde ? 'der' : 'mover';
    if (pulsarConCmd(e, c, pista, tipo, zoom)) return;
    // Deslizar (slip): ⌥ + arrastrar dentro del clip, o la herramienta Deslizar en cualquier sitio
    // del clip (con ⌥, solo ese clip, sin su enlazado). Cambia qué parte del bruto se ve.
    const deslizarAqui = pista.tipo !== 'texto' && !e.shiftKey && !e.metaKey && (herramienta === 'deslizar' || (e.altKey && tipo === 'mover'));
    if (deslizarAqui) {
      if (!sel.has(c.id)) seleccionar(c.id);
      if (empezarDeslizar(e, c.id, tiempoDe(e.clientX), zoom, herramienta === 'deslizar' && e.altKey, setInfoDesliz)) return;
      if (herramienta === 'deslizar') return;
    }
    if (e.shiftKey || e.metaKey) {
      seleccionar(c.id, true);
      return;
    }
    if (!sel.has(c.id)) seleccionar(c.id);
    const ids =
      tipo === 'mover'
        ? new Set(almacen.get().seleccion)
        : e.altKey
          ? new Set([c.id])
          : enlazados(proyecto.clips, new Set([c.id]));
    setArr({ tipo, principal: c.id, ids, x0: e.clientX, dx: 0, dp: 0, movido: false });
  };

  // Los mismos manejadores en todos los pintados: si cambiaran, cada clip se redibujaría aunque fuera igual.
  const manejar = useRef({ alPulsarClip, abrirMenu });
  manejar.current = { alPulsarClip, abrirMenu };
  const alPulsar = useCallback((e: React.PointerEvent, c: Clip, pista: Pista) => manejar.current.alPulsarClip(e, c, pista), []);
  const alMenu = useCallback((e: React.MouseEvent, c: Clip, pista: Pista) => manejar.current.abrirMenu(e, c, pista), []);

  // ── Regla / cabezal ─────────────────────────────────────────────
  const alPulsarRegla = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    reproducir(false);
    const mover = (x: number) => irA(aFotograma(pegar(tiempoDe(x), new Set()), proyecto.fps));
    mover(e.clientX);
    const mm = (ev: PointerEvent) => mover(ev.clientX);
    window.addEventListener('pointermove', mm);
    window.addEventListener('pointerup', () => window.removeEventListener('pointermove', mm), { once: true });
  };

  // ── Zoom con ⌘ + rueda, centrado en el puntero ─────────────────
  useEffect(() => {
    const el = scroll.current!;
    const rueda = (e: WheelEvent) => {
      if (!(e.metaKey || e.ctrlKey)) return;
      e.preventDefault();
      const z0 = almacen.get().zoom;
      const r = el.getBoundingClientRect();
      const xEnVista = e.clientX - r.left - CAB;
      const t = (el.scrollLeft + xEnVista) / z0;
      const z1 = limitarZoom(z0 * Math.exp(-e.deltaY * 0.01));
      ajustar({ zoom: z1 });
      requestAnimationFrame(() => (el.scrollLeft = t * z1 - xEnVista));
    };
    el.addEventListener('wheel', rueda, { passive: false });
    return () => el.removeEventListener('wheel', rueda);
  }, []);

  // ── Soltar medios (desde la biblioteca o desde el Finder) ──────
  const sobreCarril = (e: React.DragEvent, pista: Pista) => {
    if (pista.tipo === 'texto') return;
    const id = e.dataTransfer.types.includes('x-medio') || e.dataTransfer.types.includes('x-ruta') || e.dataTransfer.types.includes('x-incluido');
    const archivos = e.dataTransfer.types.includes('Files');
    if (!id && !archivos) return;
    e.preventDefault();
    const medioId = (window as any).__arrastrandoMedio as string | undefined;
    const m: Medio | undefined = medioId ? proyecto.medios[medioId] : undefined;
    // Con ⌥ encima de un clip: reemplazarlo (como Reemplazar de Final Cut).
    const sobre = e.altKey ? clipBajo(e, pista) : null;
    if (sobre && (!m || medioCompatible(pista.tipo, m))) {
      e.dataTransfer.dropEffect = 'copy';
      setFantasma({ pista: pista.id, t: sobre.start, dur: sobre.dur, reemplaza: sobre.id });
      return;
    }
    const dur = durArrastrada() ?? (m ? m.duracion : (window as any).__arrastrandoDur || 3);
    let t = tiempoDe(e.clientX);
    const tp = pegar(t, new Set());
    const te = pegar(t + dur, new Set()) - dur;
    t = Math.abs(tp - t) <= Math.abs(te - t) ? tp : te;
    setFantasma({ pista: pista.id, t: Math.max(0, t), dur });
  };
  /** Clip de la pista bajo el puntero (para reemplazarlo al soltar con ⌥). */
  const clipBajo = (e: React.DragEvent, pista: Pista) => {
    const el = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.closest('[data-clip]') as HTMLElement | null;
    const c = el ? proyecto.clips.find((x) => x.id === el.dataset.clip) : null;
    return c && c.pista === pista.id && !pista.bloqueada ? c : null;
  };
  const soltarEnCarril = async (e: React.DragEvent, pista: Pista | null) => {
    e.preventDefault();
    const f = fantasma;
    setFantasma(null);
    // ⌥ al soltar encima de un clip: se reemplaza su medio (y el de su sonido enlazado).
    const objetivo = pista && e.altKey ? clipBajo(e, pista) : null;
    // Un color, un degradado o una textura de Medios › Incluidos.
    const inc = soltarIncluido(e);
    if (inc) {
      if (objetivo && pista?.tipo === 'video') return reemplazarPorIncluido(inc, objetivo.id);
      const p = almacen.get().proyecto;
      return colocarIncluido(inc, !pista || pista.tipo === 'video' ? pista?.id ?? null : p.pistas.find((x) => x.tipo === 'video')?.id ?? null, f ? f.t : tiempoDe(e.clientX));
    }
    if (objetivo) {
      const ruta = e.dataTransfer.getData('x-ruta');
      const id = e.dataTransfer.getData('x-medio');
      const archivo = [...e.dataTransfer.files].map((x) => window.film.rutaDeArchivo(x)).find(Boolean);
      if (id) return reemplazarCon(id, [objetivo.id]);
      if (ruta || archivo) return reemplazarConRuta((ruta || archivo)!, [objetivo.id]);
    }
    if (soltarTramo(e, pista, f ? f.t : tiempoDe(e.clientX))) return;
    const ruta = e.dataTransfer.getData('x-ruta');
    // Al soltar nunca se pisa lo que hay: si está ocupado, va a una pista libre o a una nueva.
    if (ruta) {
      colocarRuta(ruta, pista?.id ?? null, f ? f.t : tiempoDe(e.clientX), true);
      return;
    }
    const id = e.dataTransfer.getData('x-medio');
    if (id) {
      colocarEnCapa(id, pista, f ? f.t : tiempoDe(e.clientX));
      return;
    }
    const rutas = [...e.dataTransfer.files].map((x) => window.film.rutaDeArchivo(x)).filter(Boolean);
    let t = f ? f.t : tiempoDe(e.clientX);
    const ids = await importar(rutas);
    for (const mid of ids) {
      colocarEnCapa(mid, pista, t);
      t += almacen.get().proyecto.medios[mid]?.duracion ?? 0;
    }
  };
  /** En la fila de abajo («pista nueva»), siempre una pista nueva de su tipo. */
  const colocarEnCapa = (mid: string, pista: Pista | null, t: number) => {
    if (pista) return colocar(mid, pista.id, t, 0, undefined, true);
    const m = medioDe(almacen.get().proyecto, mid) as Medio | undefined;
    if (!m) return;
    anadirPista(m.tipo === 'audio' ? 'audio' : 'video');
    const p = almacen.get().proyecto;
    const nueva = m.tipo === 'audio' ? p.pistas.filter((x) => x.tipo === 'audio').pop() : p.pistas.find((x) => x.tipo === 'video');
    colocar(mid, nueva?.id ?? null, t, 0, undefined, true);
  };

  return (
    <div className="linea">
      <PestanasSecuencias />
      <div className="linea-barra">
        <div className="grupo">
          <button className={herramienta === 'seleccion' ? 'activo' : ''} title="Selección (A). Arrastra justo sobre un corte para moverlo · ⌘ + arrastrar un borde: recorta y cierra el hueco · ⌥⌘ + arrastrar un clip: lo desliza entre sus vecinos" onClick={() => ajustar({ herramienta: 'seleccion' })}>
            <Icono n="flecha" />
          </button>
          <button className={herramienta === 'cuchilla' ? 'activo' : ''} title="Cuchilla (B) · ⌘B corta en el cabezal" onClick={() => ajustar({ herramienta: 'cuchilla' })}>
            <Icono n="cuchilla" />
          </button>
          <button
            className={herramienta === 'deslizar' ? 'activo' : ''}
            title="Deslizar (Y): arrastra dentro de un clip para cambiar qué parte del bruto se ve, sin moverlo ni cambiar su duración. Con la flecha, ⌥ + arrastrar hace lo mismo; ⌥, y ⌥. un fotograma"
            onClick={() => ajustar({ herramienta: 'deslizar' })}
          >
            <Icono n="deslizar" />
          </button>
          <button className={iman ? 'activo' : ''} title="Imán (N)" onClick={() => ajustar({ iman: !iman })}>
            <Icono n="iman" />
          </button>
        </div>
        <div className="grupo">
          <button
            className="boton-texto"
            title="Cierra el hueco de delante de lo que has elegido (o el del cabezal): todo lo de después se adelanta hasta tocar lo de antes, con sus textos y su voz. La música no se mueve (G). Con ⇧, todos los huecos del montaje (⇧G)"
            onClick={(e) => {
              setAvisoLinea(pegarIzquierda(e.shiftKey));
              setTimeout(() => setAvisoLinea(null), 4000);
            }}
          >
            ⇤ Pegar a la izquierda
          </button>
          {seleccion.length > 0 && (
            <button className="boton-texto" title="Quita la selección (Esc, ⇧⌘A o clic en una zona vacía). ⇧ + clic quita o suma un solo clip" onClick={deseleccionar}>
              Deseleccionar ({seleccion.length})
            </button>
          )}
        </div>
        <div className="grupo">
          <button
            className="boton-texto"
            title="Deja en el vídeo principal los clips en los que sale alguien hablando a cámara, en orden y pegados, y sube el resto (B-roll) a la pista de vídeo de encima"
            onClick={async () => {
              const quitar = window.film2.alProgresoCaras(({ hecho, total }) => setAvisoLinea(`Mirando quién sale en cámara… ${hecho}/${total}`));
              setAvisoLinea('Mirando quién sale en cámara…');
              const r = await brollArriba().finally(quitar);
              setAvisoLinea(
                !r.hablados
                  ? 'No encuentro clips con alguien hablando a cámara en el vídeo principal.'
                  : !r.broll
                    ? 'En todos los clips del vídeo principal sale alguien hablando: no hay B-roll que subir.'
                    : `${r.hablados} clips con alguien hablando abajo, ${r.broll} B-rolls arriba. ⌘Z para deshacer.`,
              );
              setTimeout(() => setAvisoLinea(null), 5000);
            }}
          >
            B-roll arriba
          </button>
          <button
            className="boton-texto"
            title="Tu Claude mira los planos sin voz y lo que se dice, y pone cada b-roll donde mejor ilustra la frase (en una pista de vídeo, encima de la principal)"
            onClick={async () => {
              setAvisoLinea('Tu Claude está mirando los planos y lo que se dice…');
              const r = await brollConIA();
              setAvisoLinea(r.ok ? (r.puestos ? `${r.puestos} b-rolls colocados (de ${r.planos} planos). ⌘Z para deshacer.` : 'Tu Claude no ha visto ningún plano que encaje con lo que se dice.') : r.motivo || 'No se pudo.');
              setTimeout(() => setAvisoLinea(null), 7000);
            }}
          >
            B-roll con IA
          </button>
          <button
            className="boton-texto"
            title="Pone a cada cosa que pasa en pantalla su sonido de tu librería: woosh en los b-roll, flash en las fotos, el suyo a cada emoji, clicks en los textos (en su propia pista de audio)"
            onClick={async () => {
              setAvisoLinea('Poniendo los sonidos del vídeo…');
              const r = await sfxDelVideo();
              setAvisoLinea(r.ok ? `${r.puestos.length} sonidos en su pista de audio. La lista, en la pestaña Sonidos. ⌘Z para deshacer.` : r.motivo);
              setTimeout(() => setAvisoLinea(null), 7000);
            }}
          >
            SFX del vídeo
          </button>
          <button
            className="boton-texto"
            title="Mide cada clip de la pista de voz y le ajusta el volumen para que todo el vídeo suene al mismo nivel (al exportar sale a −14 LUFS, como piden Instagram y TikTok)"
            onClick={async () => {
              setAvisoLinea('Midiendo el volumen de cada clip…');
              const r = await igualarVolumen((hecho, total) => setAvisoLinea(`Midiendo el volumen de cada clip… ${hecho}/${total}`));
              setAvisoLinea(r.ok ? `${r.clips} clips de voz igualados (había ${String(r.diferencia).replace('.', ',')} dB de diferencia). ⌘Z para deshacer.` : r.motivo || null);
              setTimeout(() => setAvisoLinea(null), 7000);
            }}
          >
            Igualar volumen
          </button>
          <button
            className={`boton-texto${vozMejorada ? ' activo' : ''}`}
            title={
              vozMejorada
                ? 'La voz está limpia con IA. Pulsa para volver a la voz original'
                : 'Quita ruido, viento y eco de la voz con IA (DeepFilterNet) en todo el vídeo. El bruto no se toca: la voz limpia va aparte'
            }
            onClick={async () => {
              setAvisoLinea('Limpiando la voz con IA…');
              const r = await mejorarVoz((hecho, total) => setAvisoLinea(`Limpiando la voz con IA… ${hecho + 1}/${total} (un minuto de vídeo tarda unos segundos)`));
              setAvisoLinea(
                !r.ok
                  ? r.motivo || null
                  : 'quitada' in r && r.quitada
                    ? 'Vuelve la voz original. ⌘Z para deshacer.'
                    : `Voz limpia en ${r.n} ${r.n === 1 ? 'clip' : 'clips'}${'ia' in r && r.ia === false ? ' (sin DeepFilterNet en este Mac: filtro de ruido básico)' : ''}. ⌘Z para deshacer.`,
              );
              setTimeout(() => setAvisoLinea(null), 7000);
            }}
          >
            Mejorar voz con IA
          </button>
          <button
            className={`boton-texto${soloVoz ? ' activo' : ''}`}
            title="Oculta los vídeos de encima del principal para trabajar solo con los clips con voz"
            onClick={() => cambiar((p) => ({ ...p, pistas: p.pistas.map((t) => (t.tipo === 'video' && t.id !== 'v1' ? { ...t, oculta: !soloVoz } : t)) }))}
          >
            Solo voz
          </button>
          <button className="boton-texto" title="Añadir un subtítulo en el cabezal para escribirlo a mano (también T)" onClick={() => anadirSubtitulo()}>
            + Subtítulo
          </button>
          <button className="boton-texto" title="Capa de ajuste en el cabezal: sus efectos se aplican a todo lo que tiene debajo" onClick={nuevaCapaAjuste}>
            + Capa de ajuste
          </button>
          <BotonSecuencia />
          {avisoLinea && <span className="tenue mini">{avisoLinea}</span>}
        </div>
        <div className="grupo">
          <button
            className={`boton-texto${compactas ? ' activo' : ''}`}
            title="Pistas bajas, solo con el nombre de cada clip: caben el triple. Otra vez, como siempre"
            onClick={() => {
              localStorage.setItem('film.pistas.compactas', compactas ? '0' : '1');
              ajustar({ compactas: !compactas });
            }}
          >
            Compactas
          </button>
          <span className="tenue">Zoom</span>
          <input type="range" min={0} max={100} value={Math.round(deslizadorZoom(zoom))} title="También + y − , o ⌘ + rueda" onChange={(e) => ajustar({ zoom: zoomDeslizador(Number(e.target.value)) })} />
          <button title="Ver todo (⇧Z)" onClick={() => ajustarZoomATodo(scroll.current!.clientWidth - CAB)}>
            Ajustar
          </button>
        </div>
      </div>
      {/* A la derecha, el mezclador (o solo el vúmetro del máster, si está cerrado). */}
      <div className="linea-y-mezclador">
      <div className={`linea-scroll herr-${herramienta}${compactas ? ' compactas' : ''}`} ref={scroll}>
        <div className="linea-contenido" ref={contenido} style={{ width: CAB + anchoCont }}>
          <div className="fila fila-regla" style={{ height: REGLA }}>
            <div className="cab esquina" />
            <Regla zoom={zoom} fps={proyecto.fps} ancho={anchoCont} scroll={scroll} onPointerDown={alPulsarRegla}>
              <LineaTrozos zoom={zoom} />
              <RangoRegla zoom={zoom} />
              <MarcadoresRegla zoom={zoom} />
            </Regla>
          </div>
          {proyecto.pistas.map((pista, i) => (
            <Fragment key={pista.id}>
            <div
              className={`fila fila-${pista.tipo}${ordena?.id === pista.id ? ' moviendo' : ''}${ordena?.hueco === i ? ' hueco-arriba' : ''}${ordena && ordena.hueco === proyecto.pistas.length && i === proyecto.pistas.length - 1 ? ' hueco-abajo' : ''}`}
              data-fila={pista.id}
              style={{ height: altos[pista.tipo] }}
            >
              <CabeceraPista pista={pista} nombre={nombrePista(proyecto, pista)} arrastrar={(e) => arrastrarPista(e, pista)} />
              <div
                className={`carril${pista.bloqueada ? ' bloqueada' : ''}`}
                data-pista={pista.id}
                onPointerDown={empezarCaja}
                onDragOver={(e) => sobreCarril(e, pista)}
                onDragLeave={() => setFantasma(null)}
                onDrop={(e) => soltarEnCarril(e, pista)}
              >
                {tramoVisible(clipsDe.get(pista.id), vista)
                  .map((c) => (
                    <ClipVista
                      key={c.id}
                      clip={c}
                      medio={proyecto.medios[c.medio]}
                      estado={med[c.medio]}
                      zoom={zoom}
                      alto={altos[pista.tipo]}
                      seleccionado={sel.has(c.id)}
                      pista={pista}
                      desde={trozoDeClip(c, vista, zoom)[0]}
                      hasta={trozoDeClip(c, vista, zoom)[1]}
                      apagado={pista.tipo === 'audio' ? !!pista.muda || (haySolo && !pista.solo) : !!pista.oculta}
                      alPulsar={alPulsar}
                      alMenu={alMenu}
                    />
                  ))}
                <CortesPista pista={pista} zoom={zoom} vista={vista} />
                {fantasma && fantasma.pista === pista.id && (
                  <div className={`fantasma${fantasma.reemplaza ? ' reemplazo' : ''}`} style={{ left: fantasma.t * zoom, width: fantasma.dur * zoom }} title={fantasma.reemplaza ? 'Suelta para reemplazar este clip' : undefined} />
                )}
              </div>
            </div>
            <FilasClaves pista={pista.id} zoom={zoom} />
            </Fragment>
          ))}
          <div className="fila fila-nueva" style={{ height: 52 }}>
            <div className="cab cab-nueva">
              {(
                [
                  ['video', '+ Vídeo', 'Pista de vídeo nueva, encima de las demás de vídeo'],
                  ['texto', '+ Texto', 'Pista de texto nueva, arriba del todo'],
                  ['graficos', '+ Gráficos', 'Pista de gráficos nueva, arriba del todo'],
                  ['audio', '+ Audio', 'Pista de audio nueva, debajo de las demás'],
                ] as const
              ).map(([clase, nombre, ayuda]) => (
                <button key={clase} onClick={() => anadirPista(clase)} title={ayuda}>
                  {nombre}
                </button>
              ))}
            </div>
            <div
              className={`carril carril-nueva${fantasma?.pista === '__nueva' ? ' sobre' : ''}`}
              onDragOver={(e) => {
                if (!e.dataTransfer.types.some((x) => x === 'x-medio' || x === 'x-ruta' || x === 'x-incluido' || x === 'Files')) return;
                e.preventDefault();
                setFantasma({ pista: '__nueva', t: Math.max(0, tiempoDe(e.clientX)), dur: 0 });
              }}
              onDragLeave={() => setFantasma(null)}
              onDrop={(e) => soltarEnCarril(e, null)}
            >
              <span className="tenue mini">Suelta aquí un archivo para ponerlo en una pista nueva</span>
            </div>
          </div>
          <Cabezal zoom={zoom} scroll={scroll} />
          {caja && (Math.abs(caja.x1 - caja.x0) > 3 || Math.abs(caja.y1 - caja.y0) > 3) && (
            <div
              className="caja-seleccion"
              style={{
                left: Math.min(caja.x0, caja.x1) - (contenido.current?.getBoundingClientRect().left ?? 0),
                top: Math.min(caja.y0, caja.y1) - (contenido.current?.getBoundingClientRect().top ?? 0),
                width: Math.abs(caja.x1 - caja.x0),
                height: Math.abs(caja.y1 - caja.y0),
              }}
            />
          )}
        </div>
      </div>
      <Mezclador />
      </div>
      {menu && <MenuClip {...menu} cerrar={cerrarMenu} />}
      <VentanaReemplazar />
      {infoDesliz && (
        <div className="info-deslizar" style={{ left: infoDesliz.x + 14, top: infoDesliz.y - 46 }}>
          <div>Entra {infoDesliz.entra}</div>
          <div>Sale {infoDesliz.sale}</div>
          <div className={infoDesliz.tope ? 'tope' : 'tenue'}>{infoDesliz.tope ? `${infoDesliz.delta} · tope del bruto` : infoDesliz.delta}</div>
        </div>
      )}
    </div>
  );
}

const PAPEL_AUDIO: Record<string, string> = { voz: 'voz', musica: 'música (baja sola cuando hay voz)', sfx: 'efectos de sonido' };

function CabeceraPista({ pista, nombre, arrastrar }: { pista: Pista; nombre: string; arrastrar: (e: React.PointerEvent) => void }) {
  const cambiarPista = (c: Partial<Pista>) => cambiar((p) => ({ ...p, pistas: p.pistas.map((t) => (t.id === pista.id ? { ...t, ...c } : t)) }));
  // Siempre queda al menos una de vídeo y una de audio.
  const sobra = useEstado((e) => pista.tipo === 'texto' || e.proyecto.pistas.filter((t) => t.tipo === pista.tipo).length > 1);
  const [editando, setEditando] = useState(false);
  const cancelado = useRef(false);
  return (
    <div className={`cab cab-${pista.tipo}`} onPointerDown={arrastrar} title={pista.tipo === 'audio' ? undefined : 'Arrastra para cambiar su altura: lo de arriba tapa lo de abajo'}>
      {editando ? (
        <input
          className="cab-nombre-input"
          autoFocus
          defaultValue={pista.nombre ?? ''}
          placeholder={nombre}
          title="Vacío: el nombre automático"
          onBlur={(e) => {
            if (!cancelado.current && e.target.value.trim() !== (pista.nombre ?? '')) renombrarPista(pista.id, e.target.value);
            setEditando(false);
          }}
          onKeyDown={(e) => {
            e.stopPropagation();
            cancelado.current = e.key === 'Escape';
            if (e.key === 'Enter' || e.key === 'Escape') (e.target as HTMLInputElement).blur();
          }}
        />
      ) : (
        <span className="cab-nombre" onDoubleClick={() => setEditando(true)} title={`Doble clic para cambiar el nombre${pista.papel && PAPEL_AUDIO[pista.papel] ? `\nPista de ${PAPEL_AUDIO[pista.papel]}` : ''}`}>
          {nombre}
        </span>
      )}
      <div className="cab-botones">
        {pista.tipo !== 'audio' ? (
          <button className={pista.oculta ? 'apagado' : ''} title={pista.oculta ? 'Mostrar pista' : 'Ocultar pista'} onClick={() => cambiarPista({ oculta: !pista.oculta })}>
            <Icono n={pista.oculta ? 'ojoNo' : 'ojo'} t={14} />
          </button>
        ) : (
          <button className={pista.muda ? 'apagado' : ''} title={pista.muda ? 'Activar sonido' : 'Silenciar pista'} onClick={() => cambiarPista({ muda: !pista.muda })}>
            <Icono n={pista.muda ? 'silencio' : 'altavoz'} t={14} />
          </button>
        )}
        {pista.tipo === 'audio' && (
          <button className={`cab-solo${pista.solo ? ' en' : ''}`} title={pista.solo ? 'Quitar el solo' : 'Solo: suenan nada más las pistas que lo tengan puesto (también en el vídeo que exportes)'} onClick={() => cambiar((p) => conMezclaPista(p, pista.id, { solo: !pista.solo }) as Proyecto)}>
            S
          </button>
        )}
        <button className={pista.bloqueada ? 'encendido' : ''} title={pista.bloqueada ? 'Desbloquear' : 'Bloquear'} onClick={() => cambiarPista({ bloqueada: !pista.bloqueada })}>
          <Icono n="candado" t={13} />
        </button>
        {sobra && (
          <button className="quitar-pista" title="Quitar la pista con lo que tenga (⌘Z la devuelve)" onClick={() => borrarPista(pista.id)}>
            ×
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * Palabras de los subtítulos de la cabeza (o del terminal) en su momento dentro del clip
 * seleccionado: se arrastran para cambiar cuándo entra cada una (sin pasar a sus vecinas; con
 * ⇧, se mueven también las que van detrás). Un solo ⌘Z por arrastre.
 */
function PalabrasEnClip({ c, zoom }: { c: Clip; zoom: number }) {
  const ps = String(c.grafico!.datos.palabras || '').split('|');
  const ts = String(c.grafico!.datos.tiempos || '').split('|').map(Number);
  const arrastrar = (e: React.PointerEvent, i: number) => {
    e.stopPropagation();
    e.preventDefault();
    const x0 = e.clientX;
    const base = String(c.grafico!.datos.tiempos || '');
    const t0 = ts.slice();
    const juntas = e.shiftKey;
    let paso = false;
    const mover = (ev: PointerEvent) => {
      const d = (ev.clientX - x0) / zoom;
      if (!paso) {
        if (Math.abs(ev.clientX - x0) < 2) return;
        marcarPaso();
        paso = true;
      }
      let nuevos: string;
      if (juntas) {
        // Esta y las de detrás, juntas, sin pasar a la anterior ni salir del clip.
        const min = i > 0 ? t0[i - 1] + 0.01 - t0[i] : -t0[i];
        const max = Math.max(0, c.dur - 0.05) - t0[t0.length - 1];
        const dd = Math.max(min, Math.min(max, d));
        nuevos = t0.map((x, j) => (j >= i ? Math.round((x + dd) * 10000) / 10000 : x).toFixed(4)).join('|');
      } else nuevos = moverPalabra(base, i, t0[i] + d, c.dur);
      cambiarSinPaso((p) => ({ ...p, clips: p.clips.map((x) => (x.id === c.id && x.grafico ? { ...x, grafico: { ...x.grafico, datos: { ...x.grafico.datos, tiempos: nuevos } } } : x)) }));
    };
    const soltar = () => {
      window.removeEventListener('pointermove', mover);
      window.removeEventListener('pointerup', soltar);
    };
    window.addEventListener('pointermove', mover);
    window.addEventListener('pointerup', soltar);
  };
  return (
    <div className="palabras-linea">
      {ps.map((w, i) =>
        Number.isFinite(ts[i]) && ts[i] >= 0 && ts[i] <= c.dur ? (
          <div
            key={i}
            className="palabra-linea"
            style={{ left: ts[i] * zoom }}
            title={`«${w}» a ${ts[i].toFixed(2)} s. Arrastra para cambiar cuándo entra (⇧: con las de detrás)`}
            onPointerDown={(e) => arrastrar(e, i)}
            onDoubleClick={(e) => {
              e.stopPropagation();
              irA(c.start + ts[i]);
            }}
          >
            {w}
          </div>
        ) : null,
      )}
    </div>
  );
}

/** Curva de la velocidad sobre el clip (escala logarítmica de ×0,1 a ×8; la raya, ×1). */
function LineaVelocidad({ c, zoom, alto, ancho }: { c: Clip; zoom: number; alto: number; ancho: number }) {
  const n = Math.max(2, Math.min(240, Math.round(ancho / 3)));
  const y = (v: number) => 4 + (1 - (Math.log(v) - Math.log(FACTOR_MIN)) / (Math.log(FACTOR_MAX) - Math.log(FACTOR_MIN))) * (alto - 10);
  const pts = Array.from({ length: n + 1 }, (_, i) => {
    const local = (c.dur * i) / n;
    return `${(local * zoom).toFixed(1)},${y(velocidadEn(c, local)).toFixed(1)}`;
  }).join(' ');
  return (
    <svg className="linea-velocidad" width={ancho} height={alto}>
      <line x1={0} x2={ancho} y1={y(1)} y2={y(1)} className="linea-velocidad-uno" />
      <polyline points={pts} fill="none" stroke="#6fb6ff" strokeWidth="1.5" />
    </svg>
  );
}

/** Línea amarilla del volumen animado sobre la onda (arriba = 0 dB, abajo = silencio). */
function LineaVolumen({ c, zoom, alto, ancho }: { c: Clip; zoom: number; alto: number; ancho: number }) {
  const n = Math.max(2, Math.min(200, Math.round(ancho / 4)));
  const pts = Array.from({ length: n + 1 }, (_, i) => {
    const local = (c.dur * i) / n;
    const v = Math.min(1.2, Math.max(0, valorEn(c, 'volumen', fuenteEn(c, local))));
    return `${(local * zoom).toFixed(1)},${(4 + (1 - v / 1.2) * (alto - 10)).toFixed(1)}`;
  }).join(' ');
  return (
    <svg className="linea-volumen" width={ancho} height={alto}>
      <polyline points={pts} fill="none" stroke="#ffd84a" strokeWidth="1.5" />
    </svg>
  );
}

const ClipVista = memo(function ClipVista(props: {
  clip: Clip;
  medio?: Medio;
  estado?: EstadoMedio;
  zoom: number;
  alto: number;
  seleccionado: boolean;
  pista: Pista;
  apagado: boolean;
  /** Trozo del clip que hay que dibujar (px desde su principio): la onda y las miniaturas de fuera no se ven. */
  desde: number;
  hasta: number;
  alPulsar: (e: React.PointerEvent, c: Clip, pista: Pista) => void;
  alMenu: (e: React.MouseEvent, c: Clip, pista: Pista) => void;
}) {
  const { clip: c, medio: m, estado: st, zoom, alto, pista, desde, hasta } = props;
  const tipo = pista.tipo;
  const ancho = Math.max(2, c.dur * zoom);
  const cargando = st && st.proxyPct !== undefined && st.proxyPct < 1 && !st.error;
  const dibujo = alto > 40; // en las pistas compactas no caben ni la onda ni las miniaturas
  // Alejado del todo hay más de mil clips de unos píxeles: solo su color.
  if (ancho < 7 && !props.seleccionado)
    return <div className={`clip clip-${tipo}${c.grafico ? ' clip-grafico' : ''}${props.apagado ? ' apagado' : ''}`} style={{ left: c.start * zoom, width: ancho }} data-clip={c.id} onPointerDown={(e) => props.alPulsar(e, c, pista)} onContextMenu={(e) => props.alMenu(e, c, pista)} />;
  return (
    <div
      className={`clip clip-${tipo}${c.grafico ? ' clip-grafico' : ''}${esAjuste(m) ? ' clip-ajuste' : ''}${m?.secuencia ? ' clip-secuencia' : ''}${props.seleccionado ? ' sel' : ''}${props.apagado ? ' apagado' : ''}${c.enlace ? ' enlazado' : ''}`}
      style={{ left: c.start * zoom, width: ancho }}
      data-clip={c.id}
      onPointerDown={(e) => props.alPulsar(e, c, pista)}
      onContextMenu={(e) => props.alMenu(e, c, pista)}
      title={
        m?.secuencia
          ? `Secuencia «${m.nombre}»\nDoble clic para abrirla y editarla: lo que cambies se ve aquí`
          : m?.compuesto
          ? `${m.nombre}\nDoble clic para separarlo y editar sus clips (⌘Z lo vuelve a unir)`
          : m
            ? `${m.nombre}\n${timecode(c.in)} → ${timecode(finFuente(c))}`
            : c.texto
              ? `${c.texto}\nDoble clic para editar`
              : ''
      }
      onDoubleClick={
        tipo === 'texto'
          ? () => {
              seleccionar(c.id);
              if (c.grafico?.tipo === 'diseno') return void abrirLamina(c.id);
              requestAnimationFrame(() => (document.querySelector('textarea.texto-clip, .editor-bloque .texto-linea') as HTMLInputElement | null)?.focus());
            }
          : m?.secuencia
            ? () => abrirDentro(c.id)
          : m?.compuesto
            ? () => {
                seleccionar(c.id);
                separarSeleccion();
              }
            : undefined
      }
    >
      {dibujo && tipo === 'video' && st?.tira && <Tira tira={st.tira} c={c} zoom={zoom} alto={alto - 18} desde={desde} hasta={hasta} />}
      {dibujo && tipo === 'audio' && st?.picos && <Onda picos={st.picos} c={c} zoom={zoom} alto={alto - 16} desde={desde} hasta={hasta} />}
      {dibujo && tipo === 'audio' && <Fundidos c={c} zoom={zoom} alto={alto} ancho={ancho} />}
      {tipo !== 'texto' && velocidadVariable(c) && <LineaVelocidad c={c} zoom={zoom} alto={alto} ancho={ancho} />}
      <div className="clip-nombre">
        {c.rot ? <span className="giro" title={`Girado ${c.rot}°`}>↻{c.rot}°</span> : null}
        {tipo === 'texto' ? (c.grafico ? `◆ ${TIPOS_GRAFICO[c.grafico.tipo]?.nombre ?? 'Gráfico'}` : (c.texto || '').replace(/\*/g, '')) : m?.nombre ?? '¿?'}
        {(hayPila(c) || hayFusion(c)) && (
          <span className="marca-fx" title="Lleva efectos, máscaras o un modo de fusión (Inspector)">
            fx
          </span>
        )}
        {cargando ? ` · proxy ${Math.round((st!.proxyPct ?? 0) * 100)}%` : ''}
        {st?.error ? ' · error' : ''}
        {esConstante(c) ? (
          <span className="marca-rampa" title={`Velocidad constante ${formatoFactor(factorConstante(c))}`}> · {formatoFactor(factorConstante(c))}</span>
        ) : c.velocidad ? (
          <span className="marca-rampa" title={`Velocidad: ${c.velocidad.forma !== 'constante' ? RAMPAS[c.velocidad.forma]?.nombre : ''}`}> · rampa</span>
        ) : null}
      </div>
      {dibujo && c.claves?.volumen && tipo === 'audio' && <LineaVolumen c={c} zoom={zoom} alto={alto} ancho={ancho} />}
      {c.claves && <RombosClip c={c} zoom={zoom} seleccionado={props.seleccionado} />}
      {(c.grafico?.tipo === 'cabeza' || c.grafico?.tipo === 'terminal') && props.seleccionado && <PalabrasEnClip c={c} zoom={zoom} />}
      {tipo === 'video' && c.transicion?.entra && <MarcaFundido c={c} lado="entra" />}
      {tipo === 'video' && c.transicion?.sale && <MarcaFundido c={c} lado="sale" />}
      <div className="asa asa-izq" />
      <div className="asa asa-der" />
    </div>
  );
});

/** Marca de un fundido de vídeo en el borde del clip (en el corte); la × lo quita (un ⌘Z). */
function MarcaFundido({ c, lado }: { c: Clip; lado: 'entra' | 'sale' }) {
  const f = c.transicion![lado]!;
  const nombre = f.tipo === 'negro' ? 'Fundido a negro' : 'Fundido encadenado';
  return (
    <div
      className={`marca-fundido marca-fundido-${lado}${f.tipo === 'negro' ? ' negro' : ''}`}
      title={`${nombre} · ${String(f.dur).replace('.', ',')} s${f.audio ? ' · con la voz' : ''}\nSe cambia en el Inspector`}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <span className="marca-fundido-icono" />
      <button
        className="marca-fundido-quitar"
        title="Quitar el fundido"
        onClick={(e) => {
          e.stopPropagation();
          ponerFundido(c.id, lado, null);
        }}
      >
        ×
      </button>
    </div>
  );
}

/**
 * Fundidos de un clip de audio: la rampa dibujada sobre la onda y dos tiradores en las esquinas
 * de arriba; se arrastran hacia dentro para alargar la entrada o la salida (un solo ⌘Z).
 */
function Fundidos({ c, zoom, alto, ancho }: { c: Clip; zoom: number; alto: number; ancho: number }) {
  const fe = Math.min(c.fundidoEntra ?? 0, c.dur) * zoom;
  const fs = Math.min(c.fundidoSale ?? 0, c.dur) * zoom;
  const arrastrar = (e: React.PointerEvent, lado: 'entra' | 'sale') => {
    e.stopPropagation();
    e.preventDefault();
    const x0 = e.clientX;
    const v0 = (lado === 'entra' ? c.fundidoEntra : c.fundidoSale) ?? 0;
    marcarPaso();
    const mover = (ev: PointerEvent) => {
      const d = ((ev.clientX - x0) / zoom) * (lado === 'entra' ? 1 : -1);
      const v = Math.max(0, Math.min(c.dur, Math.round((v0 + d) * 100) / 100));
      cambiarSinPaso((p) => ({ ...p, clips: p.clips.map((x) => (x.id === c.id ? { ...x, [lado === 'entra' ? 'fundidoEntra' : 'fundidoSale']: v || undefined } : x)) }));
    };
    const soltar = () => {
      window.removeEventListener('pointermove', mover);
      window.removeEventListener('pointerup', soltar);
    };
    window.addEventListener('pointermove', mover);
    window.addEventListener('pointerup', soltar);
  };
  const h = alto - 2;
  return (
    <>
      <svg className="fundidos" width={ancho} height={h} style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'none' }}>
        {fe > 0 && <path d={`M0 0 L${fe} 0 L0 ${h} Z`} fill="#000" opacity="0.38" />}
        {fe > 0 && <line x1="0" y1={h} x2={fe} y2="0" stroke="#fff" strokeWidth="1.2" opacity="0.85" />}
        {fs > 0 && <path d={`M${ancho} 0 L${ancho - fs} 0 L${ancho} ${h} Z`} fill="#000" opacity="0.38" />}
        {fs > 0 && <line x1={ancho - fs} y1="0" x2={ancho} y2={h} stroke="#fff" strokeWidth="1.2" opacity="0.85" />}
      </svg>
      {ancho > 24 && (
        <>
          <div className="tirador-fundido" style={{ left: Math.min(fe, ancho / 2) - 5 }} title="Arrastra: fundido de entrada" onPointerDown={(e) => arrastrar(e, 'entra')} />
          <div className="tirador-fundido" style={{ left: ancho - Math.min(fs, ancho / 2) - 5 }} title="Arrastra: fundido de salida" onPointerDown={(e) => arrastrar(e, 'sale')} />
        </>
      )}
    </>
  );
}

function Tira({ tira, c, zoom, alto, desde, hasta }: { tira: NonNullable<EstadoMedio['tira']>; c: Clip; zoom: number; alto: number; desde: number; hasta: number }) {
  const anchoT = (tira.ancho * alto) / tira.alto;
  const fotos: React.ReactElement[] = [];
  for (let i = Math.floor(desde / anchoT); i < Math.ceil(hasta / anchoT); i++) {
    const t = fuenteEn(c, (i * anchoT) / zoom);
    const idx = Math.min(tira.n - 1, Math.floor(t / tira.intervalo));
    fotos.push(
      <div
        key={i}
        className="foto"
        style={{
          left: i * anchoT,
          width: anchoT,
          height: alto,
          backgroundImage: `url("${tira.url}")`,
          backgroundSize: `${anchoT * tira.n}px ${alto}px`,
          backgroundPosition: `${-idx * anchoT}px 0`,
        }}
      />,
    );
  }
  return <div className="tira">{fotos}</div>;
}

function Onda({ picos, c, zoom, alto, desde, hasta }: { picos: number[]; c: Clip; zoom: number; alto: number; desde: number; hasta: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const x0 = Math.floor(desde);
  const w = Math.max(1, Math.ceil(hasta) - x0);
  useLayoutEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const dpr = window.devicePixelRatio || 1;
    cv.width = w * dpr;
    cv.height = alto * dpr;
    const g = cv.getContext('2d')!;
    g.scale(dpr, dpr);
    g.clearRect(0, 0, w, alto);
    g.fillStyle = 'rgba(190, 255, 210, 0.75)';
    const mitad = alto / 2;
    const vol = Math.min(2, c.volumen ?? 1);
    for (let x = 0; x < w; x++) {
      const a = Math.floor(fuenteEn(c, Math.min(c.dur, (x0 + x) / zoom)) * 100);
      const b = Math.max(a + 1, Math.floor(fuenteEn(c, Math.min(c.dur, (x0 + x + 1) / zoom)) * 100));
      let max = 0;
      for (let i = a; i < b && i < picos.length; i++) if (picos[i] > max) max = picos[i];
      const hgt = Math.min(mitad, (max / 255) * mitad * vol);
      g.fillRect(x, mitad - hgt, 1, hgt * 2 || 0.5);
    }
  }, [picos, c.in, c.dur, c.volumen, c.velocidad, c.claves?.velocidad, zoom, x0, w, alto]);
  return <canvas ref={ref} className="onda" style={{ left: x0, width: w, height: alto }} />;
}

/** Los segundos de la línea de tiempo que se dibujan (lo que se ve y una pantalla a cada lado); cambia de vez en cuando, no a cada píxel. */
function useVentanaLinea(scroll: React.RefObject<HTMLDivElement | null>, zoom: number) {
  const [vista, setVista] = useState<VentanaLinea>({ a: 0, b: 60, zoom });
  useLayoutEffect(() => {
    const el = scroll.current!;
    const mirar = () => setVista((v) => ventanaDe(v, el.scrollLeft / zoom, Math.max(1, el.clientWidth - CAB) / zoom, zoom));
    mirar();
    el.addEventListener('scroll', mirar, { passive: true });
    const ro = new ResizeObserver(mirar);
    ro.observe(el);
    return () => {
      el.removeEventListener('scroll', mirar);
      ro.disconnect();
    };
  }, [scroll, zoom]);
  return vista;
}

/** «0:05», «1:30», «1:02:00»; con fotogramas («0:05+12») solo cuando el paso es menor de un segundo. */
function etiquetaRegla(t: number, paso: number, fps: number) {
  const tot = Math.round(t * fps);
  const s = Math.floor(tot / fps);
  const f = tot % fps;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  const base = h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
  return paso < 1 && f ? `${base}+${f}` : base;
}

function Regla({ zoom, fps, ancho, scroll, onPointerDown, children }: { zoom: number; fps: number; ancho: number; scroll: React.RefObject<HTMLDivElement | null>; onPointerDown: (e: React.PointerEvent) => void; children?: React.ReactNode }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = scroll.current!;
    const pintar = () => {
      const cv = ref.current;
      if (!cv) return;
      const w = el.clientWidth - CAB;
      const dpr = window.devicePixelRatio || 1;
      cv.width = w * dpr;
      cv.height = REGLA * dpr;
      cv.style.width = `${w}px`;
      const g = cv.getContext('2d')!;
      g.scale(dpr, dpr);
      g.clearRect(0, 0, w, REGLA);
      const pasos = [1 / fps, 5 / fps, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600];
      const paso = pasos.find((s) => s * zoom >= 90) ?? 600;
      const sub = paso / 5;
      const t0 = el.scrollLeft / zoom;
      const t1 = (el.scrollLeft + w) / zoom;
      g.strokeStyle = '#555a66';
      g.fillStyle = '#9aa0ad';
      g.font = '10px ui-monospace, "Geist Mono", monospace';
      for (let t = Math.floor(t0 / sub) * sub; t <= t1; t += sub) {
        const x = Math.round((t - t0) * zoom) + 0.5;
        const mayor = Math.abs(t / paso - Math.round(t / paso)) < 1e-6;
        g.beginPath();
        g.moveTo(x, mayor ? 10 : 20);
        g.lineTo(x, REGLA);
        g.stroke();
        if (mayor) g.fillText(etiquetaRegla(t, paso, fps), x + 3, 10);
      }
    };
    pintar();
    el.addEventListener('scroll', pintar);
    const ro = new ResizeObserver(pintar);
    ro.observe(el);
    return () => {
      el.removeEventListener('scroll', pintar);
      ro.disconnect();
    };
  }, [zoom, fps, scroll]);
  return (
    <div className="regla" style={{ width: ancho }} onPointerDown={onPointerDown}>
      <canvas ref={ref} className="regla-lienzo" />
      {children}
    </div>
  );
}

function Cabezal({ zoom, scroll }: { zoom: number; scroll: React.RefObject<HTMLDivElement | null> }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let antes = reloj.get().t; // (al cambiar el zoom no se mueve: eso lo lleva la rueda)
    const pintar = () => {
      const { t, reproduciendo } = reloj.get();
      const x = t * zoom;
      if (ref.current) ref.current.style.transform = `translateX(${CAB + x}px)`;
      const el = scroll.current;
      if (el && reproduciendo) {
        const vis = el.clientWidth - CAB;
        if (x < el.scrollLeft || x > el.scrollLeft + vis - 40) el.scrollLeft = x - 40;
      } else if (el && t !== antes) {
        // Parado: si has saltado a un sitio que no se ve (teclas, marcadores, un clic en el texto…), se va allí.
        const vis = el.clientWidth - CAB;
        if (x < el.scrollLeft || x > el.scrollLeft + vis) el.scrollLeft = Math.max(0, x - vis / 3);
      }
      antes = t;
      tapar();
    };
    // Con la línea de tiempo desplazada, el cabezal no se pinta encima de los nombres de las pistas.
    const tapar = () => {
      if (ref.current && scroll.current) ref.current.style.visibility = reloj.get().t * zoom < scroll.current.scrollLeft - 0.5 ? 'hidden' : '';
    };
    pintar();
    const quitar = reloj.suscribir(pintar);
    const el = scroll.current;
    el?.addEventListener('scroll', tapar, { passive: true });
    return () => {
      quitar();
      el?.removeEventListener('scroll', tapar);
    };
  }, [zoom, scroll]);
  return (
    <div className="cabezal" ref={ref}>
      <div className="cabezal-punta" />
    </div>
  );
}
