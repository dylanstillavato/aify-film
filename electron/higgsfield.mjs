// Vídeos con IA desde @Film con la CLI de Higgsfield (la cuenta y los créditos son de quien la usa).
// Solo se llama a `higgsfield`: @Film no guarda claves ni habla con su API directamente.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** Modelos que ofrece @Film, del más barato al mejor. `formatos` = proporciones que acepta. */
export const MODELOS = [
  { id: 'seedance_2_0_mini', nombre: 'Seedance 2.0 Mini', nota: 'El más barato, buena calidad (720p)', resolucion: '720p', imagen: true, formatos: ['9:16', '16:9', '4:3'], extra: ['--generate_audio', 'false'] },
  { id: 'grok_video_v15_lite', nombre: 'Grok Video 1.5 Lite', nota: 'Igual de barato, más estilizado (720p)', resolucion: '720p', imagen: true, formatos: ['9:16', '16:9', '4:3'], extra: [] },
  { id: 'seedance_2_0', nombre: 'Seedance 2.0', nota: 'La mejor calidad (1080p), unas 4-5 veces más caro', resolucion: '1080p', imagen: true, formatos: ['9:16', '16:9', '4:3'], extra: ['--generate_audio', 'false'] },
];

/** La CLI es un script de Node: se busca donde la dejan npm, fnm, nvm o Homebrew. */
function binario() {
  const casa = os.homedir();
  const c = [process.env.AIFY_HIGGSFIELD, path.join(casa, '.local/bin/higgsfield'), '/usr/local/bin/higgsfield', '/opt/homebrew/bin/higgsfield'];
  for (const raiz of [path.join(casa, '.local/share/fnm/node-versions'), path.join(casa, '.nvm/versions/node')]) {
    try {
      for (const v of fs.readdirSync(raiz).sort().reverse()) {
        c.push(path.join(raiz, v, 'installation/bin/higgsfield'), path.join(raiz, v, 'bin/higgsfield'));
      }
    } catch {}
  }
  return c.find((b) => b && fs.existsSync(b)) || null;
}

function entorno(bin) {
  const out = {};
  for (const k of ['HOME', 'USER', 'LOGNAME', 'LANG', 'LC_ALL', 'TMPDIR', 'SHELL']) if (process.env[k]) out[k] = process.env[k];
  // Junto a la CLI está el node con el que se instaló.
  out.PATH = [path.dirname(fs.realpathSync(bin)), path.dirname(bin), '/usr/local/bin', '/opt/homebrew/bin', '/usr/bin', '/bin'].join(':');
  out.NO_COLOR = '1';
  return out;
}

function correr(args, { tiempo = 60_000, alHijo } = {}) {
  const bin = binario();
  if (!bin) return Promise.reject(new Error('sin-cli'));
  return new Promise((res, rej) => {
    const p = spawn(bin, args, { env: entorno(bin), cwd: os.tmpdir() });
    alHijo?.(p);
    let out = '';
    let err = '';
    const t = setTimeout(() => p.kill('SIGTERM'), tiempo);
    p.stdout.on('data', (b) => (out += b));
    p.stderr.on('data', (b) => (err = (err + b).slice(-3000)));
    p.on('close', (c, senal) => {
      clearTimeout(t);
      if (senal) return rej(new Error('cancelado'));
      if (c !== 0) return rej(new Error((err || out).trim().split('\n').slice(-3).join(' ').slice(0, 400) || `higgsfield salió con ${c}`));
      res(out);
    });
  });
}

/** ¿Está instalada la CLI, hay sesión y cuántos créditos quedan? */
export async function estado() {
  if (!binario()) return { instalado: false };
  try {
    const d = JSON.parse(await correr(['account', 'status', '--json'], { tiempo: 20_000 }));
    return { instalado: true, sesion: true, creditos: Number(d.credits) || 0, plan: d.subscription_plan_type || '' };
  } catch (e) {
    return { instalado: true, sesion: false, error: String(e.message).slice(0, 200) };
  }
}

function argumentos({ modelo, prompt, duracion, formato, imagen }) {
  const m = MODELOS.find((x) => x.id === modelo) || MODELOS[0];
  const a = ['--prompt', prompt, '--duration', String(duracion), '--aspect_ratio', m.formatos.includes(formato) ? formato : 'auto', '--resolution', m.resolucion, ...m.extra];
  if (imagen && m.imagen) a.push('--start-image', imagen);
  return { m, a };
}

/** Créditos que costará (lo calcula Higgsfield). */
export async function coste(op) {
  const { m, a } = argumentos({ ...op, prompt: op.prompt || 'x', imagen: null });
  const out = await correr(['generate', 'cost', m.id, ...a], { tiempo: 20_000 });
  const n = parseFloat(out.replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

/** Genera el vídeo, lo descarga en `dir` y devuelve su ruta. Devuelve { promesa, cancelar }. */
export function generar(op, dir) {
  let hijo = null;
  let cancelado = false;
  const promesa = (async () => {
    const { m, a } = argumentos(op);
    const out = await correr(['generate', 'create', m.id, ...a, '--wait', '--wait-timeout', '20m', '--json'], { tiempo: 21 * 60_000, alHijo: (h) => (hijo = h) });
    let url = null;
    try {
      const d = JSON.parse(out);
      const j = (Array.isArray(d) ? d : [d]).find((x) => x?.result_url) || {};
      if (j.status && j.status !== 'completed') throw new Error(`Higgsfield: ${j.status}`);
      url = j.result_url;
    } catch (e) {
      if (String(e.message).startsWith('Higgsfield')) throw e;
    }
    url ||= (out.match(/https:\/\/\S+\.(mp4|mov|webm)/i) || [])[0];
    if (!url) throw new Error('Higgsfield no devolvió el vídeo.');
    if (cancelado) throw new Error('cancelado');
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
    cancelar: () => {
      cancelado = true;
      hijo?.kill('SIGTERM');
    },
  };
}
