// «Edita con IA»: lo que se calcula sin la IA sobre los brutos (todo puro, sin ffmpeg ni Electron,
// para poder probarlo con fotogramas de mentira).
//
// 1. Métricas por fotograma de una tira de fotogramas en gris pequeños (unos 160 px de ancho):
//    - nitidez: varianza del laplaciano (un plano desenfocado o movido da poco).
//    - movimiento: diferencia media absoluta con el fotograma anterior (0-255).
//    - temblor: el desplazamiento global entre fotogramas (búsqueda de bloque a mitad de tamaño) menos su
//      media con los vecinos. Una panorámica suave se mueve, pero no tiembla; la cámara en mano
//      que va a saltos, sí.
//    - exposición: luz media (0-1) y fracción de píxeles quemados (>245) y empastados (<10).
// 2. Ventanas de 1 s con su puntuación según los pesos de los deslizadores, mejores momentos.
// 3. Tomas repetidas: frases que dicen casi lo mismo (palabras en común) en tramos distintos.
// 4. La versión que devuelve tu Claude, validada y recortada, y su montaje en la línea de tiempo.
// 5. Versiones v1, v2… guardadas en el proyecto y las elecciones que se aprenden.

import { aFotograma, nuevoId } from './modelo.mjs';
import { esTitulo, pistaDePapel } from './pistas.mjs';

const lim = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));

// ── 1. Métricas de un fotograma ───────────────────────────────────

/** Varianza del laplaciano (4 vecinos) de un fotograma en gris `w`×`h` (Uint8Array). */
export function nitidez(f, w, h) {
  let s = 0;
  let s2 = 0;
  let n = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const l = f[i - 1] + f[i + 1] + f[i - w] + f[i + w] - 4 * f[i];
      s += l;
      s2 += l * l;
      n++;
    }
  }
  if (!n) return 0;
  const m = s / n;
  return s2 / n - m * m;
}

/** Diferencia media absoluta entre dos fotogramas (0-255). */
export function diferencia(a, b) {
  if (!a || !b || a.length !== b.length) return 0;
  let s = 0;
  for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]);
  return s / a.length;
}

/** Luz media (0-1) y fracción de píxeles quemados y empastados. */
export function exposicion(f) {
  let s = 0;
  let altos = 0;
  let bajos = 0;
  for (let i = 0; i < f.length; i++) {
    const v = f[i];
    s += v;
    if (v > 245) altos++;
    else if (v < 10) bajos++;
  }
  const n = f.length || 1;
  return { luz: s / n / 255, altos: altos / n, bajos: bajos / n };
}

/** Fotograma a mitad de tamaño (media de 2×2): la búsqueda del desplazamiento va 4 veces más rápida. */
function mitad(f, w, h) {
  const w2 = w >> 1;
  const h2 = h >> 1;
  const g = new Float32Array(w2 * h2);
  for (let y = 0; y < h2; y++)
    for (let x = 0; x < w2; x++) {
      const i = 2 * y * w + 2 * x;
      g[y * w2 + x] = (f[i] + f[i + 1] + f[i + w] + f[i + w + 1]) / 4;
    }
  return { g, w: w2, h: h2 };
}

/**
 * Desplazamiento global (dx, dy) que mejor lleva `a` a `b` (diferencia media mínima, búsqueda en
 * ±r sobre el fotograma a mitad de tamaño, solo en el centro para no depender de los bordes). En
 * px del fotograma original. Con empates gana el más pequeño.
 */
function desplazamiento(a, b, r) {
  const { g: A, w, h } = a;
  const B = b.g;
  let mejor = [0, 0];
  let err = Infinity;
  const orden = [];
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) orden.push([dx, dy]);
  orden.sort((p, q) => Math.hypot(p[0], p[1]) - Math.hypot(q[0], q[1]));
  for (const [dx, dy] of orden) {
    let s = 0;
    let n = 0;
    for (let y = r; y < h - r; y++)
      for (let x = r; x < w - r; x++) {
        s += Math.abs(A[y * w + x] - B[(y + dy) * w + x + dx]);
        n++;
      }
    if (n && s / n < err - 1e-6) {
      err = s / n;
      mejor = [dx, dy];
    }
  }
  return [mejor[0] * 2, mejor[1] * 2];
}

/**
 * Métricas de cada fotograma de una tira (`frames`: Uint8Array en gris w×h). El desplazamiento
 * global (dx, dy) se mide contra el anterior; `temblor` = lo que se aparta de la media con sus
 * vecinos (px, en la escala de la tira).
 */
export function metricasTira(frames, w, h) {
  const r = Math.max(2, Math.round(w / 32));
  const peq = frames.map((f) => mitad(f, w, h));
  const out = frames.map((f, i) => {
    const [dx, dy] = i ? desplazamiento(peq[i - 1], peq[i], r) : [0, 0];
    return { nitidez: nitidez(f, w, h), movimiento: i ? diferencia(frames[i - 1], f) : 0, ...exposicion(f), dx, dy, temblor: 0 };
  });
  // El primero no tiene desplazamiento medido: los vecinos se miden desde el segundo.
  for (let i = 1; i < out.length; i++) {
    const ant = i > 1 ? out[i - 1] : out[i];
    const sig = out[i + 1] || out[i];
    const mx = (ant.dx + sig.dx) / 2;
    const my = (ant.dy + sig.dy) / 2;
    out[i].temblor = Math.hypot(out[i].dx - mx, out[i].dy - my);
  }
  if (out.length > 1) out[0].temblor = out[1].temblor;
  if (!out.length) return out;
  out[0].movimiento = out[1]?.movimiento ?? 0;
  return out;
}

// ── 2. Ventanas y puntuación ──────────────────────────────────────

/** Agrupa las métricas por ventanas de `paso` s (`fps` = fotogramas por segundo de la tira). */
export function ventanas(metricas, fps, paso = 1) {
  const n = Math.max(1, Math.round(fps * paso));
  const out = [];
  for (let i = 0; i < metricas.length; i += n) {
    const tramo = metricas.slice(i, i + n);
    const m = (k) => tramo.reduce((s, x) => s + x[k], 0) / tramo.length;
    out.push({ t: i / fps, dur: tramo.length / fps, nitidez: m('nitidez'), movimiento: m('movimiento'), temblor: m('temblor'), luz: m('luz'), altos: m('altos'), bajos: m('bajos') });
  }
  return out;
}

export const PESOS_POR_DEFECTO = { nitidez: 1, estabilidad: 0.8, exposicion: 0.7, movimiento: 0.3 };

/**
 * Notas 0-1 de una ventana. `ref.nitidez` = nitidez de referencia (la mejor de los brutos que se
 * comparan): así un plano se compara con los demás de la misma cámara y luz.
 */
export function notas(v, ref = {}) {
  const refN = Math.max(1, ref.nitidez ?? v.nitidez);
  return {
    nitidez: lim(Math.log1p(v.nitidez) / Math.log1p(refN)),
    estabilidad: 1 - lim(v.temblor / 3),
    exposicion: lim(1 - Math.abs(v.luz - 0.48) * 1.6 - v.altos * 4 - v.bajos * 3),
    movimiento: lim(v.movimiento / 25),
  };
}

/** Puntuación 0-1 de una ventana con los pesos (de 0 a 1) de los deslizadores. */
export function puntuar(v, pesos = PESOS_POR_DEFECTO, ref = {}) {
  const k = notas(v, ref);
  let s = 0;
  let total = 0;
  for (const c of ['nitidez', 'estabilidad', 'exposicion', 'movimiento']) {
    const p = Math.max(0, Number(pesos[c]) || 0);
    s += p * k[c];
    total += p;
  }
  return total ? s / total : 0;
}

/** Referencias de un conjunto de análisis (la mejor nitidez de todos). */
export function referencia(analisis) {
  let n = 1;
  for (const a of analisis) for (const v of a?.ventanas || []) n = Math.max(n, v.nitidez);
  return { nitidez: n };
}

/** Nota de un tramo [desde, hasta) de un bruto: la media de sus ventanas (o la más cercana). */
export function notaTramo(analisis, desde, hasta, pesos, ref) {
  const vs = (analisis?.ventanas || []).filter((v) => v.t + v.dur > desde && v.t < hasta);
  if (!vs.length) return null;
  return vs.reduce((s, v) => s + puntuar(v, pesos, ref), 0) / vs.length;
}

/**
 * Los mejores momentos de un bruto: tramos seguidos de ventanas buenas (de `min` a `max` s), sin
 * solaparse, de mejor a peor. Devuelve como mucho `n`.
 */
export function mejoresMomentos(analisis, pesos, ref, { n = 3, min = 2, max = 6 } = {}) {
  const vs = analisis?.ventanas || [];
  if (!vs.length) return [];
  const notasV = vs.map((v) => puntuar(v, pesos, ref));
  const paso = vs[0].dur || 1;
  const largo = Math.max(1, Math.round(min / paso));
  const cand = [];
  for (let i = 0; i + largo <= vs.length; i++) {
    let j = i + largo;
    let s = notasV.slice(i, j).reduce((a, b) => a + b, 0);
    // Se alarga mientras la siguiente ventana no baje la media.
    while (j < vs.length && (j - i) * paso < max && notasV[j] >= s / (j - i) - 0.02) {
      s += notasV[j];
      j++;
    }
    cand.push({ desde: vs[i].t, hasta: vs[j - 1].t + vs[j - 1].dur, nota: s / (j - i) });
  }
  cand.sort((a, b) => b.nota - a.nota);
  const out = [];
  for (const c of cand) {
    if (out.some((o) => c.desde < o.hasta && c.hasta > o.desde)) continue;
    out.push({ ...c, nota: Math.round(c.nota * 100) / 100 });
    if (out.length >= n) break;
  }
  return out;
}

// ── 3. Tomas repetidas ────────────────────────────────────────────

const normal = (t) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]/gu, '');

/** Parte la transcripción de un bruto en frases (pausa de más de `pausa` s o punto). */
export function frases(medio, palabras, pausa = 0.7) {
  const out = [];
  let cur = [];
  const cerrar = () => {
    if (cur.length) out.push({ medio, desde: cur[0].s, hasta: cur[cur.length - 1].e, texto: cur.map((w) => w.t.trim()).join(' ') });
    cur = [];
  };
  for (const w of palabras || []) {
    if (cur.length && w.s - cur[cur.length - 1].e > pausa) cerrar();
    cur.push(w);
    if (/[.?!]$/.test(w.t.trim())) cerrar();
  }
  cerrar();
  return out;
}

/** Parecido 0-1 entre dos textos: palabras en común (Dice) sobre las de más de 2 letras. */
export function parecido(a, b) {
  const pa = a.split(/\s+/).map(normal).filter((x) => x.length > 2);
  const pb = b.split(/\s+/).map(normal).filter((x) => x.length > 2);
  if (pa.length < 2 || pb.length < 2) return 0;
  const cuenta = new Map();
  for (const x of pa) cuenta.set(x, (cuenta.get(x) || 0) + 1);
  let comun = 0;
  for (const x of pb) {
    const k = cuenta.get(x) || 0;
    if (k) {
      comun++;
      cuenta.set(x, k - 1);
    }
  }
  return (2 * comun) / (pa.length + pb.length);
}

/**
 * Grupos de tomas: frases que dicen casi lo mismo (parecido ≥ `umbral`) en sitios distintos.
 * Solo salen los grupos de 2 o más. Cada frase lleva su índice `id` = «medio@desde».
 */
export function agruparTomas(lista, umbral = 0.6) {
  const padre = lista.map((_, i) => i);
  const raiz = (i) => (padre[i] === i ? i : (padre[i] = raiz(padre[i])));
  for (let i = 0; i < lista.length; i++)
    for (let j = i + 1; j < lista.length; j++) {
      const a = lista[i];
      const b = lista[j];
      const solapan = a.medio === b.medio && a.desde < b.hasta && b.desde < a.hasta;
      if (!solapan && parecido(a.texto, b.texto) >= umbral) padre[raiz(j)] = raiz(i);
    }
  const grupos = new Map();
  lista.forEach((f, i) => {
    const r = raiz(i);
    if (!grupos.has(r)) grupos.set(r, []);
    grupos.get(r).push({ ...f, id: `${f.medio}@${f.desde.toFixed(2)}` });
  });
  return [...grupos.values()].filter((g) => g.length > 1);
}

/**
 * Ordena las tomas de un grupo de mejor a peor (`nota(toma)` 0-1). Con la misma nota, la más
 * larga entera y, si no, la última (normalmente sale mejor la última vez que se repite).
 */
export function ordenarTomas(grupo, nota) {
  return grupo
    .map((t) => ({ ...t, nota: nota(t) ?? 0 }))
    .sort((a, b) => b.nota - a.nota || b.hasta - b.desde - (a.hasta - a.desde) || b.desde - a.desde);
}

// ── 4. La versión de tu Claude ────────────────────────────────────

/**
 * Valida la versión que devuelve Claude:
 * { cortes: [{ medio, desde, hasta, por? }], gancho?: índice del corte que va primero,
 *   brolls: [{ medio, desde, dur, en }], titulos: [{ texto, en, dur? }], resumen? }
 * Fuera ids desconocidos, tramos fuera del bruto y solapes; el gancho pasa al principio; si se
 * pide una duración, se paran los cortes al llegar (con un 10 % de margen, cortando el último).
 * @param {any} json
 * @param {Record<string, any>} medios
 * @param {{ duracion?: number | null, fps?: number }} [op]
 */
export function validarVersion(json, medios, { duracion = null, fps = 30 } = {}) {
  const avisos = [];
  const m = (id) => medios[id];
  const num = (x) => (Number.isFinite(Number(x)) ? Number(x) : NaN);
  let cortes = [];
  for (const c of Array.isArray(json?.cortes) ? json.cortes : []) {
    const md = m(c?.medio);
    if (!md || md.tipo === 'audio') {
      avisos.push(`Corte con un bruto que no existe (${c?.medio}).`);
      continue;
    }
    const largo = md.tipo === 'imagen' ? 3600 : md.duracion;
    const desde = lim(num(c.desde), 0, largo);
    const hasta = lim(num(c.hasta), 0, largo);
    if (!(hasta - desde >= 0.3)) {
      avisos.push(`Corte demasiado corto en ${c.medio}.`);
      continue;
    }
    if (cortes.some((o) => o.medio === c.medio && desde < o.hasta - 0.05 && hasta > o.desde + 0.05)) {
      avisos.push(`Corte repetido en ${c.medio} (${desde.toFixed(1)} s).`);
      continue;
    }
    cortes.push({ medio: c.medio, desde, hasta, por: typeof c.por === 'string' ? c.por.slice(0, 200) : undefined });
  }
  const g = Number.isInteger(json?.gancho) ? json.gancho : -1;
  if (g > 0 && g < cortes.length) cortes = [cortes[g], ...cortes.slice(0, g), ...cortes.slice(g + 1)];
  if (duracion && duracion > 0) {
    const tope = duracion * 1.1;
    const out = [];
    let t = 0;
    for (const c of cortes) {
      if (t >= duracion - 0.3) break;
      const d = c.hasta - c.desde;
      if (t + d > tope) {
        const resto = duracion - t;
        if (resto >= 0.8) out.push({ ...c, hasta: c.desde + resto });
        t = duracion;
        break;
      }
      out.push(c);
      t += d;
    }
    if (out.length < cortes.length) avisos.push(`Recortado a ${Math.round(duracion)} s.`);
    cortes = out;
  }
  const total = cortes.reduce((s, c) => s + aFotograma(c.hasta - c.desde, fps), 0);
  const brolls = [];
  for (const b of Array.isArray(json?.brolls) ? json.brolls : []) {
    const md = m(b?.medio);
    if (!md || md.tipo === 'audio') continue;
    const en = num(b.en);
    const largo = md.tipo === 'imagen' ? 3600 : md.duracion;
    const desde = lim(num(b.desde) || 0, 0, Math.max(0, largo - 0.5));
    const dur = lim(num(b.dur) || 2, 0.5, Math.min(6, largo - desde));
    if (!(en >= 0) || en >= total - 0.3) continue;
    const durOk = Math.min(dur, total - en);
    if (brolls.some((o) => en < o.en + o.dur && en + durOk > o.en)) continue;
    brolls.push({ medio: b.medio, desde, dur: durOk, en });
  }
  const titulos = [];
  for (const x of Array.isArray(json?.titulos) ? json.titulos : []) {
    const texto = String(x?.texto ?? '').trim().slice(0, 80);
    const en = lim(num(x?.en) || 0, 0, Math.max(0, total - 0.5));
    if (!texto) continue;
    const dur = lim(num(x?.dur) || 2.5, 0.8, 6);
    if (titulos.some((o) => en < o.en + o.dur && en + dur > o.en)) continue;
    titulos.push({ texto, en, dur: Math.min(dur, total - en) });
  }
  return { cortes, brolls, titulos, resumen: typeof json?.resumen === 'string' ? json.resumen.slice(0, 400) : '', avisos, duracion: total };
}

/**
 * Monta una versión validada en el proyecto: los cortes seguidos en V1 (con su voz enlazada en
 * A1), los b-roll en V2 sin sonido y los títulos en T2. Lo que haya en esas pistas se sustituye;
 * la música, los SFX y las demás pistas se quedan.
 */
export function montarVersion(p, v) {
  const fps = p.fps || 30;
  const v1 = p.pistas.find((t) => t.id === 'v1') || p.pistas.filter((t) => t.tipo === 'video').pop();
  const v2 = p.pistas.find((t) => t.tipo === 'video' && t.id !== v1?.id);
  const voz = p.pistas.find((t) => t.tipo === 'audio' && t.papel === 'voz');
  const tit = pistaDePapel(p, 'titulo');
  if (!v1) return p;
  const fuera = new Set([v1.id, v2?.id, voz?.id].filter(Boolean));
  // De la pista de títulos, solo los títulos (puede tener gráficos u otros textos puestos a mano).
  const clips = p.clips.filter((c) => !fuera.has(c.pista) && !(c.pista === tit?.id && !c.grafico && esTitulo(p, c)));
  let t = 0;
  for (const c of v.cortes) {
    const m = p.medios[c.medio];
    const dur = Math.max(1 / fps, aFotograma(c.hasta - c.desde, fps));
    const base = { id: nuevoId('c'), medio: c.medio, pista: v1.id, start: t, in: c.desde, dur, volumen: 1, escala: 1, x: 0, y: 0 };
    if (m.tipo === 'video' && p.look) base.look = p.look;
    clips.push(base);
    if (m.tipo === 'video' && m.audio && voz) {
      base.enlace = nuevoId('e');
      clips.push({ ...base, id: nuevoId('c'), pista: voz.id, look: undefined });
    }
    t = aFotograma(t + dur, fps);
  }
  if (v2)
    for (const b of v.brolls) {
      const m = p.medios[b.medio];
      const c = { id: nuevoId('c'), medio: b.medio, pista: v2.id, start: aFotograma(b.en, fps), in: b.desde, dur: aFotograma(b.dur, fps), volumen: 0, escala: 1, x: 0, y: 0 };
      if (m.tipo === 'video' && p.look) c.look = p.look;
      clips.push(c);
    }
  if (tit) for (const x of v.titulos) clips.push({ id: nuevoId('c'), medio: '', pista: tit.id, start: aFotograma(x.en, fps), in: 0, dur: aFotograma(x.dur, fps), texto: x.texto });
  return { ...p, clips };
}

// ── 5. Versiones y lo que se aprende ──────────────────────────────

/** Copia el montaje de ahora en la versión activa (si hay). */
export function guardarEnVersion(p) {
  if (!p.versiones?.length || !p.versionActiva) return p;
  return { ...p, versiones: p.versiones.map((v) => (v.id === p.versionActiva ? { ...v, clips: p.clips, pistas: p.pistas } : v)) };
}

/**
 * Versión nueva con el montaje de `nuevo` (el proyecto ya montado). Antes guarda el montaje de
 * ahora en la versión activa; si aún no había versiones, lo de ahora queda como «Antes».
 */
export function anadirVersion(antes, nuevo, { resumen = '', origen = 'ia' } = {}) {
  let versiones = guardarEnVersion(antes).versiones || [];
  if (!versiones.length && antes.clips.length) versiones = [{ id: nuevoId('ver'), nombre: 'Antes', clips: antes.clips, pistas: antes.pistas, creada: Date.now(), origen: 'mano' }];
  const n = versiones.filter((v) => v.origen === 'ia').length + 1;
  const v = { id: nuevoId('ver'), nombre: `v${n}`, clips: nuevo.clips, pistas: nuevo.pistas, creada: Date.now(), origen, resumen };
  return { ...nuevo, versiones: [...versiones, v], versionActiva: v.id };
}

/** Pasa a otra versión sin perder lo tocado a mano en la de ahora. */
export function cambiarVersion(p, id) {
  const destino = p.versiones?.find((v) => v.id === id);
  if (!destino || id === p.versionActiva) return p;
  const g = guardarEnVersion(p);
  return { ...g, clips: destino.clips, pistas: destino.pistas, versionActiva: id };
}

/** Quita una versión (no la activa). */
export function borrarVersion(p, id) {
  if (id === p.versionActiva) return p;
  return { ...p, versiones: (p.versiones || []).filter((v) => v.id !== id) };
}

/**
 * Lo que se aprende de las elecciones: `prefs.eventos` = [{ tipo, ... }] con
 *  - 'version': { elegida, descartadas: [resumen…], nota } (se queda con una versión),
 *  - 'toma': { elegida: texto, por: 'mejor nitidez'… } (cambia la toma que eligió la IA),
 *  - 'pesos': los deslizadores con los que trabaja.
 * Se guardan las últimas 60.
 */
export function anotarEleccion(prefs, evento) {
  const eventos = [...(prefs?.eventos || []), { ...evento, cuando: evento.cuando ?? Date.now() }].slice(-60);
  return { ...prefs, eventos };
}

/** Resumen corto de lo aprendido para el prompt (vacío si aún no hay nada). */
export function resumenPreferencias(prefs) {
  const ev = prefs?.eventos || [];
  if (!ev.length) return '';
  const l = [];
  const versiones = ev.filter((e) => e.tipo === 'version').slice(-6);
  for (const e of versiones) l.push(`- Se quedó con una versión así: ${e.elegida || '(sin resumen)'}${e.descartadas?.length ? `; descartó: ${e.descartadas.join(' / ')}` : ''}`);
  const tomas = ev.filter((e) => e.tipo === 'toma').slice(-8);
  for (const e of tomas) l.push(`- Cambió la toma elegida por otra: «${String(e.elegida || '').slice(0, 80)}»${e.por ? ` (${e.por})` : ''}`);
  const pesos = ev.filter((e) => e.tipo === 'pesos').pop();
  if (pesos?.pesos) l.push(`- Pesos con los que trabaja: ${Object.entries(pesos.pesos).map(([k, v]) => `${k} ${Math.round(Number(v) * 100)} %`).join(', ')}`);
  return l.join('\n');
}

/** Duración pedida en la nota («de 45 s», «1 minuto», «1:30», «10 min»…), o null. */
export function duracionDeNota(nota) {
  const t = String(nota || '').toLowerCase();
  let m = t.match(/(\d+):(\d{2})/);
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  m = t.match(/(\d+(?:[.,]\d+)?)\s*(min|minutos?|m\b)/);
  if (m) return Number(m[1].replace(',', '.')) * 60;
  m = t.match(/(\d+(?:[.,]\d+)?)\s*(s\b|seg|segundos?)/);
  if (m) return Number(m[1].replace(',', '.'));
  if (/\bun minuto\b/.test(t)) return 60;
  return null;
}

/**
 * Cambia la toma de un clip de V1 por otra (`toma` = { medio, desde, hasta }), con su voz
 * enlazada, y corre lo que viene detrás (en todas las pistas) lo que cambie la duración.
 */
export function cambiarToma(p, clipId, toma, margen = 0.1) {
  const fps = p.fps || 30;
  const c = p.clips.find((x) => x.id === clipId);
  const m = p.medios[toma?.medio];
  if (!c || !m) return p;
  const desde = Math.max(0, toma.desde - margen);
  const hasta = Math.min(m.duracion, toma.hasta + margen);
  const dur = Math.max(1 / fps, aFotograma(hasta - desde, fps));
  const delta = dur - c.dur;
  const finViejo = c.start + c.dur;
  const pareja = (x) => x.id === c.id || (c.enlace && x.enlace === c.enlace);
  const clips = p.clips.map((x) => {
    if (pareja(x)) return { ...x, medio: toma.medio, in: desde, dur };
    if (x.start >= finViejo - 1e-6) return { ...x, start: aFotograma(x.start + delta, fps) };
    return x;
  });
  return { ...p, clips };
}
