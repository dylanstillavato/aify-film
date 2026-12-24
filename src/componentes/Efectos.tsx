// Efectos de un clic (pestaña Gráficos → Efectos), por grupos: transiciones (flash, glitch),
// cámara (zoom de golpe, temblor, latido: mueven el vídeo, ver shared/efectos.mjs), los que
// llevan tus imágenes o vídeos (tarjeta, sello, muro detrás de la persona, órbita) y ambiente
// (fuga de luz, película).
// Como el resto de gráficos, dependen solo del tiempo local del clip: la exportación fotografía
// esta misma capa. Los vídeos de las tarjetas los busca al fotograma exacto la captura
// (SoloTextos espera a cada `video[data-efecto]` antes de pintar).
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { medios, reloj } from '../estado';
import type { Clip, Grafico, TipoGrafico } from '../tipos';
import { EFECTOS_CAMARA } from '../../shared/efectos.mjs';
import './efectos.css';
import { Documental, TIPOS_DOCUMENTAL } from './Documental';

export const EFECTOS: TipoGrafico[] = ['flash', 'flashpersona', 'destello', 'muro', 'orbita', 'tarjeta', 'sello', 'glitch', 'zoomgolpe', 'temblor', 'latido', 'pelicula', ...TIPOS_DOCUMENTAL];
/** Efectos que solo mueven el vídeo (no pintan nada encima, salvo las franjas del glitch). */
export const esCamaraTipo = (t: TipoGrafico) => (EFECTOS_CAMARA as string[]).includes(t);
/** Efectos que van (todo o en parte) detrás de la persona. */
export const EFECTOS_PERSONA = new Set<TipoGrafico>(['muro', 'orbita', 'cabeza']);
/** Cuántos medios pide cada efecto (0 = ninguno). */
export const MEDIOS_EFECTO: Partial<Record<TipoGrafico, number>> = { muro: 6, orbita: 5, tarjeta: 1, sello: 1 };

export const esEfecto = (g?: Grafico) => !!g && EFECTOS.includes(g.tipo);
/** Gráficos que no pintan nada en la capa fotografiada (cámara pura). */
export const sinCapa = (g?: Grafico) => !!g && (g.tipo === 'zoomgolpe' || g.tipo === 'temblor' || g.tipo === 'latido');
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
export function useUrl(id: string) {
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
  // Miniaturas del panel: un color en vez de un medio del proyecto.
  if (m.id.startsWith('muestra:')) return <div className="efecto-medio" style={{ background: MUESTRAS[Number(m.id.slice(8)) % MUESTRAS.length] }} />;
  if (!url) return <div className="efecto-medio vacio" />;
  return m.video ? (
    <video ref={ref} className="efecto-medio" src={url} muted playsInline preload="auto" data-efecto="" data-t={t.toFixed(3)} />
  ) : (
    <img className="efecto-medio" src={url} alt="" data-efecto="" />
  );
}

const MUESTRAS = [
  'linear-gradient(160deg, #f6d365, #fda085)',
  'linear-gradient(160deg, #84fab0, #8fd3f4)',
  'linear-gradient(160deg, #a18cd1, #fbc2eb)',
  'linear-gradient(160deg, #ff9a9e, #fecfef)',
  'linear-gradient(160deg, #43e97b, #38f9d7)',
  'linear-gradient(160deg, #fa709a, #fee140)',
];

type Props = { c: Clip; local: number; ancho: number; capa?: 'detras' | 'delante'; fijo: boolean };

/** Intensidad del fogonazo (0-1) en el segundo `local` de un flash de `dur` s: sube en 0,04 s y se apaga. */
export const intensidadFlash = (local: number, dur: number) => (local < 0 || local > dur ? 0 : local < 0.04 ? local / 0.04 : Math.pow(1 - lim((local - 0.04) / Math.max(0.05, dur - 0.04)), 2));

function Flash({ c, local }: Props) {
  const g = c.grafico!;
  const a = intensidadFlash(local, c.dur);
  return <div className="efecto-lleno" style={{ background: g.acento || '#FFFFFF', opacity: a }} />;
}

/**
 * Fuga de luz: dos manchas cálidas que cruzan en diagonal, suben y se apagan. Sin modos de
 * mezcla: la capa se fotografía sobre transparente y se pega encima del vídeo tal cual, así que
 * en la vista previa tiene que verse igual que pegada (mezcla normal).
 */
function Destello({ c, local }: Props) {
  const g = c.grafico!;
  const p = lim(local / c.dur);
  const a = Math.pow(Math.sin(Math.PI * p), 1.4) * 0.78;
  const col = g.acento || '#FF8A3D';
  // Hacia dónde cruza la luz: a la derecha (la de siempre) o a la izquierda (la misma, en espejo).
  const izquierda = g.datos?.direccion === 'izquierda';
  const segundo = /^#[0-9a-f]{6}$/i.test(g.datos?.segundo || '') ? g.datos.segundo : '#ff3d7f'; // la otra luz (rosa de fábrica)
  return (
    <div
      className="efecto-lleno"
      style={{
        opacity: a,
        transform: izquierda ? 'scaleX(-1)' : undefined,
        background: `radial-gradient(55% 40% at ${-25 + 150 * p}% ${22 + 30 * p}%, ${col}dd, ${col}55 45%, transparent 72%), radial-gradient(45% 32% at ${115 - 95 * p}% ${80 - 25 * p}%, ${segundo}a0, transparent 70%), linear-gradient(${100 + 40 * p}deg, transparent 30%, #fff3d633 50%, transparent 70%)`,
      }}
    />
  );
}

/**
 * Glitch: lo fuerte (RGB separado y saltos) lo hace la cámara en el vídeo; encima, unas franjas
 * de color y de ruido que cambian cada 0,05 s (tabla fija, nada al azar).
 */
const FRANJAS = [
  [[12, 3, '#00f0ff'], [58, 1.5, '#ff2bd6'], [81, 4, '#ffffff']],
  [[33, 2, '#ff2bd6'], [70, 5, '#00f0ff']],
  [],
  [[8, 6, '#ffffff'], [45, 2, '#00f0ff'], [64, 1, '#ff2bd6'], [90, 3, '#00f0ff']],
  [[52, 3, '#ff2bd6']],
  [[20, 2.5, '#00f0ff'], [76, 2, '#ffffff']],
  [],
  [[38, 7, '#ff2bd6'], [86, 1.5, '#00f0ff']],
  [[15, 1, '#ffffff'], [60, 3, '#00f0ff']],
  [[28, 2, '#ff2bd6']],
] as [number, number, string][][];
function Glitch({ c, local }: Props) {
  if (local < 0 || local >= c.dur) return null;
  const i = Math.floor(local / 0.05 + 1e-6) % FRANJAS.length;
  return (
    <div className="efecto-lleno">
      {FRANJAS[i].map(([y, h, col], j) => (
        <div key={j} className="efecto-franja" style={{ top: `${y}%`, height: `${h}%`, background: col, opacity: col === '#ffffff' ? 0.35 : 0.55, left: `${(j * 37 + i * 13) % 30 - 10}%`, width: `${70 + ((i + j) % 3) * 15}%` }} />
      ))}
    </div>
  );
}

/**
 * Película: grano que cambia 12 veces por segundo, viñeta y un leve parpadeo de luz. El grano es
 * ruido de SVG con la semilla del fotograma (mismo grano en la vista previa y al exportar).
 */
function Pelicula({ c, local, ancho }: Props) {
  const g = c.grafico!;
  const fuerte = g.datos.fuerza ? Math.min(2, Math.max(0.3, Number(String(g.datos.fuerza).replace(',', '.')) || 1)) : 1;
  const semilla = Math.floor(Math.max(0, local) * 12);
  const entra = Math.min(lim(local / 0.25), lim((c.dur - local) / 0.25));
  const parpadeo = 0.04 * (0.5 + 0.5 * Math.sin(local * 23)) * (0.5 + 0.5 * Math.sin(local * 7.3 + 1));
  const id = `grano-${c.id}`;
  // Tamaño del grano proporcional al lienzo (unos 2,5 px a 1080 de ancho).
  const fq = (0.4 * 1080) / Math.max(1, ancho);
  return (
    <div className="efecto-lleno" style={{ opacity: entra }}>
      <svg className="efecto-lleno" width="100%" height="100%" style={{ opacity: 0.16 * fuerte }}>
        <filter id={id} x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency={fq} numOctaves={1} seed={semilla} stitchTiles="stitch" />
          <feColorMatrix type="saturate" values="0" />
        </filter>
        <rect width="100%" height="100%" filter={`url(#${id})`} />
      </svg>
      <div className="efecto-lleno" style={{ background: `radial-gradient(120% 90% at 50% 45%, transparent 55%, rgba(0,0,0,${0.5 * Math.min(1.4, fuerte)}) 100%)` }} />
      <div className="efecto-lleno" style={{ background: '#fff4dc', opacity: parpadeo * fuerte }} />
    </div>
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
  switch (tipo) {
    // El flash en la persona lo pinta la capa de la persona (vista previa) y ffmpeg (exportación);
    // zoom de golpe, temblor y latido mueven el vídeo (Visor y exportar.mjs).
    case 'flash':
      return <Flash {...props} />;
    case 'destello':
      return <Destello {...props} />;
    case 'muro':
      return <Muro {...props} />;
    case 'orbita':
      return <Orbita {...props} />;
    case 'tarjeta':
      return <Tarjeta {...props} />;
    case 'sello':
      return <Sello {...props} />;
    case 'glitch':
      return <Glitch {...props} />;
    case 'pelicula':
      return <Pelicula {...props} />;
    default:
      if ((TIPOS_DOCUMENTAL as readonly string[]).includes(tipo)) return <Documental c={props.c} local={props.local} ancho={props.ancho} capa={props.capa} />;
      return null;
  }
}
