// «Pegar a la izquierda»: cierra el hueco que queda al quitar algo de en medio. Todo lo de después se
// adelanta a la vez hasta que lo primero que haya (vídeo, voz, texto o gráfico) toca lo último de antes.
// La música y los efectos que ya están sonando en el hueco no lo tapan ni se cortan por la mitad.
import { fin } from './modelo.mjs';

const EPS = 1e-4;
/** Pistas que cuentan como contenido: si en el hueco solo hay música o efectos, sigue siendo un hueco. */
const deFondo = (t) => t?.tipo === 'audio' && (t.papel === 'musica' || t.papel === 'sfx');

/** Huecos [a, b] del montaje, en orden (también el de delante del todo). */
export function huecos(p) {
  const pistas = new Map(p.pistas.map((t) => [t.id, t]));
  const cs = p.clips.filter((c) => pistas.has(c.pista) && !deFondo(pistas.get(c.pista)) && !pistas.get(c.pista).oculta).sort((x, y) => x.start - y.start);
  const out = [];
  let hasta = 0;
  for (const c of cs) {
    if (c.start - hasta >= 0.5 / p.fps) out.push([hasta, c.start]);
    hasta = Math.max(hasta, fin(c));
  }
  return out;
}

/**
 * El hueco que toca cerrar: el de delante de lo elegido; sin nada elegido, el del cabezal o el siguiente.
 * @param {any} p
 * @param {{ seleccion?: string[], t?: number }} [op]
 */
export function huecoPara(p, { seleccion = [], t = 0 } = {}) {
  const hs = huecos(p);
  const sel = new Set(seleccion);
  const ini = Math.min(...p.clips.filter((c) => sel.has(c.id)).map((c) => c.start));
  if (Number.isFinite(ini)) return hs.filter(([, b]) => b <= ini + EPS).pop() ?? null;
  return hs.find(([a, b]) => t >= a - EPS && t < b - EPS) ?? hs.find(([a]) => a >= t - EPS) ?? null;
}

/** El proyecto con ese hueco cerrado. No toca las pistas con candado. */
export function cerrarHueco(p, [a, b]) {
  // Fotogramas enteros y lo mismo para todos: nada cambia de distancia ni pisa a lo de antes.
  const d = Math.floor((b - a) * p.fps + 1e-6) / p.fps;
  if (d <= 0) return p;
  const libres = new Set(p.pistas.filter((t) => !t.bloqueada).map((t) => t.id));
  const movidos = new Set();
  let clips = p.clips.map((c) => {
    if (!libres.has(c.pista) || c.start < b - EPS) {
      // Un efecto o una música que empieza dentro del hueco se queda con lo que viene detrás.
      if (!libres.has(c.pista) || c.start <= a + EPS) return c;
      movidos.add(c.id);
      return { ...c, start: a };
    }
    movidos.add(c.id);
    return { ...c, start: Math.max(0, c.start - d) };
  });
  // Lo que venía sonando y ahora pisaría a lo que se ha adelantado en su pista se acorta por el final.
  clips = clips.map((c) => {
    if (movidos.has(c.id)) return c;
    const pisa = clips.filter((o) => movidos.has(o.id) && o.pista === c.pista && o.start > c.start + EPS && o.start < fin(c) - EPS);
    return pisa.length ? { ...c, dur: Math.min(...pisa.map((o) => o.start)) - c.start } : c;
  });
  return { ...p, clips };
}

/** Todos los huecos cerrados. Devuelve [proyecto, cuántos]. */
export function cerrarTodos(p) {
  const hs = huecos(p);
  return [hs.reverse().reduce((q, h) => cerrarHueco(q, h), p), hs.length];
}
