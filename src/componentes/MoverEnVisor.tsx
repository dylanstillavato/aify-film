// Arrastrar en el visor: mueve el texto, la imagen o el vídeo que tengas debajo del ratón
// (o el seleccionado). Un solo paso de deshacer por arrastre. Imanta al centro.
import { alCentro, quitarGuias } from '../guias';
import { centroVisible, ocupaPunto } from './CajaTransformar';
import { useEffect, useRef } from 'react';
import { encuadreEn, fin, FORMATOS, fuenteEn, medioFotograma, ponerClave } from '../../shared/modelo.mjs';
import { encuadreTexto, escalaDeCapa, matrizEscena } from '../../shared/animar-texto.mjs';
import { ajustar, almacen, palabrasSel, cambiarSinPaso, marcarPaso, reloj } from '../estado';
import type { Clip } from '../tipos';

/** Cuánto agranda la escena que sigue un texto (1 = nada): un arrastre de N px en pantalla son N / k suyos. */
const escalaEscena = (c: Clip, t: number) => {
  const p = almacen.get().proyecto;
  const { w, h } = FORMATOS[p.formato];
  return (matrizEscena(p, c, t, w, h)?.[0] as number) || 1;
};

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

/**
 * ¿Tapa a este texto, en ese punto de la pantalla, algún vídeo o imagen de una pista de más arriba?
 * (El texto seleccionado se puede arrastrar igual, aunque esté tapado).
 */
function tapado(id: string, x: number, y: number) {
  const { proyecto: p, seleccion } = almacen.get();
  const c0 = p.clips.find((c) => c.id === id);
  const base = document.querySelector('.lienzo')?.getBoundingClientRect();
  if (!c0 || !base?.width || seleccion.includes(id)) return false;
  const t = reloj.get().t;
  const { w, h } = FORMATOS[p.formato];
  const punto: [number, number] = [((x - base.left) / base.width) * w, ((y - base.top) / base.height) * h];
  const encima = new Set(p.pistas.slice(0, p.pistas.findIndex((q) => q.id === c0.pista)).filter((q) => q.tipo === 'video' && !q.oculta).map((q) => q.id));
  return p.clips.some((c) => encima.has(c.pista) && t >= c.start && t < fin(c) && ocupaPunto(p, c, t, punto));
}

/** Palabra de un bloque bajo el punto: { clip, i }. */
function palabraEn(x: number, y: number) {
  for (const el of [...document.querySelectorAll<HTMLElement>('.lienzo [data-clip] [data-palabra]')].reverse()) {
    const b = el.getBoundingClientRect();
    if (b.width && x >= b.left - 4 && x <= b.right + 4 && y >= b.top - 4 && y <= b.bottom + 4) {
      const clip = el.closest<HTMLElement>('[data-clip]')!.dataset.clip!;
      if (!tapado(clip, x, y)) return { clip, i: Number(el.dataset.palabra) };
    }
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
    if (b.width && x >= b.left - m && x <= b.right + m && y >= b.top - m && y <= b.bottom + m && !tapado(el.dataset.clip!, x, y)) return el.dataset.clip!;
  }
  return null;
}

/** Recuadros sobre las palabras seleccionadas (solo en el visor, no salen en el vídeo). */
function ResaltePalabras({ caja }: { caja: React.RefObject<HTMLDivElement | null> }) {
  const capa = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let vivo = true;
    const paso = () => {
      if (!vivo) return;
      requestAnimationFrame(paso);
      const el = capa.current;
      const base = caja.current?.getBoundingClientRect();
      if (!el || !base) return;
      const { clip, idx } = palabrasSel.get();
      const cajas = idx
        .map((i) => document.querySelector<HTMLElement>(`.lienzo [data-clip="${clip}"] [data-palabra="${i}"]`))
        .filter(Boolean)
        .map((s) => s!.getBoundingClientRect());
      // El lienzo puede ir escalado (vista previa a media o baja calidad): de píxeles de pantalla a los suyos.
      const k = caja.current!.offsetWidth ? caja.current!.offsetWidth / base.width : 1;
      const html = cajas.map((b) => `<div style="left:${(b.left - base.left) * k - 3}px;top:${(b.top - base.top) * k - 2}px;width:${b.width * k + 6}px;height:${b.height * k + 4}px"></div>`).join('');
      if (el.innerHTML !== html) el.innerHTML = html;
    };
    requestAnimationFrame(paso);
    return () => {
      vivo = false;
    };
  }, [caja]);
  return <div ref={capa} className="resalte-palabras" />;
}

export function MoverEnVisor() {
  const caja = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && palabrasSel.set({ clip: '', idx: [] });
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, []);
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
          const ta = document.querySelector<HTMLInputElement | HTMLTextAreaElement>('textarea.texto-clip, .editor-bloque .texto-linea');
          ta?.focus();
          ta?.select();
        }, 50);
      }}
      onPointerDown={(ev) => {
        if (ev.button !== 0) return;
        const e = almacen.get();
        const t = reloj.get().t;
        // Palabras: con el bloque ya seleccionado, un clic en una palabra la selecciona (⇧ o ⌘
        // suma más) y arrastrar una palabra seleccionada mueve todas las seleccionadas.
        const pal = palabraEn(ev.clientX, ev.clientY);
        const sel = palabrasSel.get();
        if (pal && e.seleccion.includes(pal.clip)) {
          const enSel = sel.clip === pal.clip && sel.idx.includes(pal.i);
          if (ev.shiftKey || ev.metaKey) {
            const base = sel.clip === pal.clip ? sel.idx : [];
            palabrasSel.set({ clip: pal.clip, idx: enSel ? base.filter((x) => x !== pal.i) : [...base, pal.i] });
            return;
          }
          if (enSel) {
            const c0 = e.proyecto.clips.find((c) => c.id === pal.clip) as Clip;
            const r = caja.current!.getBoundingClientRect();
            const orig = Object.fromEntries(sel.idx.map((i) => [i, c0.desplazaPalabras?.[i] ?? { x: 0, y: 0 }]));
            let movido = false;
            // Las palabras van dentro de la capa del clip: su escala (y la de la escena) también cuenta.
            const k = escalaEscena(c0, t) * (escalaDeCapa(e.proyecto, c0, encuadreTexto(c0, t - c0.start)) || 1);
            try {
              (ev.target as HTMLElement).setPointerCapture(ev.pointerId);
            } catch {}
            const mover = (m: PointerEvent) => {
              const dx = (m.clientX - ev.clientX) / r.width / k;
              const dy = (m.clientY - ev.clientY) / r.height / k;
              if (!movido && Math.hypot(dx * r.width, dy * r.height) < 3) return;
              if (!movido) marcarPaso();
              movido = true;
              const nuevos = Object.fromEntries(Object.entries(orig).map(([i, o]) => [i, { x: o.x + dx, y: o.y + dy }]));
              cambiarSinPaso((p) => ({
                ...p,
                clips: p.clips.map((c) => (c.id === pal.clip ? { ...c, desplazaPalabras: { ...c.desplazaPalabras, ...nuevos } } : c)),
              }));
            };
            const soltar = () => {
              window.removeEventListener('pointermove', mover);
              window.removeEventListener('pointerup', soltar);
            };
            window.addEventListener('pointermove', mover);
            window.addEventListener('pointerup', soltar);
            return;
          }
          // Palabra sin seleccionar: un clic la selecciona; si arrastras, se mueve el bloque.
          const x0c = ev.clientX;
          const y0c = ev.clientY;
          const alSoltar = (u: PointerEvent) => {
            window.removeEventListener('pointerup', alSoltar);
            if (Math.hypot(u.clientX - x0c, u.clientY - y0c) < 4) palabrasSel.set({ clip: pal.clip, idx: [pal.i] });
          };
          window.addEventListener('pointerup', alSoltar);
        } else if (!pal && sel.idx.length) palabrasSel.set({ clip: '', idx: [] });
        const id = textoEn(ev.clientX, ev.clientY) || visualArriba(t, e.seleccion)?.id;
        if (!id) return;
        if (!e.seleccion.includes(id)) ajustar({ seleccion: [id] });
        const c0 = e.proyecto.clips.find((c) => c.id === id) as Clip;
        const r = caja.current!.getBoundingClientRect();
        const { w, h } = FORMATOS[e.proyecto.formato];
        // Con keyframes: se parte de la posición que se ve ahora y se guarda en el cabezal.
        const animado = !!(c0.claves?.x?.length || c0.claves?.y?.length);
        const ahora = animado ? encuadreEn(c0, t - c0.start) : c0;
        const x0 = ahora.x ?? 0;
        const y0 = ahora.y ?? 0;
        const k = escalaEscena(c0, t);
        const medio = centroVisible(e.proyecto, c0, t) ?? [(0.5 + x0) * w, (0.5 + y0) * h];
        let movido = false;
        try {
            (ev.target as HTMLElement).setPointerCapture(ev.pointerId);
          } catch {}
        const mover = (m: PointerEvent) => {
          const dx = (m.clientX - ev.clientX) / r.width / k;
          const dy = (m.clientY - ev.clientY) / r.height / k;
          if (!movido && Math.hypot(dx * r.width, dy * r.height) < 3) return;
          if (!movido) marcarPaso();
          movido = true;
          let x = x0 + dx;
          let y = y0 + dy;
          // Imán al centro (a 12 px), salvo con ⌥: el de la parte que se ve, no el del bruto.
          const [ix, iy] = alCentro([medio[0] + dx * w, medio[1] + dy * h], w, h, r.width / w, m.altKey);
          x += ix / w;
          y += iy / h;
          const sx = Math.round(x * w) / w;
          const sy = Math.round(y * h) / h;
          cambiarSinPaso((p) => ({
            ...p,
            clips: p.clips.map((c) => {
              if (c.id !== id) return c;
              if (!animado) return { ...c, x: sx, y: sy };
              const f = fuenteEn(c, Math.min(c.dur, Math.max(0, t - c.start)));
              return ponerClave(ponerClave(c, 'x', f, sx, medioFotograma(p.fps)), 'y', f, sy, medioFotograma(p.fps));
            }),
          }));
        };
        const soltar = () => {
          quitarGuias();
          window.removeEventListener('pointermove', mover);
          window.removeEventListener('pointerup', soltar);
        };
        window.addEventListener('pointermove', mover);
        window.addEventListener('pointerup', soltar);
      }}
    >
      <ResaltePalabras caja={caja} />
    </div>
  );
}
