// Arrastrar en el visor: mueve el texto, la imagen o el vídeo que tengas debajo del ratón
// (o el seleccionado). Un solo paso de deshacer por arrastre. Imanta al centro.
import { useRef } from 'react';
import { fin, FORMATOS } from '../../shared/modelo.mjs';
import { ajustar, almacen, cambiarSinPaso, marcarPaso, reloj } from '../estado';
import type { Clip } from '../tipos';

/** Clip visual (vídeo o imagen) que se ve arriba del todo en t. */
function visualArriba(t: number, preferidos: string[]) {
  const p = almacen.get().proyecto;
  const activos = p.clips.filter((c) => t >= c.start && t < fin(c) && ['video', 'imagen'].includes(p.medios[c.medio]?.tipo as string) && !p.pistas.find((x) => x.id === c.pista)?.oculta);
  const sel = activos.find((c) => preferidos.includes(c.id));
  if (sel) return sel;
  for (const pista of p.pistas) {
    const c = activos.find((x) => x.pista === pista.id);
    if (c) return c;
  }
  return null;
}

/** Texto (data-clip) cuyo contenido está bajo el punto. */
function textoEn(x: number, y: number) {
  const els = [...document.querySelectorAll<HTMLElement>('.lienzo [data-clip]')].reverse();
  for (const el of els) {
    const r = document.createRange();
    r.selectNodeContents(el);
    const b = r.getBoundingClientRect();
    const m = 8;
    if (b.width && x >= b.left - m && x <= b.right + m && y >= b.top - m && y <= b.bottom + m) return el.dataset.clip!;
  }
  return null;
}

export function MoverEnVisor() {
  const caja = useRef<HTMLDivElement>(null);
  return (
    <div
      ref={caja}
      className="mover-en-visor"
      onDoubleClick={(ev) => {
        // Doble clic en un texto: lo selecciona y abre su texto para editarlo.
        const id = textoEn(ev.clientX, ev.clientY);
        if (!id) return;
        ajustar({ seleccion: [id] });
        setTimeout(() => {
          const ta = document.querySelector<HTMLTextAreaElement>('textarea.texto-clip');
          ta?.focus();
          ta?.select();
        }, 50);
      }}
      onPointerDown={(ev) => {
        if (ev.button !== 0) return;
        const e = almacen.get();
        const t = reloj.get().t;
        const id = textoEn(ev.clientX, ev.clientY) || visualArriba(t, e.seleccion)?.id;
        if (!id) return;
        if (!e.seleccion.includes(id)) ajustar({ seleccion: [id] });
        const c0 = e.proyecto.clips.find((c) => c.id === id) as Clip;
        const r = caja.current!.getBoundingClientRect();
        const { w, h } = FORMATOS[e.proyecto.formato];
        const x0 = c0.x ?? 0;
        const y0 = c0.y ?? 0;
        let movido = false;
        (ev.target as HTMLElement).setPointerCapture(ev.pointerId);
        const mover = (m: PointerEvent) => {
          const dx = (m.clientX - ev.clientX) / r.width;
          const dy = (m.clientY - ev.clientY) / r.height;
          if (!movido && Math.hypot(dx * r.width, dy * r.height) < 3) return;
          if (!movido) marcarPaso();
          movido = true;
          let x = x0 + dx;
          let y = y0 + dy;
          // Imán al centro (a 12 px), salvo con ⌥.
          if (!m.altKey) {
            if (Math.abs(x) * r.width < 12) x = 0;
            if (Math.abs(y) * r.height < 12) y = 0;
          }
          const sx = Math.round(x * w) / w;
          const sy = Math.round(y * h) / h;
          cambiarSinPaso((p) => ({ ...p, clips: p.clips.map((c) => (c.id === id ? { ...c, x: sx, y: sy } : c)) }));
        };
        const soltar = () => {
          window.removeEventListener('pointermove', mover);
          window.removeEventListener('pointerup', soltar);
        };
        window.addEventListener('pointermove', mover);
        window.addEventListener('pointerup', soltar);
      }}
    />
  );
}
