// Desenfoque de un clip: rectángulos con radio (para tapar datos de clientes en una pantalla),
// fijos o con keyframes, y/o el clip entero. Las zonas van en fracciones del lienzo sobre la
// imagen del clip a pantalla completa (antes de la ventana flotante, que lo encoge todo junto).
// Los keyframes van en segundos del BRUTO, como los del encuadre: siguen pegados a la imagen al
// recortar el clip. Lo usan la vista previa (src/motor.ts, backdrop-filter) y la exportación
// (electron/exportar.mjs: gblur con una máscara de esquinas redondeadas).

const suave = (u) => u * u * (3 - 2 * u);
const num = (x, d) => (Number.isFinite(Number(x)) ? Number(x) : d);

export const ZONA_DEFECTO = { x: 0.3, y: 0.35, w: 0.4, h: 0.18, radio: 18, fuerza: 28 };
export const FUERZA_DEFECTO = 28; // px a 1080 (sigma)

/** Un rectángulo sano (dentro de lo razonable y con tamaño). */
export function rectSano(r) {
  const w = Math.max(0.005, Math.min(2, num(r?.w, ZONA_DEFECTO.w)));
  const h = Math.max(0.005, Math.min(2, num(r?.h, ZONA_DEFECTO.h)));
  return { x: num(r?.x, ZONA_DEFECTO.x), y: num(r?.y, ZONA_DEFECTO.y), w, h };
}

/** Rectángulo de una zona en el segundo `fuente` del bruto (con sus keyframes, si tiene). */
export function zonaEn(z, fuente) {
  const ks = Array.isArray(z?.claves) ? z.claves.filter((k) => Number.isFinite(Number(k?.t))) : [];
  if (!ks.length) return rectSano(z);
  const orden = [...ks].sort((a, b) => a.t - b.t);
  if (fuente <= orden[0].t) return rectSano(orden[0]);
  for (let i = 0; i < orden.length - 1; i++) {
    const a = orden[i];
    const b = orden[i + 1];
    if (fuente <= b.t) {
      const u = (fuente - a.t) / Math.max(1e-6, b.t - a.t);
      const w = b.curva === 'lineal' ? u : suave(u);
      const ra = rectSano(a);
      const rb = rectSano(b);
      return { x: ra.x + (rb.x - ra.x) * w, y: ra.y + (rb.y - ra.y) * w, w: ra.w + (rb.w - ra.w) * w, h: ra.h + (rb.h - ra.h) * w };
    }
  }
  return rectSano(orden[orden.length - 1]);
}

/** Zonas válidas de un clip (radio y fuerza con lo de fábrica). */
export function zonasDe(c) {
  const zs = c?.desenfoque?.zonas;
  if (!Array.isArray(zs)) return [];
  return zs
    .filter((z) => z && typeof z === 'object')
    .map((z, i) => ({ ...z, id: String(z.id || `z${i}`), radio: Math.max(0, num(z.radio, ZONA_DEFECTO.radio)), fuerza: Math.max(0.5, num(z.fuerza, ZONA_DEFECTO.fuerza)) }));
}

/** Desenfoque del clip entero (px a 1080; 0 = no). */
export const desenfoqueTodo = (c) => Math.max(0, num(c?.desenfoque?.todo, 0));

/** ¿Lleva el clip algún desenfoque? */
export const hayDesenfoque = (c) => desenfoqueTodo(c) > 0.05 || zonasDe(c).length > 0;

/** ¿Se mueve la zona (tiene al menos dos keyframes distintos)? */
export function zonaAnimada(z) {
  const ks = Array.isArray(z?.claves) ? z.claves : [];
  if (ks.length < 2) return false;
  const a = rectSano(ks[0]);
  return ks.some((k) => {
    const b = rectSano(k);
    return Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + Math.abs(a.w - b.w) + Math.abs(a.h - b.h) > 1e-6;
  });
}

/** Pone (o cambia) el keyframe de la zona en el segundo `fuente` del bruto. */
export function ponerClaveZona(z, fuente, rect) {
  const ks = (Array.isArray(z.claves) ? z.claves : []).filter((k) => Math.abs(k.t - fuente) > 1e-3);
  const base = rectSano(rect);
  return { ...z, ...base, claves: [...ks, { t: fuente, ...base }].sort((a, b) => a.t - b.t) };
}

/** Quita el keyframe de la zona en ese segundo del bruto (si no quedan, se queda fija donde estaba). */
export function quitarClaveZona(z, fuente) {
  const ks = (Array.isArray(z.claves) ? z.claves : []).filter((k) => Math.abs(k.t - fuente) > 1e-3);
  const { claves: _c, ...resto } = z;
  return ks.length ? { ...resto, claves: ks } : { ...resto, ...rectSano(zonaEn(z, fuente)) };
}
