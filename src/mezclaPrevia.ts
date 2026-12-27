// El mezclador en la vista previa: un canal de Web Audio por pista (volumen y panorámica) y otro de máster,
// con las cuentas de shared/mezcla.mjs (las mismas que usa ffmpeg al exportar). Los reproductores de cada
// pista (src/audioPrevia.ts) entran en su canal, y de ahí al máster y a la salida.
//
// Los medidores cuelgan de esos canales y solo mientras se miran: los de las pistas y los LUFS se enganchan al
// abrir el mezclador (`medir`), y el del máster está siempre para el vúmetro pequeño.
import { cuadrados, lufs, matrizDePista, ponderacionK, ventanaSonora, volumenMaster } from '../shared/mezcla.mjs';
import type { Proyecto } from './tipos';

const VENTANA = 4096; // muestras que mira el vúmetro: 85 ms a 48 kHz, para no perder un pico aunque se salte algún fotograma
const VENTANA_K = 32768; // 0,68 s: la momentánea (0,4 s) entera

/** Pico de cada canal de lo que pasa por un nodo. */
class Medidor {
  private sep: ChannelSplitterNode;
  private an: AnalyserNode[];
  private datos = new Float32Array(VENTANA);
  constructor(
    private c: AudioContext,
    private de: AudioNode,
  ) {
    this.sep = c.createChannelSplitter(2);
    this.an = [0, 1].map((i) => {
      const a = c.createAnalyser();
      a.fftSize = VENTANA;
      this.sep.connect(a, i);
      return a;
    });
    de.connect(this.sep);
  }
  /** Lo más alto de los últimos `s` segundos en cada canal (1 = 0 dBFS). */
  picos(s: number): [number, number] {
    const n = Math.min(VENTANA, Math.max(256, Math.ceil(s * this.c.sampleRate)));
    return this.an.map((a) => {
      a.getFloatTimeDomainData(this.datos);
      let m = 0;
      for (let i = VENTANA - n; i < VENTANA; i++) {
        const v = Math.abs(this.datos[i]);
        if (v > m) m = v;
      }
      return m;
    }) as [number, number];
  }
  quitar() {
    this.de.disconnect(this.sep);
  }
}

class Canal {
  entrada: ChannelSplitterNode;
  salida: ChannelMergerNode;
  private m: GainNode[];
  medidor: Medidor | null = null;
  constructor(
    private c: AudioContext,
    destino: AudioNode,
  ) {
    this.entrada = c.createChannelSplitter(2);
    this.salida = c.createChannelMerger(2);
    // LL, RL, LR, RR: de qué canal sale y a cuál entra cada ganancia de la matriz.
    this.m = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([de, a]) => {
      const g = c.createGain();
      g.gain.value = de === a ? 1 : 0;
      this.entrada.connect(g, de);
      g.connect(this.salida, 0, a);
      return g;
    });
    this.salida.connect(destino);
  }
  /** Con el sonido en marcha el cambio dura 10 ms, para que mover el fader no haga chasquidos. */
  matriz(v: number[]) {
    this.m.forEach((g, i) => {
      if (this.c.state === 'running') g.gain.setTargetAtTime(v[i], this.c.currentTime, 0.01);
      else g.gain.setValueAtTime(v[i], this.c.currentTime);
    });
  }
  medir(si: boolean) {
    if (si && !this.medidor) this.medidor = new Medidor(this.c, this.salida);
    else if (!si && this.medidor) {
      this.medidor.quitar();
      this.medidor = null;
    }
  }
  quitar() {
    this.medir(false);
    this.salida.disconnect();
  }
}

/** Sonoridad del máster: la ponderación K con filtros nativos, y las cuentas de la norma cada 100 ms. */
class Sonoridad {
  private nodos: AudioNode[] = [];
  private an: AnalyserNode[];
  private datos = new Float32Array(VENTANA_K);
  private corta: ReturnType<typeof ventanaSonora>;
  private hasta = 0;
  momentanea = -Infinity;
  corta3 = -Infinity;
  constructor(
    private c: AudioContext,
    private de: AudioNode,
  ) {
    const sep = c.createChannelSplitter(2);
    this.nodos.push(sep);
    this.an = [0, 1].map((i) => {
      let ult: AudioNode = sep;
      for (const { b, a } of ponderacionK(c.sampleRate)) {
        const f = c.createIIRFilter(b, a);
        ult === sep ? sep.connect(f, i) : ult.connect(f);
        ult = f;
      }
      const an = c.createAnalyser();
      an.fftSize = VENTANA_K;
      ult.connect(an);
      return an;
    });
    de.connect(sep);
    this.corta = ventanaSonora(3, c.sampleRate);
    this.hasta = c.currentTime;
  }
  /** Al empezar a reproducir: lo de antes no cuenta. */
  empezar() {
    this.corta.vaciar();
    this.hasta = this.c.currentTime;
    this.momentanea = this.corta3 = -Infinity;
  }
  /** Mide si ya han pasado 100 ms. true si hay medida nueva. */
  paso(): boolean {
    const fs = this.c.sampleRate;
    const ahora = this.c.currentTime;
    const nuevas = Math.min(VENTANA_K, Math.round((ahora - this.hasta) * fs));
    if (nuevas < 0.1 * fs) return false;
    this.hasta = ahora;
    const n04 = Math.round(0.4 * fs);
    let [m, s] = [0, 0];
    for (const a of this.an) {
      a.getFloatTimeDomainData(this.datos);
      m += cuadrados(this.datos, n04);
      s += cuadrados(this.datos, nuevas);
    }
    this.momentanea = lufs(m / n04);
    this.corta.anadir(s, nuevas);
    this.corta3 = this.corta.valor();
    return true;
  }
  quitar() {
    this.de.disconnect(this.nodos[0]);
  }
}

let ctx: AudioContext | null = null;
let master: Canal | null = null;
let sonoridad: Sonoridad | null = null;
let midiendo = false;
const canales = new Map<string, Canal>();
let puesto: { pistas: Proyecto['pistas'] | null; master: number | undefined } = { pistas: null, master: undefined };

/** Donde entran los reproductores de esa pista. */
export function entradaPista(c: AudioContext, pistaId: string): AudioNode {
  if (!ctx) {
    ctx = c;
    master = new Canal(c, c.destination);
    master.medir(true);
  }
  let k = canales.get(pistaId);
  if (!k) {
    k = new Canal(c, master!.entrada);
    canales.set(pistaId, k);
    puesto.pistas = null; // que se le ponga su volumen en el próximo fotograma
    if (midiendo) medir(true);
  }
  return k.entrada;
}

/** Pone el mezclador como está en el proyecto. Se llama en cada fotograma: sin cambios no hace nada. */
export function aplicarMezcla(p: Proyecto) {
  if (!ctx || (puesto.pistas === p.pistas && puesto.master === p.master)) return;
  puesto = { pistas: p.pistas, master: p.master };
  const g = volumenMaster(p);
  master!.matriz([g, 0, 0, g]);
  const pistas = new Map(p.pistas.map((t) => [t.id, t]));
  for (const [id, k] of canales) {
    const t = pistas.get(id);
    if (t) k.matriz(matrizDePista(t));
    else {
      k.quitar();
      canales.delete(id);
    }
  }
}

/** Con el mezclador abierto se miden también las pistas y los LUFS. */
export function medir(si: boolean) {
  midiendo = si;
  if (!ctx) return;
  for (const k of canales.values()) k.medir(si);
  if (si && !sonoridad) sonoridad = new Sonoridad(ctx, master!.salida);
  else if (!si && sonoridad) {
    sonoridad.quitar();
    sonoridad = null;
  }
}
/** Pico de los últimos `s` segundos en cada canal de la pista (null = el máster). */
export const picosDe = (pistaId: string | null, s: number): [number, number] => (pistaId === null ? master : canales.get(pistaId))?.medidor?.picos(s) ?? [0, 0];
export const sonoridadMaster = () => sonoridad;

// Para las pruebas sin ventana: lo que mide de verdad la vista previa.
if (typeof window !== 'undefined') (window as any).__mezcla = { picosDe, sonoridadMaster, contexto: () => ctx, salida: (id: string | null) => (id === null ? master : canales.get(id))?.salida };
