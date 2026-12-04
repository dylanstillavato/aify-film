// Exportación: traduce la línea de tiempo a un grafo de ffmpeg.
//
// Vídeo: cada pista se monta como una sola tira (concat de clips y huecos al tamaño del
// lienzo) y las pistas se superponen de abajo arriba. Cada clip es una entrada propia
// `-ss in -t dur -i` (reutilizar [0:v] con trim se come GBs de memoria).
// Audio: cada clip de audio es otra entrada con su volumen y su retraso; se mezcla sin
// normalizar. La copia limpia (Biblioteca) sale del mismo render: misma imagen, solo pistas «voz».
//
// Calidad de Instagram (memoria feedback_export_quality_instagram): libx264 a 16 Mbps fijos,
// high, bt709 marcado con x264-params, AAC 256k a 48 kHz. Nunca CRF.

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { argsGrafo, FFMPEG } from './binarios.mjs';
import { construirAss, prepararFuentes } from './subtitulos.mjs';
import { FORMATOS, duracionProyecto, fin, pistasVideoAbajoArriba, dimsGiradas, filtrosGiro } from '../shared/modelo.mjs';

const n = (x) => Number(x).toFixed(4);

/** Lee un .ffgraph de resources/looks («[in]…[out]») y devuelve solo la cadena de filtros. */
export function leerLook(ruta) {
  if (!ruta) return null;
  if (ruta.endsWith('.cube')) return `lut3d=file='${ruta.replace(/'/g, "'\\''")}'`;
  const txt = fs.readFileSync(ruta, 'utf8').trim();
  const m = txt.match(/^\[in\]([\s\S]*)\[out\]$/);
  return (m ? m[1] : txt).trim();
}

/**
 * Construye las entradas, el grafo y los mapas. Función pura salvo leer los looks.
 * @param {object} proyecto
 * @param {{limpia?: boolean, rutaMedio?: (m) => string}} op
 */
export function construirGrafo(proyecto, op = {}) {
  const { w: W, h: H } = FORMATOS[proyecto.formato];
  const fps = proyecto.fps;
  const total = Math.max(duracionProyecto(proyecto), 1 / fps);
  const entradas = []; // arrays de args
  const filtros = [];
  const medio = (c) => proyecto.medios[c.medio];

  const entrada = (c) => {
    const m = medio(c);
    const idx = entradas.length;
    if (m.tipo === 'imagen') {
      entradas.push(['-loop', '1', '-framerate', String(fps), '-t', n(c.dur), '-i', m.ruta]);
    } else {
      entradas.push(['-ss', n(c.in), '-t', n(c.dur), '-i', m.ruta]);
    }
    return idx;
  };

  // ── Vídeo ─────────────────────────────────────────────
  const capas = [];
  let k = 0;
  pistasVideoAbajoArriba(proyecto).forEach((pista) => {
    if (pista.oculta) return;
    const clips = proyecto.clips
      .filter((c) => c.pista === pista.id && medio(c) && medio(c).tipo !== 'audio')
      .sort((a, b) => a.start - b.start);
    if (!clips.length) return;
    // La pista de abajo es opaca (negro); las de encima, transparentes donde no hay clip.
    const base = capas.length === 0;
    const fondo = base ? 'black' : 'black@0';
    const pix = base ? 'yuv420p' : 'yuva420p';
    const segs = [];
    let t = 0;
    const hueco = (d) => {
      if (d < 0.5 / fps) return;
      const et = `g${k++}`;
      filtros.push(`color=c=${fondo}:s=${W}x${H}:r=${fps}:d=${n(d)},format=${pix},setsar=1[${et}]`);
      segs.push(et);
    };
    const par = (x) => Math.round(x / 2) * 2;
    for (const c of clips) {
      hueco(c.start - t);
      const m = medio(c);
      const look = c.look ? leerLook(c.look) : null;
      const et = `s${k++}`;
      // Cubrir el lienzo (como object-fit: cover), aplicar la escala del clip y colocarlo:
      // se recorta lo que sale del lienzo y se rellena lo que no cubre (más barato que superponer).
      const g = dimsGiradas(m, c); // girado 90°: ancho y alto intercambiados
      const cubrir = Math.max(W / g.ancho, H / g.alto) * (c.escala ?? 1);
      const sw = Math.max(2, par(g.ancho * cubrir));
      const sh = Math.max(2, par(g.alto * cubrir));
      const px = par((W - sw) / 2 + (c.x ?? 0) * W);
      const py = par((H - sh) / 2 + (c.y ?? 0) * H);
      const cx = Math.max(0, -px);
      const cy = Math.max(0, -py);
      const cw = Math.min(sw - cx, W - Math.max(0, px));
      const ch = Math.min(sh - cy, H - Math.max(0, py));
      if (cw < 2 || ch < 2) {
        // Clip fuera del lienzo: no se ve nada.
        hueco(c.dur);
        t = fin(c);
        continue;
      }
      const i = entrada(c);
      const cadena = [
        'setpts=PTS-STARTPTS',
        `fps=${fps}`,
        look,
        ...filtrosGiro(c),
        // Recortar en el bruto lo que se verá y escalar solo eso (un b-roll con zoom no pasa por 4K).
        `crop=${Math.max(2, Math.floor(cw / cubrir))}:${Math.max(2, Math.floor(ch / cubrir))}:${Math.floor(cx / cubrir)}:${Math.floor(cy / cubrir)}`,
        `scale=${Math.floor(cw / 2) * 2}:${Math.floor(ch / 2) * 2}:flags=lanczos`,
        `format=${pix}`,
        `pad=${W}:${H}:${Math.max(0, px)}:${Math.max(0, py)}:color=${fondo}`,
        'setsar=1',
        `tpad=stop_mode=clone:stop_duration=1`,
        `trim=duration=${n(c.dur)}`,
        'setpts=PTS-STARTPTS',
      ].filter(Boolean).join(',');
      filtros.push(`[${i}:v]${cadena}[${et}]`);
      segs.push(et);
      t = fin(c);
    }
    hueco(total - t);
    const tira = `t${k++}`;
    filtros.push(`${segs.map((s) => `[${s}]`).join('')}concat=n=${segs.length}:v=1:a=0[${tira}]`);
    capas.push(tira);
  });

  let vfinal;
  if (!capas.length) {
    vfinal = 'vnegro';
    filtros.push(`color=c=black:s=${W}x${H}:r=${fps}:d=${n(total)}[${vfinal}]`);
  } else {
    vfinal = capas[0];
    for (let j = 1; j < capas.length; j++) {
      const et = `o${k++}`;
      filtros.push(`[${vfinal}][${capas[j]}]overlay=0:0:format=auto[${et}]`);
      vfinal = et;
    }
  }
  // Textos (subtítulos y títulos) quemados con libass; la copia limpia va sin ellos.
  let quemar = '';
  const pistasTexto = new Set(proyecto.pistas.filter((t) => t.tipo === 'texto' && !t.oculta).map((t) => t.id));
  const textos = proyecto.clips
    .filter((c) => pistasTexto.has(c.pista) && c.texto)
    .map((c) => ({ ...c, rol: proyecto.pistas.find((t) => t.id === c.pista)?.papel || 'subtitulo' }));
  if (!op.limpia && textos.length && op.dirTmp) {
    const estilos = proyecto.estilos;
    const ass = path.join(op.dirTmp, 'textos.ass');
    fs.writeFileSync(ass, construirAss(textos, estilos, W, H));
    const fuentes = prepararFuentes(estilos, path.join(op.dirTmp, 'fuentes'));
    const esc = (x) => x.replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "\\'");
    quemar = `,ass=filename='${esc(ass)}':fontsdir='${esc(fuentes)}'`;
  }
  filtros.push(`[${vfinal}]format=yuv420p${quemar},setsar=1[vout]`);

  // ── Audio ─────────────────────────────────────────────
  // En la copia limpia solo suenan las pistas de voz (sonido de cámara), sin música ni efectos.
  const pistasAudio = proyecto.pistas.filter((p) => p.tipo === 'audio' && !p.muda && (!op.limpia || p.papel === 'voz'));
  const porPapel = { voz: [], musica: [], sfx: [] };
  for (const pista of pistasAudio) {
    for (const c of proyecto.clips.filter((c) => c.pista === pista.id)) {
      const m = medio(c);
      if (!m || !m.audio) continue;
      const i = entrada(c);
      const ms = Math.round(c.start * 1000);
      const et = `a${k++}`;
      filtros.push(
        `[${i}:a]aresample=48000,aformat=channel_layouts=stereo,asetpts=PTS-STARTPTS,` +
          `volume=${n(c.volumen ?? 1)},adelay=${ms}:all=1[${et}]`,
      );
      (porPapel[pista.papel] || porPapel.sfx).push(et);
    }
  }
  const mezclar = (lista, nombre) => {
    if (lista.length === 1) filtros.push(`[${lista[0]}]anull[${nombre}]`);
    else filtros.push(`${lista.map((x) => `[${x}]`).join('')}amix=inputs=${lista.length}:normalize=0:duration=longest[${nombre}]`);
    return nombre;
  };
  const finales = [];
  let voz = porPapel.voz.length ? mezclar(porPapel.voz, `mvoz${k++}`) : null;
  if (porPapel.musica.length) {
    let musica = mezclar(porPapel.musica, `mmus${k++}`);
    if (voz && proyecto.ducking !== false) {
      // La música baja sola mientras hay voz (unos 10 dB) y vuelve en los silencios.
      const llave = `llave${k++}`;
      const v2 = `v${k++}`;
      filtros.push(`[${voz}]asplit=2[${v2}][${llave}]`);
      const dk = `duck${k++}`;
      filtros.push(`[${musica}][${llave}]sidechaincompress=threshold=0.02:ratio=6:attack=15:release=350:makeup=1[${dk}]`);
      voz = v2;
      musica = dk;
    }
    finales.push(musica);
  }
  if (voz) finales.push(voz);
  if (porPapel.sfx.length) finales.push(mezclar(porPapel.sfx, `msfx${k++}`));
  if (!finales.length) filtros.push(`anullsrc=r=48000:cl=stereo,atrim=duration=${n(total)}[aout]`);
  else if (finales.length === 1) filtros.push(`[${finales[0]}]apad,atrim=duration=${n(total)}[aout]`);
  else filtros.push(`${finales.map((x) => `[${x}]`).join('')}amix=inputs=${finales.length}:normalize=0:duration=longest,apad,atrim=duration=${n(total)}[aout]`);

  return { entradas, grafo: filtros.join(';\n'), total, W, H };
}

const BT709 = ['-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709'];
const CODIF_VIDEO = (fps, rapido) =>
  rapido
    ? // Codificador por hardware del Mac: 4-5 veces más rápido en este equipo; para largos de YouTube.
      ['-c:v', 'h264_videotoolbox', '-profile:v', 'high', '-b:v', '16M', '-maxrate', '20M', '-bufsize', '32M', '-pix_fmt', 'yuv420p', ...BT709, '-r', String(fps)]
    : [
        '-c:v', 'libx264', '-preset', 'medium', '-profile:v', 'high', '-pix_fmt', 'yuv420p',
        '-b:v', '16M', '-maxrate', '20M', '-bufsize', '32M',
        '-x264-params', 'colorprim=bt709:transfer=bt709:colormatrix=bt709',
        '-r', String(fps),
      ];
// La copia limpia es de archivo: hardware, 12 Mbps.
const CODIF_LIMPIA = (fps) => ['-c:v', 'h264_videotoolbox', '-profile:v', 'high', '-b:v', '12M', '-pix_fmt', 'yuv420p', ...BT709, '-r', String(fps)];
const CODIF_AUDIO = ['-c:a', 'aac', '-b:a', '256k', '-ar', '48000'];

/** Argumentos de ffmpeg para una salida (`limpia` = copia de Biblioteca). */
export function argsFfmpeg(proyecto, { salida, scriptGrafo, rapido = false, limpia = false }) {
  const g = construirGrafo(proyecto, { limpia, dirTmp: path.dirname(scriptGrafo) });
  fs.writeFileSync(scriptGrafo, g.grafo);
  const args = ['-hide_banner', '-y', '-nostdin', '-progress', 'pipe:1', '-stats_period', '0.5'];
  for (const e of g.entradas) args.push(...e);
  args.push(...argsGrafo(scriptGrafo), '-map', '[vout]', '-map', '[aout]');
  args.push(...(limpia ? CODIF_LIMPIA(proyecto.fps) : CODIF_VIDEO(proyecto.fps, rapido)), ...CODIF_AUDIO);
  args.push('-t', n(g.total), '-movflags', '+faststart', salida);
  return { args, total: g.total };
}

function pasada(args, total, onProgreso, alHijo) {
  const hijo = spawn(FFMPEG, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  alHijo(hijo);
  let errores = '';
  hijo.stdout.on('data', (b) => {
    const m = String(b).match(/out_time_us=(\d+)/g);
    if (m && onProgreso) onProgreso(Math.min(1, Number(m[m.length - 1].split('=')[1]) / 1e6 / total));
  });
  hijo.stderr.on('data', (b) => (errores = (errores + String(b)).slice(-6000)));
  return new Promise((res, rej) => {
    hijo.on('close', (codigo, senal) => {
      if (codigo === 0) res();
      else if (senal) rej(new Error('Exportación cancelada'));
      else rej(new Error(`ffmpeg terminó con código ${codigo}.\n${errores.slice(-2500)}`));
    });
  });
}

/**
 * Lanza la exportación: primero el final y, si se pide, la copia limpia en otra pasada
 * (un solo ffmpeg con dos salidas y dos codificadores distintos se atasca a veces en ffmpeg 9).
 * Devuelve { promesa, cancelar }. onProgreso(0..1).
 */
export function exportar(proyecto, { salida, salidaLimpia, onProgreso, rapido = false }) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'aify-film-'));
  let hijo = null;
  let cancelado = false;
  const peso = salidaLimpia ? 0.8 : 1; // la limpia va por hardware: ~20 % del tiempo
  const promesa = (async () => {
    const a = argsFfmpeg(proyecto, { salida, scriptGrafo: path.join(tmp, 'grafo.txt'), rapido });
    fs.writeFileSync(path.join(tmp, 'args.json'), JSON.stringify(a.args, null, 1));
    await pasada(a.args, a.total, (x) => onProgreso?.(x * peso), (h) => (hijo = h));
    if (salidaLimpia && !cancelado) {
      const b = argsFfmpeg(proyecto, { salida: salidaLimpia, scriptGrafo: path.join(tmp, 'grafo-limpio.txt'), limpia: true });
      await pasada(b.args, b.total, (x) => onProgreso?.(peso + x * (1 - peso)), (h) => (hijo = h));
    }
    fs.rmSync(tmp, { recursive: true, force: true });
    return { salida, salidaLimpia };
  })().catch((e) => {
    throw new Error(`${e.message}${e.message.includes('cancelada') ? '' : `\nGrafo en ${tmp}`}`);
  });
  return {
    promesa,
    cancelar: () => {
      cancelado = true;
      hijo?.kill('SIGTERM');
    },
  };
}
