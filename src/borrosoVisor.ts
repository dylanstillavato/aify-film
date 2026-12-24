// Desenfoque de movimiento en el visor (shared/borroso.mjs): un lienzo dentro del marco del reproductor con la
// media de las posiciones del clip en ese fotograma. El vídeo o la foto se quedan debajo, sin verse, y se
// siguen colocando como siempre: el lienzo se lleva su color, su nivel y su opacidad.
import { borrosoDe, instantes, obturadorDe, QUIETO_PX } from '../shared/borroso.mjs';
import { encuadreEn } from '../shared/modelo.mjs';
import { conColocacion } from './componentes/CapaPersona';
import { movido } from './movimientoVisor';
import { reloj } from './estado';
import type { Clip, Medio, Proyecto } from './tipos';

export class LienzoBorroso {
  private cv: HTMLCanvasElement | null = null;
  private tapado: HTMLElement | null = null;
  private ultimo = '';
  private proyecto: Proyecto | null = null;
  constructor(private marco: HTMLElement) {}

  /**
   * Pinta el clip en el segundo `local`. En un clip que se mueve en algún momento, también donde está quieto: el
   * navegador enseña un <video> algo más claro que el mismo fotograma en un lienzo, y al alternar parpadearía.
   */
  poner(p: Proyecto, c: Clip, m: Medio | undefined, el: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement, local: number, W: number, H: number) {
    const b = m && c.obturador ? borrosoDe(p, c, m, W, H) : null;
    const cuadro = Math.floor(local * p.fps + 1e-4);
    const [vw, vh] = el instanceof HTMLVideoElement ? [el.videoWidth, el.videoHeight] : el instanceof HTMLImageElement ? [el.naturalWidth, el.naturalHeight] : [el.width, el.height];
    if (!b || !vw || el.style.opacity === '0') return this.quitar();
    const quieto = !((b.px[Math.max(0, Math.min(b.px.length - 1, cuadro))] ?? 0) >= QUIETO_PX);
    if (!this.cv) {
      this.cv = document.createElement('canvas');
      this.cv.dataset.borroso = '';
      this.cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
      // Con 16 bits por color, sumar muchas copias tenues no pierde tono.
      this.cv.getContext('2d', { colorType: 'float16' } as any);
      this.marco.appendChild(this.cv);
    }
    const cv = this.cv;
    const g = cv.getContext('2d')!;
    const enMarcha = reloj.get().reproduciendo;
    const dpr = enMarcha ? 1 : Math.min(2, window.devicePixelRatio || 1);
    const [w, h] = [Math.max(2, Math.round(this.marco.clientWidth * dpr)), Math.max(2, Math.round(this.marco.clientHeight * dpr))];
    if (this.tapado !== el) {
      if (this.tapado) this.tapado.style.visibility = '';
      this.tapado = el;
      el.style.visibility = 'hidden';
    }
    cv.style.display = '';
    for (const k of ['opacity', 'zIndex', 'filter'] as const) if (cv.style[k] !== el.style[k]) cv.style[k] = el.style[k];
    // (mientras busca su fotograma todavía enseña el de antes: al llegar se vuelve a pintar)
    const fuente = el instanceof HTMLVideoElement ? el : (el as any).__fuente;
    const clave = `${w}x${h}|${c.id}|${local.toFixed(4)}|${fuente ? `${fuente.currentTime}${fuente.seeking ? '…' : ''}${fuente.readyState}` : ''}|${el instanceof HTMLImageElement ? el.src : ''}`;
    if (clave === this.ultimo && this.proyecto === p) return;
    [this.ultimo, this.proyecto] = [clave, p];
    if (cv.width !== w || cv.height !== h) [cv.width, cv.height] = [w, h];
    // En marcha basta con menos copias.
    const n = quieto ? 1 : enMarcha ? Math.min(8, b.n) : b.n;
    // El fotograma del vídeo se copia una vez: dibujarlo directamente n veces lo sube n veces a la gráfica.
    const cuadro_ = el instanceof HTMLVideoElement ? this.copiar(el, enMarcha ? Math.min(1, (1.5 * Math.max(w, h)) / Math.max(vw, vh)) : 1) : el;
    g.globalCompositeOperation = 'source-over';
    g.clearRect(0, 0, w, h);
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = 1 / n;
    g.imageSmoothingQuality = 'medium';
    const ref = encuadreEn(c, 0) as Clip;
    for (const d of instantes(n, obturadorDe(c))) {
      const l = local + d / p.fps;
      const mov = movido(p, c, m, l, W, H);
      conColocacion(g, w, h, { ...(encuadreEn(c, l) as Clip), ...(mov ? { _mov: { M: mov.M, W } } : {}), ...(c.radio ? { _ref: ref } : {}) } as Clip, m!.ancho, m!.alto, (dw, dh) => g.drawImage(cuadro_, -dw / 2, -dh / 2, dw, dh));
    }
    g.globalAlpha = 1;
  }
  private foto: CanvasRenderingContext2D | null = null;
  private copiar(v: HTMLVideoElement, k: number) {
    const g = (this.foto ??= document.createElement('canvas').getContext('2d', { alpha: false })!);
    const [w, h] = [Math.max(2, Math.round(v.videoWidth * k)), Math.max(2, Math.round(v.videoHeight * k))];
    if (g.canvas.width !== w || g.canvas.height !== h) [g.canvas.width, g.canvas.height] = [w, h];
    g.drawImage(v, 0, 0, w, h);
    return g.canvas;
  }
  quitar() {
    if (this.tapado) {
      this.tapado.style.visibility = '';
      this.tapado = null;
    }
    if (this.cv && this.cv.style.display !== 'none') this.cv.style.display = 'none';
    this.ultimo = '';
  }
}
