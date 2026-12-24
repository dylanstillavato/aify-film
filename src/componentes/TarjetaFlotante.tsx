// Tarjeta flotante (estilo Mejuto): tarjeta casi negra con un poco de perspectiva que entra desde
// la izquierda con desenfoque de movimiento (o sale de una píldora), flota mientras está y se llena
// línea a línea: el icono de acento hace pop y el texto entra palabra a palabra, de desenfocado a
// nítido, cuando se dice. La matemática está en shared/tarjeta.mjs; aquí solo se pinta.
//
// Va en la capa de textos y gráficos, que la exportación fotografía fotograma a fotograma: lo que
// ves en el visor es lo que sale. Las imágenes (logo e iconos propios) llevan `data-efecto` para
// que la captura espere a que carguen.
import type { Clip, Grafico } from '../tipos';
import { FORMATOS } from '../../shared/modelo.mjs';
import {
  COLORES_TARJETA,
  abiertaLinea,
  cuentaTarjeta,
  desenfoqueMovimiento,
  estadoIcono,
  estadoPalabra,
  estadoPalabraSube,
  deriveTarjeta,
  estadoTarjeta,
  flotar,
  leerLineas,
  lineaTitulo,
  numTarjeta,
  palabras,
  tiemposDeLinea,
  tiemposIconos,
} from '../../shared/tarjeta.mjs';
import { textoContando } from '../../shared/contador.mjs';
import { useUrl } from './Efectos';
import { proyectoPintado } from './Documental';

/** Iconos rellenos de 24×24 (formas de Material Icons, licencia Apache 2.0). */
export const FORMAS_ICONO: Record<string, { d: string; nombre: string; parImpar?: boolean }> = {
  casa: { nombre: 'Casa', d: 'M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z' },
  cubiertos: { nombre: 'Cubiertos', d: 'M11 9H9V2H7v7H5V2H3v7c0 2.12 1.66 3.84 3.75 3.97V22h2.5v-9.03C11.34 12.84 13 11.12 13 9V2h-2v7zm5-3v8h2.5v8H21V2c-2.76 0-5 2.24-5 4z' },
  calendario: { nombre: 'Calendario', d: 'M19 4h-1V2h-2v2H8V2H6v2H5c-1.11 0-2 .9-2 2v14c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 16H5V10h14v10zM7 12h5v5H7z' },
  telefono: { nombre: 'Teléfono', d: 'M6.62 10.79c1.44 2.83 3.76 5.14 6.59 6.59l2.2-2.2c.27-.27.67-.36 1.02-.24 1.12.37 2.33.57 3.57.57.55 0 1 .45 1 1V20c0 .55-.45 1-1 1-9.39 0-17-7.61-17-17 0-.55.45-1 1-1h3.5c.55 0 1 .45 1 1 0 1.25.2 2.45.57 3.57.11.35.03.74-.25 1.02l-2.2 2.2z' },
  grafico: { nombre: 'Gráfico', d: 'M4 20V10h4v10H4zm6 0V4h4v16h-4zm6 0v-7h4v7h-4z' },
  check: { nombre: 'Hecho', d: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z' },
  rayo: { nombre: 'Rayo', d: 'M7 2v11h3v9l7-12h-4l4-8z' },
  usuario: { nombre: 'Persona', d: 'M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z' },
  mensaje: { nombre: 'Mensaje', d: 'M20 2H4c-1.1 0-1.99.9-1.99 2L2 22l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2z' },
  dinero: { nombre: 'Dinero', d: 'M15 18.5c-2.51 0-4.68-1.42-5.76-3.5H15l1-2H8.58c-.05-.33-.08-.66-.08-1s.03-.67.08-1H15l1-2H9.24C10.32 6.92 12.5 5.5 15 5.5c1.61 0 3.09.59 4.23 1.57L21 5.3C19.41 3.87 17.3 3 15 3c-3.92 0-7.24 2.51-8.48 6H3l-1 2h4.06c-.04.33-.06.66-.06 1s.02.67.06 1H3l-1 2h4.52c1.24 3.49 4.56 6 8.48 6 2.31 0 4.41-.87 6-2.3l-1.78-1.77c-1.13.98-2.6 1.57-4.22 1.57z' },
  libro: { nombre: 'Libro', d: 'M21 5c-1.11-.35-2.33-.5-3.5-.5-1.95 0-4.05.4-5.5 1.5-1.45-1.1-3.55-1.5-5.5-1.5S2.45 4.9 1 6v14.65c0 .25.25.5.5.5.1 0 .15-.05.25-.05C3.1 20.45 5.05 20 6.5 20c1.95 0 4.05.4 5.5 1.5 1.35-.85 3.8-1.5 5.5-1.5 1.65 0 3.35.3 4.75 1.05.1.05.15.05.25.05.25 0 .5-.25.5-.5V6c-.6-.45-1.25-.75-2-1zm0 13.5c-1.1-.35-2.3-.5-3.5-.5-1.7 0-4.15.65-5.5 1.5V8c1.35-.85 3.8-1.5 5.5-1.5 1.2 0 2.4.15 3.5.5v11.5z' },
  reloj: { nombre: 'Reloj', d: 'M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10 10-4.5 10-10S17.5 2 12 2zm4.2 14.2L11 13V7h1.5v5.2l4.5 2.7-.8 1.3z' },
  estrella: { nombre: 'Estrella', d: 'M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z' },
  corazon: { nombre: 'Corazón', d: 'M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z' },
  ubicacion: { nombre: 'Ubicación', d: 'M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5z' },
  megafono: { nombre: 'Megáfono', d: 'M18 11v2h4v-2h-4zm-2 6.61c.96.71 2.21 1.65 3.2 2.39.4-.53.8-1.07 1.2-1.6-.99-.74-2.24-1.68-3.2-2.4-.4.54-.8 1.08-1.2 1.61zM20.4 5.6c-.4-.53-.8-1.07-1.2-1.6-.99.74-2.24 1.68-3.2 2.4.4.53.8 1.07 1.2 1.6.96-.72 2.21-1.65 3.2-2.4zM4 9c-1.1 0-2 .9-2 2v2c0 1.1.9 2 2 2h1v4h2v-4h1l5 3V6L8 9H4zm11.5 3c0-1.33-.58-2.53-1.5-3.35v6.69c.92-.81 1.5-2.01 1.5-3.34z' },
  diana: { nombre: 'Diana', parImpar: true, d: 'M12 2a10 10 0 1 0 0 20a10 10 0 1 0 0-20zm0 4a6 6 0 1 1 0 12a6 6 0 1 1 0-12zm0 3a3 3 0 1 0 0 6a3 3 0 1 0 0-6z' },
  lista: { nombre: 'Lista', d: 'M3 13h2v-2H3v2zm0 4h2v-2H3v2zm0-8h2V7H3v2zm4 4h14v-2H7v2zm0 4h14v-2H7v2zM7 7v2h14V7H7z' },
  camara: { nombre: 'Cámara', d: 'M17 10.5V7c0-.55-.45-1-1-1H4c-.55 0-1 .45-1 1v10c0 .55.45 1 1 1h12c.55 0 1-.45 1-1v-3.5l4 4v-11l-4 4z' },
};

/** Un icono: de la lista (relleno del color de acento) o una imagen del proyecto («m:id»). */
export function IconoTarjeta({ icono, color, lado }: { icono: string; color: string; lado: number }) {
  if (icono.startsWith('m:')) return <ImagenTarjeta id={icono.slice(2)} alto={lado} ancho={lado} />;
  const f = FORMAS_ICONO[icono];
  if (!f) return <span style={{ display: 'inline-block', width: lado, height: lado }} />;
  return (
    <svg width={lado} height={lado} viewBox="0 0 24 24" style={{ display: 'block' }}>
      <path d={f.d} fill={color} fillRule={f.parImpar ? 'evenodd' : undefined} />
    </svg>
  );
}

/** Imagen del proyecto (logo o icono propio); la exportación espera a que cargue. */
function ImagenTarjeta({ id, alto, ancho }: { id: string; alto: number; ancho?: number }) {
  const url = useUrl(id);
  if (!url) return <span style={{ display: 'inline-block', width: ancho ?? alto, height: alto }} />;
  return <img src={url} alt="" data-efecto="" decoding="sync" style={{ display: 'block', height: alto, width: ancho ?? 'auto', maxWidth: alto * 4, objectFit: 'contain' }} />;
}

const SF = '-apple-system, "SF Pro Display", "SF Pro Text", system-ui, "Helvetica Neue", Helvetica, Arial, sans-serif';

/** #rrggbb + alfa → rgba(). */
function rgba(hex: string, a: number) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/** Palabras de una línea, cada una con su entrada. */
type Cuenta = { desde: number; dur: number; curva: string } | null;
function Palabras({ texto, tiempos, local, k, color, cuenta, sube }: { texto: string; tiempos: number[]; local: number; k: number; color: string; cuenta?: Cuenta; sube?: boolean }) {
  const ps = palabras(texto);
  return (
    <span style={{ whiteSpace: 'nowrap' }}>
      {ps.map((w, i) => {
        const s = sube ? estadoPalabraSube(local, tiempos[i] ?? 0) : null;
        const e = s ? { a: s.a, gris: 1, dy: 0, escala: 1, blur: 0 } : estadoPalabra(local, tiempos[i] ?? 0);
        return (
          <span key={i}>
            {i > 0 && ' '}
            <span
              style={{
                display: 'inline-block',
                color,
                opacity: e.a * e.gris,
                transform: s ? (s.dyEm > 0.002 ? `translateY(${s.dyEm.toFixed(4)}em)` : undefined) : e.dy > 0.01 || e.escala < 0.999 ? `translateY(${e.dy * k}px) scale(${e.escala})` : undefined,
                transformOrigin: '0% 80%',
                fontVariantNumeric: cuenta ? 'tabular-nums' : undefined,
                filter: e.blur > 0.15 ? `blur(${e.blur * k}px)` : undefined,
              }}
            >
              {cuenta ? textoContando(w, local, { t0: tiempos[i] ?? 0, ...cuenta }) : w}
            </span>
          </span>
        );
      })}
    </span>
  );
}

type Props = { c: Clip; local: number; ancho: number; alto?: number; fps?: number };

/** La tarjeta en el lienzo (capa entera, posición absoluta). `ancho` y `alto` = lienzo en px. */
export function TarjetaFlotante({ c, local: local0, ancho, alto: alto0, fps: fps0 }: Props) {
  const g = c.grafico as Grafico;
  const d = g.datos;
  // `fps` = 0: sin ajustar al fotograma (miniaturas del panel).
  let alto = alto0;
  let fps = fps0 || 30;
  if (alto === undefined || fps0 === undefined) {
    const p = proyectoPintado();
    const f = FORMATOS[p.formato] || { w: 16, h: 9 };
    alto ??= (ancho * f.h) / f.w;
    if (fps0 === undefined) fps = p.fps || 25;
  }
  // Al principio de su fotograma, como la exportación (que pinta cada fotograma en N/fps).
  const local = fps0 === 0 ? local0 : Math.floor((local0 + c.start) * fps + 1e-4) / fps - c.start;
  const n = (key: string, def: number) => numTarjeta(d, key, def);
  const k = (Math.min(ancho, alto) / 1080) * (g.escala ?? 1);
  const est = estadoTarjeta(local, c.dur, { entra: d.entra, sale: d.sale, durEntra: n('durEntra', 0.3), durSale: n('durSale', 0.35) });
  if (est.a <= 0.001) return null;

  const tam = n('tam', 40);
  const tamT = n('tamTitulo', 44);
  const ritmo = Math.max(0.02, n('ritmo', 0.18));
  const porPalabra = d.palabra !== 'no';
  const crece = d.crece !== 'no';
  // «Entrada de las palabras»: 'sube' = desde abajo y de gris a blanco (la referencia); si no, de desenfocada a nítida.
  const sube = d.palabraEntra === 'sube';
  const brillo = d.borde === 'brillo';
  const juntas = n('tracking', -0.005);
  const hueco = n('espacio', 0);
  const fondo = g.fondo || COLORES_TARJETA.fondo;
  const colorTexto = g.color || COLORES_TARJETA.texto;
  const acento = g.acento || COLORES_TARJETA.acento;
  const fuente = g.fuente ? `"${g.fuente}", ${SF}` : SF;
  const lineas = leerLineas(d);
  const titulo = lineaTitulo(d);
  const cuenta = cuentaTarjeta(d);
  const hayTitulo = !!(titulo.texto.trim() || d.logo);
  const tIconos = tiemposIconos(lineas, fps);
  const relleno = n('relleno', 30);
  const radio = n('radio', 40);
  const fila = tam * 1.7; // alto de cada línea
  const lado = tam * 1.4; // icono
  const filaT = tamT * 1.45;

  // Sitio: borde izquierdo y de arriba de la tarjeta; lo que recorre al entrar o salir.
  const izq = (n('x', 5) / 100) * ancho;
  const arriba = (g.y ?? 0.1) * alto;
  const largoTexto = Math.max(titulo.texto.length * 0.56 * tamT + (d.logo ? tamT * 1.6 : 0), ...lineas.map((l) => l.texto.length * 0.53 * tam + lado + tam * 0.65));
  const anchoTarjeta = (largoTexto + relleno * 5.25) * k;
  const recorridoX = izq + anchoTarjeta + 80 * k;
  const recorridoY = alto - arriba + 80 * k;
  const bx = desenfoqueMovimiento(est.vx, recorridoX / k, fps) * k;
  const by = desenfoqueMovimiento(est.vy, recorridoY / k, fps) * k;
  const fl = d.flota === 'no' ? { x: 0, y: 0, giroY: 0, giroX: 0 } : flotar(local);
  // Deriva de la referencia: nunca está quieta, se va girando muy despacio mientras se ve.
  const deriva = n('deriva', 0) * deriveTarjeta(local, c.dur);
  const sombra = Math.max(0, n('sombra', 1));
  const idMov = `tf-mov-${c.id.replace(/[^\w-]/g, '')}`;

  // Píldora (entrada y salida «pop»): la tarjeta recortada a 230 × 64 px arriba a la izquierda.
  const pw = 230 * k;
  const ph = 64 * k;
  const p = est.pildora;
  const recorte = p > 0.001 ? `inset(0 calc((100% - ${pw}px) * ${p}) calc((100% - ${ph}px) * ${p}) 0 round ${(radio + (ph / k / 2 - radio) * p) * k}px)` : undefined;

  const filaLinea = (l: { texto: string; icono: string; t: number; tiempos?: number[] }, i: number) => {
    const abierta = abiertaLinea(local, l.t, crece);
    const ic = estadoIcono(local, tIconos[i]);
    const ts = tiemposDeLinea(l, ritmo, porPalabra);
    return (
      <div key={i} style={{ height: fila * abierta * k, display: 'flex', alignItems: 'center', gap: tam * 0.65 * k }}>
        <div style={{ flex: 'none', width: lado * k, height: lado * k, opacity: ic.a, transform: `scale(${ic.escala})`, display: 'grid', placeItems: 'center' }}>
          {l.icono && <IconoTarjeta icono={l.icono} color={acento} lado={lado * k} />}
        </div>
        <Palabras texto={l.texto} tiempos={ts} local={local} k={k} color={colorTexto} cuenta={cuenta} sube={sube} />
      </div>
    );
  };

  const tsT = tiemposDeLinea(titulo, ritmo, porPalabra);
  const logo = estadoIcono(local, titulo.t);
  return (
    <div className="efecto-lleno">
      {(bx > 0.3 || by > 0.3) && (
        <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
          <filter id={idMov} x="-60%" y="-40%" width="220%" height="180%" colorInterpolationFilters="sRGB">
            <feGaussianBlur stdDeviation={`${bx.toFixed(2)} ${by.toFixed(2)}`} />
          </filter>
        </svg>
      )}
      <div
        style={{
          position: 'absolute',
          left: izq,
          top: arriba,
          opacity: est.a,
          transform: `translate(${est.dx * recorridoX + fl.x * k}px, ${est.dy * recorridoY + fl.y * k}px)`,
          filter: [bx > 0.3 || by > 0.3 ? `url(#${idMov})` : '', est.blur > 0.05 ? `blur(${(est.blur * k).toFixed(2)}px)` : ''].filter(Boolean).join(' ') || undefined,
        }}
      >
        <div style={{ perspective: `${n('perspectiva', 900) * k}px` }}>
          <div
            style={{
              transformOrigin: '30% 50%',
              transform: `rotateX(${n('giroX', 4) + fl.giroX}deg) rotateY(${n('giroY', 8) + fl.giroY + est.giro}deg) rotateZ(${n('giroZ', 1.5) + deriva}deg) scale(${est.escala})`,
              filter: sombra > 0 ? `drop-shadow(0 ${12 * k * sombra}px ${28 * k * sombra}px rgba(0,0,0,${Math.min(0.85, 0.42 * sombra)})) drop-shadow(0 ${2 * k}px ${5 * k}px rgba(0,0,0,${Math.min(0.6, 0.25 * sombra)}))` : undefined,
            }}
          >
            <div
              style={{
                position: 'relative',
                display: 'inline-flex',
                flexDirection: 'column',
                background: rgba(fondo, Math.max(0, Math.min(1, n('opacidad', 0.97)))),
                borderRadius: radio * k,
                padding: `${relleno * k}px ${n('rellenoDer', relleno * 3.4) * k}px ${relleno * k}px ${relleno * 1.85 * k}px`,
                minWidth: Math.max(pw, n('anchoMin', 0) * k),
                minHeight: ph,
                boxSizing: 'border-box',
                clipPath: recorte,
                fontFamily: fuente,
                lineHeight: 1,
                whiteSpace: 'nowrap',
              }}
            >
              {/* Borde de 1 px un poco más claro (y la caja que mide ⌘T). */}
              <div style={{ position: 'absolute', inset: 0, borderRadius: radio * k, boxShadow: brillo ? `inset 0 0 ${13 * k}px ${1.5 * k}px rgba(104,110,146,0.5), inset 0 ${-5 * k}px ${12 * k}px ${-3 * k}px rgba(150,154,180,0.42)` : `inset 0 0 0 ${Math.max(1, k)}px rgba(255,255,255,0.07)`, pointerEvents: 'none' }} />
              <div style={{ opacity: est.contenido }}>
                {hayTitulo && (
                  <div style={{ height: (filaT + tam * 0.25) * k, display: 'flex', alignItems: 'center', gap: tamT * 0.4 * k, fontSize: tamT * k, fontWeight: 800, letterSpacing: '-0.01em', paddingBottom: tam * 0.25 * k, boxSizing: 'border-box' }}>
                    {d.logo && (
                      <div style={{ flex: 'none', opacity: logo.a, transform: `scale(${logo.escala})` }}>
                        <ImagenTarjeta id={d.logo} alto={tamT * 1.1 * k} />
                      </div>
                    )}
                    {titulo.texto.trim() && <Palabras texto={titulo.texto} tiempos={tsT} local={local} k={k} color={colorTexto} cuenta={cuenta} sube={sube} />}
                  </div>
                )}
                <div style={{ fontSize: tam * k, fontWeight: n('peso', 640), letterSpacing: `${juntas}em`, wordSpacing: hueco ? `${hueco}em` : undefined }}>{lineas.map(filaLinea)}</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Miniatura del panel: la tarjeta sobre la escena de ejemplo; se anima al pasar el ratón. */
export function MuestraTarjeta({ datos, t, lado }: { datos: Record<string, string>; t: number; lado: number }) {
  const c: Clip = { id: `muestra-tarjeta-${datos.entra}`, medio: '', pista: 'g', start: 0, in: 0, dur: 4, grafico: { tipo: 'tarjetaflotante', datos, y: 0.2, escala: 2.3 } };
  return (
    <div className="muestra-efecto" style={{ width: '100%', aspectRatio: '1' }}>
      <div className="escena">
        <div className="escena-ventana" />
        <div className="escena-persona" style={{ transform: 'translateX(22%)' }}>
          <div className="cabeza" />
          <div className="cuerpo" />
        </div>
      </div>
      {t < c.dur && <TarjetaFlotante c={c} local={t} ancho={lado} alto={lado} fps={0} />}
    </div>
  );
}
