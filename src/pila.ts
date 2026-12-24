// Pila de efectos, modo de fusión, opacidad y capas de ajuste desde la interfaz. Las cuentas, en shared/pila.mjs.
// Añadir, pegar, la fusión y la opacidad van a todos los clips elegidos; lo de cada efecto (ajustes, orden,
// apagar, quitar), al clip que enseña el inspector.
import { anadirEfecto, copiarEfectos, duplicarEfecto, moverEfecto, pegarEfectos, quitarEfecto, quitarPila } from '../shared/pila.mjs';
import { claveEn, conValor, duracionProyecto, fuenteEn, medioFotograma, ponerClave, quitarClave, valorEn } from '../shared/modelo.mjs';
import { almacen, avisar, cambiar, cambiarEnGesto, cambiarSinPaso, reloj } from './estado';
import { incluidoEnCabezal } from './incluidos';
import type { Clip, EfectoPila, Fusion, Incluido, PropClave, Proyecto } from './tipos';

/** Clips que admiten efectos: vídeo, foto, capa de ajuste, texto o gráfico, en una pista sin candado. */
const admite = (p: Proyecto, c: Clip) => {
  const t = p.pistas.find((x) => x.id === c.pista);
  return !!t && t.tipo !== 'audio' && !t.bloqueada && (t.tipo === 'texto' ? !!(c.texto || c.grafico) : !!p.medios[c.medio]);
};
/** Los elegidos que los admiten (`clip`, siempre). */
export function conEfectos(p: Proyecto, clip?: Clip) {
  const sel = new Set([...almacen.get().seleccion, ...(clip ? [clip.id] : [])]);
  return p.clips.filter((c) => sel.has(c.id) && admite(p, c));
}
const enElegidos = (clip: Clip | undefined, fn: (c: Clip) => Clip) => (p: Proyecto) => {
  const ids = new Set(conEfectos(p, clip).map((c) => c.id));
  return ids.size ? { ...p, clips: p.clips.map((c) => (ids.has(c.id) ? fn(c) : c)) } : p;
};
export const enUno = (id: string, fn: (c: Clip) => Clip) => (p: Proyecto) => {
  const c = p.clips.find((x) => x.id === id);
  if (!c || !admite(p, c)) return p;
  const n = fn(c);
  return n === c ? p : { ...p, clips: p.clips.map((x) => (x === c ? n : x)) };
};

export const ponerEfecto = (clip: Clip, tipo: string) => cambiar(enElegidos(clip, (c) => anadirEfecto(c, tipo) as Clip));
export const fueraEfecto = (clip: Clip, id: string) => cambiar(enUno(clip.id, (c) => quitarEfecto(c, id) as Clip));
export const fueraEfectos = () => cambiar(enElegidos(undefined, (c) => (c.pila ? (quitarPila(c) as Clip) : c)));
export const copiaEfecto = (clip: Clip, id: string) => cambiar(enUno(clip.id, (c) => duplicarEfecto(c, id) as Clip));
export const ordenarEfecto = (clip: Clip, id: string, a: number) => cambiar(enUno(clip.id, (c) => moverEfecto(c, id, a) as Clip));
export const encenderEfecto = (clip: Clip, id: string) =>
  cambiar(enUno(clip.id, (c) => ({ ...c, pila: c.pila!.map((e) => (e.id !== id ? e : e.apagado ? (({ apagado: _a, ...r }) => r)(e) : { ...e, apagado: true })) as EfectoPila[] })));
export const colorEfecto = (clip: Clip, id: string, k: string, v: string) =>
  cambiarEnGesto(`fx|${clip.id}|${id}|${k}`, enUno(clip.id, (c) => ({ ...c, pila: c.pila!.map((e) => (e.id === id ? { ...e, v: { ...e.v, [k]: v } } : e)) })));

export const fuenteCabezal = (c: Clip) => fuenteEn(c, Math.min(c.dur, Math.max(0, reloj.get().t - c.start)));
const tol = () => medioFotograma(almacen.get().proyecto.fps);
export const conCambio = (c: Clip, prop: PropClave, v: number) => (c.claves?.[prop]?.length ? ponerClave(c, prop, fuenteCabezal(c), v, tol()) : conValor(c, prop, v)) as Clip;
/** Un ajuste numérico: con keyframes, pone o mueve el del cabezal. Todo el arrastre, un solo ⌘Z. */
export const cambiarAjuste = (clip: Clip, prop: PropClave, v: number) => cambiarEnGesto(`fx|${clip.id}|${prop}`, enUno(clip.id, (c) => conCambio(c, prop, v)));
const alternar = (prop: PropClave) => (c: Clip) => {
  const f = fuenteCabezal(c);
  return (claveEn(c, prop, f, tol()) ? quitarClave(c, prop, f, tol()) : ponerClave(c, prop, f, valorEn(c, prop, f), tol())) as Clip;
};
export const alternarClaveAjuste = (clip: Clip, prop: PropClave) => cambiar(enUno(clip.id, alternar(prop)));

export const ponerFusion = (clip: Clip, modo: Fusion) => cambiar(enElegidos(clip, (c) => (modo === 'normal' ? (({ fusion: _f, ...r }) => r)(c) : { ...c, fusion: modo })));
export const cambiarOpacidad = (clip: Clip, v: number) => cambiarEnGesto(`opacidad|${clip.id}`, enElegidos(clip, (c) => conCambio(c, 'opacidad', v)));
export const alternarOpacidad = (clip: Clip) => cambiar(enElegidos(clip, alternar('opacidad')));

let copia: ReturnType<typeof copiarEfectos> | null = null;
export const hayEfectosCopiados = () => !!copia?.length;
export const cuantosCopiados = () => copia?.length ?? 0;
/** Copia los efectos del clip (`id`: solo ese), con sus keyframes. */
export function copiarPila(clip: Clip, id?: string) {
  copia = copiarEfectos(clip, id ? [id] : null);
  if (copia.length) avisar(copia.length === 1 ? 'Efecto copiado: elige otros clips y pulsa Pegar en Efectos.' : `${copia.length} efectos copiados: elige otros clips y pulsa Pegar en Efectos.`);
}
export const pegarPila = (clip?: Clip) => copia?.length && cambiar(enElegidos(clip, (c) => pegarEfectos(c, copia!) as Clip));

/** «+ Capa de ajuste»: en el cabezal, en la pista de vídeo de más arriba (o en una nueva encima). */
export function nuevaCapaAjuste() {
  const antes = almacen.get().proyecto;
  const total = duracionProyecto(antes);
  const { t } = reloj.get();
  incluidoEnCabezal({ nombre: 'Capa de ajuste', d: { tipo: 'ajuste' } as Incluido });
  const { proyecto: p, seleccion } = almacen.get();
  // Hasta donde acaba el montaje: si se pasara, el vídeo terminaría en negro.
  if (p !== antes && total - t > 0.2) cambiarSinPaso((q) => ({ ...q, clips: q.clips.map((c) => (c.id === seleccion[0] ? { ...c, dur: Math.min(c.dur, total - c.start) } : c)) }));
}

/** Desenfoque de movimiento de los elegidos: grados de obturador (0 = apagado). */
export const cambiarObturador = (clip: Clip, v: number) => cambiarEnGesto(`obturador|${clip.id}`, enElegidos(clip, (c) => (v > 0 ? { ...c, obturador: v } : (({ obturador: _o, ...r }) => r)(c))));
