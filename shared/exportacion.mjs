// Lo que decide la exportación sin tocar el disco: qué tramo sale, cómo se llama el archivo, si cabe, cuánto
// falta y los subtítulos en .srt. (El vídeo lo hacen electron/trozos.mjs y electron/exportar.mjs.)
import { duracionProyecto, fin } from './modelo.mjs';
import { esTitulo } from './pistas.mjs';

/** Tramo marcado con I y O, en fotogramas enteros y dentro del montaje: { a, b, fa, fb } o null si es todo. */
export function rangoDe(p) {
  const total = Math.round(duracionProyecto(p) * p.fps);
  const f = (x, de) => (Number.isFinite(x) ? Math.min(total, Math.max(0, Math.round(x * p.fps))) : de);
  const fa = f(p.rango?.a, 0);
  const fb = f(p.rango?.b, total);
  if (fb <= fa || (fa === 0 && fb === total)) return null;
  return { fa, fb, a: fa / p.fps, b: fb / p.fps };
}

/** Marca la entrada (`a`) o la salida (`b`) en `t`. Si se cruza con la otra, la otra se quita (como Premiere). `t` null la borra. */
export function marcarRango(p, lado, t) {
  const r = { ...p.rango };
  if (t === null) delete r[lado];
  else {
    r[lado] = t;
    if (r.a !== undefined && r.b !== undefined && r.b <= r.a) delete r[lado === 'a' ? 'b' : 'a'];
  }
  const { rango: _r, ...resto } = p;
  return r.a === undefined && r.b === undefined ? resto : { ...resto, rango: r };
}

/** Los trozos `vs` que caen en el tramo, recortados a él. Los de dentro quedan igual, así que valen los ya hechos. */
export function recortarVentanas(vs, r, fps) {
  if (!r) return vs;
  return vs
    .filter((v) => v.fb > r.fa && v.fa < r.fb)
    .map((v) => {
      const fa = Math.max(v.fa, r.fa);
      const fb = Math.min(v.fb, r.fb);
      return fa === v.fa && fb === v.fb ? v : { fa, fb, a: fa / fps, b: fb / fps };
    });
}

/** «base.ext», o «base-2.ext», «base-3.ext»… si ya hay uno: exportar nunca pisa otro vídeo sin decirlo. */
export function nombreLibre(existe, base, ext) {
  let n = `${base}.${ext}`;
  for (let i = 2; existe(n); i++) n = `${base}-${i}.${ext}`;
  return n;
}

const POR_SEGUNDO = 2.2e6; // 16 Mbps y el sonido
/** Disco que hace falta: los trozos que faltan y, a la vez, el vídeo final y la copia limpia. */
export const bytesNecesarios = ({ total, faltan, limpia }) => Math.round((total + faltan + (limpia ? total : 0)) * POR_SEGUNDO + 300e6);
export const enGB = (b) => `${(b / 1e9).toFixed(1).replace('.', ',')} GB`;

/** Segundos que faltan según lo que se lleva, o null si es pronto para decirlo. */
export function segundosRestantes(pct, pasados) {
  if (!(pct > 0.02) || !(pasados > 8) || pct >= 1) return null;
  return (pasados / pct) * (1 - pct);
}
/** «unos 3 min», «menos de un minuto», «1 h 20 min». */
export function textoRestante(s) {
  if (s === null || !Number.isFinite(s)) return '';
  const m = Math.round(s / 60);
  if (m < 1) return 'menos de un minuto';
  return m < 60 ? `unos ${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}

const marcaSrt = (s) => {
  const ms = Math.max(0, Math.round(s * 1000));
  const d = (n, k = 2) => String(n).padStart(k, '0');
  return `${d(Math.floor(ms / 3600000))}:${d(Math.floor(ms / 60000) % 60)}:${d(Math.floor(ms / 1000) % 60)},${d(ms % 1000, 3)}`;
};
/** Los subtítulos que se ven, en .srt (para YouTube). Sin títulos ni gráficos; con tramo, contados desde su principio. */
export function srt(p, r = rangoDe(p)) {
  const [A, B] = r ? [r.a, r.b] : [0, Infinity];
  const pistas = new Set(p.pistas.filter((t) => t.tipo === 'texto' && !t.oculta).map((t) => t.id));
  const cs = p.clips.filter((c) => pistas.has(c.pista) && !c.grafico && c.texto?.trim() && !esTitulo(p, c) && fin(c) > A && c.start < B).sort((x, y) => x.start - y.start);
  return cs
    .map((c, i) => {
      // Dos a la vez confunden a los reproductores: cada uno acaba como tarde donde empieza el siguiente.
      const sig = cs[i + 1]?.start ?? Infinity;
      const hasta = Math.min(fin(c), B, sig > c.start ? sig : Infinity);
      const texto = c.texto.replace(/\*/g, '').replace(/\r/g, '').split('\n').map((l) => l.trim()).filter(Boolean).join('\n');
      return `${i + 1}\n${marcaSrt(Math.max(c.start, A) - A)} --> ${marcaSrt(hasta - A)}\n${texto}\n`;
    })
    .join('\n');
}
