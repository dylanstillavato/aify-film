// Exportación por trozos: mientras editas, @Film va exportando por detrás el vídeo en trozos de
// 5 s (solo los que han cambiado) y los guarda en una caché. Al exportar solo hace los que
// falten, los pega sin recodificar y mezcla el audio entero (un par de segundos).
//
// Cada trozo tiene una huella con todo lo que se ve en él (clips de vídeo y texto que lo tocan,
// estilos, pistas, medios y la versión del motor). Si la huella no cambia, el trozo sirve.

import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { proyectoCompuesto } from '../shared/compuestos.mjs';
import { duracionProyecto, fin, fuenteEn } from '../shared/modelo.mjs';
import { cfgVentana } from '../shared/ventana.mjs';
import { bytesNecesarios, enGB, recortarVentanas } from '../shared/exportacion.mjs';
import { banderasCapas } from '../shared/capas.mjs';
import { mediosDeGrafico } from '../shared/lamina.mjs';
import { exportarAudio, exportarTrozo, unirTrozos } from './exportar.mjs';

const SEGUNDOS = 5;
const LIMITE_CACHE = 8 * 1024 ** 3; // 8 GB
/** Bytes libres en el disco de la caché (Infinity si no se sabe). */
function libres(dir) {
  try {
    const st = fs.statfsSync(dir);
    return st.bavail * st.bsize;
  } catch {
    return Infinity;
  }
}
// Con el disco casi lleno, la caché de trozos no se come lo que queda: como mucho un tercio de lo
// libre (contando lo que ya ocupa) y, por debajo de 1,5 GB libres, no se adelantan trozos.
const MINIMO_LIBRE = 1.5 * 1024 ** 3;
const ESPERA = 6000; // ms sin tocar nada antes de ponerse a exportar por detrás
// Al exportar: mientras un trozo fotografía sus textos, otros dos hacen su vídeo (la cadena de filtros de
// un ffmpeg no llena el procesador; dos ventanas de captura a la vez sí se estorban y tardan el doble cada
// una). Con poca memoria, un vídeo cada vez. Por detrás, mientras editas, un solo trozo.
const VIDEOS_A_LA_VEZ = os.totalmem() > 12 * 1024 ** 3 && os.cpus().length >= 4 ? 2 : 1;

/** Deja pasar `n` a la vez; los demás esperan por orden. */
export function turnos(n) {
  let libres_ = n;
  const cola = [];
  return async (fn) => {
    if (libres_ > 0) libres_--;
    else await new Promise((res) => cola.push(res));
    try {
      return await fn();
    } finally {
      const sig = cola.shift();
      if (sig) sig();
      else libres_++;
    }
  };
}

/** En el trozo solo se ven los vídeos (sin textos, gráficos, cámara ni ventanas): ya es la copia limpia. */
export function soloVideos(p, v) {
  const tipo = new Map(p.pistas.filter((t) => !t.oculta).map((t) => [t.id, t.tipo]));
  const dentro = p.clips.filter((c) => fin(c) > v.a - 1e-6 && c.start < v.b + 1e-6 && tipo.has(c.pista) && tipo.get(c.pista) !== 'audio');
  return dentro.every((c) => tipo.get(c.pista) === 'video' && !cfgVentana(c) && !textosDentro(p.medios[c.medio]));
}
/** ¿Es una secuencia con textos o gráficos (ella o las que lleva dentro)? En la copia limpia no salen. */
const textosDentro = (m) => !!m?.compuesto?.secuencia && (m.compuesto.pistas.some((t) => t.tipo === 'texto' && !t.oculta && m.compuesto.clips.some((c) => c.pista === t.id)) || Object.values(m.compuesto.medios).some(textosDentro));

/** Trozos del montaje en fotogramas exactos: [{ fa, fb, a, b }]. */
export function ventanas(p) {
  const fps = p.fps;
  const nT = Math.max(1, Math.round(Math.max(duracionProyecto(p), 1 / fps) * fps));
  const N = Math.round(SEGUNDOS * fps);
  const out = [];
  for (let f = 0; f < nT; f += N) {
    const fb = Math.min(nT, f + N);
    out.push({ fa: f, fb, a: f / fps, b: fb / fps });
  }
  return out;
}

/**
 * Las pistas de imagen con algo en el trozo, de arriba abajo: su orden es el de las capas, así que
 * cambiarlo (o subir un clip a otra pista) cambia la huella. Las vacías no cuentan: añadir una pista o
 * mover una que ahí no tiene nada no rehace el trozo. Tampoco cuentan el nombre ni el candado.
 */
const pistasEnHuella = (pv) => {
  const usadas = new Set(pv.clips.map((c) => c.pista));
  return pv.pistas.filter((t) => t.tipo !== 'audio' && usadas.has(t.id)).map(({ nombre, bloqueada, uso, ...t }) => t);
};

/** El proyecto con solo lo que puede verse en el trozo (y un segundo de margen a cada lado). */
export function proyectoVentana(p, v) {
  const audio = new Set(p.pistas.filter((t) => t.tipo === 'audio').map((t) => t.id));
  return { ...p, clips: p.clips.filter((c) => !audio.has(c.pista) && fin(c) > v.a - 1 && c.start < v.b + 1) };
}

const mtime = (ruta) => {
  try {
    return fs.statSync(ruta).mtimeMs;
  } catch {
    return 0;
  }
};

const montajes = new WeakMap(); // el montaje de una secuencia, listo para pintar (y sus banderas): se mira en cada trozo
function montajeDe(m) {
  if (!montajes.has(m.compuesto)) {
    const p = proyectoCompuesto(m);
    montajes.set(m.compuesto, { p, banderas: banderasCapas(p) });
  }
  return montajes.get(m.compuesto);
}
/**
 * Lo que enseña un trozo de otra secuencia puesta dentro: solo la parte que se ve en él, así que cambiar algo
 * de su minuto 2 no rehace los trozos que enseñan el 1. El margen es para los fundidos (duran hasta 2 s).
 */
function huellaDentro(m, c, v) {
  const { p, banderas } = montajeDe(m);
  const en = (t) => fuenteEn(c, Math.max(0, Math.min(c.dur, t - c.start)));
  const [fa, fb] = [Math.max(0, Math.floor(en(v.a - 2.5) * p.fps)), Math.ceil(en(v.b + 2.5) * p.fps) + 1];
  const w = { fa, fb, a: fa / p.fps, b: fb / p.fps };
  return huella(proyectoVentana(p, w), w, { rapido: false, firma: '', banderas });
}

/** Huella del trozo: si no cambia, el trozo de la caché vale tal cual. */
export function huella(pv, v, { rapido, firma, banderas }) {
  const ids = new Set();
  for (const c of pv.clips) {
    if (c.medio) ids.add(c.medio);
    for (const id of mediosDeGrafico(c.grafico)) ids.add(id);
  }
  const medios = [...ids].sort().map((id) => {
    const m = pv.medios[id];
    if (m?.compuesto?.secuencia) return [id, m.ancho, m.alto, m.fps, m.duracion, ...(pv.clips.some((c) => mediosDeGrafico(c.grafico).includes(id)) ? [m.clave] : [])];
    if (m?.compuesto) {
      // Clip unido: su clave ya es la huella de su montaje; cuentan además los brutos de dentro.
      const dentro = Object.entries(m.compuesto.medios || {}).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, x.ruta, x.clave, mtime(x.ruta)]);
      return [id, m.clave, dentro];
    }
    return m ? [id, m.ruta, m.clave, m.tipo, m.ancho, m.alto, m.fps, m.rot, mtime(m.ruta)] : [id];
  });
  const dentro = pv.clips.filter((c) => pv.medios[c.medio]?.compuesto?.secuencia).map((c) => [c.id, huellaDentro(pv.medios[c.medio], c, v)]);
  // Lo que solo afecta al audio no cuenta (subir la música no rehace el vídeo).
  const clips = pv.clips.map(({ volumen, fundidoEntra, fundidoSale, enlace, claves, ...c }) => {
    if (claves) {
      const { volumen: _v, ...resto } = claves;
      c.claves = resto;
    }
    return c;
  });
  const looks = [...new Set(pv.clips.map((c) => c.look).filter(Boolean))].map((l) => [l, mtime(l)]);
  const datos = JSON.stringify({
    firma,
    banderas,
    rapido: !!rapido,
    v: [v.fa, v.fb],
    formato: pv.formato,
    fps: pv.fps,
    look: pv.look,
    estilos: pv.estilos,
    modoSubtitulos: pv.modoSubtitulos,
    pistas: pistasEnHuella(pv),
    clips,
    medios,
    looks,
    ...(dentro.length ? { dentro } : {}),
  });
  return crypto.createHash('sha1').update(datos).digest('hex');
}

/**
 * Motor de trozos. `prepararCapas(pv, dir, alProgreso, ventana)` hace las capas de textos y
 * persona de un trozo (las fotografía la ventana de captura del proceso principal).
 */
export function crearTrozos({ dirCache, firma, banderas: banderasDe, prepararCapas, alEstado }) {
  fs.mkdirSync(dirCache, { recursive: true });
  const rutaDe = (h) => path.join(dirCache, `${h}.mp4`);
  const hay = (h) => fs.existsSync(rutaDe(h));

  let ultimo = null; // { proyecto, rapido }
  let temporizador = null;
  let actual = null; // { h, cancelar, promesa }
  let pausado = false; // reproduciendo
  let parado = false; // exportación final en marcha o apagado
  let activo = true;
  let ajenos = 0; // trozos que se están haciendo para la vista previa de una secuencia

  /** Los trozos del montaje, o los del tramo `rango` (los de los bordes, a medida; el resto son los de siempre). */
  const lista = (p, rapido, rango = null) => {
    const banderas = banderasDe(p);
    return recortarVentanas(ventanas(p), rango, p.fps).map((v) => ({ v, banderas, h: huella(proyectoVentana(p, v), v, { rapido, firma, banderas }) }));
  };

  function estado() {
    if (!ultimo) return;
    const ls = lista(ultimo.proyecto, ultimo.rapido);
    const e = {
      activo,
      // Con el disco casi lleno no se adelantan trozos: la interfaz lo dice.
      sinEspacio: libres(dirCache) < MINIMO_LIBRE,
      total: Math.max(duracionProyecto(ultimo.proyecto), 1 / ultimo.proyecto.fps),
      trozos: ls.map(({ v, h }) => ({ a: v.a, b: v.b, listo: hay(h), haciendo: actual?.h === h })),
    };
    alEstado?.(e);
    return e;
  }

  /** Exporta un trozo a la caché (escribe en .tmp y lo renombra al acabar). */
  function hacer(p, v, h, { rapido, prioridadBaja, onProgreso, banderas, enCapas = (fn) => fn(), enVideo = (fn) => fn() }) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aify-trozo-'));
    let tarea = null;
    let cancelado = false;
    const promesa = (async () => {
      try {
        const pv = proyectoVentana(p, v);
        const seguir = () => {
          if (cancelado) throw new Error('Exportación cancelada');
        };
        let tCapas = 0;
        const extras = await enCapas(async () => {
          seguir();
          const t0 = Date.now();
          const e = await prepararCapas(pv, dir, (x) => onProgreso?.(x * 0.5), v, banderas);
          tCapas = Date.now() - t0;
          return e;
        });
        const tmp = path.join(dir, 'trozo.mp4');
        await enVideo(async () => {
          seguir();
          const t1 = Date.now();
          tarea = exportarTrozo(pv, { ventana: v, salida: tmp, rapido, extras, dirTmp: dir, prioridadBaja, onProgreso: (x) => onProgreso?.(extras ? 0.5 + x * 0.5 : x) });
          await tarea.promesa;
          if (process.env.AIFY_FILM_LOG) console.log(`[trozos] ${v.a}-${v.b} s: capas ${(tCapas / 1000).toFixed(1)} s, vídeo ${((Date.now() - t1) / 1000).toFixed(1)} s`);
        });
        fs.renameSync(tmp, rutaDe(h));
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    })();
    return {
      promesa,
      cancelar: () => {
        cancelado = true;
        tarea?.cancelar();
      },
    };
  }

  /**
   * Hace varios trozos a la vez (`trabajos` = [{ hacer(op) → { promesa, cancelar } }]). Si uno falla o
   * se cancela, se paran los demás. `alEmpezar` recibe la función que lo para todo.
   */
  async function variosALaVez(trabajos, { alEmpezar, onProgreso, alAcabarUno }) {
    const [enCapas, enVideo] = [turnos(1), turnos(VIDEOS_A_LA_VEZ)];
    const vivos = new Map(); // tarea → lo que lleva hecho (0..1)
    let hechos = 0;
    let fallo = null;
    let i = 0;
    const parar = (e) => {
      fallo ??= e;
      for (const t of vivos.keys()) t.cancelar();
    };
    alEmpezar?.(() => parar(new Error('Exportación cancelada')));
    const avisar = () => onProgreso?.((hechos + [...vivos.values()].reduce((a, x) => a + x, 0)) / trabajos.length, hechos);
    const obrero = async () => {
      while (i < trabajos.length && !fallo) {
        const trabajo = trabajos[i++];
        let t = null;
        t = trabajo({ enCapas, enVideo, onProgreso: (x) => t && vivos.has(t) && (vivos.set(t, x), avisar()) });
        vivos.set(t, 0);
        try {
          await t.promesa;
          hechos++;
          alAcabarUno?.();
        } catch (e) {
          parar(e);
        } finally {
          vivos.delete(t);
        }
        if (!fallo) avisar();
      }
    };
    avisar();
    await Promise.all(Array.from({ length: VIDEOS_A_LA_VEZ + 1 }, obrero));
    if (fallo) throw fallo;
  }

  function limpiarCache() {
    const fs_ = fs.readdirSync(dirCache).filter((f) => f.endsWith('.mp4')).map((f) => {
      const r = path.join(dirCache, f);
      const st = fs.statSync(r);
      return { r, t: st.mtimeMs, s: st.size };
    });
    let total = fs_.reduce((x, f) => x + f.s, 0);
    const limite = Math.min(LIMITE_CACHE, (libres(dirCache) + total) / 3);
    for (const f of fs_.sort((a, b) => a.t - b.t)) {
      if (total <= limite) break;
      fs.rmSync(f.r, { force: true });
      total -= f.s;
    }
  }

  async function bucle() {
    temporizador = null;
    if (!activo || parado || pausado || actual || ajenos || !ultimo) return;
    if (libres(dirCache) < MINIMO_LIBRE) {
      try {
        limpiarCache();
      } catch {}
      return;
    }
    const { proyecto, rapido } = ultimo;
    // Primero los trozos del principio (lo que más se exporta y se revisa).
    const pendiente = lista(proyecto, rapido).find(({ h }) => !hay(h));
    if (!pendiente) return;
    const t = hacer(proyecto, pendiente.v, pendiente.h, { rapido, prioridadBaja: true, banderas: pendiente.banderas });
    actual = { h: pendiente.h, ...t };
    estado();
    try {
      await t.promesa;
    } catch (e) {
      if (!String(e.message).includes('cancelada')) console.error('[trozos]', e.message.slice(0, 400));
    }
    actual = null;
    try {
      limpiarCache();
    } catch {}
    estado();
    // Siguiente trozo enseguida, si nadie ha tocado nada mientras.
    if (!temporizador) temporizador = setTimeout(bucle, 300);
  }

  function programar(ms = ESPERA) {
    clearTimeout(temporizador);
    temporizador = setTimeout(bucle, ms);
  }

  async function pararActual() {
    if (!actual) return;
    const a = actual;
    a.cancelar();
    await a.promesa.catch(() => {});
  }

  return {
    /** El proyecto ha cambiado (autoguardado): se espera a que dejes de tocar y se sigue. */
    cambio(proyecto) {
      if (!proyecto?.clips || !proyecto.fps) return;
      ultimo = { proyecto, rapido: proyecto.formato === '16:9' };
      estado();
      // Si el trozo que se está haciendo ya no sirve, se deja.
      if (actual && !lista(proyecto, ultimo.rapido).some(({ h }) => h === actual.h)) pararActual();
      programar();
    },
    pausar(si) {
      pausado = !!si;
      if (pausado) pararActual();
      else programar(2000);
    },
    activar(si) {
      activo = !!si;
      if (!activo) pararActual();
      else programar(1000);
      estado();
    },
    estado,
    /** Huellas de los trozos del montaje abierto tal y como está, y de los montajes `otros` (no se limpian). */
    vigentes(otros = []) {
      const out = new Set();
      for (const p of [ultimo?.proyecto, ...otros]) if (p?.clips?.length) for (const { h } of lista(p, p.formato === '16:9')) out.add(h);
      if (actual) out.add(actual.h);
      return out;
    },
    /** Algo ha cambiado en la carpeta (limpieza): se repinta la línea y se rehace lo que falte. */
    revisar() {
      estado();
      if (!parado && !actual) programar(1500);
    },
    /**
     * El trozo `v` de otro montaje (una secuencia de la que se prepara la vista previa), hecho si falta: la
     * ruta de su .mp4. Es el mismo que usará su exportación. Mientras tanto no se adelanta nada por detrás.
     */
    async pieza(proyecto, v, { alEmpezar, onProgreso } = {}) {
      const rapido = proyecto.formato === '16:9';
      const banderas = banderasDe(proyecto);
      const h = huella(proyectoVentana(proyecto, v), v, { rapido, firma, banderas });
      if (hay(h)) return rutaDe(h);
      if (libres(dirCache) < 700e6) throw new Error('Queda muy poco disco para preparar la vista previa de la secuencia (Archivo › Almacenamiento).');
      ajenos++;
      try {
        await actual?.promesa.catch(() => {});
        const t = hacer(proyecto, v, h, { rapido, prioridadBaja: true, banderas, onProgreso });
        alEmpezar?.(t.cancelar);
        await t.promesa;
        return rutaDe(h);
      } finally {
        ajenos--;
        if (!ajenos && !parado) programar(2000);
      }
    },
    /** La huella de ese trozo (para guardar aparte su copia pequeña). */
    huellaDe: (proyecto, v) => huella(proyectoVentana(proyecto, v), v, { rapido: proyecto.formato === '16:9', firma, banderas: banderasDe(proyecto) }),
    limpiar: () => limpiarCache(),
    /**
     * Exportación final: hace los trozos que falten, mezcla el audio y lo pega todo.
     * Con `rango` (shared/exportacion.mjs), solo ese tramo; `limpia`: después irá la copia limpia (para
     * saber si cabe). Devuelve { promesa, cancelar }. onProgreso(0..1, paso).
     */
    exportar(proyecto, { salida, rapido, rango = null, limpia = false, onProgreso }) {
      let cancelado = false;
      let tarea = null;
      let parar = null;
      let hijo = null;
      const promesa = (async () => {
        parado = true;
        clearTimeout(temporizador);
        await pararActual();
        const ls = lista(proyecto, rapido, rango);
        const faltan = ls.filter(({ h }) => !hay(h));
        const total = rango ? rango.b - rango.a : Math.max(duracionProyecto(proyecto), 1 / proyecto.fps);
        // Se mira antes de empezar: quedarse sin disco a los 40 minutos no deja nada.
        const hacen = bytesNecesarios({ total, faltan: faltan.reduce((x, { v }) => x + v.b - v.a, 0), limpia });
        const quedan = Math.min(libres(dirCache), libres(path.dirname(salida)));
        if (quedan < hacen) throw Object.assign(new Error(`No cabe: hacen falta unos ${enGB(hacen)} y quedan ${enGB(quedan)}. Libera espacio en Archivo › Almacenamiento${limpia ? ' o quita la copia limpia' : ''}.`), { sinSitio: true });
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aify-final-'));
        try {
          // Peso de cada parte: los trozos que faltan son casi todo el trabajo.
          const pesoTrozos = faltan.length ? 0.85 : 0;
          if (cancelado) throw new Error('Exportación cancelada');
          await variosALaVez(
            faltan.map(({ v, h, banderas }) => (op) => hacer(proyecto, v, h, { rapido, banderas, ...op })),
            {
              alEmpezar: (f) => (parar = f),
              onProgreso: (x, hechos) => faltan.length && onProgreso?.(x * pesoTrozos, `Trozo ${Math.min(hechos + 1, faltan.length)} de ${faltan.length} (${ls.length - faltan.length} ya estaban hechos)`),
              alAcabarUno: estado,
            },
          );
          parar = null;
          // Si mientras tanto se ha borrado o movido algún trozo (Almacenamiento), se vuelve a hacer.
          for (let vuelta = 0; vuelta < 2; vuelta++) {
            const perdidos = ls.filter(({ h }) => !hay(h));
            for (const { v, h, banderas } of perdidos) {
              if (cancelado) throw new Error('Exportación cancelada');
              onProgreso?.(pesoTrozos, `Rehaciendo un trozo que faltaba (${v.a.toFixed(0)}-${v.b.toFixed(0)} s)`);
              tarea = hacer(proyecto, v, h, { rapido, banderas });
              await tarea.promesa;
              tarea = null;
            }
          }
          if (cancelado) throw new Error('Exportación cancelada');
          onProgreso?.(pesoTrozos, 'Mezclando el audio');
          const audio = path.join(dir, 'audio.m4a');
          await exportarAudio(proyecto, { salida: audio, dirTmp: dir, rango, onProgreso: (x) => onProgreso?.(pesoTrozos + x * (0.95 - pesoTrozos)), alHijo: (h) => (hijo = h) });
          if (cancelado) throw new Error('Exportación cancelada');
          onProgreso?.(0.95, 'Uniendo los trozos');
          const rutas = ls.map(({ h }) => rutaDe(h));
          const ahora = new Date();
          for (const r of rutas) fs.utimesSync(r, ahora, ahora);
          await unirTrozos(rutas, audio, { salida, total, dirTmp: dir, alHijo: (h) => (hijo = h) });
          onProgreso?.(1);
          return { reutilizados: ls.length - faltan.length, total: ls.length };
        } finally {
          fs.rmSync(dir, { recursive: true, force: true });
          parado = false;
          programar();
        }
      })();
      return {
        promesa,
        cancelar: () => {
          cancelado = true;
          parar?.();
          tarea?.cancelar();
          hijo?.kill('SIGTERM');
        },
      };
    },
    /**
     * Copia limpia (solo vídeos y voces) por trozos: los del final en los que no se ve ningún texto ya
     * lo son y valen tal cual; solo se hacen los demás, con el mismo codificador para poder pegarlos.
     * Devuelve { promesa, cancelar }.
     */
    exportarLimpia(proyecto, { salida, rapido, rango = null, onProgreso }) {
      let cancelado = false;
      let parar = null;
      let hijo = null;
      const seguir = () => {
        if (cancelado) throw new Error('Exportación cancelada');
      };
      const promesa = (async () => {
        parado = true;
        clearTimeout(temporizador);
        await pararActual();
        const total = rango ? rango.b - rango.a : Math.max(duracionProyecto(proyecto), 1 / proyecto.fps);
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aify-limpia-'));
        try {
          const partes = lista(proyecto, rapido, rango).map(({ v, h }) => ({ v, ruta: soloVideos(proyecto, v) && hay(h) ? rutaDe(h) : null }));
          const faltan = partes.filter((x) => !x.ruta);
          // Los trozos nuevos y el pegado están a la vez en el disco (unos 2,2 MB por segundo de vídeo).
          const hacen = (total + faltan.reduce((x, { v }) => x + v.b - v.a, 0)) * 2.2e6;
          if (Math.min(libres(dir), libres(path.dirname(salida))) < hacen + 0.5 * 1024 ** 3) throw new Error('No hay sitio para hacer la copia limpia por trozos');
          await variosALaVez(
            faltan.map((x) => ({ enVideo, onProgreso: avance }) => {
              const destino = path.join(dir, `limpio-${x.v.fa}.mp4`);
              let tarea = null;
              let parada = false;
              const sub = path.join(dir, `t${x.v.fa}`);
              return {
                cancelar: () => ((parada = true), tarea?.cancelar()),
                promesa: enVideo(async () => {
                  if (parada) throw new Error('Exportación cancelada');
                  fs.mkdirSync(sub);
                  tarea = exportarTrozo(proyectoVentana(proyecto, x.v), { ventana: x.v, salida: destino, rapido, limpia: true, dirTmp: sub, onProgreso: avance });
                  await tarea.promesa;
                  fs.rmSync(sub, { recursive: true, force: true });
                  x.ruta = destino;
                }),
              };
            }),
            { alEmpezar: (f) => (parar = f), onProgreso: (x) => faltan.length && onProgreso?.(x * 0.9) },
          );
          parar = null;
          seguir();
          const audio = path.join(dir, 'audio.m4a');
          await exportarAudio(proyecto, { salida: audio, dirTmp: dir, limpia: true, rango, alHijo: (h) => (hijo = h) });
          seguir();
          onProgreso?.(0.95);
          await unirTrozos(partes.map((x) => x.ruta), audio, { salida, total, dirTmp: dir, alHijo: (h) => (hijo = h) });
          onProgreso?.(1);
          return { reutilizados: partes.length - faltan.length, total: partes.length };
        } finally {
          fs.rmSync(dir, { recursive: true, force: true });
          parado = false;
          programar();
        }
      })();
      return {
        promesa,
        cancelar: () => {
          cancelado = true;
          parar?.();
          hijo?.kill('SIGTERM');
        },
      };
    },
    apagar() {
      activo = false;
      clearTimeout(temporizador);
      actual?.cancelar();
    },
  };
}
