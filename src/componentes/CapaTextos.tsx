import { useEffect, useRef, useState } from 'react';
import { fin, POP, tiemposDePalabras } from '../../shared/modelo.mjs';
import { useEstado, useReloj } from '../estado';
import type { Clip, EstiloTexto } from '../tipos';

const cargadas = new Set<string>();

/** Carga con FontFace las fuentes de archivo de la plantilla (las del sistema ya están). */
function useFuentes(estilos: EstiloTexto[]) {
  const [, repintar] = useState(0);
  useEffect(() => {
    for (const e of estilos) {
      const f = e.archivoFuente;
      if (!f || cargadas.has(f) || f.endsWith('.ttc') || f.startsWith('/System/')) continue;
      cargadas.add(f);
      window.film2.urlFuente(f).then((url) => {
        if (!url) return;
        new FontFace(e.fuente, `url("${url}")`).load().then((ff) => {
          (document.fonts as any).add(ff);
          repintar((x) => x + 1);
        }, () => {});
      });
    }
  }, [estilos.map((e) => e.archivoFuente).join('|')]); // eslint-disable-line react-hooks/exhaustive-deps
}

const rgba = (hex: string, a: number) => {
  const h = hex.replace('#', '');
  return `rgba(${parseInt(h.slice(0, 2), 16)},${parseInt(h.slice(2, 4), 16)},${parseInt(h.slice(4, 6), 16)},${a})`;
};

export function estiloCss(e: EstiloTexto, escala: number): React.CSSProperties {
  const sombras: string[] = [];
  if (e.sombra) sombras.push(`0 ${0.05 * e.tamano * escala}px ${0.14 * e.tamano * escala}px rgba(0,0,0,.55)`);
  if (e.brillo) sombras.push(`0 0 ${0.32 * e.tamano * escala}px ${rgba(e.color, 0.55)}`);
  return {
    fontFamily: `"${e.fuente}", -apple-system, sans-serif`,
    fontSize: e.tamano * escala,
    fontWeight: e.negrita === false ? 400 : 700,
    fontStyle: e.cursiva ? 'italic' : 'normal',
    letterSpacing: e.espaciado ? `${e.espaciado}em` : undefined,
    color: e.color,
    textTransform: e.mayusculas ? 'uppercase' : 'none',
    textShadow: sombras.join(',') || undefined,
    WebkitTextStroke: e.contorno ? `${e.contorno.grosor * escala}px ${e.contorno.color}` : undefined,
    paintOrder: 'stroke fill',
    lineHeight: 1.18,
  } as React.CSSProperties;
}

export function TextoConDestacadas({ texto, e }: { texto: string; e: EstiloTexto }) {
  const partes = texto.split(/(\*[^*]+\*)/g).filter(Boolean);
  return (
    <>
      {partes.map((p, i) =>
        p.startsWith('*') && p.endsWith('*') ? (
          <span key={i} style={{ color: e.colorDestacado || e.color, fontSize: `${e.escalaDestacado ?? 1.12}em` }}>
            {p.slice(1, -1)}
          </span>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </>
  );
}

function Destacable({ t, e, apagada }: { t: string; e: EstiloTexto; apagada: boolean }) {
  const dest = t.startsWith('*') && t.endsWith('*') && t.length > 2;
  const limpio = t.replace(/\*/g, '');
  return <span style={{ opacity: apagada ? 0.32 : 1, ...(dest ? { color: e.colorDestacado || e.color, fontSize: `${e.escalaDestacado ?? 1.12}em` } : null) }}>{limpio}</span>;
}

/** Karaoke: lo ya dicho a color, lo que falta al 32 %. */
function Karaoke({ c, e, local }: { c: Clip; e: EstiloTexto; local: number }) {
  const ps = tiemposDePalabras(c) as { t: string; s: number }[];
  return (
    <>
      {ps.map((p, i) => (
        <span key={i}>
          <Destacable t={p.t} e={e} apagada={local < p.s} />
          {i < ps.length - 1 ? ' ' : ''}
        </span>
      ))}
    </>
  );
}

/** Subtítulos y títulos activos en el cabezal, encima del vídeo. `ancho` = ancho del lienzo en px. */
export function CapaTextos({ ancho }: { ancho: number }) {
  const proyecto = useEstado((e) => e.proyecto);
  const { t } = useReloj();
  const est = proyecto.estilos;
  useFuentes([est.subtitulo, est.titulo]);
  const escala = ancho / 1080;
  const pistas = proyecto.pistas.filter((p) => p.tipo === 'texto' && !p.oculta);
  return (
    <div className="capa-textos">
      {pistas.map((p) => {
        const c = proyecto.clips.find((x) => x.pista === p.id && t >= x.start && t < fin(x) && x.texto);
        if (!c) return null;
        const e = p.papel === 'titulo' ? est.titulo : est.subtitulo;
        const local = t - c.start;
        const n = Math.floor(local * proyecto.fps + 1e-6);
        const pop = e.animacion?.includes('pop') && n < POP.length ? POP[n] : 1;
        const cuerpo = e.animacion?.includes('karaoke') ? <Karaoke c={c} e={e} local={local} /> : <TextoConDestacadas texto={c.texto!} e={e} />;
        if (e.caja?.franja)
          return (
            <div key={p.id} className="texto-en-pantalla franja" style={{ top: `${e.posicionY * 100}%`, width: '100%', background: rgba(e.caja.color, e.caja.opacidad), padding: `${0.31 * e.tamano * escala}px ${((1 - (e.ancho ?? 0.84)) / 2) * 100}%`, ...estiloCss(e, escala), transform: 'translate(-50%, -50%)' }}>
              <span style={{ display: 'inline-block', transform: `scale(${pop})` }}>{cuerpo}</span>
            </div>
          );
        return (
          <div key={p.id} className="texto-en-pantalla" style={{ top: `${e.posicionY * 100}%`, width: `${(e.ancho ?? 0.84) * 100}%`, ...estiloCss(e, escala), transform: `translate(-50%, -50%) scale(${pop})` }}>
            <span
              style={
                e.caja
                  ? { background: rgba(e.caja.color, e.caja.opacidad), padding: `${0.12}em ${0.38}em`, borderRadius: '0.16em', WebkitBoxDecorationBreak: 'clone', boxDecorationBreak: 'clone' } as React.CSSProperties
                  : undefined
              }
            >
              {e.animacion?.includes('karaoke') ? <Karaoke c={c} e={e} local={local} /> : <TextoConDestacadas texto={c.texto!} e={e} />}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/** Ancho del elemento, en vivo. */
export function useAncho<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}
