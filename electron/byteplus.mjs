// Vídeo con IA pagando solo lo que se usa: API de BytePlus ModelArk (Seedance, de ByteDance).
// La clave la pega quien usa @Film en la ventana «Vídeo con IA»; se guarda cifrada con el llavero
// del Mac (safeStorage) y solo sale hacia ark.ap-southeast.bytepluses.com.
import { app, safeStorage } from 'electron';
import fs from 'node:fs';
import path from 'node:path';

const BASE = 'https://ark.ap-southeast.bytepluses.com/api/v3';

/** Precio por millón de tokens (página «Pricing» de ModelArk, diciembre de 2026). */
export const MODELOS = [
  { id: 'dreamina-seedance-2-0-mini-260615', nombre: 'Seedance 2.0 Mini · 720p', nota: 'El más barato con buena calidad', resolucion: '720p', precio: 3.5 },
  { id: 'dreamina-seedance-2-0-mini-260615@480p', nombre: 'Seedance 2.0 Mini · 480p', nota: 'Para probar ideas: la mitad de precio', resolucion: '480p', precio: 3.5 },
  { id: 'dreamina-seedance-2-0-fast-260128', nombre: 'Seedance 2.0 Fast · 720p', nota: 'Más calidad y rápido', resolucion: '720p', precio: 5.6 },
  { id: 'dreamina-seedance-2-0-260128', nombre: 'Seedance 2.0 · 1080p', nota: 'La mejor calidad', resolucion: '1080p', precio: 7.0 },
];

const LADO = { '480p': [864, 480], '720p': [1280, 720], '1080p': [1920, 1080] };

const rutaClave = () => path.join(app.getPath('userData'), 'byteplus.clave');

export function clave() {
  try {
    return safeStorage.decryptString(fs.readFileSync(rutaClave()));
  } catch {
    return null;
  }
}

export function guardarClave(k) {
  const limpia = String(k || '').trim();
  if (!limpia) {
    fs.rmSync(rutaClave(), { force: true });
    return false;
  }
  fs.writeFileSync(rutaClave(), safeStorage.encryptString(limpia), { mode: 0o600 });
  return true;
}

const modelo = (id) => MODELOS.find((m) => m.id === id) || MODELOS[0];

/** Precio estimado en dólares: tokens = duración × ancho × alto × 24 fps / 1024. */
export function coste({ modelo: id, duracion }) {
  const m = modelo(id);
  const [w, h] = LADO[m.resolucion];
  return Math.round(((duracion * w * h * 24) / 1024) * (m.precio / 1e6) * 100) / 100;
}

async function api(ruta, op = {}) {
  const k = clave();
  if (!k) throw new Error('Falta la clave de BytePlus.');
  const r = await fetch(`${BASE}${ruta}`, { ...op, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${k}` } });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`BytePlus: ${d?.error?.message || d?.error?.code || r.status}`);
  return d;
}

const MIME = { '.jpg': 'jpeg', '.jpeg': 'jpeg', '.png': 'png', '.webp': 'webp', '.heic': 'heic', '.heif': 'heif' };

/** Genera, espera y descarga. Devuelve { promesa, cancelar }. */
export function generar(op, dir) {
  let cancelado = false;
  let id = null;
  const promesa = (async () => {
    const m = modelo(op.modelo);
    const content = [{ type: 'text', text: op.prompt }];
    if (op.imagen) {
      const ext = MIME[path.extname(op.imagen).toLowerCase()] || 'jpeg';
      content.push({ type: 'image_url', image_url: { url: `data:image/${ext};base64,${fs.readFileSync(op.imagen).toString('base64')}` }, role: 'first_frame' });
    }
    const t = await api('/contents/generations/tasks', {
      method: 'POST',
      body: JSON.stringify({ model: m.id.split('@')[0], content, resolution: m.resolucion, ratio: op.imagen ? 'adaptive' : op.formato, duration: op.duracion, generate_audio: false, watermark: false }),
    });
    id = t.id;
    let url = null;
    for (;;) {
      if (cancelado) throw new Error('cancelado');
      await new Promise((r) => setTimeout(r, 8000));
      const e = await api(`/contents/generations/tasks/${id}`);
      if (e.status === 'succeeded') {
        url = e.content?.video_url;
        break;
      }
      if (e.status === 'failed' || e.status === 'cancelled' || e.status === 'expired') throw new Error(`BytePlus: ${e.error?.message || e.status}`);
    }
    if (!url) throw new Error('BytePlus no devolvió el vídeo.');
    fs.mkdirSync(dir, { recursive: true });
    const slug = op.prompt.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'clip';
    const hoy = new Date().toISOString().slice(0, 10);
    let ruta = path.join(dir, `${hoy}-${slug}.mp4`);
    for (let i = 2; fs.existsSync(ruta); i++) ruta = path.join(dir, `${hoy}-${slug}-${i}.mp4`);
    const r = await fetch(url);
    if (!r.ok) throw new Error(`No se pudo descargar el vídeo (${r.status}).`);
    fs.writeFileSync(ruta, Buffer.from(await r.arrayBuffer()));
    return ruta;
  })();
  return {
    promesa,
    // La tarea ya enviada sigue en BytePlus (y se cobra si sale bien); aquí solo se deja de esperar.
    cancelar: () => {
      cancelado = true;
    },
  };
}
