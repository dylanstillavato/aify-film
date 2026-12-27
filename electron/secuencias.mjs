// Secuencias dentro de secuencias (shared/secuencias.mjs) en el proceso principal: la copia ligera con la que
// se ven en la vista previa y las fotos de sus textos para exportarlas.
//
// La copia ligera se hace con el motor de trozos (electron/trozos.mjs): los mismos trozos de 5 s que saldrían al
// exportar esa secuencia sola, encogidos a 720 y pegados con su sonido. Al cambiar algo dentro solo se rehacen
// los trozos que cambian, y los que ya están hechos valen luego para exportarla.
//
// Al exportar no se usa: la secuencia de dentro va a calidad completa en el propio grafo, sin recodificar dos
// veces (construirGrafo → montarCompuesto). Aquí solo se fotografían antes sus textos y gráficos.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { FFMPEG } from './binarios.mjs';
import { exportarAudio, unirTrozos, ventanasDentro } from './exportar.mjs';
import { proyectoVentana, turnos, ventanas } from './trozos.mjs';
import { banderasCapas } from '../shared/capas.mjs';
import { proyectoCompuesto } from '../shared/compuestos.mjs';
import { EFECTOS_SILUETA } from '../shared/documental.mjs';
import { mediosDeGrafico } from '../shared/lamina.mjs';
import { claveSana, sanearMedio } from '../shared/sanear.mjs';

/**
 * Las capas de textos y gráficos de las secuencias que se ven en un montaje (o en su trozo `ventana`): Map que
 * espera construirGrafo en `extras.dentro`, o null. `prepararCapas` = la de main.mjs, que vuelve a llamar aquí
 * con las que lleven ellas dentro.
 */
export async function capasDentro(proyecto, dir, ventana, prepararCapas) {
  if (!proyecto.clips.some((c) => proyecto.medios[c.medio]?.compuesto?.secuencia)) return null;
  const dentro = new Map();
  let n = 0;
  for (const { clave, m, ventana: v } of ventanasDentro(proyecto, { ventana, dirTmp: dir })) {
    const p = proyectoCompuesto(m);
    const sub = path.join(dir, `dentro-${n++}`);
    fs.mkdirSync(sub, { recursive: true });
    const e = await prepararCapas(proyectoVentana(p, v), sub, null, v, banderasCapas(p));
    if (e) dentro.set(clave, e);
  }
  return dentro.size ? dentro : null;
}

/** ¿Algo del montaje necesita ver los vídeos como archivos? (la silueta de la persona, o una secuencia dentro de un gráfico). */
const pideArchivos = (p) =>
  banderasCapas(p).subDetras || p.clips.some((c) => c.grafico && (c.grafico.tipo === 'flashpersona' || EFECTOS_SILUETA.includes(c.grafico.tipo) || mediosDeGrafico(c.grafico).some((k) => p.medios[k]?.secuencia)));

const CANCELADA = 'Exportación cancelada';
const GUARDADAS = 1024 ** 3; // copias pequeñas de los trozos: hasta 1 GB
const DE_ANTES = 3; // copias ligeras que se quedan de cada secuencia (deshacer vuelve a la de antes sin esperar)

/** `trozos()` = el motor de trozos; `cache` = la carpeta de las copias ligeras. */
export function crearSecuencias({ trozos, cache }) {
  const dirPiezas = path.join(cache, 'proxies', 'secuencias');
  fs.mkdirSync(dirPiezas, { recursive: true });
  const conocidas = new Map(); // clave → el medio con su montaje dentro (para quien la pide solo por su clave)
  const enMarcha = new Map(); // clave → { promesa, cancelar }
  const usadas = new Map(); // medio (sec-…) → sus últimas claves
  const deUnoEnUno = turnos(1);

  /** Un trozo encogido a 720 en el lado corto, como las demás copias ligeras. Todos con el mismo codificador: se pegan sin recodificar. */
  function encoger(ruta, salida, p, alHijo) {
    const tmp = `${salida}.${process.pid}.tmp.mp4`;
    const args = ['-hide_banner', '-v', 'error', '-y', '-nostdin', '-i', ruta, '-an', '-vf', `scale=${p.formato === '9:16' ? '720:-2' : '-2:720'}:flags=bicubic,format=yuv420p`,
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-threads', '2', '-g', String(Math.max(1, Math.round(p.fps / 2))), '-video_track_timescale', String(p.fps * 1000), tmp];
    return new Promise((res, rej) => {
      const h = spawn(FFMPEG, args, { stdio: ['ignore', 'ignore', 'pipe'] });
      alHijo(h);
      try {
        os.setPriority(h.pid, 15);
      } catch {}
      let err = '';
      h.stderr.on('data', (b) => (err = (err + b).slice(-1500)));
      h.on('close', (c) => {
        if (c === 0) fs.renameSync(tmp, salida);
        else fs.rmSync(tmp, { force: true });
        if (c === 0) res();
        else rej(new Error(h.killed ? CANCELADA : err || 'No se ha podido encoger un trozo.'));
      });
    });
  }

  async function pintar(m, salida, onProgreso, op) {
    const p = proyectoCompuesto(m);
    const seguir = () => {
      if (op.cancelado) throw new Error(CANCELADA);
    };
    // Lo que lleva dentro y hace falta como archivo (la persona de un texto que va por detrás), antes: si se
    // pidiera a mitad de un trozo, los dos se quedarían esperando.
    if (pideArchivos(p)) for (const k of Object.values(m.compuesto.medios)) if (k.secuencia) await copia(k, path.join(cache, 'proxies', `${claveSana(k.clave)}.mp4`));
    const vs = ventanas(p);
    const piezas = [];
    for (const [i, v] of vs.entries()) {
      const pieza = path.join(dirPiezas, `${trozos().huellaDe(p, v)}.mp4`);
      piezas.push(pieza);
      const avance = (x) => onProgreso?.(((i + x) / vs.length) * 0.95);
      if (fs.existsSync(pieza)) {
        const ahora = new Date();
        fs.utimesSync(pieza, ahora, ahora);
      } else
        await deUnoEnUno(async () => {
          seguir();
          const grande = await trozos().pieza(p, v, { alEmpezar: (f) => (op.parar = f), onProgreso: (x) => avance(x * 0.9) });
          seguir();
          await encoger(grande, pieza, p, (h) => (op.parar = () => h.kill('SIGTERM')));
          trozos().limpiar();
        });
      seguir();
      avance(1);
    }
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aify-secuencia-'));
    try {
      const audio = path.join(dir, 'audio.m4a');
      const total = vs[vs.length - 1].b;
      const hijo = (h) => (op.parar = () => h.kill('SIGTERM'));
      await exportarAudio(p, { salida: audio, dirTmp: dir, alHijo: hijo });
      seguir();
      const junto = path.join(dir, 'secuencia.mp4');
      await unirTrozos(piezas, audio, { salida: junto, total, dirTmp: dir, alHijo: hijo });
      seguir();
      fs.copyFileSync(junto, `${salida}.${process.pid}.tmp.mp4`);
      fs.renameSync(`${salida}.${process.pid}.tmp.mp4`, salida);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
    recortarPiezas();
    return salida;
  }

  /** La copia ligera de una secuencia. `medio` puede venir sin su montaje si ya se ha preparado antes. */
  function copia(medio, salida, onProgreso) {
    if (fs.existsSync(salida)) return Promise.resolve(salida);
    const ya = enMarcha.get(medio.clave);
    if (ya) return ya.op.cancelado ? ya.promesa.catch(() => {}).then(() => copia(medio, salida, onProgreso)) : ya.promesa;
    const m = medio.compuesto ? medio : conocidas.get(medio.clave);
    if (!m) return Promise.reject(new Error('La secuencia aún no está preparada.'));
    if (!m.compuesto.clips.length) return Promise.reject(new Error('La secuencia está vacía.'));
    const op = { cancelado: false, parar: null };
    const promesa = pintar(m, salida, onProgreso, op).finally(() => enMarcha.delete(medio.clave));
    promesa.catch(() => {}); // (quien la espere ya se entera)
    enMarcha.set(medio.clave, { op, promesa, cancelar: () => ((op.cancelado = true), op.parar?.()) });
    return promesa;
  }

  function recortarPiezas() {
    const fs_ = fs.readdirSync(dirPiezas).map((f) => path.join(dirPiezas, f)).map((r) => ({ r, ...(({ size, mtimeMs }) => ({ size, mtimeMs }))(fs.statSync(r)) })).sort((a, b) => b.mtimeMs - a.mtimeMs);
    let total = 0;
    for (const f of fs_) if ((total += f.size) > GUARDADAS) fs.rmSync(f.r, { force: true });
  }

  return {
    copia,
    /**
     * La interfaz pide preparar el medio `id`: se apunta y se deja de hacer la copia de como estaba antes.
     * Devuelve el medio saneado; `esLaUltima(id, clave)` dice si sigue siendo la que se quiere ver.
     */
    apuntar(id, recibido) {
      const m = sanearMedio(recibido);
      conocidas.delete(m.clave);
      conocidas.set(m.clave, m);
      for (const k of Object.values(m.compuesto?.medios ?? {})) if (k.secuencia) conocidas.set(k.clave, k);
      while (conocidas.size > 200) conocidas.delete(conocidas.keys().next().value);
      const claves = [m.clave, ...(usadas.get(id) ?? []).filter((k) => k !== m.clave)];
      if (claves[1]) enMarcha.get(claves[1])?.cancelar();
      for (const vieja of claves.splice(DE_ANTES))
        for (const [sub, ext] of [['proxies', 'mp4'], ['ondas', 'json'], ['tiras', 'jpg'], ['tiras', 'jpg.json']])
          fs.rmSync(path.join(cache, sub, `${claveSana(vieja)}.${ext}`), { force: true });
      usadas.set(id, claves);
      return m;
    },
    esLaUltima: (id, clave) => usadas.get(id)?.[0] === clave,
    parar() {
      for (const x of enMarcha.values()) x.cancelar();
    },
  };
}
