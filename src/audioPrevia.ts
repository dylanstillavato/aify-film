// Audio de la vista previa con Web Audio: cada reproductor de una pista de audio pasa por un
// pequeño grafo con su volumen (también por encima de 1, como la exportación: el volumen del
// elemento no pasa de 1) y los filtros del clip (shared/documental.mjs): paso alto, paso bajo con
// barrido (biquads con Q 0,5, 1 y 1, los mismos que la exportación), medio/lados y canales.
import { Q_PASO_BAJO, SIN_FILTRO, valorCurva } from '../shared/documental.mjs';
import { vigilarSalida } from '../shared/salidaAudio.mjs';
import { entradaPista } from './mezclaPrevia';
import type { Clip } from './tipos';

let ctx: AudioContext | null = null;
let salida: ReturnType<typeof vigilarSalida> | null = null;
function contexto() {
  if (!ctx) {
    ctx = new AudioContext({ latencyHint: 'interactive' });
    salida = vigilarSalida(ctx, typeof navigator === 'undefined' ? undefined : navigator.mediaDevices, (m, e) => (e ? console.warn(`[audio] ${m}:`, e) : console.info(`[audio] ${m}`)));
  }
  return ctx;
}
/**
 * El contexto se queda en pausa hasta que algo suena (política de reproducción automática) y
 * puede quedarse «interrupted» si el sistema le quita la salida: se reanuda en cualquier estado
 * que no sea «running».
 */
let ultimoDespertar = 0;
export function despertarAudio() {
  if (ctx && ctx.state !== 'running' && ctx.state !== 'closed') ctx.resume().catch(() => {});
  // Se llama en cada fotograma mientras suena: un hueco largo quiere decir que acabas de darle a reproducir.
  const ahora = performance.now();
  if (ahora - ultimoDespertar > 500) salida?.comprobar();
  ultimoDespertar = ahora;
}
/** Vuelve a abrir la salida de sonido (shared/salidaAudio.mjs). */
export function reabrirSalida(motivo: string) {
  return salida?.reabrir(motivo) ?? Promise.resolve();
}

const db = (q: number) => 20 * Math.log10(q);

class Grafo {
  alto: BiquadFilterNode;
  bajos: BiquadFilterNode[];
  m: GainNode[]; // LL, RL, LR, RR
  salida: GainNode;
  constructor(el: HTMLMediaElement, pistaId: string) {
    const c = contexto();
    const fuente = c.createMediaElementSource(el);
    this.alto = c.createBiquadFilter();
    this.alto.type = 'highpass';
    this.alto.frequency.value = 0;
    this.alto.Q.value = db(Math.SQRT1_2);
    // Un sonido de un solo canal va a los dos: el separador de más abajo lo dejaba solo en el izquierdo.
    this.alto.channelCount = 2;
    this.alto.channelCountMode = 'explicit';
    this.alto.channelInterpretation = 'speakers';
    this.bajos = Q_PASO_BAJO.map((q) => {
      const b = c.createBiquadFilter();
      b.type = 'lowpass';
      b.frequency.value = c.sampleRate / 2;
      b.Q.value = db(q);
      return b;
    });
    fuente.connect(this.alto);
    let ult: AudioNode = this.alto;
    for (const b of this.bajos) {
      ult.connect(b);
      ult = b;
    }
    // Matriz 2×2 (medio/lados y canales): L' = a·L + b·R, R' = c·L + d·R.
    const sep = c.createChannelSplitter(2);
    const jun = c.createChannelMerger(2);
    ult.connect(sep);
    this.m = [0, 1, 2, 3].map(() => c.createGain());
    sep.connect(this.m[0], 0);
    sep.connect(this.m[1], 1);
    sep.connect(this.m[2], 0);
    sep.connect(this.m[3], 1);
    this.m[0].connect(jun, 0, 0);
    this.m[1].connect(jun, 0, 0);
    this.m[2].connect(jun, 0, 1);
    this.m[3].connect(jun, 0, 1);
    this.salida = c.createGain();
    jun.connect(this.salida);
    this.salida.connect(entradaPista(c, pistaId)); // al canal de su pista en el mezclador
    this.matriz(1, 1, [1, 1]);
  }
  private matriz(M: number, S: number, [cl, cr]: [number, number]) {
    const v = [((M + S) / 2) * cl, ((M - S) / 2) * cl, ((M - S) / 2) * cr, ((M + S) / 2) * cr];
    this.m.forEach((g, i) => {
      if (Math.abs(g.gain.value - v[i]) > 1e-6) g.gain.value = v[i];
    });
  }
  /**
   * Volumen y filtros del clip en el segundo del bruto `s` (null = sin clip: callado). `mono`: el archivo tiene
   * un solo canal, que en cada lado va 3 dB más bajo, como lo reparte ffmpeg al exportar.
   */
  aplicar(c: Clip | null, s: number, volumen: number, mono = false) {
    const a = c?.audio;
    const ny = contexto().sampleRate / 2;
    const alto = a?.pasoAlto || 0;
    if (this.alto.frequency.value !== alto) this.alto.frequency.value = alto;
    const fc = a?.pasoBajo?.length ? valorCurva(a.pasoBajo, s, SIN_FILTRO, true) : SIN_FILTRO;
    const f = fc >= SIN_FILTRO ? ny : Math.min(ny, fc);
    for (const b of this.bajos) if (Math.abs(b.frequency.value - f) > 0.5) b.frequency.value = f;
    const M = a?.medio?.length ? valorCurva(a.medio, s, 1) : 1;
    const S = a?.lados?.length ? valorCurva(a.lados, s, 1) : 1;
    this.matriz(M, S, a?.canales || [1, 1]);
    const g = Math.max(0, volumen) * (mono ? Math.SQRT1_2 : 1);
    if (Math.abs(this.salida.gain.value - g) > 1e-4) this.salida.gain.value = g;
  }
}

const grafos = new WeakMap<HTMLMediaElement, Grafo | null>();

/** Grafo del reproductor de esa pista (se crea la primera vez). null si Web Audio no está. */
export function audioDe(el: HTMLMediaElement, pistaId: string): Grafo | null {
  if (grafos.has(el)) return grafos.get(el)!;
  let g: Grafo | null = null;
  try {
    g = new Grafo(el, pistaId);
    el.volume = 1;
  } catch {
    g = null;
  }
  grafos.set(el, g);
  return g;
}
