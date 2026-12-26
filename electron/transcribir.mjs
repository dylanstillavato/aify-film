// Transcripción palabra a palabra con whisper.cpp (whisper-cli) y tiempos DTW, como lmx.py.
// Una vez por archivo; se guarda en la caché por la clave del medio.

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { FFMPEG } from './binarios.mjs';
import { CACHE } from './medios.mjs';
import { archivoLocal } from './rutas.mjs';
import { claveSana } from '../shared/sanear.mjs';

fs.mkdirSync(path.join(CACHE, 'textos'), { recursive: true });

const MODELOS = path.join(os.homedir(), '.config/aify-tools/whisper-models');

export function whisperDisponible() {
  const bin = [process.env.AIFY_WHISPER, '/usr/local/bin/whisper-cli', '/opt/homebrew/bin/whisper-cli'].find((b) => b && fs.existsSync(b));
  const modelo = ['ggml-small.bin', 'ggml-large-v3-turbo.bin', 'ggml-base.bin'].map((m) => path.join(MODELOS, m)).find((m) => fs.existsSync(m));
  return bin && modelo ? { bin, modelo } : null;
}

export function textoEnCache(medio) {
  const f = path.join(CACHE, 'textos', `${claveSana(medio.clave)}.json`);
  return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null;
}

function correr(bin, args, alLinea) {
  return new Promise((res, rej) => {
    const p = spawn(bin, args);
    try {
      os.setPriority(p.pid, 10); // prioridad baja: el Mac sigue fluido
    } catch {}
    let err = '';
    const leer = (b) => {
      const s = String(b);
      err = (err + s).slice(-3000);
      alLinea?.(s);
    };
    p.stdout.on('data', leer);
    p.stderr.on('data', leer);
    p.on('close', (c) => (c === 0 ? res() : rej(new Error(err.slice(-800)))));
  });
}

/** Palabras [{ s, e, t }] en segundos del archivo original. */
/** Whisper sobre un trozo del archivo (o entero): palabras con tiempos del archivo original. */
async function palabrasDe(medio, desde, hasta, onProgreso) {
  const w = whisperDisponible();
  if (!w) throw new Error('Falta whisper-cli o su modelo (~/.config/aify-tools/whisper-models). Instálalo con: brew install whisper-cpp');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'aify-film-texto-'));
  const wav = path.join(tmp, 'voz.wav');
  try {
    const corte = desde != null ? ['-ss', String(desde), '-t', String(hasta - desde)] : [];
    await correr(FFMPEG, ['-hide_banner', '-nostdin', '-y', ...corte, '-i', archivoLocal(medio.ruta), '-map', '0:a:0', '-ac', '1', '-ar', '16000', wav]);
    onProgreso?.(0.05);
    const base = path.join(tmp, 'w');
    await correr(w.bin, ['-m', w.modelo, '-l', 'es', '-dtw', path.basename(w.modelo).includes('small') ? 'small' : 'large.v3.turbo', '-nfa', '-mc', '0', '-pp', '-ojf', '-of', base, '-f', wav], (s) => {
      const m = s.match(/progress\s*=\s*(\d+)%/g);
      if (m) onProgreso?.(0.05 + 0.95 * (Number(m[m.length - 1].match(/\d+/)[0]) / 100));
    });
    const out = [];
    const cero = desde ?? 0;
    for (const seg of JSON.parse(fs.readFileSync(`${base}.json`, 'utf8')).transcription) {
      for (const tk of seg.tokens || []) {
        const tx = tk.text;
        if (tx.startsWith('[_') || (tk.t_dtw ?? -1) < 0) continue;
        const st = cero + tk.t_dtw / 100;
        if (tx.startsWith(' ') || !out.length) out.push({ s: st, e: st + 0.1, t: tx.trim() });
        else out[out.length - 1].t += tx;
        out[out.length - 1].e = st + 0.3; // DTW marca inicios de token; el final se acota con la siguiente palabra
      }
    }
    const palabras = out.filter((p) => /[\p{L}\p{N}]/u.test(p.t) && !'[('.includes(p.t[0]));
    // El final de cada palabra no puede pasar del inicio de la siguiente.
    for (let i = 0; i < palabras.length - 1; i++) palabras[i].e = Math.max(palabras[i].s + 0.05, Math.min(palabras[i].e, palabras[i + 1].s));
    return palabras;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

export async function transcribir(medio, onProgreso) {
  const ya = textoEnCache(medio);
  if (ya) return ya;
  const palabras = await palabrasDe(medio, null, null, onProgreso);
  fs.writeFileSync(path.join(CACHE, 'textos', `${claveSana(medio.clave)}.json`), JSON.stringify(palabras));
  return palabras;
}

/**
 * Vuelve a transcribir solo [desde, hasta) del archivo y sustituye ahí las palabras de la caché.
 * Whisper, con el archivo entero, se salta a veces una frase repetida (la segunda toma) y la
 * deja sin texto; transcrita sola, sale.
 */
export async function rellenarTramo(medio, desde, hasta) {
  const antes = textoEnCache(medio) || [];
  const nuevas = await palabrasDe(medio, Math.max(0, desde), hasta);
  const fuera = antes.filter((w) => w.s < desde || w.s >= hasta);
  const todas = [...fuera, ...nuevas.filter((w) => w.s >= desde && w.s < hasta)].sort((a, b) => a.s - b.s);
  fs.writeFileSync(path.join(CACHE, 'textos', `${claveSana(medio.clave)}.json`), JSON.stringify(todas));
  return todas;
}
