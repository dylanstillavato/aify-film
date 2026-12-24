// Subtítulos en bloques (estilo inmobiliaria, calcado de las referencias):
// - Palabra suelta: pequeña, fina, blanca, a la altura del pecho; entra borrosa en 0,1 s.
// - Bloque: frase apilada en líneas (pequeña / grande / clave a color), detrás de la persona.
//   Cada palabra entra cuando se dice (de borrosa a nítida, deslizándose) y al final cada
//   línea sale hacia un lado con desenfoque de movimiento.
// Todo depende solo del tiempo, así que la exportación (que fotografía esta capa) sale igual.
import { cloneElement } from 'react';
import { tiemposDePalabras } from '../../shared/modelo.mjs';
import { atras, cfgProfundidad, colgada } from '../../shared/profundidad.mjs';
import { cssPalabra } from '../../shared/palabras.mjs';
import type { AnimTexto, Clip, Diseno, EfectoTexto, EstiloTexto, LineaDiseno } from '../tipos';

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
/** Se pasa un poco y vuelve (rebote). */
const rebote = (x: number) => {
  const c = 1.9;
  return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2);
};

/** Estilo de una palabra que está entrando (`a` = 0 → 1). */
function entrada(a: number, an: AnimTexto | undefined, escala: number): React.CSSProperties {
  const tipo = an?.entra ?? 'desliza';
  const s = suave(a);
  switch (tipo) {
    case 'fundido':
      return { opacity: s };
    case 'pop':
      return { opacity: lim(a * 3), transform: `scale(${0.4 + 0.6 * rebote(lim(a))})` };
    case 'sube':
      return { opacity: s, transform: `translateY(${(1 - s) * 0.6}em)` };
    case 'baja':
      return { opacity: s, transform: `translateY(${(1 - s) * -0.6}em)` };
    case 'zoom':
      return { opacity: s, transform: `scale(${1.8 - 0.8 * s})`, filter: blur((1 - s) * 10 * escala) };
    case 'encoge':
      return { opacity: s, transform: `scale(${1.8 - 0.8 * s})` };
    case 'golpe':
      return { opacity: a > 0 ? 1 : 0 };
    default:
      return { opacity: s, transform: `translateX(${(1 - s) * -0.22}em)`, filter: mov((1 - s) * 18 * escala) || undefined };
  }
}
/**
 * Sombra o resplandor exterior elegido a mano (filtro CSS). `px` = tamaño de la letra en pantalla.
 * Devuelve null si no se ha elegido (y entonces va el de siempre).
 */
export function filtroEfecto(ef: EfectoTexto | undefined, px: number): string | null {
  if (!ef) return null;
  if (ef.tipo === 'ninguno') return '';
  const f = ef.fuerza ?? 0.5;
  if (ef.tipo === 'sombra') {
    const c = ef.color || '#000000';
    const a = Math.round(Math.min(1, 0.35 + f * 0.6) * 255).toString(16).padStart(2, '0');
    return `drop-shadow(0 ${(0.02 + f * 0.06) * px}px ${(0.04 + f * 0.18) * px}px ${c}${a})`;
  }
  const c = ef.color || '#FFFFFF';
  return `drop-shadow(0 0 ${(0.03 + f * 0.06) * px}px ${c}) drop-shadow(0 0 ${(0.08 + f * 0.3) * px}px ${c})`;
}
const blur = (px: number) => (px > 0.3 ? `blur(${px.toFixed(1)}px)` : undefined);

/** Estilo de una línea del bloque al salir (`s` = 0 → 1); `i` = qué línea. */
function salidaLinea(s: number, an: AnimTexto | undefined, i: number, ancho: number, alto: number, escala: number): { transform: string; opacity: number; filtro: string } {
  const tipo = an?.sale ?? 'lados';
  switch (tipo) {
    case 'fundido':
      return { transform: 'none', opacity: 1 - s, filtro: '' };
    case 'sube':
      return { transform: `translateY(${-s * 0.12 * alto}px)`, opacity: 1 - s, filtro: '' };
    case 'baja':
      return { transform: `translateY(${s * 0.12 * alto}px)`, opacity: 1 - s, filtro: '' };
    case 'encoge':
      return { transform: `scale(${1 - 0.7 * s})`, opacity: 1 - s, filtro: '' };
    case 'zoom':
      return { transform: `scale(${1 + 0.8 * s})`, opacity: 1 - s, filtro: blur(s * 12 * escala) || '' };
    case 'corte':
      return { transform: 'none', opacity: 1, filtro: '' };
    default: {
      // Arriba a la izquierda, la siguiente a la derecha, la tercera hacia abajo.
      const dir = i % 3;
      const dx = dir === 0 ? -1 : dir === 1 ? 1 : 0;
      return {
        transform: `translate(${dx * s * 0.5 * ancho}px, ${dir === 2 ? s * 0.12 * alto : 0}px)`,
        opacity: 1 - s * 0.9,
        filtro: mov(s * 30 * escala * (dx ? 1 : 0.4)),
      };
    }
  }
}
export const tEntra = (c: Clip) => c.anim?.tEntra ?? ENTRA;
export const tSale = (c: Clip) => (c.anim?.sale === 'corte' ? 0.001 : c.anim?.tSale ?? SALE);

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
  const a = lim(local / tEntra(c));
  const fueraS = lim((local - (c.dur - (c.anim ? tSale(c) : 0.06))) / (c.anim ? tSale(c) : 0.06));
  const en = entrada(a, c.anim, escala);
  const fuera = c.anim ? salidaLinea(fueraS, c.anim, 2, 1080 * escala, 1920 * escala, escala) : { transform: 'none', opacity: 1 - fueraS, filtro: '' };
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
        textShadow: c.efecto ? undefined : `0 ${2 * escala}px ${10 * escala}px rgba(0,0,0,.35)`,
        transform: `translate(-50%, -50%) ${fuera.transform === 'none' ? '' : fuera.transform} ${en.transform || ''}`,
        opacity: Number(en.opacity ?? 1) * fuera.opacity,
        filter: [en.filter, fuera.filtro, filtroEfecto(c.efecto, (e.tamano || 66) * (e.suelta?.escala ?? 0.66) * escala)].filter(Boolean).join(' ') || undefined,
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
  const salida = suave(lim((local - (c.dur - tSale(c))) / tSale(c)));
  // Toda la frase palabra a palabra: solo se ve la última palabra que ha entrado del bloque.
  const todaUna = d.lineas.length > 0 && d.lineas.every((l) => l.unaAUna);
  let global = 0;
  ps.forEach((p, j) => p.s <= local + 1e-3 && (global = j));
  // Se queda atrás al alejarse: cada palabra, a su profundidad (escala y desenfoque según cuándo se dijo).
  const prof = cfgProfundidad(c);
  const ts = ps.map((p) => p.s);
  const fondo = (s: number) => (prof ? atras(prof, ts, s, local) : { escala: 1, blur: 0 });
  const encogido: number[] = []; // px que pierde de alto cada línea: las de encima bajan eso y el bloque sigue junto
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
    const sal = salidaLinea(salida, c.anim, i, ancho, alto, escala);
    const color = l.tipo === 'clave' ? l.color || e.colorDestacado || '#FF7A1A' : l.color || '#FFFFFF';
    const brillo = l.tipo === 'clave' && l.brillo ? `drop-shadow(0 0 ${0.05 * px}px ${color}) drop-shadow(0 0 ${0.2 * px}px ${color})` : '';
    const sombra = l.tipo === 'pequena' ? `drop-shadow(0 ${2 * escala}px ${6 * escala}px rgba(0,0,0,.35))` : `drop-shadow(0 ${4 * escala}px ${14 * escala}px rgba(0,0,0,.25))`;
    const degradado = l.tipo === 'clave' && l.color2;
    // Negativo: el color se mezcla en modo diferencia con el vídeo; sin trazo, sombra ni brillo.
    const neg = l.negativo ?? (l.tipo !== 'pequena' && !!e.negativo);
    if (prof && !c.profundidad?.camino) encogido[i] = palabras.length ? px * f.alto * (1 - Math.max(...palabras.map((p) => fondo(p.s).escala))) : 0;
    // Principio de cada palabra dentro de la línea y ancho de la línea (px): encogen hacia el lado en que está alineado el bloque.
    const anchos = prof ? visibles.map((p) => anchoTexto((l.mayus ? p.t.toUpperCase() : p.t).replace(/\*/g, ''), f) * px) : [];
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
          transform: sal.transform,
          opacity: sal.opacity,
          visibility: oculta ? 'hidden' : undefined,
          color: neg ? (typeof tinte === 'string' ? tinte : tinte ? tinteDe(l) : '#FFFFFF') : undefined,
          filter: [sal.filtro, ...(neg ? [] : (() => { const ef = filtroEfecto(l.efecto, px); return ef === null ? [brillo, sombra] : [ef]; })())].filter(Boolean).join(' ') || undefined,
        }}
      >
        {palabras.map((p, j) => {
          const g = inicio + j;
          const finP = c.finPalabras?.[g];
          // Entra en su tiempo; si tiene final propio, se va ahí (fundido corto).
          const a = lim((local - p.s) / tEntra(c));
          const quita = finP != null ? 1 - lim((local - finP) / 0.08) : 1;
          const en = entrada(a, c.anim, escala);
          const t = l.mayus ? p.t.toUpperCase() : p.t;
          const dp = c.desplazaPalabras?.[g];
          // Tamaño y giro de esta palabra sola (⌘T con ella elegida), alrededor de su centro.
          const suya = cssPalabra(dp);
          let lejos = '';
          let borroso: string | undefined;
          if (prof) {
            const q = fondo(p.s);
            const w = l.unaAUna ? anchos[0] ?? 0 : anchos[j];
            const antes = l.unaAUna ? 0 : anchos.slice(0, j).reduce((x, y) => x + y + 0.22 * px, 0);
            const linea = l.unaAUna ? w : anchos.reduce((x, y) => x + y, 0) + (anchos.length - 1) * 0.22 * px;
            const ox = (d.alinear === 'izquierda' ? 0 : linea / 2) - antes - w / 2;
            const oy = (px * f.alto) / 2;
            const camino = c.profundidad?.camino;
            if (camino) {
              // Pegada al fondo de la calle: encoge sobre su centro y se mueve con él.
              const v = colgada(camino, g, p.s, local);
              const kx = camino.k || 1;
              if (local > p.s) lejos = `translate(${((v.dx * ancho) / kx).toFixed(2)}px, ${((v.dy * alto) / kx).toFixed(2)}px) scale(${v.escala.toFixed(4)}) `;
            } else if (q.escala < 0.9999) lejos = `translate(${(ox * (1 - q.escala)).toFixed(3)}px, ${(oy * (1 - q.escala)).toFixed(3)}px) scale(${q.escala.toFixed(5)}) `;
            // El desenfoque es el de su profundidad: ampliada a mano no se ve más borrosa.
            const b = (q.blur * (alto / 1080)) / (dp?.escala || 1);
            borroso = b > 0.05 ? `blur(${b.toFixed(2)}px)` : undefined;
          }
          // Sin lo de la entrada (la caja de ⌘T mide la palabra ya en su sitio).
          const reposo = `${dp ? `translate(${dp.x * ancho}px, ${dp.y * alto}px) ` : ''}${lejos}${suya}`;
          if (l.unaAUna && j !== activa) return <span key={j} data-palabra={g} style={{ display: 'none' }} />;
          return (
            <span
              key={j}
              data-palabra={g}
              data-reposo={a < 1 ? reposo : undefined}
              style={{
                display: 'inline-block',
                opacity: Number(en.opacity ?? 1) * quita,
                transform: `${reposo}${en.transform || ''}` || undefined,
                filter: [en.filter, borroso].filter(Boolean).join(' ') || undefined,
                marginRight: !l.unaAUna && j < palabras.length - 1 ? '0.22em' : 0,
                ...(neg
                  ? { color: typeof tinte === 'string' ? tinte : tinte ? tinteDe(l) : '#FFFFFF' }
                  : l.liquido
                  ? {
                      // Texto líquido: cristal irisado con un reflejo que se desliza.
                      backgroundImage: 'linear-gradient(115deg, #ffffff 0%, #dce6ff 18%, #9fb8ff 34%, #f6e8ff 50%, #ffffff 62%, #b9ccff 78%, #ffffff 100%)',
                      backgroundSize: '260% 100%',
                      backgroundPosition: `${(local * 60) % 260}% 0`,
                      WebkitBackgroundClip: 'text',
                      backgroundClip: 'text',
                      color: 'transparent',
                      opacity: Number(en.opacity ?? 1) * quita * 0.94,
                    }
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
  if (prof) {
    // De abajo arriba: cada línea baja lo que han encogido las de debajo.
    let baja = 0;
    for (let i = lineas.length - 1; i >= 0; i--) {
      const x = lineas[i];
      if (x && baja > 0.01) lineas[i] = cloneElement(x, { style: { ...x.props.style, transform: `translateY(${baja.toFixed(3)}px) ${x.props.style.transform === 'none' ? '' : x.props.style.transform}` } });
      baja += encogido[i] ?? 0;
    }
  }
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top: `${d.y * 100}%`, display: 'flex', justifyContent: 'center' }}>
      <div style={{ display: 'inline-flex', flexDirection: 'column', alignItems: d.alinear === 'izquierda' ? 'flex-start' : 'center' }}>{lineas}</div>
    </div>
  );
}
