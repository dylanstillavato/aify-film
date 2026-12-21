import { FORMATOS } from '../shared/modelo.mjs';
// Motor de la vista previa.
//
// Cada pista tiene dos reproductores: el del clip activo y el del siguiente, ya cargado
// y parado en su primer fotograma, para que el corte sea limpio incluso en los jump cuts
// del mismo archivo. Mientras suena, manda el SONIDO de la voz: el reloj lee su tiempo y
// el resto (vídeos, música) le sigue; así el audio nunca se recoloca ni se corta aunque el
// Mac vaya cargado. Sin voz bajo el cabezal manda el reloj. Si el activo aún no puede
// reproducir al arrancar, el reloj espera.

import { colorNeutro, encuadreEn, esConstante, factorConstante, fin, fuenteEn, valorEn, velocidadEn } from '../shared/modelo.mjs';
import { cssMedio } from '../shared/transformar.mjs';
import type { Clip, EstadoMedio, Medio, Proyecto } from './tipos';

interface Ranura {
  el: HTMLMediaElement;
  clipId: string | null;
  src: string;
  objetivo: number | null;
}

class MotorPista {
  ranuras: Ranura[];
  /** Tiempo del montaje según el sonido de esta pista (si es la maestra y está sonando). */
  tiempoMaestro: number | null = null;
  img: HTMLImageElement | null = null;
  constructor(
    public pistaId: string,
    public esVideo: boolean,
    capa: HTMLElement | null,
  ) {
    const crear = () => {
      const el = esVideo ? document.createElement('video') : document.createElement('audio');
      el.preload = 'auto';
      el.crossOrigin = 'anonymous';
      if (esVideo) {
        const v = el as HTMLVideoElement;
        v.muted = true;
        v.playsInline = true;
        v.className = 'capa-medio';
        v.style.opacity = '0';
        capa?.appendChild(v);
      }
      const r: Ranura = { el, clipId: null, src: '', objetivo: null };
      el.addEventListener('seeked', () => {
        if (r.objetivo !== null && Math.abs(el.currentTime - r.objetivo) > 0.02) el.currentTime = r.objetivo;
        r.objetivo = null;
      });
      return r;
    };
    this.ranuras = [crear(), crear()];
    if (esVideo && capa) {
      this.img = document.createElement('img');
      this.img.className = 'capa-medio';
      this.img.style.opacity = '0';
      capa.appendChild(this.img);
    }
  }

  private buscar(r: Ranura, t: number) {
    if (r.el.seeking) r.objetivo = t;
    else r.el.currentTime = t;
  }

  private cargar(r: Ranura, c: Clip, url: string, t: number) {
    if (r.src !== url) {
      r.el.src = url;
      r.src = url;
    }
    r.clipId = c.id;
    this.buscar(r, t);
  }

  /** Devuelve false si el activo no está listo para reproducir (el reloj espera). */
  actualizar(p: Proyecto, med: Record<string, EstadoMedio>, t: number, reproduciendo: boolean, oculta: boolean, muda: boolean, ganancia = 1, maestra = false): boolean {
    this.tiempoMaestro = null;
    const { w: W, h: H } = FORMATOS[p.formato];
    const clips = p.clips.filter((c) => c.pista === this.pistaId).sort((a, b) => a.start - b.start);
    const activo = clips.find((c) => t >= c.start - 1e-4 && t < fin(c) - 1e-4) || null;
    const siguiente = clips.find((c) => c.start > t + 1e-4 && c.start - t < 4 && c !== activo) || null;
    // Con color: el proxy con el look aplicado, en cuanto está listo.
    const url = (c: Clip | null) =>
      c ? (!this.esVideo && p.medios[c.medio]?.vozLimpia && med[c.medio]?.urlVoz) || (c.look && med[c.medio]?.lookUrl?.[c.look]) || med[c.medio]?.urlProxy : undefined;
    const tipoActivo = activo ? p.medios[activo.medio]?.tipo : null;
    let listo = true;

    // Imagen fija
    if (this.img) {
      if (activo && tipoActivo === 'imagen' && url(activo) && !oculta) {
        if (this.img.src !== url(activo)) this.img.src = url(activo)!;
        this.img.style.opacity = '1';
        colocarMedio(this.img, encuadreEn(activo, t - activo.start), p.medios[activo.medio], W, H);
      } else this.img.style.opacity = '0';
    }

    const usaMedio = (c: Clip | null) => !!c && p.medios[c.medio]?.tipo !== 'imagen' && !!url(c);
    let rActivo: Ranura | null = null;
    if (usaMedio(activo)) {
      // Con rampa de velocidad, el bruto avanza a otro ritmo (misma duración en el montaje); solo
      // el vídeo, su sonido sigue a velocidad normal. Con velocidad constante, vídeo y audio a la vez.
      const esperado = fuenteEn(activo!, t - activo!.start);
      const ritmo = esConstante(activo) ? factorConstante(activo) : this.esVideo && activo!.velocidad ? velocidadEn(activo!, t - activo!.start) : 1;
      rActivo = this.ranuras.find((r) => r.clipId === activo!.id) || this.ranuras.find((r) => r.clipId !== siguiente?.id) || this.ranuras[0];
      if (rActivo.clipId !== activo!.id) this.cargar(rActivo, activo!, url(activo)!, esperado);
      const el = rActivo.el;
      if (el.readyState < 2 || el.seeking) listo = false;
      if (Math.abs(el.playbackRate - ritmo) > 0.01) {
        el.preservesPitch = true; // la voz acelerada o lenta, sin cambiar de tono
        el.playbackRate = Math.min(16, Math.max(0.0625, ritmo));
      }
      if (reproduciendo) {
        const desvio = Math.abs(el.currentTime - esperado);
        if (el.paused) {
          if (desvio > 0.05) this.buscar(rActivo, esperado);
          el.play().catch(() => {});
        } else if (maestra) {
          // La maestra no se recoloca (eso es lo que cortaba el sonido); solo si has saltado a otro sitio.
          if (desvio > 0.6) this.buscar(rActivo, esperado);
          else if (!el.seeking && el.readyState >= 2) this.tiempoMaestro = activo!.start + (el.currentTime - activo!.in) / factorConstante(activo);
        } else if (desvio > (this.esVideo ? 0.2 : 0.3)) this.buscar(rActivo, esperado);
      } else {
        if (!el.paused) el.pause();
        if (Math.abs(el.currentTime - esperado) > 1 / (2 * p.fps)) this.buscar(rActivo, esperado);
      }
      if (this.esVideo) {
        const v = el as HTMLVideoElement;
        v.style.opacity = oculta ? '0' : '1';
        colocarMedio(v, encuadreEn(activo!, t - activo!.start), p.medios[activo!.medio], W, H);
      } else {
        el.muted = muda;
        // Fundidos de entrada y salida del clip.
        const local = t - activo!.start;
        const fe = activo!.fundidoEntra ? Math.min(1, Math.max(0, local / activo!.fundidoEntra)) : 1;
        const fs = activo!.fundidoSale ? Math.min(1, Math.max(0, (activo!.dur - local) / activo!.fundidoSale)) : 1;
        // Volumen con keyframes: el de este instante.
        const vol = activo!.claves?.volumen?.length ? valorEn(activo!, 'volumen', esperado) : (activo!.volumen ?? 1);
        el.volume = Math.max(0, Math.min(1, vol * ganancia * fe * fs));
      }
    }
    for (const r of this.ranuras) {
      if (r === rActivo) continue;
      if (!r.el.paused) r.el.pause();
      if (this.esVideo) (r.el as HTMLVideoElement).style.opacity = '0';
      if (usaMedio(siguiente) && r.clipId !== siguiente!.id && !this.ranuras.some((o) => o.clipId === siguiente!.id)) {
        this.cargar(r, siguiente!, url(siguiente)!, siguiente!.in);
      }
    }
    return listo;
  }

  destruir() {
    for (const r of this.ranuras) {
      r.el.pause();
      r.el.removeAttribute('src');
      r.el.load();
      r.el.remove();
    }
    this.img?.remove();
  }
}

/** Ancho en px de cada capa del visor (sin leer el diseño en cada fotograma). */
const anchos = new WeakMap<HTMLElement, number>();
const observador = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver((es) => es.forEach((e) => anchos.set(e.target as HTMLElement, (e.target as HTMLElement).clientWidth)));
function anchoDe(capa: HTMLElement) {
  let w = anchos.get(capa);
  if (w === undefined) {
    w = capa.clientWidth;
    anchos.set(capa, w);
    observador?.observe(capa);
  }
  return w;
}

/**
 * Coloca el medio en el lienzo: llena el lienzo (como la exportación), con su zoom, posición,
 * giro, volteos y la transformación libre (giro libre, estirado, perspectiva, recorte). El
 * elemento mide lo que el bruto entero a tamaño de cubrir el lienzo y una sola matrix3d lo
 * lleva a su sitio: la misma matriz que usa la exportación (shared/transformar.mjs).
 */
export function colocarMedio(el: HTMLElement, c: Clip, m: Medio | undefined, W: number, H: number) {
  const capa = el.parentElement;
  if (!capa || !m?.ancho || !m?.alto) return;
  const k = anchoDe(capa) / W;
  if (!k) return;
  const css = cssMedio(m, c, W, H, k);
  el.style.inset = 'auto';
  el.style.left = '0px';
  el.style.top = '0px';
  el.style.width = `${css.ancho}px`;
  el.style.height = `${css.alto}px`;
  el.style.transformOrigin = '0 0';
  // Color manual: filtro SVG del clip (lo pinta <DefsColor/> en el visor).
  const filtro = colorNeutro(c.color) ? '' : `url(#color-${c.id})`;
  if (el.style.filter !== filtro) el.style.filter = filtro;
  if (el.style.transform !== css.transform) el.style.transform = css.transform;
  if (el.style.clipPath !== css.clip) el.style.clipPath = css.clip;
}

export class Motor {
  private pistas = new Map<string, MotorPista>();
  /** Tiempo que marca el sonido maestro en este fotograma (null = manda el reloj). */
  tiempoMaestro: number | null = null;
  constructor(private capas: (pistaId: string) => HTMLElement | null) {}

  actualizar(p: Proyecto, med: Record<string, EstadoMedio>, t: number, reproduciendo: boolean): boolean {
    const vivas = new Set(p.pistas.map((x) => x.id));
    for (const [id, mp] of this.pistas) {
      if (!vivas.has(id) || !p.pistas.find((x) => x.id === id && x.tipo !== 'texto')) {
        mp.destruir();
        this.pistas.delete(id);
      }
    }
    let listo = true;
    // Pista maestra: la primera de voz con un clip sonando bajo el cabezal (si no, la primera de audio).
    const activaEn = (id: string) => p.clips.some((c) => c.pista === id && c.medio && t >= c.start && t < fin(c));
    const audios = p.pistas.filter((x) => x.tipo === 'audio');
    const maestra = (audios.find((x) => x.papel === 'voz' && activaEn(x.id)) || audios.find((x) => activaEn(x.id)))?.id ?? null;
    this.tiempoMaestro = null;
    // Música por debajo de la voz (como el ducking de la exportación).
    const vozActiva =
      p.ducking !== false &&
      p.pistas.some((x) => x.papel === 'voz' && !x.muda && p.clips.some((c) => c.pista === x.id && t >= c.start && t < fin(c)));
    for (const pista of p.pistas) {
      if (pista.tipo === 'texto') continue;
      let mp = this.pistas.get(pista.id);
      if (!mp) {
        mp = new MotorPista(pista.id, pista.tipo === 'video', pista.tipo === 'video' ? this.capas(pista.id) : null);
        this.pistas.set(pista.id, mp);
      }
      const ganancia = pista.papel === 'musica' && vozActiva ? 0.32 : 1;
      // El vídeo que tarda en cargar no frena al sonido: solo cuenta para arrancar si no hay maestra.
      const ok = mp.actualizar(p, med, t, reproduciendo, !!pista.oculta, !!pista.muda, ganancia, pista.id === maestra);
      if (!ok && (!maestra || pista.id === maestra)) listo = false;
      if (pista.id === maestra) this.tiempoMaestro = mp.tiempoMaestro;
    }
    return listo;
  }

  destruir() {
    for (const mp of this.pistas.values()) mp.destruir();
    this.pistas.clear();
  }
}
