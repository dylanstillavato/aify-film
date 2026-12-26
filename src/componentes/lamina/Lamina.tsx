// El dibujo de un diseño (grafico.lamina): una función del documento y del segundo del clip, la misma en el
// visor, en el editor y en la foto que se exporta. Todo va en un solo SVG en px del lienzo del proyecto y lo
// amplía o lo encoge quien lo pone, así los textos se parten en las mismas líneas a cualquier tamaño.
// Dentro de un SVG los grupos no aíslan la fusión de sus hijos (como en los programas de diseño); el diseño
// entero sí va aislado: con el vídeo no se mezcla, porque al exportar esta capa se fotografía sola.
import { createContext, memo, useContext, useId, useLayoutEffect, useMemo, useSyncExternalStore } from 'react';
import {
  aD,
  cajaImagen,
  cajaVisible,
  conBorde,
  conClavesDentro,
  conPuntas,
  cortar,
  cssFusionNodo,
  figura,
  fondoCss,
  fuentesDeLamina,
  herencia,
  ladoBorde,
  laminaDe,
  letraCss,
  lineaDegradado,
  margenEfectos,
  matrizNodo,
  mediosDeLamina,
  paradasDe,
  red,
  rgba,
  tramoQuieto,
} from '../../../shared/lamina.mjs';
import { cajaPintadaEn, instanteDe, poseDe } from '../../../shared/pose-lamina.mjs';
import { medios } from '../../estado';
import { useFuentes } from '../../fuentes';
import type { Grafico, Lamina as Documento, Nodo, Pintura } from '../../tipos';
import { esperarTambien } from '../CapaPersona';

type Hereda = ReturnType<typeof herencia>;
type Trazos = { cerrado: boolean; s: number[][] }[];
interface Marco {
  uid: string;
  dur: number;
  W: number;
  H: number;
  /** `in` del clip: los keyframes cuentan desde ahí. */
  ini: number;
  /** Texto que se está escribiendo en el lienzo: aquí no se pinta (lo pinta la caja de escribir). */
  sin: string | null;
}
const Ctx = createContext<Marco>({ uid: '', dur: 0, W: 1080, H: 1920, ini: 0, sin: null });

const urlDe = (id: string): string => (medios.get()[id]?.urlProxy as string) || (window as any).__urlsMedios?.[id] || '';
/** URL local de una imagen del proyecto (en la captura de la exportación las pone el proceso principal). */
const useUrl = (id: string) => useSyncExternalStore(medios.suscribir, () => urlDe(id));

const matriz = (m: number[]) => `matrix(${m.map((x) => red(x, 5)).join(' ')})`;
const GRANDE = 'M-99999-99999H99999V99999H-99999Z';
const UNION = { pico: 'miter', redonda: 'round', bisel: 'bevel' } as const;
const REMATE = { plano: 'butt', redondo: 'round', cuadrado: 'square' } as const;
const visibles = (ps?: Pintura[]) => (ps || []).filter((p) => !p.oculta && (p.op ?? 1) > 0);

/** Un relleno que no es un color ni un degradado que sepa hacer el SVG: la imagen o el angular, en su caja. */
function Lleno({ p, w, h, m = 0 }: { p: Pintura; w: number; h: number; m?: number }) {
  const url = useUrl(p.tipo === 'imagen' ? p.medio || '' : '');
  if (p.tipo === 'imagen') {
    if (!url) return null;
    const k = cajaImagen(p, w, h);
    return <image data-efecto="" href={url} x={k.x} y={k.y} width={k.w} height={k.h} preserveAspectRatio="none" opacity={p.op ?? 1} />;
  }
  // (`m` = lo que asoma el borde)
  const q = conMargen(p, w, h, m);
  return (
    <foreignObject x={-m} y={-m} width={Math.max(0.01, w + 2 * m)} height={Math.max(0.01, h + 2 * m)} opacity={p.op ?? 1}>
      <div style={{ width: '100%', height: '100%', background: fondoCss(q, w + 2 * m, h + 2 * m) }} />
    </foreignObject>
  );
}
/** El mismo degradado en una caja `m` px mayor por cada lado: no se mueve, solo sigue más allá. */
function conMargen(p: Pintura, w: number, h: number, m: number): Pintura {
  if (!m) return p;
  const [x1, y1, x2, y2] = lineaDegradado(p, w, h);
  const [W, H] = [w + 2 * m, h + 2 * m];
  return { ...p, x1: (x1 + m) / W, y1: (y1 + m) / H, x2: (x2 + m) / W, y2: (y2 + m) / H };
}
function Degradado({ id, p, w, h }: { id: string; p: Pintura; w: number; h: number }) {
  const [x1, y1, x2, y2] = lineaDegradado(p, w, h);
  const paradas = paradasDe(p).map((s: any, i: number) => <stop key={i} offset={s.p} stopColor={s.color} stopOpacity={s.op ?? 1} />);
  if (p.tipo === 'lineal')
    return (
      <linearGradient id={id} gradientUnits="userSpaceOnUse" x1={x1} y1={y1} x2={x2} y2={y2}>
        {paradas}
      </linearGradient>
    );
  return (
    <radialGradient id={id} gradientUnits="userSpaceOnUse" cx={x1} cy={y1} r={Math.max(0.01, Math.hypot(x2 - x1, y2 - y1))}>
      {paradas}
    </radialGradient>
  );
}

function Rellenos({ n, id, d, op = 1 }: { n: Nodo; id: string; d: string; op?: number }) {
  const ps = visibles(n.rellenos);
  if (!ps.length) return null;
  const { ancho: w, alto: h } = n;
  const cuerpo = (
    <>
      {ps.some((p) => p.tipo === 'imagen' || p.tipo === 'angular') && (
        <clipPath id={`${id}c`}>
          <path d={d} clipRule="evenodd" />
        </clipPath>
      )}
      {ps.map((p, i) => {
        if (p.tipo === 'solido') return <path key={i} d={d} fillRule="evenodd" fill={p.color} fillOpacity={p.op ?? 1} />;
        if (p.tipo === 'imagen' || p.tipo === 'angular')
          return (
            <g key={i} clipPath={`url(#${id}c)`}>
              <Lleno p={p} w={w} h={h} />
            </g>
          );
        return (
          <g key={i}>
            <Degradado id={`${id}r${i}`} p={p} w={w} h={h} />
            <path d={d} fillRule="evenodd" fill={`url(#${id}r${i})`} fillOpacity={p.op ?? 1} />
          </g>
        );
      })}
    </>
  );
  return op < 1 ? <g opacity={op}>{cuerpo}</g> : cuerpo;
}

function Bordes({ n, id, d, u0, u1 }: { n: Nodo; id: string; d: string; u0: number; u1: number }) {
  if (!conBorde(n)) return null;
  const { ancho: w, alto: h } = n;
  const g = n.grosor ?? 1;
  const lado = ladoBorde(n);
  const { trazos, puntas } = conPuntas(cortar(figura(n), u0, u1), n.puntaIni, n.puntaFin, g) as { trazos: Trazos; puntas: { d: string; relleno: boolean }[] };
  const linea = aD(trazos);
  const trazo = {
    fill: 'none',
    strokeWidth: lado === 'centro' ? g : 2 * g,
    strokeLinecap: REMATE[n.remate ?? 'plano'],
    strokeLinejoin: UNION[n.union ?? 'pico'],
    strokeMiterlimit: 8,
    strokeDasharray: n.guion ? `${n.guion} ${n.hueco ?? n.guion}` : undefined,
  };
  const dibujo = (color: string, op: number) => (
    <g opacity={op < 1 ? op : undefined}>
      <path d={linea} {...trazo} stroke={color} />
      {puntas.map((x, i) => (x.relleno ? <path key={i} d={x.d} fill={color} /> : <path key={i} d={x.d} {...trazo} strokeDasharray={undefined} stroke={color} />))}
    </g>
  );
  const corte = lado === 'centro' ? undefined : `url(#${id}b)`;
  return (
    <>
      {corte && (
        <clipPath id={`${id}b`}>
          <path d={lado === 'dentro' ? d : GRANDE + d} clipRule="evenodd" />
        </clipPath>
      )}
      <g clipPath={corte}>
        {visibles(n.bordes).map((p, i) => {
          if (p.tipo === 'solido') return <g key={i}>{dibujo(p.color!, p.op ?? 1)}</g>;
          if (p.tipo === 'imagen' || p.tipo === 'angular')
            return (
              <g key={i}>
                <mask id={`${id}m${i}`} maskUnits="userSpaceOnUse" x={-g * 3} y={-g * 3} width={w + 6 * g} height={h + 6 * g}>
                  {dibujo('#fff', 1)}
                </mask>
                <g mask={`url(#${id}m${i})`}>
                  <Lleno p={p} w={w} h={h} m={p.tipo === 'angular' ? g : 0} />
                </g>
              </g>
            );
          return (
            <g key={i}>
              <Degradado id={`${id}s${i}`} p={p} w={w} h={h} />
              {dibujo(`url(#${id}s${i})`, p.op ?? 1)}
            </g>
          );
        })}
      </g>
    </>
  );
}

const JUSTO = { arriba: 'flex-start', medio: 'center', abajo: 'flex-end' } as const;
const primerColor = (p: Pintura) => (p.tipo === 'solido' ? rgba(p.color!, p.op ?? 1) : p.tipo === 'imagen' ? '#FFFFFF' : rgba(paradasDe(p)[0].color, (paradasDe(p)[0].op ?? 1) * (p.op ?? 1)));
/** Una pasada del texto con un relleno (cada relleno es una capa entera, encima de la anterior). */
function CapaLetra({ n, p, borde }: { n: Nodo; p?: Pintura; borde?: { color: string; px: number } }) {
  const url = useUrl(p?.tipo === 'imagen' ? p.medio || '' : '');
  const css: React.CSSProperties = { position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', justifyContent: JUSTO[n.alinearV ?? 'arriba'] };
  if (borde) Object.assign(css, { color: 'transparent', WebkitTextStroke: `${borde.px}px ${borde.color}` });
  else if (p?.tipo === 'solido') css.color = rgba(p.color!, p.op ?? 1);
  else if (p) {
    const k = p.tipo === 'imagen' ? cajaImagen(p, n.ancho, n.alto) : null;
    if (k && !url) return null;
    // Las letras asoman de su caja (rabitos, cursivas): el degradado llega hasta donde haga falta.
    const m = k ? 0 : Math.ceil(n.tam ?? 64);
    Object.assign(css, { inset: -m, padding: m, color: 'transparent', opacity: p.op ?? 1, WebkitBackgroundClip: 'text', backgroundClip: 'text', backgroundOrigin: 'border-box', backgroundRepeat: 'no-repeat', backgroundImage: k ? `url("${url}")` : fondoCss(conMargen(p, n.ancho, n.alto, m), n.ancho + 2 * m, n.alto + 2 * m), ...(k ? { backgroundSize: `${k.w}px ${k.h}px`, backgroundPosition: `${k.x}px ${k.y}px` } : {}) });
  }
  // Un salto al final también ocupa su línea (como al escribir y al medirlo).
  const texto = n.texto || '';
  return (
    <div style={css}>
      <div>{texto.endsWith('\n') ? texto + '\u200b' : texto}</div>
    </div>
  );
}
function Texto({ n }: { n: Nodo }) {
  const fuera = ladoBorde(n) === 'fuera';
  const g = n.grosor ?? 1;
  const bordes = conBorde(n) ? visibles(n.bordes).map((p, i) => <CapaLetra key={`b${i}`} n={n} borde={{ color: primerColor(p), px: fuera ? 2 * g : g }} />) : null;
  return (
    <foreignObject x={0} y={0} width={Math.max(0.01, n.ancho)} height={Math.max(0.01, n.alto)} style={{ overflow: 'visible' }}>
      <div style={{ ...(letraCss(n) as React.CSSProperties), position: 'relative', width: n.ancho, height: n.alto }}>
        {fuera && bordes}
        {visibles(n.rellenos).map((p, i) => (
          <CapaLetra key={i} n={n} p={p} />
        ))}
        {!fuera && bordes}
      </div>
    </foreignObject>
  );
}

/** Los efectos de un nodo en un solo filtro: sombras detrás, sombras interiores delante y el desenfoque al final. */
function Filtro({ n, id, k }: { n: Nodo; id: string; k: { x: number; y: number; w: number; h: number } }) {
  const es = (n.efectos || []).filter((e) => !e.oculto && (e.tipo !== 'desenfoque' || e.radio > 0));
  const m = margenEfectos(n) + 4;
  const sombras = es.filter((e) => e.tipo === 'sombra');
  const dentro = es.filter((e) => e.tipo === 'interior');
  const borroso = es.filter((e) => e.tipo === 'desenfoque').reduce((a, e) => Math.hypot(a, e.radio), 0);
  return (
    <filter id={id} filterUnits="userSpaceOnUse" x={red(k.x - m)} y={red(k.y - m)} width={red(k.w + 2 * m)} height={red(k.h + 2 * m)} colorInterpolationFilters="sRGB">
      {sombras.flatMap((e, i) => [
        e.crece ? <feMorphology key={`a${i}`} in="SourceAlpha" operator={e.crece > 0 ? 'dilate' : 'erode'} radius={Math.abs(e.crece)} result={`c${i}`} /> : null,
        <feGaussianBlur key={`b${i}`} in={e.crece ? `c${i}` : 'SourceAlpha'} stdDeviation={e.radio / 2} />,
        <feOffset key={`o${i}`} dx={e.x || 0} dy={e.y || 0} result={`o${i}`} />,
        <feFlood key={`f${i}`} floodColor={e.color} floodOpacity={e.op ?? 1} />,
        <feComposite key={`x${i}`} in2={`o${i}`} operator="in" result={`s${i}`} />,
      ])}
      {dentro.flatMap((e, i) => [
        <feComponentTransfer key={`i${i}`} in="SourceAlpha">
          <feFuncA type="linear" slope={-1} intercept={1} />
        </feComponentTransfer>,
        e.crece && e.crece > 0 ? <feMorphology key={`g${i}`} operator="dilate" radius={e.crece} /> : null,
        <feGaussianBlur key={`h${i}`} stdDeviation={e.radio / 2} />,
        <feOffset key={`j${i}`} dx={e.x || 0} dy={e.y || 0} result={`j${i}`} />,
        <feFlood key={`l${i}`} floodColor={e.color} floodOpacity={e.op ?? 1} />,
        <feComposite key={`n${i}`} in2={`j${i}`} operator="in" />,
        <feComposite key={`p${i}`} in2="SourceAlpha" operator="in" result={`d${i}`} />,
      ])}
      <feMerge>
        {sombras.map((_e, i) => (
          <feMergeNode key={i} in={`s${i}`} />
        ))}
        <feMergeNode in="SourceGraphic" />
        {dentro.map((_e, i) => (
          <feMergeNode key={`d${i}`} in={`d${i}`} />
        ))}
      </feMerge>
      {borroso > 0 && <feGaussianBlur stdDeviation={borroso / 2} />}
    </filter>
  );
}

/**
 * Segundo para un nodo: null cuando él y todo lo suyo están quietos (así React no lo vuelve a pintar). Con keyframes, en
 * cada rato quieto es siempre el mismo segundo: el nodo no está en el sitio del diseño, pero tampoco cambia.
 */
function segundo(n: Nodo, hereda: Hereda, t: number | null, dur: number, ini: number) {
  if (t === null) return null;
  if (conClavesDentro(n)) return instanteDe(n, hereda, t, dur, ini);
  const q = tramoQuieto(n, hereda, dur);
  return !q || (t >= q[0] && t <= q[1]) ? null : t;
}
function Hijos({ n, t, hereda }: { n: Nodo; t: number | null; hereda: Hereda }) {
  const { dur, ini } = useContext(Ctx);
  const total = n.hijos!.length;
  const lo = useMemo(() => n.hijos!.map((_, i) => herencia(n, hereda, i, total)), [n.escalona, n.anima, total, hereda]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      {n.hijos!.map((c, i) => (
        <NodoVista key={c.id} n={c} t={segundo(c, lo[i], t, dur, ini)} hereda={lo[i]} />
      ))}
    </>
  );
}

const QUIETO = { op: 1, blur: 0, u0: 0, u1: 1 };
const NodoVista = memo(function NodoVista({ n: n0, t, hereda }: { n: Nodo; t: number | null; hereda: Hereda }) {
  const { uid, dur, W, H, ini, sin } = useContext(Ctx);
  if (n0.oculto || (n0.id === sin && n0.tipo === 'texto')) return null;
  // Su entrada, su salida y sus keyframes en este segundo (null: está como en el diseño).
  const p = poseDe(n0, hereda, t, dur, W, H, ini);
  const e = p ?? QUIETO;
  const n = (p?.n ?? n0) as Nodo;
  const op = (n.opacidad ?? 1) * e.op;
  if (op <= 0) return null;
  const id = `${uid}${n.id}`;
  const M = p?.M ?? matrizNodo(n);
  const conFiltro = !!n.efectos?.some((x) => !x.oculto);
  const filtro = [conFiltro ? `url(#${id}f)` : '', e.blur > 0.05 ? `blur(${red(e.blur)}px)` : ''].filter(Boolean).join(' ');
  const estilo: React.CSSProperties = { mixBlendMode: n.fusion ? (cssFusionNodo(n.fusion) as React.CSSProperties['mixBlendMode']) : undefined, filter: filtro || undefined };
  let cuerpo: React.ReactNode;
  if (n.tipo === 'texto') cuerpo = <Texto n={n} />;
  else if (n.tipo === 'grupo') cuerpo = <Hijos n={n} t={t} hereda={hereda} />;
  else {
    const d = aD(figura(n));
    const parcial = e.u0 > 0 || e.u1 < 1;
    cuerpo = (
      <>
        <Rellenos n={n} id={id} d={d} op={parcial ? Math.max(0, (e.u1 - e.u0) * 2 - 1) : 1} />
        {n.tipo === 'marco' && n.hijos!.length > 0 && (
          <>
            {n.recorta && (
              <clipPath id={`${id}h`}>
                <path d={d} />
              </clipPath>
            )}
            <g clipPath={n.recorta ? `url(#${id}h)` : undefined}>
              <Hijos n={n} t={t} hereda={hereda} />
            </g>
          </>
        )}
        <Bordes n={n} id={id} d={d} u0={e.u0} u1={e.u1} />
      </>
    );
  }
  return (
    <g transform={matriz(M)} opacity={op < 1 ? red(op, 4) : undefined} style={estilo}>
      {conFiltro && <Filtro n={n} id={`${id}f`} k={cajaPintadaEn(n, hereda, t, dur, W, H, ini)} />}
      {cuerpo}
    </g>
  );
});

/** El diseño a su tamaño (px del lienzo). `t` = segundo del clip (que empieza en su `in`, `ini`), o null: todo en su sitio, sin animación. */
export const Lamina = memo(function Lamina({ l, t = null, dur = 4, ini = 0, sin = null }: { l: Documento; t?: number | null; dur?: number; ini?: number; sin?: string | null }) {
  const uid = `l${useId().replace(/\W/g, '')}`;
  useFuentes(fuentesDeLamina(l));
  const ctx = useMemo(() => ({ uid, dur, W: l.ancho, H: l.alto, ini, sin }), [uid, dur, l.ancho, l.alto, ini, sin]);
  return (
    <Ctx.Provider value={ctx}>
      <svg xmlns="http://www.w3.org/2000/svg" width={l.ancho} height={l.alto} viewBox={`0 0 ${l.ancho} ${l.alto}`} style={{ position: 'absolute', left: 0, top: 0, display: 'block', overflow: 'visible', isolation: 'isolate' }}>
        {l.nodos.map((n) => (
          <NodoVista key={n.id} n={n} t={segundo(n, null, t, dur, ini)} hereda={null} />
        ))}
      </svg>
    </Ctx.Provider>
  );
});

const pedidas = new Set<string>();
/** Un clip de tipo «diseno» en el visor o en la captura: centrado y a la escala del lienzo. */
export function DisenoEnPantalla({ g, local, dur, ini = 0, ancho, W, fijo }: { g: Grafico; local: number; dur: number; ini?: number; ancho: number; W?: number; fijo: boolean }) {
  const l = laminaDe(g) as Documento;
  const k = ancho / (W ?? l.ancho);
  const caja = cajaVisible(l);
  // En la captura se espera a las imágenes antes de fotografiar.
  useLayoutEffect(() => {
    if (!fijo) return;
    for (const id of mediosDeLamina(l)) {
      const url = urlDe(id);
      if (!url || pedidas.has(url)) continue;
      pedidas.add(url);
      const im = new Image();
      im.src = url;
      esperarTambien(im.decode().catch(() => {}));
    }
  }, [l, fijo]);
  return (
    <div style={{ position: 'absolute', left: `calc(50% - ${(l.ancho * k) / 2}px)`, top: `calc(50% - ${(l.alto * k) / 2}px)`, width: l.ancho, height: l.alto, transformOrigin: '0 0', transform: k === 1 ? undefined : `scale(${k})` }}>
      <Lamina l={l} t={local} dur={dur} ini={ini} />
      {caja && <div data-caja="" style={{ position: 'absolute', left: caja.x, top: caja.y, width: caja.w, height: caja.h }} />}
    </div>
  );
}

/** Miniatura de unos nodos (elementos guardados y plantillas), encajada en una caja de `ancho`×`alto`. */
export function Miniatura({ l, ancho, alto }: { l: Documento; ancho: number; alto: number }) {
  const k = cajaVisible(l) ?? { x: 0, y: 0, w: l.ancho, h: l.alto };
  const s = Math.min((ancho - 16) / Math.max(1, k.w), (alto - 16) / Math.max(1, k.h), 1);
  return (
    <div style={{ position: 'relative', width: ancho, height: alto, overflow: 'hidden', pointerEvents: 'none' }}>
      <div style={{ position: 'absolute', left: (ancho - k.w * s) / 2 - k.x * s, top: (alto - k.h * s) / 2 - k.y * s, width: l.ancho, height: l.alto, transformOrigin: '0 0', transform: `scale(${s})` }}>
        <Lamina l={l} />
      </div>
    </div>
  );
}
