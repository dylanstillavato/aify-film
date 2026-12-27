// La mezcla del montaje: volumen, panorámica, silencio y solo de cada pista de audio, y el máster.
// Las cuentas están aquí y las usan la vista previa (Web Audio: src/mezclaPrevia.ts) y la exportación
// (ffmpeg: electron/exportar.mjs), para que las dos den lo mismo.
//
// En la pista se guardan `volumen` (ganancia, como el del clip: 1 = 0 dB, 0 = −∞), `pan` (−100 a 100)
// y `solo`; en el proyecto, `master` (ganancia). Sin ellos, o en su sitio de siempre, no se toca nada.

export const MAX_DB = 12;
export const GANANCIA_MAX = 10 ** (MAX_DB / 20);

export const aDb = (g) => (g > 0 ? 20 * Math.log10(g) : -Infinity);
export const deDb = (db) => (db === -Infinity ? 0 : 10 ** (db / 20));
/** «−∞», «0,0», «+3,2», «−12,5». */
export function textoDb(db, decimales = 1) {
  if (!(db > -100)) return '−∞';
  const r = Number(db.toFixed(decimales));
  return `${r > 0 ? '+' : r < 0 ? '−' : ''}${Math.abs(r).toFixed(decimales).replace('.', ',')}`;
}

const entre = (x, a, b) => Math.max(a, Math.min(b, x));
const numero = (x, si) => (typeof x === 'number' && Number.isFinite(x) ? x : si);
/** Volumen y panorámica de una pista, dentro de sus límites. */
export const volumenPista = (t) => entre(numero(t?.volumen, 1), 0, GANANCIA_MAX);
export const panPista = (t) => entre(numero(t?.pan, 0), -100, 100);
export const volumenMaster = (p) => entre(numero(p?.master, 1), 0, GANANCIA_MAX);

/**
 * Matriz de la pista: L' = LL·L + RL·R y R' = LR·L + RR·R, en el orden [LL, RL, LR, RR].
 * En el centro no toca nada. Al girar hacia un lado, lo del otro canal se pasa a ese lado en vez de
 * perderse (una entrevista grabada solo en un canal se sigue oyendo) y una voz centrada mantiene la misma
 * potencia: es la ley de potencia constante de las mesas de mezclas.
 */
export function matrizPista(volumen = 1, pan = 0) {
  const q = Math.abs(pan) / 100;
  if (!q) return [volumen, 0, 0, volumen];
  const s = Math.sin((q * Math.PI) / 2);
  const c = q >= 1 ? 0 : Math.cos((q * Math.PI) / 2);
  const k = volumen / Math.sqrt(1 + s);
  return pan < 0 ? [k, k * s, 0, k * c] : [k * c, 0, k * s, k];
}
export const matrizDePista = (t) => matrizPista(volumenPista(t), panPista(t));
export const matrizNeutra = ([a, b, c, d]) => a === 1 && b === 0 && c === 0 && d === 1;

// ── Qué suena ──
/** Las pistas de audio en solo. */
export const pistasEnSolo = (p) => p.pistas.filter((t) => t.tipo === 'audio' && t.solo);
/**
 * Las pistas de audio que suenan: las que no están en silencio y, si hay alguna en solo, solo esas (el
 * silencio manda sobre el solo). Vale igual para la vista previa y para el vídeo que se exporta, como en
 * Premiere: la ventana de exportar avisa si hay un solo puesto.
 */
export function pistasQueSuenan(p) {
  const conSolo = pistasEnSolo(p).length > 0;
  return p.pistas.filter((t) => t.tipo === 'audio' && !t.muda && (!conSolo || t.solo));
}
/** Pistas de voz que hacen bajar la música: las que suenan de verdad (con el fader en −∞ no hay voz). */
export const vocesQueBajanMusica = (p) => (p.ducking === false ? [] : pistasQueSuenan(p).filter((t) => t.papel === 'voz' && volumenPista(t) > 0));

/** El proyecto con `cambios` en esa pista. Lo que vuelve a su sitio (0 dB, centro, sin solo) no se guarda. */
export function conMezclaPista(p, id, cambios) {
  const pistas = p.pistas.map((t) => {
    if (t.id !== id) return t;
    const r = { ...t, ...cambios };
    if (r.volumen === undefined || volumenPista(r) === 1) delete r.volumen;
    if (!panPista(r)) delete r.pan;
    if (!r.solo) delete r.solo;
    return r;
  });
  return { ...p, pistas };
}
export function conMaster(p, g) {
  const { master: _m, ...resto } = p;
  return g === 1 ? resto : { ...resto, master: entre(g, 0, GANANCIA_MAX) };
}

// ── ffmpeg ──
const f7 = (x) => Number(x.toFixed(7)).toString().replace(/e-\d+$/, '') || '0';
/** El filtro que hace lo mismo que la matriz ('' si no toca nada). */
export function filtroMatriz(m) {
  if (matrizNeutra(m)) return '';
  const [a, b, c, d] = m.map(f7);
  if (m[1] === 0 && m[2] === 0 && m[0] === m[3]) return `volume=${a}:precision=float`;
  return `pan=stereo|c0=${a}*c0+${b}*c1|c1=${c}*c0+${d}*c1`;
}
export const filtroMaster = (p) => filtroMatriz(matrizPista(volumenMaster(p)));

// ── El fader ──
// Recorrido de mesa de mezclas: 0 dB a tres cuartos, con sitio de sobra cerca de él, y −∞ abajo del todo.
const RECORRIDO = [[0.06, -60], [0.2, -40], [0.35, -25], [0.5, -14], [0.64, -6], [0.77, 0], [1, MAX_DB]];
/** Altura del fader (0 abajo, 1 arriba) para una ganancia. */
export function posicionFader(g) {
  const db = aDb(g);
  const [p0, d0] = RECORRIDO[0];
  if (db <= d0) return (Math.max(0, g) / deDb(d0)) * p0;
  for (let i = 1; i < RECORRIDO.length; i++) {
    const [pa, da] = RECORRIDO[i - 1];
    const [pb, db_] = RECORRIDO[i];
    if (db <= db_) return pa + ((db - da) / (db_ - da)) * (pb - pa);
  }
  return 1;
}
/** Ganancia para una altura del fader. Cerca de 0 dB se queda en 0 justo (salvo `suelto`). */
export function gananciaFader(pos, suelto = false) {
  const x = entre(pos, 0, 1);
  const [p0, d0] = RECORRIDO[0];
  if (x <= p0) return (x / p0) * deDb(d0);
  for (let i = 1; i < RECORRIDO.length; i++) {
    const [pa, da] = RECORRIDO[i - 1];
    const [pb, db_] = RECORRIDO[i];
    if (x <= pb) {
      const db = da + ((x - pa) / (pb - pa)) * (db_ - da);
      return !suelto && Math.abs(db) < 0.4 ? 1 : deDb(Math.round(db * 10) / 10);
    }
  }
  return GANANCIA_MAX;
}
/** Marcas de la escala del fader. */
export const MARCAS_FADER = [12, 6, 0, -6, -12, -20, -30, -40, -60];

// ── Vúmetros ──
export const SUELO_VU = -60;
/** Altura en el vúmetro (0-1) de un nivel en dBFS: el recorrido de IEC 60268-18, con más sitio arriba. */
export function posicionVu(db) {
  if (!(db > -60)) return 0;
  if (db >= 0) return 1;
  if (db < -50) return ((db + 60) * 0.25) / 100;
  if (db < -40) return ((db + 50) * 0.5 + 2.5) / 100;
  if (db < -30) return ((db + 40) * 0.75 + 7.5) / 100;
  if (db < -20) return ((db + 30) * 1.5 + 15) / 100;
  return ((db + 20) * 3.5 + 30) / 100;
}
/** De verde a ámbar y de ámbar a rojo (dBFS). */
export const VU_AMBAR = -12;
export const VU_ROJO = -3;
export const MARCAS_VU = [0, -3, -6, -12, -18, -24, -36, -48];
const CAIDA = 20; // dB por segundo
const RETENCION = 1.5; // s que se queda la marca del pico

export const vuParado = () => ({ db: -Infinity, marca: -Infinity, desde: 0, satura: false });
/**
 * Un paso del vúmetro: `pico` = lo más alto (0-1 y más) desde el paso anterior, `dt` = segundos. Sube al
 * momento, cae a 20 dB por segundo y la marca aguanta 1,5 s. El piloto de saturación se queda encendido.
 */
export function pasoVu(v, pico, dt) {
  const nuevo = aDb(pico);
  const baja = (x) => (x - CAIDA * dt > -70 ? x - CAIDA * dt : -Infinity);
  const db = Math.max(nuevo, baja(v.db));
  let { marca, desde } = v;
  if (db >= marca) [marca, desde] = [db, 0];
  else {
    desde += dt;
    if (desde > RETENCION) marca = Math.max(db, baja(marca));
  }
  return { db, marca, desde, satura: v.satura || pico > 1 };
}
/** ¿Está el vúmetro quieto abajo? (entonces no hay nada que volver a pintar) */
export const vuQuieto = (v) => v.db === -Infinity && v.marca === -Infinity;

// ── Sonoridad (LUFS), ITU-R BS.1770-4 ──
/**
 * La ponderación K a la frecuencia de muestreo `fs`: un realce de agudos (la cabeza) y un paso alto.
 * Dos biquads { b, a }: los mismos que da la norma a 48 kHz, calculados para cualquier otra.
 */
export function ponderacionK(fs) {
  const K1 = Math.tan((Math.PI * 1681.974450955533) / fs);
  const Q1 = 0.7071752369554196;
  const Vh = 10 ** (3.999843853973347 / 20);
  const Vb = Vh ** 0.4996667741545416;
  const n1 = 1 + K1 / Q1 + K1 * K1;
  const K2 = Math.tan((Math.PI * 38.13547087602444) / fs);
  const Q2 = 0.5003270373238773;
  const n2 = 1 + K2 / Q2 + K2 * K2;
  return [
    { b: [(Vh + (Vb * K1) / Q1 + K1 * K1) / n1, (2 * (K1 * K1 - Vh)) / n1, (Vh - (Vb * K1) / Q1 + K1 * K1) / n1], a: [1, (2 * (K1 * K1 - 1)) / n1, (1 - K1 / Q1 + K1 * K1) / n1] },
    { b: [1, -2, 1], a: [1, (2 * (K2 * K2 - 1)) / n2, (1 - K2 / Q2 + K2 * K2) / n2] },
  ];
}
/** LUFS de la suma de las medias de cuadrados de cada canal (ya con la ponderación K). */
export const lufs = (suma) => (suma > 0 ? -0.691 + 10 * Math.log10(suma) : -Infinity);

/** Suma de cuadrados de los últimos `n` valores de `datos`. */
export function cuadrados(datos, n = datos.length) {
  let s = 0;
  for (let i = datos.length - n; i < datos.length; i++) s += datos[i] * datos[i];
  return s;
}

/**
 * Ventana de sonoridad que se va llenando a trozos del tamaño que sea (`s` segundos de los más recientes):
 * 0,4 la momentánea y 3 la corta.
 */
export function ventanaSonora(s, fs) {
  const total = Math.round(s * fs);
  let trozos = [];
  let n = 0;
  return {
    /** `suma` = cuadrados de los dos canales en `cuantas` muestras. */
    anadir(suma, cuantas) {
      if (!(cuantas > 0)) return;
      trozos.push([suma, cuantas]);
      n += cuantas;
      while (trozos.length > 1 && n - trozos[0][1] >= total) n -= trozos.shift()[1];
    },
    /** LUFS de lo que hay (lo que falta por llenar cuenta como silencio, como en los medidores de la EBU). */
    valor() {
      let suma = 0;
      for (const [x] of trozos) suma += x;
      // El trozo más viejo puede asomar por fuera de la ventana: cuenta solo lo de dentro.
      if (n > total && trozos.length) suma -= (trozos[0][0] * (n - total)) / trozos[0][1];
      return lufs(suma / total);
    },
    vaciar() {
      trozos = [];
      n = 0;
    },
  };
}
