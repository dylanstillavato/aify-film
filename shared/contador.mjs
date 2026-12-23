// Cifras que cuentan (de A a B) dentro de un texto: las usan la tarjeta flotante, el marcador de
// la semana y el globo de llamada. Sin React: lo que se ve en cada segundo sale solo de estas
// cuentas, así la vista previa y la captura de la exportación pintan lo mismo.

const lim = (x) => Math.max(0, Math.min(1, x));

/** Curvas de la cuenta: suave (arranca y frena), lineal, rápida (sale rápido y frena) y lenta. */
export const CURVAS_CONTADOR = ['suave', 'rapida', 'lineal', 'lenta'];
export const NOMBRE_CURVA = { suave: 'Suave', rapida: 'Rápida al principio', lineal: 'Lineal', lenta: 'Lenta al principio' };

export function curvaContador(nombre, x) {
  const u = lim(x);
  if (nombre === 'lineal') return u;
  if (nombre === 'rapida') return 1 - Math.pow(1 - u, 3);
  if (nombre === 'lenta') return u * u * u;
  return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
}

// Un número escrito a la española: «1.250» (miles con punto), «12,5» (decimales con coma) o «30».
// No cuenta las horas («10:30») ni lo que va pegado a letras («4K», «x2» sí: el 2 va suelto).
const RE_NUMERO = /(\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:,\d+)?)/g;

/** Lee un número escrito a la española: valor, decimales y si lleva puntos de miles. */
export function leerCifra(s) {
  const t = String(s ?? '').trim();
  const miles = /^\d{1,3}(\.\d{3})+(,\d+)?$/.test(t);
  const limpio = miles ? t.replace(/\./g, '') : t;
  const dec = (limpio.split(',')[1] || '').length;
  const v = Number(limpio.replace(',', '.'));
  return { v: Number.isFinite(v) ? v : 0, dec, miles };
}

/** Un valor con `dec` decimales (coma) y, si `miles`, puntos de miles. */
export function escribirCifra(v, dec = 0, miles = false) {
  const signo = v < 0 ? '-' : '';
  const fijo = Math.abs(v).toFixed(Math.max(0, dec));
  let [ent, frac] = fijo.split('.');
  if (miles) ent = ent.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return signo + ent + (frac ? `,${frac}` : '');
}

/** Trozos del texto: [{ texto }, { numero: { v, dec, miles }, texto }…] (las horas no cuentan). */
export function trozosConCifras(texto) {
  const s = String(texto ?? '');
  const out = [];
  let ultimo = 0;
  for (const m of s.matchAll(RE_NUMERO)) {
    const i = m.index;
    const antes = s[i - 1];
    const despues = s[i + m[0].length];
    if (antes === ':' || despues === ':' || /[\p{L}]/u.test(despues || '')) continue;
    if (i > ultimo) out.push({ texto: s.slice(ultimo, i) });
    out.push({ texto: m[0], numero: leerCifra(m[0]) });
    ultimo = i + m[0].length;
  }
  if (ultimo < s.length) out.push({ texto: s.slice(ultimo) });
  return out;
}

/** ¿Hay alguna cifra que pueda contar en el texto? */
export const tieneCifras = (texto) => trozosConCifras(texto).some((x) => x.numero);

/** Valor que se ve de una cuenta de `desde` a `hasta` con avance `u` (0-1) y su curva. */
export function valorCuenta(desde, hasta, u, curva = 'suave') {
  return desde + (hasta - desde) * curvaContador(curva, u);
}

/**
 * El texto con sus cifras contando: cada una va de `desde` a su valor en `dur` s desde `t0`
 * (segundos desde el principio del clip), con la curva elegida. Los decimales y los puntos de
 * miles son los de la cifra final; mientras cuenta, los enteros se redondean hacia abajo (como un
 * marcador, que no llega al número antes de tiempo).
 */
export function textoContando(texto, local, { t0 = 0, desde = 0, dur = 0.8, curva = 'suave' } = {}) {
  const u = dur > 0 ? (local - t0) / dur : 1;
  if (u >= 1) return String(texto ?? '');
  return trozosConCifras(texto)
    .map((x) => {
      if (!x.numero) return x.texto;
      const { v, dec, miles } = x.numero;
      const w = valorCuenta(desde, v, Math.max(0, u), curva);
      const f = Math.pow(10, dec);
      const r = v >= desde ? Math.floor(w * f + 1e-9) / f : Math.ceil(w * f - 1e-9) / f;
      return escribirCifra(r, dec, miles || (Math.abs(v) >= 10000 && !dec));
    })
    .join('');
}

/** Segundos «mm:ss» (o «h:mm:ss» a partir de una hora). */
export function reloj(s) {
  const t = Math.max(0, Math.floor(s + 1e-6));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const ss = t % 60;
  const dos = (x) => String(x).padStart(2, '0');
  return h ? `${h}:${dos(m)}:${dos(ss)}` : `${dos(m)}:${dos(ss)}`;
}

/** «mm:ss», «h:mm:ss» o segundos → segundos (vacío o raro: null). */
export function leerReloj(s) {
  const t = String(s ?? '').trim();
  if (!t) return null;
  if (/^\d+([.,]\d+)?$/.test(t)) return Number(t.replace(',', '.'));
  const partes = t.split(':').map((x) => Number(x));
  if (partes.some((x) => !Number.isFinite(x))) return null;
  return partes.reduce((a, b) => a * 60 + b, 0);
}
