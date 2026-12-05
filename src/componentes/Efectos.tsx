// Efectos de un clic (pestaña Gráficos → Efectos): flash, destello de luz y los que llevan tus
// imágenes o vídeos (muro detrás de la persona, órbita alrededor, tarjeta y sello de logo).
// Como el resto de gráficos, dependen solo del tiempo local del clip: la exportación fotografía
// esta misma capa. Los vídeos de las tarjetas los busca al fotograma exacto la captura
// (SoloTextos espera a cada `video[data-efecto]` antes de pintar).
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { medios, reloj } from '../estado';
import type { Clip, Grafico, TipoGrafico } from '../tipos';
import './efectos.css';

export const EFECTOS: TipoGrafico[] = ['flash', 'flashpersona', 'destello', 'muro', 'orbita', 'tarjeta', 'sello'];
/** Efectos que van (todo o en parte) detrás de la persona. */
export const EFECTOS_PERSONA = new Set<TipoGrafico>(['muro', 'orbita']);
/** Cuántos medios pide cada efecto (0 = ninguno). */
export const MEDIOS_EFECTO: Partial<Record<TipoGrafico, number>> = { muro: 6, orbita: 5, tarjeta: 1, sello: 1 };

export const esEfecto = (g?: Grafico) => !!g && EFECTOS.includes(g.tipo);
export const efectoPersona = (g?: Grafico) => !!g && EFECTOS_PERSONA.has(g.tipo);

const lim = (x: number) => Math.max(0, Math.min(1, x));
const suave = (x: number) => 1 - Math.pow(1 - lim(x), 3);
const rebote = (x: number) => {
  const t = lim(x);
  return 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2);
};

type MedioEfecto = { id: string; video: boolean };
function mediosDe(g: Grafico): MedioEfecto[] {
  const ids = String(g.datos.medios || '').split(',').filter(Boolean);
  const tipos = String(g.datos.tipos || '').split(',');
  return ids.map((id, i) => ({ id, video: tipos[i] !== 'i' }));
}

const sinNada = () => () => {};
const vacio = () => ({}) as Record<string, { urlProxy?: string }>;
function useUrl(id: string) {
  const ms = useSyncExternalStore(medios.suscribir, medios.get) || vacio();
  return ms[id]?.urlProxy || (window as any).__urlsMedios?.[id] || '';
}

/** Una imagen o un vídeo del proyecto dentro de un efecto. `t` = segundo del vídeo. */
function Medio({ m, t, fijo }: { m: MedioEfecto; t: number; fijo: boolean }) {
  const url = useUrl(m.id);
  const ref = useRef<HTMLVideoElement>(null);
  const rep = useSyncExternalStore(fijo ? sinNada : reloj.suscribir, () => !fijo && reloj.get().reproduciendo);
  useEffect(() => {
    const v = ref.current;
    if (!v || fijo || !v.duration) return;
    const objetivo = t % v.duration;
    if (rep) {
      if (v.paused) v.play().catch(() => {});
      if (Math.abs(v.currentTime - objetivo) > 0.35) v.currentTime = objetivo;
    } else {
      if (!v.paused) v.pause();
      if (Math.abs(v.currentTime - objetivo) > 0.04) v.currentTime = objetivo;
    }
  });
  if (!url) return <div className="efecto-medio vacio" />;
  return m.video ? (
    <video ref={ref} className="efecto-medio" src={url} muted playsInline preload="auto" data-efecto="" data-t={t.toFixed(3)} />
  ) : (
    <img className="efecto-medio" src={url} alt="" data-efecto="" />
  );
}

type Props = { c: Clip; local: number; ancho: number; capa?: 'detras' | 'delante'; fijo: boolean };

/** Intensidad del fogonazo (0-1) en el segundo `local` de un flash de `dur` s: sube en 0,04 s y se apaga. */
export const intensidadFlash = (local: number, dur: number) => (local < 0 || local > dur ? 0 : local < 0.04 ? local / 0.04 : Math.pow(1 - lim((local - 0.04) / Math.max(0.05, dur - 0.04)), 2));

function Flash({ c, local }: Props) {
  const g = c.grafico!;
  const a = intensidadFlash(local, c.dur);
  return <div className="efecto-lleno" style={{ background: g.acento || '#FFFFFF', opacity: a }} />;
}

function Destello({ c, local }: Props) {
  const g = c.grafico!;
  const p = lim(local / c.dur);
  const a = Math.sin(Math.PI * p);
  const col = g.acento || '#FF8A3D';
  return (
    <div
      className="efecto-lleno"
      style={{
        mixBlendMode: 'screen',
        opacity: a,
        background: `radial-gradient(60% 45% at ${-20 + 140 * p}% ${30 + 25 * p}%, ${col}ee, ${col}55 45%, transparent 72%), radial-gradient(40% 30% at ${110 - 90 * p}% ${75 - 20 * p}%, #ff3d7f99, transparent 70%)`,
      }}
    />
  );
}

/** Entrada y salida de cada tarjeta: pop con rebote y desenfoque, y se recoge al final. */
function aparicion(local: number, dur: number, retraso: number) {
  const e = lim((local - retraso) / 0.38);
  const s = 1 - suave((local - (dur - 0.28)) / 0.28);
  return { escala: (0.55 + 0.45 * rebote(e)) * (0.7 + 0.3 * s), opacidad: Math.min(suave(e * 1.6), s), blur: (1 - suave(e)) * 10 };
}

function Muro({ c, local, capa, fijo }: Props) {
  const ms = mediosDe(c.grafico!);
  if (capa === 'delante' || !ms.length) return null;
  // Dos filas de tres, arriba (detrás de la cabeza y los hombros).
  const sitios = [
    [21, 17], [50, 13], [79, 17],
    [21, 37], [50, 33], [79, 37],
  ];
  return (
    <div className="efecto-lleno">
      {sitios.map(([x, y], i) => {
        const m = ms[i % ms.length];
        const a = aparicion(local, c.dur, i * 0.07);
        const flota = Math.sin(local * 1.3 + i) * 0.6;
        return (
          <div
            key={i}
            className="efecto-tarjeta"
            style={{
              left: `${x}%`,
              top: `${y + flota}%`,
              width: '25%',
              aspectRatio: '4 / 5',
              opacity: a.opacidad,
              transform: `translate(-50%, -50%) scale(${a.escala})`,
              filter: a.blur > 0.2 ? `blur(${a.blur}px)` : undefined,
            }}
          >
            <Medio m={m} t={local + i * 0.7} fijo={fijo} />
          </div>
        );
      })}
    </div>
  );
}

function Orbita({ c, local, capa, fijo }: Props) {
  const ms = mediosDe(c.grafico!);
  if (!ms.length) return null;
  const n = Math.max(5, ms.length);
  return (
    <div className="efecto-lleno">
      {Array.from({ length: n }, (_, i) => {
        const ang = (i / n) * Math.PI * 2 + local * 0.85;
        const fondo = Math.sin(ang); // >0 delante, <0 detrás
        if (capa === 'detras' && fondo >= 0) return null;
        if (capa === 'delante' && fondo < 0) return null;
        const a = aparicion(local, c.dur, i * 0.06);
        const esc = (0.72 + 0.28 * (fondo + 1) / 2) * a.escala;
        return (
          <div
            key={i}
            className="efecto-tarjeta brillo"
            style={{
              left: `${50 + Math.cos(ang) * 34}%`,
              top: `${42 + fondo * 9 + Math.sin(local * 1.7 + i) * 0.8}%`,
              width: '23%',
              aspectRatio: '4 / 5',
              opacity: a.opacidad * (0.75 + 0.25 * (fondo + 1) / 2),
              transform: `translate(-50%, -50%) scale(${esc}) rotate(${Math.cos(ang) * -6}deg)`,
              filter: a.blur > 0.2 ? `blur(${a.blur}px)` : undefined,
              zIndex: Math.round(fondo * 10) + 10,
            }}
          >
            <Medio m={ms[i % ms.length]} t={local + i * 0.5} fijo={fijo} />
          </div>
        );
      })}
    </div>
  );
}

function Tarjeta({ c, local, fijo }: Props) {
  const g = c.grafico!;
  const ms = mediosDe(g);
  if (!ms.length) return null;
  const a = aparicion(local, c.dur, 0);
  const giro = (1 - suave(local / 0.5)) * 25;
  return (
    <div className="efecto-lleno" style={{ perspective: '1200px' }}>
      <div
        className="efecto-tarjeta brillo"
        style={{
          left: `${50 + (Number(g.datos.x) || 0)}%`,
          top: `${(g.y ?? 0.3) * 100 + Math.sin(local * 1.4) * 0.5}%`,
          width: `${46 * (g.escala ?? 1)}%`,
          aspectRatio: '4 / 5',
          opacity: a.opacidad,
          transform: `translate(-50%, -50%) scale(${a.escala}) rotateY(${giro}deg) rotateX(${giro * 0.4}deg)`,
          filter: a.blur > 0.2 ? `blur(${a.blur}px)` : undefined,
        }}
      >
        <Medio m={ms[0]} t={local} fijo={fijo} />
      </div>
    </div>
  );
}

function Sello({ c, local, fijo }: Props) {
  const g = c.grafico!;
  const ms = mediosDe(g);
  if (!ms.length) return null;
  const a = aparicion(local, c.dur, 0);
  const vuelta = (1 - suave(local / 0.55)) * -160;
  return (
    <div className="efecto-lleno">
      <div
        className="efecto-sello"
        style={{
          left: `${50 + (Number(g.datos.x) || 25)}%`,
          top: `${(g.y ?? 0.14) * 100}%`,
          width: `${24 * (g.escala ?? 1)}%`,
          borderColor: g.acento || '#FFFFFF',
          opacity: a.opacidad,
          transform: `translate(-50%, -50%) scale(${a.escala}) rotate(${vuelta}deg)`,
          filter: a.blur > 0.2 ? `blur(${a.blur}px)` : undefined,
        }}
      >
        <Medio m={ms[0]} t={local} fijo={fijo} />
      </div>
    </div>
  );
}

/** El efecto entero, a pantalla completa. `capa`: con la persona recortada, qué parte se pinta. */
export function Efecto(props: Props) {
  const tipo = props.c.grafico!.tipo;
  // 1em = 1 % del ancho del lienzo (bordes y brillos proporcionales en vista previa y exportación).
  return <div className="efecto-lleno" style={{ fontSize: props.ancho / 100 }}>{cuerpo(props, tipo)}</div>;
}

function cuerpo(props: Props, tipo: TipoGrafico) {
  // El flash en la persona lo pinta la capa de la persona (vista previa) y ffmpeg (exportación).
  return tipo === 'flashpersona' ? null : tipo === 'flash' ? <Flash {...props} /> : tipo === 'destello' ? <Destello {...props} /> : tipo === 'muro' ? <Muro {...props} /> : tipo === 'orbita' ? <Orbita {...props} /> : tipo === 'tarjeta' ? <Tarjeta {...props} /> : <Sello {...props} />;
}
