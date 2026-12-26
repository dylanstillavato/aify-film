import { CromosVentana } from './VentanaFlotante';
import { GraficoEnPantalla } from './Graficos';
import { efectoPersona } from './Efectos';
import { esRotuloDocumental } from './Documental';
import { emojiNegativo } from './Objetos';
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { fin, FORMATOS, POP, tiemposDePalabras } from '../../shared/modelo.mjs';
import { reloj, useEstado } from '../estado';
import type { Clip, EstiloTexto } from '../tipos';
import { Bloque, FiltrosMovimiento, PalabraSuelta } from './Bloques';
import { capaTexto } from '../../shared/animar-texto.mjs';
import { tieneMovimiento } from '../../shared/entradas.mjs';
import { pivoteTexto } from './Graficos';
import { conLadoForzado } from '../../shared/detras.mjs';
import { esTitulo } from '../../shared/pistas.mjs';
import { cuantas, instantes, obturadorDe, QUIETO_PX, recorridoPx } from '../../shared/borroso.mjs';
import { hayPila } from '../../shared/pila.mjs';
import { actualizarFiltro, pilaVista } from '../pilaVisor';
import { esperarTambien } from './CapaPersona';
import { porPista } from '../../shared/ventana-linea.mjs';

const cargadas = new Set<string>();
/** Fuentes pedidas que aún no han llegado. */
const cargando = new Set<Promise<unknown>>();
/** Espera a todas las letras (true si faltaba alguna: hay que volver a pintar): la captura para exportar no puede fotografiar antes (saldría la de repuesto, y las palabras medidas con ella). */
export async function esperarFuentes() {
  const faltaban = cargando.size > 0 || document.fonts.status === 'loading';
  while (cargando.size) await Promise.all(cargando);
  await document.fonts.ready;
  return faltaban;
}

/** Carga con FontFace las fuentes de archivo de la plantilla (las del sistema ya están). */
function useFuentes(estilos: EstiloTexto[]) {
  const [, repintar] = useState(0);
  useEffect(() => {
    for (const e of estilos) {
      const f = e.archivoFuente;
      if (!f || cargadas.has(f) || f.endsWith('.ttc') || (f.startsWith('/System/') && !f.endsWith('/SFNS.ttf'))) continue;
      cargadas.add(f);
      const pedida = window.film2
        .urlFuente(f)
        .then((url) => (url ? new FontFace(e.fuente, `url("${url}")`).load() : null))
        .then(
          (ff) => {
            if (!ff) return;
            (document.fonts as any).add(ff);
            repintar((x) => x + 1);
          },
          () => {},
        )
        .finally(() => cargando.delete(pedida));
      cargando.add(pedida);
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
    textTransform: e.mayusculas ? 'uppercase' : e.minusculas ? 'lowercase' : 'none',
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

/**
 * Subtítulos, títulos y gráficos activos en el cabezal. `ancho` = ancho del lienzo en px.
 * `pistas`: las que pinta, de abajo arriba (las de su tanda, shared/capas.mjs); sin él, todas las que
 * se ven. `cromos`: pistas de vídeo cuyas ventanas flotantes pintan aquí su barra y su sombra.
 * `sinTitulos`: los títulos no salen (en la exportación los quema libass).
 * `parte`: con palabras en negativo, 'normal' pinta el resto y 'negativo' solo esas (esa capa
 * se mezcla con el vídeo en modo diferencia).
 * `proyectoFijo`/`tFijo`: para pintar fuera del visor (miniaturas, exportación).
 * Cada texto lleva `data-clip` y se desplaza con su x/y (arrastrándolo en el visor).
 */
const sinReloj = () => () => {};

/**
 * Con la persona recortada, en qué capa va un subtítulo o texto: lo marcado a mano o, si no, lo
 * de su estilo (detrás si el estilo lo pide y el clip no está «delante»; si no, delante).
 */
function ladoTexto(c: Clip, e: EstiloTexto): 'detras' | 'delante' {
  if (c.detras !== undefined) return c.detras ? 'detras' : 'delante';
  return e.detras && !c.delante ? 'detras' : 'delante';
}

export function CapaTextos({ ancho, pistas: cuales, cromos, sinTitulos, parte, tinte, capa, proyectoFijo, tFijo }: { ancho: number; pistas?: string[]; cromos?: string[]; sinTitulos?: boolean; parte?: 'normal' | 'negativo'; tinte?: boolean | string; capa?: 'detras' | 'delante'; proyectoFijo?: import('../tipos').Proyecto; tFijo?: number }) {
  const delEstado = useEstado((e) => e.proyecto);
  const proyecto = proyectoFijo || delEstado;
  // Con tiempo fijo (miniaturas, exportación) no sigue al reloj: no se repinta al reproducir.
  const t = useSyncExternalStore(tFijo === undefined ? reloj.suscribir : sinReloj, () => tFijo ?? reloj.get().t);
  const est = proyecto.estilos;
  // (una vez por cambio del proyecto y no 60 por segundo: recorrer 1.500 clips en cada fotograma se notaba)
  const estilos = useMemo(() => [est.subtitulo, est.titulo, ...new Set(proyecto.clips.map((c) => c.estilo).filter(Boolean))] as EstiloTexto[], [proyecto.clips, est.subtitulo, est.titulo]);
  useFuentes(estilos);
  const escala = ancho / 1080;
  const { w: W, h: H } = FORMATOS[proyecto.formato];
  const alto = (ancho * H) / W;
  // De abajo arriba: lo de la pista de más arriba se pinta lo último, encima.
  const pistas = proyecto.pistas.filter((p) => p.tipo === 'texto' && !p.oculta && (!cuales || cuales.includes(p.id))).reverse();
  const cuerpo = (c: Clip) => {
    // El papel es del clip (un título puede estar en una pista de gráficos y sigue siendo un título).
    const titulo = !c.grafico && esTitulo(proyecto, c);
    const e = c.estilo ?? (titulo ? est.titulo : est.subtitulo);
    const local = t - c.start;
    if (titulo && sinTitulos) return null;
    // Marcado a mano: entero detrás (o entero delante) de la persona.
    const forzado = c.detras !== undefined && !!capa;
    const ladoForzado = c.detras ? 'detras' : 'delante';
    // Gráficos: siempre por delante de la persona y nunca en la capa del negativo.
    if (c.grafico) {
      // Gráficos: siempre delante de la persona. Los emojis en negativo van solo en la capa del
      // negativo (teñidos como los subtítulos); el resto, nunca en ella.
      const neg = emojiNegativo(c.grafico);
      // Efectos con la persona (muro, órbita): cada uno decide qué parte va detrás y cuál delante.
      if (forzado) {
        if (capa !== ladoForzado || (efectoPersona(c.grafico) && parte === 'negativo')) return null;
        if (efectoPersona(c.grafico)) return <GraficoEnPantalla c={c} local={local} ancho={ancho} fijo={tFijo !== undefined} />;
      } else if (efectoPersona(c.grafico)) return parte === 'negativo' ? null : <GraficoEnPantalla c={c} local={local} ancho={ancho} capa={capa} fijo={tFijo !== undefined} />;
      if ((!forzado && capa === 'detras') || ((parte === 'negativo') !== neg && parte !== undefined)) return null;
      const color = parte === 'negativo' ? (typeof tinte === 'string' ? tinte : tinte ? c.grafico.acento || '#1E78FF' : '#FFFFFF') : undefined;
      return <GraficoEnPantalla c={c} local={local} ancho={ancho} tinte={color} fijo={tFijo !== undefined} />;
    }
    if (!titulo && e.bloques) {
      if (c.diseno) return <Bloque c={forzado ? (conLadoForzado(c) as Clip) : c} e={e} local={local} ancho={ancho} alto={alto} parte={parte} tinte={tinte} capa={capa} />;
      if (capa && capa !== ladoTexto(c, e)) return null;
      return parte === 'negativo' ? null : <PalabraSuelta c={c} e={e} local={local} escala={escala} />;
    }
    if (parte === 'negativo') return null;
    if (titulo) {
      // Los títulos van por encima de la persona, salvo marcados «detrás».
      if (capa && capa !== (c.detras === true ? 'detras' : 'delante')) return null;
    } else if (capa && capa !== ladoTexto(c, e)) return null;
    const n = Math.floor(local * proyecto.fps + 1e-6);
    // Escala de este texto (como el zoom de un clip): la letra y el corte de líneas no cambian, solo crece o encoge.
    const pop = (e.animacion?.includes('pop') && n < POP.length ? POP[n] : 1) * (c.escala ?? 1);
    const texto = e.animacion?.includes('karaoke') ? <Karaoke c={c} e={e} local={local} /> : <TextoConDestacadas texto={c.texto!} e={e} />;
    if (e.caja?.franja)
      return (
        <div className="texto-en-pantalla franja" style={{ top: `${e.posicionY * 100}%`, width: '100%', background: rgba(e.caja.color, e.caja.opacidad), padding: `${0.31 * e.tamano * escala}px ${((1 - (e.ancho ?? 0.84)) / 2) * 100}%`, ...estiloCss(e, escala), transform: 'translate(-50%, -50%)' }}>
          <span style={{ display: 'inline-block', transform: `scale(${pop})` }}>{texto}</span>
        </div>
      );
    return (
      <div className="texto-en-pantalla" style={{ top: `${e.posicionY * 100}%`, width: `${(e.ancho ?? 0.84) * 100}%`, ...estiloCss(e, escala), transform: `translate(-50%, -50%) scale(${pop})` }}>
        <span
          style={
            e.caja
              ? ({ background: rgba(e.caja.color, e.caja.opacidad), padding: `${0.12}em ${0.38}em`, borderRadius: '0.16em', WebkitBoxDecorationBreak: 'clone', boxDecorationBreak: 'clone' } as React.CSSProperties)
              : undefined
          }
        >
          {texto}
        </span>
      </div>
    );
  };
  return (
    <div className="capa-textos">
      <FiltrosMovimiento />
      {/* Barra y sombra de las ventanas flotantes (debajo de los textos; fuera de la capa del
          negativo y de la de delante de la persona). */}
      {parte !== 'negativo' && capa !== 'delante' && <CromosVentana p={proyecto} t={t} ancho={ancho} solo={cromos} />}
      {pistas.map((p) => {
        const c = porPista(proyecto.clips).get(p.id)?.find((x) => t >= x.start && t < fin(x) && (x.texto || x.grafico));
        if (!c) return null;
        // Sitio, escala, giro, opacidad (con sus keyframes en este instante), transformación libre
        // sobre el recuadro guardado del texto y zoom de la escena: la misma cuenta en el visor y en la
        // captura de la exportación.
        // Los rótulos documentales giran y escalan ellos mismos (sobre lo pintado): aquí solo el sitio.
        const op = { W, H, k: ancho / W, pivote: pivoteTexto(proyecto, c), porSuCuenta: esRotuloDocumental(c.grafico) };
        const capaClip = capaTexto(proyecto, c, t, op);
        const el = cuerpo(capaClip.v as Clip);
        if (!el) return null;
        const capaDe = (transform: string, copia = false) => (
          <div
            key={p.id}
            data-clip={copia ? undefined : c.id}
            style={{
              position: 'absolute',
              inset: 0,
              transformOrigin: capaClip.origen,
              transform: transform || undefined,
              clipPath: capaClip.clip || undefined,
              opacity: capaClip.opacidad < 1 ? capaClip.opacidad : undefined,
            }}
          >
            {el}
          </div>
        );
        // Desenfoque de movimiento: la media de sus sitios mientras el obturador está abierto.
        const abierto = obturadorDe(c);
        const sitios = abierto ? sitiosBorrosos(abierto, (d) => capaTexto(proyecto, c, Math.max(c.start, t + d / proyecto.fps), op), W, H) : null;
        const capaDom = sitios ? <Media key={p.id} n={sitios.length} de={(i) => capaDe(sitios[i], i !== sitios.length >> 1)} /> : capaDe(capaClip.transform);
        // La pila de efectos, encima de todo lo suyo: el mismo filtro aquí y en la foto de la exportación.
        const conPila = (dom: React.ReactElement) =>
          !hayPila(c) ? dom : (
            <ConPila key={p.id} p={proyecto} c={c} t={t} ancho={ancho} W={W} H={H} M={capaClip.M} fijo={tFijo !== undefined}>
              {dom}
            </ConPila>
          );
        if (!tieneMovimiento(c)) return conPila(capaDom);
        // Entrada, salida o «se queda atrás»: el desenfoque va por fuera, sobre lo ya colocado (así
        // difumina también los bordes de lo recortado y no crece con la escala).
        return conPila(
          <div key={p.id} style={{ position: 'absolute', inset: 0, filter: capaClip.blur ? `blur(${capaClip.blur.toFixed(2)}px)` : undefined }}>
            {capaDom}
          </div>,
        );
      })}
    </div>
  );
}

/** Los `transform` de una capa durante una exposición, o null si no se mueve. */
function sitiosBorrosos(abierto: number, en: (d: number) => { transform: string; M: number[] }, W: number, H: number): string[] | null {
  const px = recorridoPx(en(-abierto / 2).M, en(abierto / 2).M, [W, H], W, H);
  return px < QUIETO_PX || !Number.isFinite(px) ? null : instantes(cuantas(px, 16), abierto).map((d) => en(d).transform);
}
/** La media de `n` capas iguales (potencia de 2), de dos en dos: sumar muchas muy transparentes perdería tono. */
function Media({ n, de, desde = 0 }: { n: number; de: (i: number) => React.ReactElement; desde?: number }): React.ReactElement {
  if (n === 1) return de(desde);
  const mitad = (d: number, mezcla?: 'plus-lighter') => (
    <div style={{ position: 'absolute', inset: 0, opacity: 0.5, mixBlendMode: mezcla }}>
      <Media n={n / 2} de={de} desde={d} />
    </div>
  );
  return (
    <div style={{ position: 'absolute', inset: 0, isolation: 'isolate' }}>
      {mitad(desde)}
      {mitad(desde + n / 2, 'plus-lighter')}
    </div>
  );
}

const pedidas = new Set<string>();
/** Un texto o un gráfico con su pila de efectos y sus máscaras (`M` = la matriz de su capa). En la captura (`fijo`) se espera a las imágenes del filtro. */
function ConPila({ p, c, t, ancho, W, H, M, fijo, children }: { M: number[]; p: import('../tipos').Proyecto; c: Clip; t: number; ancho: number; W: number; H: number; fijo: boolean; children: React.ReactNode }) {
  const id = `pt${useId().replace(/\W/g, '')}`;
  const svg = useRef<SVGSVGElement>(null);
  const { filtro, imagenes } = pilaVista(id, p, c, t, ancho, W, H, false, M);
  useLayoutEffect(() => {
    if (!filtro || !svg.current) return;
    actualizarFiltro(svg.current, filtro);
    for (const url of fijo ? imagenes : []) {
      if (pedidas.has(url)) continue;
      pedidas.add(url);
      const im = new Image();
      im.src = url;
      esperarTambien(im.decode().catch(() => {}));
    }
  });
  return (
    <>
      <svg ref={svg} width="0" height="0" style={{ position: 'absolute' }} aria-hidden />
      <div style={{ position: 'absolute', inset: 0, filter: filtro ? `url(#${id})` : undefined }}>{children}</div>
    </>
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

/**
 * Palabras en negativo: 1) en blanco con modo diferencia (enseña el vídeo invertido),
 * 2) en su tinte con modo color (azul o naranja, con la luz del negativo) y 3) el tinte en
 * modo trama al 45 % para que no se apague sobre fondos claros. La exportación hace lo mismo.
 */
export function CapasNegativo({ ancho, proyectoFijo, tFijo, lado, z = 40, pistas }: { ancho: number; proyectoFijo?: import('../tipos').Proyecto; tFijo?: number; lado?: 'detras' | 'delante'; z?: number; pistas?: string[] }) {
  const capa = (modo: React.CSSProperties['mixBlendMode'], tinte: boolean | string, opacidad = 1) => (
    <div style={{ position: 'absolute', inset: 0, zIndex: z, pointerEvents: 'none', mixBlendMode: modo, opacity: opacidad }}>
      <CapaTextos ancho={ancho} pistas={pistas} parte="negativo" tinte={tinte} capa={lado} proyectoFijo={proyectoFijo} tFijo={tFijo} />
    </div>
  );
  // Reproduciendo en el visor: negativo en 2 mezclas en vez de 4 (vídeo invertido × tinte), que
  // se parece mucho y pesa la mitad. Parado, al moverte por la línea de tiempo y en la
  // exportación, el negativo completo.
  const reproduciendo = useSyncExternalStore(tFijo === undefined ? reloj.suscribir : sinReloj, () => tFijo === undefined && reloj.get().reproduciendo);
  if (reproduciendo)
    return (
      <>
        {capa('difference', false)}
        {capa('multiply', true)}
      </>
    );
  // Igual que la exportación: invertido → gris → × tinte → trama del tinte al 55 %.
  return (
    <>
      {capa('difference', false)}
      {capa('saturation', '#808080')}
      {capa('multiply', true)}
      {capa('screen', true, 0.55)}
    </>
  );
}
