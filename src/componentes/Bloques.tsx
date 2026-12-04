// Subtítulos en bloques (estilo inmobiliaria, calcado de las referencias):
// - Palabra suelta: pequeña, fina, blanca, a la altura del pecho; entra borrosa en 0,1 s.
// - Bloque: frase apilada en líneas (pequeña / grande / clave a color), detrás de la persona.
//   Cada palabra entra cuando se dice (de borrosa a nítida, deslizándose) y al final cada
//   línea sale hacia un lado con desenfoque de movimiento.
// Todo depende solo del tiempo, así que la exportación (que fotografía esta capa) sale igual.
import { tiemposDePalabras } from '../../shared/modelo.mjs';
import type { Clip, Diseno, EstiloTexto, LineaDiseno } from '../tipos';

const SANS = '"Helvetica Neue", Helvetica, Arial, sans-serif';
const SERIF = '"Bodoni 72", Didot, "Times New Roman", serif';
const ENTRA = 0.1; // s que tarda una palabra en entrar
const SALE = 0.15; // s que tarda un bloque en salir

/** Tinte del negativo: el texto enseña el vídeo invertido y se tiñe de este color. */
export const TONOS = { azul: '#1E78FF', naranja: '#FF6A00' } as const;
export const tinteDe = (l: LineaDiseno) => (l.tono ? TONOS[l.tono] : l.color || TONOS.azul);

/** Tamaño elegido a mano, en veces el tamaño base del estilo. */
export const TAMANOS = { pequeno: 0.78, mediano: 1.5, grande: 2.5, enorme: 3.25, mega: 5 } as const;

const lim = (x: number) => Math.max(0, Math.min(1, x));
const suave = (x: number) => 1 - (1 - x) * (1 - x);

/** Tamaño (px sobre 1080 de ancho) y forma de cada tipo de línea. */
function forma(l: LineaDiseno, e: EstiloTexto) {
  let f = formaBase(l, e);
  // Serif y cursiva valen para cualquier línea (no solo la clave); la fuente elegida manda.
  if (l.serif && l.tipo !== 'clave') f = { ...f, fuente: SERIF, peso: l.tipo === 'pequena' ? 500 : 700, esp: -0.02 };
  f = { ...f, cursiva: l.cursiva ?? (!!l.serif || f.cursiva) };
  if (l.tam) f = { ...f, px: (e.tamano || 66) * TAMANOS[l.tam] };
  if (l.peso) f = { ...f, peso: l.peso };
  return l.fuente ? { ...f, fuente: `"${l.fuente}", ${l.serif ? SERIF : SANS}` } : f;
}
function formaBase(l: LineaDiseno, e: EstiloTexto) {
  const base = e.tamano || 66;
  if (l.tipo === 'pequena') return { px: base * 0.78, peso: 500, esp: -0.01, alto: 1.05, fuente: SANS, cursiva: false };
  if (l.tipo === 'grande') return { px: base * 2.5, peso: 700, esp: -0.055, alto: 0.9, fuente: SANS, cursiva: false };
  return l.serif
    ? { px: base * 3.1, peso: 700, esp: -0.03, alto: 0.95, fuente: SERIF, cursiva: true }
    : { px: base * 3.25, peso: 700, esp: -0.06, alto: 0.9, fuente: SANS, cursiva: false };
}

let lienzoMedida: CanvasRenderingContext2D | null = null;
function anchoTexto(t: string, f: ReturnType<typeof forma>) {
  lienzoMedida ||= document.createElement('canvas').getContext('2d');
  const g = lienzoMedida!;
  g.font = `${f.cursiva ? 'italic ' : ''}${f.peso} 100px ${f.fuente}`;
  return g.measureText(t).width / 100 + Math.max(0, t.length - 1) * f.esp;
}

/** Filtros SVG de desenfoque horizontal (movimiento), en px de pantalla. */
export function FiltrosMovimiento() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
      <defs>
        {Array.from({ length: 12 }, (_, i) => (
          <filter key={i} id={`mov-${i + 1}`} x="-50%" y="-20%" width="200%" height="140%">
            <feGaussianBlur stdDeviation={`${(i + 1) * 2.5} ${(i + 1) * 0.35}`} />
          </filter>
        ))}
      </defs>
    </svg>
  );
}
/** Desenfoque de movimiento de `px` píxeles como filtro CSS (los niveles van de 2,5 en 2,5). */
const mov = (px: number) => {
  const n = Math.round(px / 2.5);
  return n >= 1 ? `url(#mov-${Math.min(12, n)})` : '';
};

/** Palabra suelta pequeña (lo que no va en bloque). */
export function PalabraSuelta({ c, e, local, escala }: { c: Clip; e: EstiloTexto; local: number; escala: number }) {
  const a = suave(lim(local / ENTRA));
  const s = 1 - lim((local - (c.dur - 0.06)) / 0.06);
  return (
    <div
      className="texto-en-pantalla"
      style={{
        top: `${(e.suelta?.y ?? e.posicionY ?? 0.48) * 100}%`,
        width: '90%',
        fontFamily: e.suelta?.fuente ? `"${e.suelta.fuente}", ${SANS}` : SANS,
        fontWeight: e.suelta?.peso ?? 300,
        fontSize: (e.tamano || 66) * (e.suelta?.escala ?? 0.66) * escala,
        letterSpacing: '-0.01em',
        color: '#fff',
        textShadow: `0 ${2 * escala}px ${10 * escala}px rgba(0,0,0,.35)`,
        transform: `translate(-50%, -50%) translateX(${(1 - a) * -6 * escala}px)`,
        opacity: a * s,
        filter: mov((1 - a) * 12 * escala) || undefined,
        lineHeight: 1.1,
      }}
    >
      {(c.texto || '').replace(/\*/g, '')}
    </div>
  );
}

/** Bloque apilado. `ancho` = ancho del lienzo en px. */
export function Bloque({ c, e, local, ancho, alto, parte, tinte, capa }: { c: Clip; e: EstiloTexto; local: number; ancho: number; alto: number; parte?: 'normal' | 'negativo'; tinte?: boolean | string; capa?: 'detras' | 'delante' }) {
  const d = c.diseno as Diseno;
  const escala = ancho / 1080;
  const ps = tiemposDePalabras(c) as { t: string; s: number }[];
  const salida = suave(lim((local - (c.dur - SALE)) / SALE));
  // Toda la frase palabra a palabra: solo se ve la última palabra que ha entrado del bloque.
  const todaUna = d.lineas.length > 0 && d.lineas.every((l) => l.unaAUna);
  let global = 0;
  ps.forEach((p, j) => p.s <= local + 1e-3 && (global = j));
  let k = 0;
  const lineas = d.lineas.map((l, i) => {
    const inicio = k;
    const palabras = ps.slice(k, k + l.n);
    k += l.n;
    const f = forma(l, e);
    // Palabra a palabra: solo se ve la última que ha entrado (la línea mide lo que esa palabra).
    let activa = 0;
    palabras.forEach((p, j) => p.s <= local + 1e-3 && (activa = j));
    if (todaUna && (global < inicio || global >= inicio + l.n)) return null;
    const visibles = l.unaAUna ? [palabras[activa]].filter(Boolean) : palabras;
    const texto = visibles.map((p) => p.t.replace(/\*/g, '')).join(' ');
    const mostrado = l.mayus ? texto.toUpperCase() : texto;
    // Que quepa: como mucho el 92 % del ancho.
    // Mega puede ocupar casi todo el ancho (96 %); el resto, el 80 %.
    const px = Math.min(f.px, (1080 * (l.tam === 'mega' ? 0.96 : 0.8)) / Math.max(0.1, anchoTexto(mostrado, f) + (visibles.length - 1) * 0.22)) * escala;
    // Salida: arriba a la izquierda, la siguiente a la derecha, la tercera hacia abajo.
    const dir = i % 3;
    const dx = dir === 0 ? -1 : dir === 1 ? 1 : 0;
    const desp = salida * 0.5 * ancho;
    const color = l.tipo === 'clave' ? l.color || e.colorDestacado || '#FF7A1A' : l.color || '#FFFFFF';
    const brillo = l.tipo === 'clave' && l.brillo ? `drop-shadow(0 0 ${0.05 * px}px ${color}) drop-shadow(0 0 ${0.2 * px}px ${color})` : '';
    const sombra = l.tipo === 'pequena' ? `drop-shadow(0 ${2 * escala}px ${6 * escala}px rgba(0,0,0,.35))` : `drop-shadow(0 ${4 * escala}px ${14 * escala}px rgba(0,0,0,.25))`;
    const degradado = l.tipo === 'clave' && l.color2;
    // Negativo: el color se mezcla en modo diferencia con el vídeo; sin trazo, sombra ni brillo.
    const neg = l.negativo ?? (l.tipo !== 'pequena' && !!e.negativo);
    const oculta = (parte && (parte === 'negativo') !== neg) || (capa && (capa === 'delante') !== !!(l.delante ?? c.delante));
    return (
      <div
        key={i}
        style={{
          fontFamily: f.fuente,
          fontWeight: f.peso,
          fontStyle: f.cursiva ? 'italic' : 'normal',
          fontSize: px,
          letterSpacing: `${f.esp}em`,
          lineHeight: f.alto,
          whiteSpace: 'nowrap',
          transform: `translate(${dx * desp}px, ${dir === 2 ? salida * 0.12 * alto : 0}px)`,
          opacity: 1 - salida * 0.9,
          visibility: oculta ? 'hidden' : undefined,
          color: neg ? (typeof tinte === 'string' ? tinte : tinte ? tinteDe(l) : '#FFFFFF') : undefined,
          filter: [mov(salida * 30 * escala * (dx ? 1 : 0.4)), neg ? '' : brillo, neg ? '' : sombra].filter(Boolean).join(' ') || undefined,
        }}
      >
        {palabras.map((p, j) => {
          const g = inicio + j;
          const finP = c.finPalabras?.[g];
          // Entra en su tiempo; si tiene final propio, se va ahí (fundido corto).
          const a = suave(lim((local - p.s) / ENTRA)) * (finP != null ? 1 - lim((local - finP) / 0.08) : 1);
          const t = l.mayus ? p.t.toUpperCase() : p.t;
          const dp = c.desplazaPalabras?.[g];
          if (l.unaAUna && j !== activa) return <span key={j} data-palabra={g} style={{ display: 'none' }} />;
          return (
            <span
              key={j}
              data-palabra={g}
              style={{
                display: 'inline-block',
                opacity: a,
                transform: `${dp ? `translate(${dp.x * ancho}px, ${dp.y * alto}px) ` : ''}translateX(${(1 - a) * -0.22}em)`,
                filter: mov((1 - a) * 18 * escala) || undefined,
                marginRight: !l.unaAUna && j < palabras.length - 1 ? '0.22em' : 0,
                ...(neg
                  ? { color: typeof tinte === 'string' ? tinte : tinte ? tinteDe(l) : '#FFFFFF' }
                  : degradado
                  ? {
                      backgroundImage: `linear-gradient(100deg, ${l.color}, ${l.color2}, ${l.color})`,
                      backgroundSize: '220% 100%',
                      backgroundPosition: `${(local * 45) % 220}% 0`,
                      WebkitBackgroundClip: 'text',
                      backgroundClip: 'text',
                      color: 'transparent',
                    }
                  : { color }),
              }}
            >
              {t.replace(/\*/g, '')}
            </span>
          );
        })}
      </div>
    );
  });
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top: `${d.y * 100}%`, display: 'flex', justifyContent: 'center' }}>
      <div style={{ display: 'inline-flex', flexDirection: 'column', alignItems: d.alinear === 'izquierda' ? 'flex-start' : 'center' }}>{lineas}</div>
    </div>
  );
}
