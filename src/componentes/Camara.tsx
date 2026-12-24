// Efectos de cámara en la vista previa (zoom de golpe, temblor, latido, glitch): mueve las capas
// de vídeo y las de la persona recortada (`data-camara` = su pista de vídeo) que tiene por debajo, no
// los textos. El
// cálculo es el de shared/efectos.mjs, el mismo que escribe la exportación para ffmpeg.
import { useEffect, useRef } from 'react';
import { camaraEn } from '../../shared/efectos.mjs';
import { camaraDePista } from '../../shared/capas.mjs';
import { EFECTOS_SILUETA, siluetaEn } from '../../shared/documental.mjs';
import { almacen, reloj } from '../estado';
import type { Clip, Proyecto } from '../tipos';

export type Cam = { e: number; x: number; y: number; rgb: number };

/** transform de CSS para una capa del tamaño del lienzo (origen en el centro). */
export const transformCamara = (c: Cam) => (c.e === 1 && !c.x && !c.y ? '' : `translate(${(c.x * 100).toFixed(3)}%, ${(c.y * 100).toFixed(3)}%) scale(${c.e.toFixed(5)})`);

/**
 * Desplazamiento de `d` px (entero) como convolución con los bordes repetidos: igual que
 * rgbashift de ffmpeg (edge=smear), que no deja una franja negra en el borde como feOffset.
 * SVG: RESULT(x) = SRC(x − targetX + J)·k[orden − 1 − J] → con el 1 en m = |d| + d sale SRC(x − d).
 */
export function nucleo(d: number) {
  const k = Math.abs(Math.round(d));
  const m = k + Math.round(d);
  return { order: `${2 * k + 1} 1`, kernelMatrix: Array.from({ length: 2 * k + 1 }, (_, i) => (i === m ? 1 : 0)).join(' '), targetX: String(k) };
}

/** Filtro SVG de RGB separado: rojo `desplazamiento` px a un lado, azul al otro. `id` único por sitio. */
export function FiltroRgb({ id, desplazamiento }: { id: string; desplazamiento?: number }) {
  const d = desplazamiento ?? 0;
  const [r, b] = [nucleo(d), nucleo(-d)];
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden>
      <filter id={id} x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
        <feColorMatrix in="SourceGraphic" type="matrix" values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" result="r" />
        <feConvolveMatrix in="r" {...r} targetY="0" edgeMode="duplicate" preserveAlpha="true" result="ro" data-rgb="r" />
        <feColorMatrix in="SourceGraphic" type="matrix" values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0" result="g" />
        <feColorMatrix in="SourceGraphic" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0" result="b" />
        <feConvolveMatrix in="b" {...b} targetY="0" edgeMode="duplicate" preserveAlpha="true" result="bo" data-rgb="b" />
        <feComposite in="ro" in2="g" operator="arithmetic" k1="0" k2="1" k3="1" k4="0" result="rg" />
        <feComposite in="rg" in2="bo" operator="arithmetic" k1="0" k2="1" k3="1" k4="0" />
      </filter>
    </svg>
  );
}

const QUIETA = { tr: '', filtro: '' };
/** Siluetas (vlog documental) de las pistas que hay por encima de la de vídeo `id`. */
function siluetasEncima(p: Proyecto, id: string) {
  const encima = new Set(p.pistas.slice(0, p.pistas.findIndex((x) => x.id === id)).filter((x) => !x.oculta).map((x) => x.id));
  return p.clips.filter((c) => c.grafico && EFECTOS_SILUETA.includes(c.grafico.tipo) && encima.has(c.pista));
}

/** Aplica la cámara del cabezal a las capas del lienzo en cada fotograma. */
export function CamaraVisor({ lienzo }: { lienzo: React.RefObject<HTMLDivElement | null> }) {
  const svg = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let vivo = true;
    let deProyecto: Proyecto | null = null;
    let dxPuesto = 0;
    const porPista = new Map<string, { camara: Clip[]; siluetas: Clip[] }>();
    const paso = () => {
      if (!vivo) return;
      requestAnimationFrame(paso);
      const el = lienzo.current;
      if (!el) return;
      const p = almacen.get().proyecto;
      const t = reloj.get().t;
      if (p !== deProyecto) {
        deProyecto = p;
        porPista.clear();
        for (const x of p.pistas) if (x.tipo === 'video') porPista.set(x.id, { camara: camaraDePista(p, x.id) as Clip[], siluetas: siluetasEncima(p, x.id) });
      }
      const ancho = el.clientWidth;
      const estados = new Map<string, { tr: string; filtro: string }>();
      let dx = 0;
      for (const [id, { camara, siluetas }] of porPista) {
        const cam: Cam = camara.length ? camaraEn(camara, t) : { e: 1, x: 0, y: 0, rgb: 0 };
        const d = Math.round(cam.rgb * ancho);
        if (d) dx = d;
        // Rebote de exposición después de la silueta en negro: el vídeo (no los textos) ×1,35 … ×1,03.
        const sil = siluetas.length ? siluetaEn(siluetas, t, p.fps) : null;
        const brillo = sil && sil.brillo !== 1 ? ` brightness(${sil.brillo})` : '';
        estados.set(id, { tr: transformCamara(cam), filtro: `${d ? 'url(#camara-rgb)' : ''}${brillo}`.trim() });
      }
      if (dx !== dxPuesto) {
        dxPuesto = dx;
        for (const o of svg.current?.querySelectorAll<SVGElement>('feConvolveMatrix') || []) {
          const k = nucleo(o.dataset.rgb === 'b' ? -dx : dx);
          o.setAttribute('order', k.order);
          o.setAttribute('kernelMatrix', k.kernelMatrix);
          o.setAttribute('targetX', k.targetX);
        }
      }
      for (const capa of el.querySelectorAll<HTMLElement>('[data-camara]')) {
        const { tr, filtro } = estados.get(capa.dataset.camara || '') ?? QUIETA;
        if (capa.style.transform !== tr) capa.style.transform = tr;
        if (capa.style.filter !== filtro) capa.style.filter = filtro;
      }
    };
    requestAnimationFrame(paso);
    return () => {
      vivo = false;
    };
  }, [lienzo]);
  return (
    <div ref={svg} style={{ position: 'absolute', width: 0, height: 0 }}>
      <FiltroRgb id="camara-rgb" />
    </div>
  );
}
