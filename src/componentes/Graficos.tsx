// Motion graphics (calcados de los reels de referencia): cifra entre corchetes, contador,
// gráfica de línea que se dibuja, tarjeta de comentario, etiqueta con destellos y titular serif
// con palabra destacada. Como los subtítulos, todo depende solo del tiempo local del clip, así
// que la exportación (que fotografía esta capa) sale igual que la vista previa.
import type { Clip, Grafico, Proyecto, TipoGrafico } from '../tipos';
import { FORMATOS } from '../../shared/modelo.mjs';
import { esTitulo } from '../../shared/pistas.mjs';
import { Objeto, OBJETOS } from './Objetos';
import { Efecto, esEfecto } from './Efectos';
import { TarjetaFlotante } from './TarjetaFlotante';
import { DATOS_TARJETA } from '../../shared/tarjeta.mjs';
import { conCuenta, fundidoFinal } from '../../shared/parametros-documental.mjs';
import { textoContando } from '../../shared/contador.mjs';
import { DATOS_MARCADOR } from '../../shared/marcador.mjs';
import { DATOS_LLAMADA } from '../../shared/llamada.mjs';
import { Marcador } from './Marcador';
import { GloboLlamada } from './GloboLlamada';
import { DisenoEnPantalla } from './lamina/Lamina';
import { cajaVisible, laminaDe } from '../../shared/lamina.mjs';

const SERIF = '"Hoefler Text", "Baskerville", Georgia, serif';
const SANS = '"Helvetica Neue", Helvetica, Arial, sans-serif';
const MONO = '"SF Mono", Menlo, monospace';
const AMARILLO = '#F2E14C';

const lim = (x: number) => Math.max(0, Math.min(1, x));
const suave = (x: number) => 1 - Math.pow(1 - lim(x), 3);

/** Cómo es cada tipo: nombre, duración, datos de ejemplo y altura (0-1) por defecto. */
type DefGrafico = { nombre: string; dur: number; y: number; datos: Record<string, string>; campos: [string, string][]; antiguo?: boolean; objeto?: boolean; efecto?: boolean };
// Los objetos dibujados quedan para los vídeos que ya los llevan; el catálogo ahora son emojis.
const obj = (nombre: string, texto: string): DefGrafico => ({ nombre, dur: 2.5, y: 0.3, datos: { texto }, campos: [['texto', 'Texto debajo (opcional)']], objeto: true, antiguo: true });
/** Cómo es cada tipo. Los `antiguo` siguen funcionando en los vídeos pero ya no salen en el catálogo. */
export const TIPOS_GRAFICO: Record<TipoGrafico, DefGrafico> = {
  emoji: { nombre: 'Emoji', dur: 2, y: 0.3, datos: { emoji: '🔍', texto: '', unicolor: '' }, campos: [['emoji', 'Emoji o letra'], ['texto', 'Texto debajo (opcional)']], objeto: true },
  lupa: obj('Lupa', ''),
  portatil: obj('Portátil', ''),
  movil: obj('Móvil', ''),
  casa: obj('Casa', ''),
  llave: obj('Llave', ''),
  bombilla: obj('Bombilla', ''),
  reloj: obj('Reloj', ''),
  dinero: obj('Dinero', ''),
  ubicacion: obj('Ubicación', ''),
  check: obj('Hecho', ''),
  subida: obj('Sube', ''),
  corazon: obj('Corazón', ''),
  cifra: { nombre: 'Cifra entre corchetes', dur: 2, y: 0.62, datos: { texto: '97 a 60' }, campos: [['texto', 'Texto']], antiguo: true },
  contador: {
    antiguo: true,
    nombre: 'Contador',
    dur: 2.5,
    y: 0.4,
    datos: { desde: '0', hasta: '21', etiqueta: 'puntos fuera de equilibrio', antes: '', despues: '' },
    campos: [
      ['desde', 'Desde'],
      ['hasta', 'Hasta'],
      ['antes', 'Delante (€, +…)'],
      ['despues', 'Detrás (%, k…)'],
      ['etiqueta', 'Etiqueta'],
    ],
  },
  grafica: {
    antiguo: true,
    nombre: 'Gráfica que se dibuja',
    dur: 4,
    y: 0.42,
    datos: { titulo: 'Los datos se movieron antes.', valores: '97, 81, 85, 75, 60', etiquetas: 'nov, may, ago, sep, oct' },
    campos: [
      ['titulo', 'Título'],
      ['valores', 'Valores (con comas)'],
      ['etiquetas', 'Etiquetas (con comas)'],
    ],
  },
  comentario: {
    antiguo: true,
    nombre: 'Comentario',
    dur: 3,
    y: 0.22,
    datos: { nombre: 'usuario', texto: 'Esto me ha cambiado la forma de trabajar', likes: '12', hace: 'hace 2 días' },
    campos: [
      ['nombre', 'Usuario'],
      ['texto', 'Comentario'],
      ['likes', 'Me gusta'],
      ['hace', 'Cuándo'],
    ],
  },
  flash: { nombre: 'Flash', dur: 0.35, y: 0.5, datos: {}, campos: [], efecto: true },
  flashpersona: { nombre: 'Flash en la persona', dur: 0.4, y: 0.5, datos: {}, campos: [], efecto: true },
  destello: { nombre: 'Fuga de luz', dur: 1.2, y: 0.5, datos: { direccion: 'derecha' }, campos: [['direccion', 'Hacia (derecha / izquierda)'], ['segundo', 'Segundo color (#RRGGBB; vacío: rosa)']], efecto: true },
  glitch: { nombre: 'Glitch', dur: 0.35, y: 0.5, datos: { fuerza: '1' }, campos: [['fuerza', 'Fuerza (0,5 suave … 2 fuerte)']], efecto: true },
  zoomgolpe: { nombre: 'Zoom de golpe', dur: 1.5, y: 0.5, datos: { fuerza: '1' }, campos: [['fuerza', 'Fuerza (0,5 suave … 2 fuerte)']], efecto: true },
  temblor: { nombre: 'Temblor', dur: 0.5, y: 0.5, datos: { fuerza: '1' }, campos: [['fuerza', 'Fuerza (0,5 suave … 2 fuerte)']], efecto: true },
  latido: { nombre: 'Latido', dur: 0.4, y: 0.5, datos: { fuerza: '1' }, campos: [['fuerza', 'Fuerza (0,5 suave … 2 fuerte)']], efecto: true },
  pelicula: { nombre: 'Película', dur: 5, y: 0.5, datos: { fuerza: '1' }, campos: [['fuerza', 'Fuerza (0,5 suave … 2 fuerte)']], efecto: true },
  muro: { nombre: 'Muro detrás de la persona', dur: 3, y: 0.3, datos: { medios: '', tipos: '' }, campos: [], efecto: true },
  orbita: { nombre: 'Órbita alrededor de la persona', dur: 4, y: 0.42, datos: { medios: '', tipos: '' }, campos: [], efecto: true },
  tarjeta: { nombre: 'Tarjeta', dur: 2.5, y: 0.3, datos: { medios: '', tipos: '', x: '0' }, campos: [['x', 'Sitio en horizontal (-40 izquierda … 40 derecha)']], efecto: true },
  sello: { nombre: 'Sello de logo', dur: 2, y: 0.14, datos: { medios: '', tipos: '', x: '25' }, campos: [['x', 'Sitio en horizontal (-40 izquierda … 40 derecha)']], efecto: true },
  // Vlog documental (los del vídeo 2 de Gonzalo López): rótulos y efectos de cine.
  subarriba: { nombre: 'Frase arriba', dur: 1.8, y: 0.1, datos: { texto: 'fue la mañana más dura', tam: '44', y: '118', espaciado: '0.5', sombra: '10', sombraAlfa: '150' }, campos: [['texto', 'Texto (en minúscula)'], ['tam', 'Tamaño (px a 1920)'], ['y', 'Altura (px desde arriba)']], efecto: true },
  numerogrande: { nombre: 'Número grande', dur: 2.6, y: 0.3, datos: { numero: '30', kicker: 'LLAMADAS EN FRÍO', modo: 'vlog' }, campos: [['numero', 'Número'], ['kicker', 'Línea pequeña'], ['modo', 'Modo (vlog, intro o fijo)']], efecto: true },
  dia: { nombre: 'Día', dur: 1.9, y: 0.45, datos: { dia: 'MARTES', fecha: 'MAR 15.12.2026' }, campos: [['dia', 'Día'], ['fecha', 'Fecha']], efecto: true },
  lugar: { nombre: 'Lugar · hora', dur: 3.6, y: 0.9, datos: { texto: 'OFICINA  ·  10:30' }, campos: [['texto', 'Lugar y hora']], efecto: true },
  puntos: { nombre: 'Lista de puntos', dur: 6, y: 0.4, datos: { lineas: '1. primera idea' }, campos: [['lineas', 'Líneas hasta esta (separadas con |)']], efecto: true },
  featuring: { nombre: 'Featuring con flecha', dur: 1.33, y: 0.15, datos: { kicker: 'FEATURING', linea1: 'NOMBRE', linea2: 'APELLIDO', flecha: 'si' }, campos: [['kicker', 'Línea pequeña'], ['linea1', 'Primera línea'], ['linea2', 'Segunda línea'], ['flecha', 'Flecha (si / no)']], efecto: true },
  episodio: { nombre: 'Episodio', dur: 3.33, y: 0.7, datos: { kicker: 'EPISODIO', numero: '02' }, campos: [['kicker', 'Línea pequeña'], ['numero', 'Número']], efecto: true },
  maquina: { nombre: 'Día a máquina', dur: 3, y: 0.45, datos: { texto: 'LUNES', fecha: 'LUN 14.12.2026', sale: '0.485' }, campos: [['texto', 'Texto'], ['fecha', 'Fecha']], efecto: true },
  oficina: { nombre: 'Lugar con barra', dur: 3.84, y: 0.8, datos: { etiqueta: 'OFICINA  ·  23:45', frase: 'UNA SEMANA AJETREADA', sale: '0.422' }, campos: [['etiqueta', 'Lugar y hora'], ['frase', 'Frase grande']], efecto: true },
  cabeza: { nombre: 'Subtítulo detrás de la cabeza', dur: 2, y: 0.4, datos: { palabras: 'hasta|nos|echaron|broncas', tiempos: '0|0.37|0.59|1.1' }, campos: [['palabras', 'Palabras (separadas con |)'], ['tiempos', 'Segundo en que entra cada una (|)']], efecto: true },
  terminal: { nombre: 'Subtítulos tipo terminal', dur: 2.6, y: 0.8, datos: { palabras: 'esto|se|escribe|solo', tiempos: '0.45|0.75|0.95|1.4' }, campos: [['palabras', 'Palabras (separadas con |)'], ['tiempos', 'Segundo en que entra cada una (|)'], ['frases', 'Frases: n.º de la primera palabra de cada una (|), opcional']], efecto: true },
  flashcorte: { nombre: 'Flash de corte', dur: 0.08, y: 0.5, datos: { modo: 'corte', fuerza: '1' }, campos: [['modo', 'Modo (corte o lineal)']], efecto: true },
  siluetanegro: { nombre: 'Silueta en negro', dur: 0.4, y: 0.5, datos: {}, campos: [], efecto: true },
  siluetaparpadeo: { nombre: 'Silueta que parpadea', dur: 0.12, y: 0.5, datos: {}, campos: [], efecto: true },
  bandas: { nombre: 'Bandas de cine', dur: 3, y: 0.5, datos: { alto: '138' }, campos: [['alto', 'Alto de cada banda (px a 1080)']], efecto: true },
  velonegro: { nombre: 'Entrar desde negro', dur: 0.12, y: 0.5, datos: {}, campos: [], efecto: true },
  pildora: {
    nombre: 'Etiqueta con icono',
    dur: 2.5,
    y: 0.1,
    datos: { icono: '🏥', texto: 'hospital.', x: '0' },
    campos: [
      ['icono', 'Icono (emoji)'],
      ['texto', 'Texto'],
      ['x', 'Sitio en horizontal (-40 izquierda … 40 derecha)'],
    ],
  },
  // Datos de fábrica = la referencia; se edita en su propio editor (EditorTarjeta).
  tarjetaflotante: { nombre: 'Tarjeta flotante', dur: 6, y: 0.1, datos: { ...DATOS_TARJETA }, campos: [] },
  // Estilo Mejuto (vlog de Gonzalo): se editan en su propio editor (Marcador.tsx, GloboLlamada.tsx).
  marcador: { nombre: 'Marcador de la semana', dur: 8, y: 0.06, datos: { ...DATOS_MARCADOR }, campos: [] },
  llamada: { nombre: 'Globo de llamada', dur: 4.2, y: 0.06, datos: { ...DATOS_LLAMADA }, campos: [] },
  // Hecho desde cero en el editor de diseño (src/componentes/lamina): su documento va en `grafico.lamina`.
  diseno: { nombre: 'Diseño', dur: 4, y: 0.5, datos: {}, campos: [], antiguo: true },
  etiqueta: { nombre: 'Etiqueta con destellos', dur: 2, y: 0.28, datos: { texto: 'ordenando' }, campos: [['texto', 'Texto']], antiguo: true },
  titular: { nombre: 'Titular serif', dur: 3, y: 0.2, datos: { texto: 'Cómo *piensa* el sistema' }, campos: [['texto', 'Texto (*destacada*)']], antiguo: true },
};

/** Entra (0→1) al principio y sale (1→0) en los últimos 0,2 s. */
/** Fuente y colores del gráfico (los suyos si no se han cambiado). */
function aspecto(g: Grafico, serif = true) {
  return {
    fuente: g.fuente ? `"${g.fuente}", ${serif ? SERIF : SANS}` : serif ? SERIF : SANS,
    color: g.color || '#fff',
    acento: g.acento || AMARILLO,
  };
}

function presencia(local: number, dur: number, entra = 0.25) {
  return { a: suave(local / entra), s: 1 - lim((local - (dur - 0.2)) / 0.2) };
}

function Cifra({ g, local, dur, k }: { g: Grafico; local: number; dur: number; k: number }) {
  const { a, s } = presencia(local, dur, 0.3);
  const desliza = (1 - a) * 60 * k;
  const x = aspecto(g);
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 22 * k, fontFamily: x.fuente, color: x.color, opacity: s, textShadow: `0 ${3 * k}px ${18 * k}px rgba(0,0,0,.45)` }}>
      <span style={{ fontSize: 150 * k, fontWeight: 200, transform: `translateX(${-desliza}px)`, opacity: a }}>[</span>
      <span style={{ fontSize: 118 * k, letterSpacing: '-0.02em', opacity: a, filter: a < 1 ? `blur(${(1 - a) * 10 * k}px)` : undefined, whiteSpace: 'nowrap' }}>{g.datos.texto}</span>
      <span style={{ fontSize: 150 * k, fontWeight: 200, transform: `translateX(${desliza}px)`, opacity: a }}>]</span>
    </div>
  );
}

/** Número escrito a la española: «684.000» = 684000, «12,5» = 12.5, «1.250,75» = 1250.75. */
export function numero(x: unknown) {
  let t = String(x ?? '').trim().replace(/[^\d.,-]/g, '');
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) t = t.replace(/\./g, ''); // puntos de miles
  const dec = (t.split(',')[1] || (t.includes(',') ? '' : t.split('.')[1]) || '').length;
  const v = Number(t.replace(',', '.'));
  return { v: Number.isFinite(v) ? v : 0, dec };
}

function Contador({ g, local, dur, k }: { g: Grafico; local: number; dur: number; k: number }) {
  const { a, s } = presencia(local, dur);
  const desde = numero(g.datos.desde).v;
  const { v: hasta, dec } = numero(g.datos.hasta);
  const v = desde + (hasta - desde) * suave((local - 0.1) / Math.min(1.2, dur * 0.5));
  const num = v.toLocaleString('es-ES', { minimumFractionDigits: dec, maximumFractionDigits: dec });
  const x = aspecto(g);
  return (
    <div style={{ textAlign: 'center', color: x.color, opacity: a * s, textShadow: `0 ${3 * k}px ${18 * k}px rgba(0,0,0,.45)` }}>
      {g.datos.etiqueta && (
        <div style={{ fontFamily: MONO, fontSize: 26 * k, letterSpacing: '0.18em', textTransform: 'uppercase', opacity: 0.85, marginBottom: 6 * k }}>{g.datos.etiqueta}</div>
      )}
      <div style={{ fontFamily: x.fuente, fontSize: Math.min(230, 960 / (0.52 * Math.max(1, `${g.datos.antes || ''}${hasta.toLocaleString('es-ES', { minimumFractionDigits: dec, maximumFractionDigits: dec })}${g.datos.despues || ''}`.length))) * k, lineHeight: 1, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
        {g.datos.antes}
        {num}
        {g.datos.despues}
      </div>
    </div>
  );
}

function Grafica({ g, local, dur, k }: { g: Grafico; local: number; dur: number; k: number }) {
  const { a, s } = presencia(local, dur);
  const vals = String(g.datos.valores || '')
    .split(',')
    .map((x) => Number(x.trim().replace(',', '.')))
    .filter((x) => Number.isFinite(x));
  const etis = String(g.datos.etiquetas || '').split(',').map((x) => x.trim());
  const W = 860;
  const H = 440;
  const hi = Math.max(...vals);
  const lo = Math.min(...vals);
  const margen = Math.max(1e-6, (hi - lo) * 0.15);
  const max = hi + margen;
  const min = lo - margen;
  const px = (i: number) => 40 + (i / Math.max(1, vals.length - 1)) * (W - 80);
  const py = (v: number) => 30 + (1 - (v - min) / Math.max(1e-6, max - min)) * (H - 90);
  const x = aspecto(g);
  const avance = suave((local - 0.3) / Math.min(1.6, dur * 0.55)) * (vals.length - 1);
  const pts: string[] = [];
  for (let i = 0; i < vals.length; i++) {
    if (i <= avance) pts.push(`${px(i)},${py(vals[i])}`);
    else if (i - 1 < avance) {
      const f = avance - (i - 1);
      pts.push(`${px(i - 1) + (px(i) - px(i - 1)) * f},${py(vals[i - 1]) + (py(vals[i]) - py(vals[i - 1])) * f}`);
    }
  }
  return (
    <div style={{ width: (W + 80) * k, padding: `${44 * k}px ${40 * k}px ${30 * k}px`, boxSizing: 'border-box', background: g.fondo || '#1F2BD9', opacity: a * s, transform: `scale(${0.96 + 0.04 * a})`, color: x.color, fontFamily: x.fuente, boxShadow: `0 ${12 * k}px ${40 * k}px rgba(0,0,0,.35)` }}>
      {g.datos.titulo && <div style={{ fontSize: 58 * k, textAlign: 'center', marginBottom: 18 * k, letterSpacing: '-0.01em' }}>{g.datos.titulo}</div>}
      <svg width={W * k} height={H * k} viewBox={`0 0 ${W} ${H}`} style={{ overflow: 'visible', display: 'block' }}>
        <line x1={20} x2={W - 20} y1={H - 40} y2={H - 40} stroke="rgba(255,255,255,.45)" strokeWidth={2} />
        <polyline points={pts.join(' ')} fill="none" stroke={x.color} strokeWidth={4} strokeLinejoin="round" strokeLinecap="round" />
        {vals.map((v, i) => {
          const ap = lim((avance - i + 0.4) / 0.4);
          const ultimo = i === vals.length - 1;
          return (
            <g key={i} opacity={ap}>
              <circle cx={px(i)} cy={py(v)} r={ultimo ? 11 : 8} fill={ultimo ? x.acento : x.color} />
              <text x={px(i)} y={py(v) - 22} textAnchor="middle" fill={ultimo ? x.acento : x.color} fontFamily={x.fuente} fontSize={ultimo ? 46 : 36}>
                {String(g.datos.valores).split(',')[i]?.trim()}
              </text>
              {etis[i] && (
                <text x={px(i)} y={H - 8} textAnchor="middle" fill="rgba(255,255,255,.8)" fontFamily={MONO} fontSize={20} letterSpacing={2}>
                  {etis[i].toUpperCase()}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function Comentario({ g, local, dur, k }: { g: Grafico; local: number; dur: number; k: number }) {
  const { a, s } = presencia(local, dur, 0.22);
  const inicial = (String(g.datos.nombre || '?').trim()[0] || '?').toUpperCase();
  return (
    <div
      style={{
        width: 900 * k,
        background: g.fondo || '#fff',
        color: g.color || '#0f0f0f',
        fontFamily: g.fuente ? `"${g.fuente}", ${SANS}` : SANS,
        padding: `${26 * k}px ${30 * k}px`,
        display: 'flex',
        gap: 22 * k,
        boxShadow: `0 ${10 * k}px ${40 * k}px rgba(0,0,0,.35)`,
        opacity: a * s,
        transform: `translateY(${(1 - a) * 40 * k}px) scale(${0.94 + 0.06 * a})`,
      }}
    >
      <div style={{ width: 70 * k, height: 70 * k, borderRadius: '50%', background: '#c9ccd3', color: '#555', display: 'grid', placeItems: 'center', fontSize: 34 * k, fontWeight: 600, flex: 'none' }}>{inicial}</div>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 24 * k, color: '#606060' }}>
          @{g.datos.nombre} {g.datos.hace && <span style={{ marginLeft: 8 * k }}>• {g.datos.hace}</span>}
        </div>
        <div style={{ fontSize: 36 * k, lineHeight: 1.25, marginTop: 6 * k }}>{g.datos.texto}</div>
        <div style={{ display: 'flex', gap: 34 * k, marginTop: 14 * k, fontSize: 26 * k, color: '#303030', alignItems: 'center' }}>
          <span>
            <svg width={28 * k} height={28 * k} viewBox="0 0 24 24" style={{ verticalAlign: '-0.2em', marginRight: 8 * k }}>
              <path d="M2 21h4V9H2v12zm20-11a2 2 0 0 0-2-2h-6.3l1-4.6v-.3c0-.4-.2-.8-.4-1.1L13.2 1 6.6 7.6C6.2 8 6 8.5 6 9v10a2 2 0 0 0 2 2h9c.8 0 1.5-.5 1.8-1.2l3-7.1c.1-.2.2-.5.2-.7v-2z" fill="none" stroke="#303030" strokeWidth="1.6" />
            </svg>
            {g.datos.likes}
          </span>
          <span style={{ color: '#606060' }}>Responder</span>
        </div>
      </div>
    </div>
  );
}

function Destello({ x, y, r, giro }: { x: number; y: number; r: number; giro: number }) {
  const d = `M0,${-r} C${r * 0.12},${-r * 0.12} ${r * 0.12},${-r * 0.12} ${r},0 C${r * 0.12},${r * 0.12} ${r * 0.12},${r * 0.12} 0,${r} C${-r * 0.12},${r * 0.12} ${-r * 0.12},${r * 0.12} ${-r},0 C${-r * 0.12},${-r * 0.12} ${-r * 0.12},${-r * 0.12} 0,${-r}Z`;
  return <path d={d} fill="currentColor" transform={`translate(${x},${y}) rotate(${giro})`} />;
}

function Etiqueta({ g, local, dur, k }: { g: Grafico; local: number; dur: number; k: number }) {
  const { a, s } = presencia(local, dur);
  const e = (d: number) => suave((local - d) / 0.25);
  const x = aspecto(g, false);
  return (
    <div style={{ textAlign: 'center', color: x.color, opacity: s }}>
      <svg width={90 * k} height={70 * k} viewBox="-45 -35 90 70" style={{ display: 'block', margin: '0 auto', overflow: 'visible', color: g.acento || x.color }}>
        <g opacity={e(0)} transform={`scale(${e(0)})`}>
          <Destello x={0} y={4} r={20} giro={(1 - e(0)) * 90} />
        </g>
        <g opacity={e(0.08)} transform={`scale(${e(0.08)})`}>
          <Destello x={-26} y={-16} r={9} giro={0} />
        </g>
        <g opacity={e(0.16)} transform={`scale(${e(0.16)})`}>
          <Destello x={27} y={-14} r={7} giro={0} />
        </g>
      </svg>
      <div style={{ fontFamily: x.fuente, fontWeight: 700, fontSize: 84 * k, letterSpacing: '-0.02em', opacity: a, transform: `translateY(${(1 - a) * 14 * k}px)`, textShadow: `0 ${2 * k}px ${14 * k}px rgba(0,0,0,.35)` }}>
        {g.datos.texto}
      </div>
    </div>
  );
}

function Titular({ g, local, dur, k }: { g: Grafico; local: number; dur: number; k: number }) {
  const s = 1 - lim((local - (dur - 0.2)) / 0.2);
  const trozos = String(g.datos.texto || '').split(/(\*[^*]+\*)/g).filter(Boolean);
  let n = 0;
  const x = aspecto(g);
  return (
    <div style={{ width: 920 * k, fontFamily: x.fuente, color: x.color, fontSize: 104 * k, lineHeight: 1.02, letterSpacing: '-0.02em', opacity: s, textShadow: `0 ${3 * k}px ${18 * k}px rgba(0,0,0,.45)` }}>
      {trozos.map((tr, i) => {
        const destacada = tr.startsWith('*');
        return tr
          .replace(/\*/g, '')
          .split(/(\s+)/)
          .map((w, j) => {
            if (!w.trim()) return w;
            const a = suave((local - n++ * 0.09) / 0.3);
            return (
              <span
                key={`${i}-${j}`}
                style={{ display: 'inline-block', opacity: a, transform: `translateY(${(1 - a) * 24 * k}px)`, ...(destacada ? { fontStyle: 'italic', color: x.acento } : {}) }}
              >
                {w}
              </span>
            );
          });
      })}
    </div>
  );
}

/**
 * Etiqueta con icono (calcada de los reels inmobiliarios): aparece un punto oscuro con borde
 * de color que se estira hasta ser una píldora con el icono y el texto; al salir se recoge.
 */
function Pildora({ g, local, dur, k }: { g: Grafico; local: number; dur: number; k: number }) {
  const acento = g.acento || AMARILLO;
  const alto = 96 * k;
  const punto = suave(local / 0.16); // 0 → el punto aparece
  const abre = suave((local - 0.14) / 0.32); // el punto se abre en píldora
  const cierra = 1 - suave((local - (dur - 0.3)) / 0.22); // se recoge al final
  const ancho = Math.min(abre, cierra);
  const vis = Math.min(punto, 1 - lim((local - (dur - 0.08)) / 0.08));
  const txt = `${g.datos.texto || ''}`;
  const anchoTexto = (txt.length * 0.56 + 1.6) * 44 * k + alto * 0.5;
  return (
    <div
      style={{
        height: alto,
        width: alto + (anchoTexto - alto + 28 * k) * ancho,
        borderRadius: alto,
        background: g.fondo || 'rgba(16,16,16,.82)',
        border: `${4 * k}px solid ${acento}`,
        boxShadow: `0 0 ${10 * k}px ${acento}55, 0 ${4 * k}px ${16 * k}px rgba(0,0,0,.35)`,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 10 * k,
        overflow: 'hidden',
        opacity: vis,
        transform: `scale(${0.6 + 0.4 * punto})`,
        filter: punto < 1 ? `blur(${(1 - punto) * 8 * k}px)` : undefined,
        fontFamily: g.fuente ? `"${g.fuente}", ${SANS}` : SANS,
        fontWeight: 700,
        fontSize: 44 * k,
        color: g.color || '#fff',
        whiteSpace: 'nowrap',
        boxSizing: 'border-box',
      }}
    >
      <span style={{ opacity: ancho, filter: `grayscale(1) sepia(1) saturate(7) hue-rotate(-8deg) brightness(1.15)${ancho < 1 ? ` blur(${(1 - ancho) * 4 * k}px)` : ''}` }}>{g.datos.icono}</span>
      {txt && <span style={{ opacity: ancho, filter: ancho < 1 ? `blur(${(1 - ancho) * 6 * k}px)` : undefined }}>{txt}</span>}
    </div>
  );
}

/**
 * Centro aproximado de un texto o gráfico (fracciones del lienzo, sin su x/y), para girarlo y
 * escalarlo cuando aún no tiene recuadro guardado (`cajaTexto`, que se mide al tocarlo en el visor).
 */
export function pivoteTexto(p: Proyecto, c: Clip): { x: number; y: number } {
  if (c.grafico?.tipo === 'diseno') {
    const l = laminaDe(c.grafico);
    const k = cajaVisible(l);
    const { w, h } = FORMATOS[p.formato];
    return k ? { x: 0.5 + (k.x + k.w / 2 - l.ancho / 2) / w, y: 0.5 + (k.y + k.h / 2 - l.alto / 2) / h } : { x: 0.5, y: 0.5 };
  }
  if (c.grafico) {
    const x = c.grafico.tipo === 'pildora' ? Number(String(c.grafico.datos.x || '0').replace(',', '.')) || 0 : 0;
    return { x: 0.5 + x / 100, y: c.grafico.y ?? TIPOS_GRAFICO[c.grafico.tipo]?.y ?? 0.5 };
  }
  const titulo = esTitulo(p, c);
  const e = c.estilo ?? (titulo ? p.estilos.titulo : p.estilos.subtitulo);
  if (!titulo && e.bloques) return { x: 0.5, y: c.diseno ? c.diseno.y : e.suelta?.y ?? e.posicionY ?? 0.48 };
  return { x: 0.5, y: e.posicionY };
}

/** Un gráfico centrado a su altura; `ancho` = ancho del lienzo en px y `W`, en px del proyecto (los diseños se miden con él). */
export function GraficoEnPantalla(props: { c: Clip; local: number; ancho: number; W?: number; tinte?: string; capa?: 'detras' | 'delante'; fijo?: boolean }) {
  // Rótulos con «Fundido al salir»: todo el rótulo se apaga en sus últimos segundos.
  const a = fundidoFinal(props.c.grafico, props.local, props.c.dur);
  // Número grande que cuenta: el mismo rótulo con el número de ese fotograma.
  const g2 = conCuenta(props.c.grafico, props.local, textoContando);
  if (g2 !== props.c.grafico) props = { ...props, c: { ...props.c, grafico: g2 } };
  if (a >= 1) return <GraficoSinFundido {...props} />;
  if (a <= 0) return null;
  return (
    <div style={{ position: 'absolute', inset: 0, opacity: a }}>
      <GraficoSinFundido {...props} />
    </div>
  );
}

function GraficoSinFundido({ c, local, ancho, W, tinte, capa, fijo = false }: { c: Clip; local: number; ancho: number; W?: number; tinte?: string; capa?: 'detras' | 'delante'; fijo?: boolean }) {
  const g = c.grafico!;
  if (g.tipo === 'diseno') return <DisenoEnPantalla g={g} local={local} dur={c.dur} ini={c.in ?? 0} ancho={ancho} W={W} fijo={fijo} />;
  if (esEfecto(g)) return <Efecto c={c} local={local} ancho={ancho} capa={capa} fijo={fijo} />;
  if (g.tipo === 'tarjetaflotante') return <TarjetaFlotante c={c} local={local} ancho={ancho} />;
  if (g.tipo === 'marcador') return <Marcador c={c} local={local} ancho={ancho} />;
  if (g.tipo === 'llamada') return <GloboLlamada c={c} local={local} ancho={ancho} />;
  const k = (ancho / 1080) * (g.escala ?? 1);
  const y = g.y ?? TIPOS_GRAFICO[g.tipo]?.y ?? 0.5;
  const props = { g, local, dur: c.dur, k };
  const cuerpo = OBJETOS.includes(g.tipo) || g.tipo === 'emoji' ? (
    <Objeto {...props} tinte={tinte} />
  ) : g.tipo === 'cifra' ? <Cifra {...props} /> : g.tipo === 'contador' ? <Contador {...props} /> : g.tipo === 'grafica' ? <Grafica {...props} /> : g.tipo === 'comentario' ? <Comentario {...props} /> : g.tipo === 'etiqueta' ? <Etiqueta {...props} /> : g.tipo === 'pildora' ? <Pildora {...props} /> : (
    <Titular {...props} />
  );
  const x = g.tipo === 'pildora' ? Number(String(g.datos.x || '0').replace(',', '.')) || 0 : 0;
  return <div style={{ position: 'absolute', left: `${50 + x}%`, top: `${y * 100}%`, transform: 'translate(-50%, -50%)' }}>{cuerpo}</div>;
}
