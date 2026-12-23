// «Se queda atrás al alejarse» (subtítulos en bloque): cada palabra queda clavada en la escena a su
// profundidad. La última que se dice está a foco; las de antes se van quedando atrás, encogen y se
// desenfocan mientras la cámara se aleja. Va en `clip.profundidad`; sin él, el bloque sale como siempre.
//
// Todo depende solo del tiempo: el visor y la exportación (que fotografía la misma capa) dan lo mismo.
export const PROFUNDIDAD = { desenfoque: 9, encoge: 0.14 };
export const MAX_DESENFOQUE = 18; // px a 1080 de alto: más allá, la palabra ya no es una palabra
const CAMBIO = 0.32; // s que tarda el foco en pasar a la palabra nueva
export const SIGUE = 0.7; // después de la última palabra, las de atrás siguen alejándose a este ritmo

const lim = (x) => Math.max(0, Math.min(1, x));
const suave = (x) => x * x * (3 - 2 * x);

/** Los dos ajustes, completos y dentro de sus límites; null si el clip no lo lleva. */
export function cfgProfundidad(c) {
  const p = c?.profundidad;
  if (!p) return null;
  const n = (v, d, max) => (Number.isFinite(v) ? Math.max(0, Math.min(max, v)) : d);
  const cfg = { desenfoque: n(p.desenfoque, PROFUNDIDAD.desenfoque, 30), encoge: n(p.encoge, PROFUNDIDAD.encoge, 0.6) };
  // `fuera`: segundo del subtítulo en que el foco se va también de la última palabra (entra otro subtítulo).
  return Number.isFinite(p.fuera) ? { ...cfg, fuera: Math.max(0, p.fuera) } : cfg;
}

/**
 * «Colgado en la calle»: cada palabra queda pegada al fondo del plano desde que aparece y se aleja
 * con él. `camino.puntos` = [[t, escala, tx, ty]…]: el movimiento del fondo (p' = escala·p + t, en
 * fracciones del lienzo); `camino.centros[i]` = dónde está puesta la palabra i.
 * Devuelve { escala, dx, dy } desde que entró en `s`.
 */
export function colgada(camino, i, s, local) {
  const P = camino?.puntos;
  if (!P?.length || local <= s) return { escala: 1, dx: 0, dy: 0 };
  const en = (t) => {
    let k = 0;
    while (k < P.length - 2 && P[k + 1][0] <= t) k++;
    const [a, b] = [P[k], P[Math.min(P.length - 1, k + 1)]];
    const u = lim((t - a[0]) / Math.max(1e-6, b[0] - a[0]));
    return [1, 2, 3].map((q) => a[q] + (b[q] - a[q]) * u);
  };
  const [A, B] = [en(s), en(local)];
  const r = B[0] / A[0];
  const [x, y] = camino.centros?.[i] ?? [0.5, 0.4];
  return { escala: r, dx: r * (x - A[1]) + B[1] - x, dy: r * (y - A[2]) + B[2] - y };
}

/** Dónde está el foco (en segundos de frase) en el segundo `local`. Continuo: nunca da saltos. */
export function foco(tiempos, local) {
  const ts = [...new Set(tiempos)].sort((a, b) => a - b);
  let f = ts[0] ?? 0;
  for (let i = 1; i < ts.length; i++) f += (ts[i] - ts[i - 1]) * suave(lim((local - ts[i]) / CAMBIO));
  return f;
}

/**
 * Cuánto se ha quedado atrás la palabra que entró en `s`: { escala, blur (px a 1080 de alto) }.
 * @param {{ desenfoque: number, encoge: number, fuera?: number }} cfg
 */
export function atras(cfg, tiempos, s, local) {
  const f = foco(tiempos, local);
  let d = Math.max(0, f - s);
  const ultimo = Math.max(...tiempos);
  if (s < ultimo - 1e-6 && local > ultimo) d += (local - ultimo) * SIGUE;
  if (cfg.fuera != null && local > cfg.fuera && s <= local) {
    const x = local - cfg.fuera;
    d += x * SIGUE * suave(lim(x / CAMBIO));
  }
  return { escala: 1 / (1 + cfg.encoge * d), blur: Math.min(MAX_DESENFOQUE, cfg.desenfoque * d) };
}
