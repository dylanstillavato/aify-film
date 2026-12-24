// Seguir un punto desde la interfaz: el punto elegido en el visor, su recorrido y a qué se pega. Lo busca
// electron/seguimiento.mjs y la cuenta de los keyframes está en shared/seguimiento.mjs.
import { ajustarCaja } from '../shared/animar-texto.mjs';
import { TIPOS_MASCARA } from '../shared/mascaras.mjs';
import { fin } from '../shared/modelo.mjs';
import { EFECTOS_PILA, esAjuste } from '../shared/pila.mjs';
import { pegarRecorrido, recorridoEnLienzo } from '../shared/seguimiento.mjs';
import { conCaja, tipoTransformable } from './componentes/CajaTransformar';
import { pivoteTexto } from './componentes/Graficos';
import { almacen, avisar, cambiar, crearAlmacen, reloj } from './estado';
import { matrizTexto, salirMascara } from './mascaras';
import type { Clip, Mascara, Perdido, Proyecto, PuntoSeguido } from './tipos';

export interface Seguimiento {
  clip: string;
  firma: string; // qué trozo del bruto era cada fotograma al seguirlo
  k0: number; // fotograma del clip en el que se eligió
  x: number; // partes del bruto derecho
  y: number;
  radio: number; // parte del lado corto del bruto
  puntos: PuntoSeguido[];
  perdido: { delante?: Perdido; atras?: Perdido };
  aviso?: string;
}
export const seguimiento = crearAlmacen<Seguimiento | null>(null);
/** Eligiendo el punto en el visor. */
export const eligiendo = crearAlmacen(false);
/** Siguiéndolo: { hecho, total } fotogramas. */
export const siguiendo = crearAlmacen<{ hecho: number; total: number } | null>(null);

const firmaDe = (p: Proyecto, c: Clip) => JSON.stringify([p.medios[c.medio]?.clave, c.in, c.dur, c.velocidad, c.claves?.velocidad, p.fps]);
export const cuadroClip = (p: Proyecto, c: Clip, t: number) => Math.min(Math.max(1, Math.round(c.dur * p.fps)) - 1, Math.max(0, Math.floor((t - c.start) * p.fps + 1e-4)));
/** El seguimiento de ese clip, si sigue valiendo (no se ha recortado ni cambiado de velocidad). */
export function seguimientoDe(p: Proyecto, c: Clip | undefined, s = seguimiento.get()) {
  return c && s?.clip === c.id && s.firma === firmaDe(p, c) ? s : null;
}
/** ¿Se puede seguir algo en este clip? */
export const sePuedeSeguir = (p: Proyecto, c: Clip) => p.medios[c.medio]?.tipo === 'video' && !c.congelado && p.pistas.find((x) => x.id === c.pista)?.tipo === 'video';

export function elegirPunto(c: Clip) {
  if (eligiendo.get()) return eligiendo.set(false);
  const p = almacen.get().proyecto;
  salirMascara();
  if (!seguimientoDe(p, c)) seguimiento.set({ clip: c.id, firma: firmaDe(p, c), k0: cuadroClip(p, c, reloj.get().t), x: 0.5, y: 0.5, radio: 0.06, puntos: [], perdido: {} });
  eligiendo.set(true);
}
/** El punto, en otro sitio (o en otro fotograma): el recorrido de antes ya no vale. */
export function ponerPunto(c: Clip, cambios: Partial<Pick<Seguimiento, 'x' | 'y' | 'radio'>>) {
  const p = almacen.get().proyecto;
  const s = seguimientoDe(p, c);
  if (!s || siguiendo.get()) return;
  seguimiento.set({ ...s, ...cambios, k0: cuadroClip(p, c, reloj.get().t), puntos: [], perdido: {}, aviso: undefined });
}
export const olvidarPunto = () => {
  eligiendo.set(false);
  seguimiento.set(null);
};

/** Dónde está el punto en el fotograma `k` del clip: el seguido o, sin seguir todavía, el elegido (solo en el suyo). */
export function puntoEn(s: Seguimiento, k: number): PuntoSeguido | null {
  return s.puntos.find((q) => q.k === k) ?? (s.puntos.length ? null : { k: s.k0, x: s.x, y: s.y, s: 1, g: 0, r: 1 });
}

const MOTIVOS: Record<string, string> = { 'deja de verse': 'deja de verse o algo lo tapa', 'se sale del plano': 'se sale del plano' };
const seg = (k: number, p: Proyecto, c: Clip) => `${(c.start + k / p.fps).toFixed(2).replace('.', ',')} s`;

export async function seguir(c: Clip, sentidos: ('delante' | 'atras')[]) {
  const p = almacen.get().proyecto;
  let s = seguimientoDe(p, c);
  if (!s || siguiendo.get()) return;
  // Desde lo ya seguido: se sigue a partir del fotograma del cabezal, con el punto donde está en él.
  const k0 = cuadroClip(p, c, reloj.get().t);
  const aqui = puntoEn(s, k0);
  if (!aqui) return void seguimiento.set({ ...s, aviso: 'Aquí ya no se sabe dónde está el punto: arrástralo a su sitio en el visor.' });
  s = { ...s, k0, x: aqui.x, y: aqui.y, radio: s.radio * aqui.s };
  if (!sentidos.some((d) => (d === 'delante' ? k0 < Math.round(c.dur * p.fps) - 1 : k0 > 0))) return void seguimiento.set({ ...s, aviso: 'No quedan fotogramas del clip en ese sentido.' });
  siguiendo.set({ hecho: 0, total: 1 });
  const baja = window.film2.alProgresoSeguir((d) => siguiendo.get() && siguiendo.set(d));
  try {
    const r = await window.film2.seguirPunto({ clip: c, medio: p.medios[c.medio], fps: p.fps, k0, x: s.x, y: s.y, radio: s.radio, sentidos });
    if (!r || seguimiento.get()?.clip !== c.id) return;
    if (r.pega === 'liso') return void seguimiento.set({ ...s, puntos: [], perdido: {}, aviso: 'Ahí no hay nada que seguir (es liso). Elige una esquina, un borde con dibujo o algo con contraste.' });
    const { delante, atras } = r.perdido;
    const [a, b] = [r.puntos[0].k, r.puntos[r.puntos.length - 1].k];
    seguimiento.set({
      ...s,
      puntos: r.puntos,
      perdido: r.perdido,
      aviso: [
        r.puntos.length > 1 ? `Seguido de ${seg(a, p, c)} a ${seg(b, p, c)}.` : '',
        delante ? `Hacia delante lo pierde en ${seg(delante.k, p, c)}: ${MOTIVOS[delante.motivo] ?? delante.motivo}.` : '',
        atras ? `Hacia atrás lo pierde en ${seg(atras.k, p, c)}: ${MOTIVOS[atras.motivo] ?? atras.motivo}.` : '',
        r.pega === 'raya' ? 'Está sobre una raya: puede escurrirse a lo largo de ella. Mejor una esquina.' : '',
      ].filter(Boolean).join(' '),
    });
  } catch (e: any) {
    seguimiento.set({ ...s, aviso: `No se ha podido seguir: ${String(e?.message ?? e).replace(/^.*Error: /, '').slice(0, 160)}` });
  } finally {
    baja();
    siguiendo.set(null);
  }
}

export interface DestinoSeguir {
  id: string; // «clip» o «clip|máscara»
  nombre: string;
}
/** A qué se puede pegar: lo que coincide en el tiempo con el clip (textos, gráficos, fotos, vídeos) y las máscaras. */
export function destinosDe(p: Proyecto, c: Clip): DestinoSeguir[] {
  const libre = (x: Clip) => !p.pistas.find((t) => t.id === x.pista)?.bloqueada;
  const cerca = p.clips.filter((x) => x.start < fin(c) - 1e-6 && fin(x) > c.start + 1e-6 && libre(x));
  const nombre = (x: Clip) => (x.grafico ? `Gráfico: ${x.grafico.tipo}` : x.texto ? `Texto: ${x.texto.replace(/\*/g, '').slice(0, 28)}` : p.medios[x.medio]?.nombre ?? 'Clip');
  const mascaras = (x: Clip) =>
    (x.mascaras ?? []).map((m: Mascara) => {
      const e = m.efecto && x.pila?.find((q) => q.id === m.efecto);
      return { id: `${x.id}|${m.id}`, nombre: `${TIPOS_MASCARA[m.tipo]} ${m.id.slice(1)}${e ? ` de ${(EFECTOS_PILA as Record<string, { nombre: string }>)[e.tipo]?.nombre.toLowerCase()}` : ''}${x.id === c.id ? ' (este clip)' : ` (${nombre(x)})`}` };
    });
  const sueltos = cerca.filter((x) => x.id !== c.id && !esAjuste(p.medios[x.medio]) && tipoTransformable(p, x)).sort((a, b) => a.start - b.start);
  return [...mascaras(c), ...sueltos.map((x) => ({ id: x.id, nombre: nombre(x) })), ...cerca.filter((x) => x.id !== c.id).flatMap(mascaras)];
}

/** Pega el recorrido al destino: keyframes normales, en un solo paso de deshacer. */
export function pegarSeguimiento(c: Clip, destino: string, op: { escala: boolean; giro: boolean; centrar: boolean }) {
  const p = almacen.get().proyecto;
  const s = seguimientoDe(p, c);
  if (!s || s.puntos.length < 2) return;
  const [id, mascara] = destino.split('|');
  const t = reloj.get().t;
  let hecho = 0;
  cambiar((q) => {
    // Un texto, con su recuadro medido: crece y gira alrededor de su centro.
    const x = q.clips.find((y) => y.id === id);
    if (!x) return q;
    const base = mascara ? x : conCaja(x);
    const caja = base.cajaTexto;
    const piv = caja ? { x: caja.x + caja.w / 2, y: caja.y + caja.h / 2 } : pivoteTexto(q, base);
    const pp = { ...q, clips: q.clips.map((y) => (y === x ? base : y)) };
    const r = pegarRecorrido(pp, { clip: id, ...(mascara ? { mascara } : {}) }, recorridoEnLienzo(pp, c, s.puntos), Math.floor(t * q.fps + 1e-4), {
      ...op,
      centro: x.texto || x.grafico ? [piv.x, piv.y] : [0.5, 0.5],
      Mtexto: ((y: Clip, f: number) => matrizTexto(pp, y, f / q.fps)) as any,
    }) as { clip: Clip; n: number } | null;
    if (!r) return q;
    hecho = r.n;
    const n = x.texto || x.grafico ? (ajustarCaja(pp, base, r.clip) as Clip) : r.clip;
    return { ...q, clips: q.clips.map((y) => (y === x ? n : y)) };
  });
  avisar(hecho ? `Pegado en ${hecho} fotogramas: son keyframes normales (U los enseña). ⌘Z lo deshace.` : 'No coincide en el tiempo con lo que se ha seguido.');
}
