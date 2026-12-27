// Medidores de color, arriba de la pestaña Color y siempre a la vista: histograma, forma de onda, RGB en
// paralelo y vectorscopio de lo que se ve en el visor. Se elige uno, o dos a la vez. Las cuentas están en
// shared/medidores.mjs y los píxeles los trae src/capturaVisor.ts; aquí se pintan, sin pasar por React.
import { useEffect, useRef, useState } from 'react';
import { ANGULO_PIEL, AVISO_RECORTE, histograma, OBJETIVOS, onda, recorte, suavizar, trazar, vectorscopio } from '../../shared/medidores.mjs';
import { avivar, capturarVisor, type Captura, type Muestras } from '../capturaVisor';
import { almacen, medios, reloj } from '../estado';
import './medidores.css';

type Vista = 'histograma' | 'onda' | 'rgb' | 'vector';
const VISTAS: [Vista, string, string][] = [
  ['histograma', 'Histograma', 'Cuánto hay de cada nivel, de negro a blanco, en luma (línea) y en cada color'],
  ['onda', 'Onda', 'Forma de onda: la luma de cada columna de la imagen, de negro (abajo) a blanco (arriba)'],
  ['rgb', 'RGB', 'Rojo, verde y azul en paralelo: si uno va más alto que los otros, la imagen tira a ese color'],
  ['vector', 'Vector', 'Vectorscopio: hacia dónde tira el color y cuánto. La línea es la de la piel'],
];
interface Ajustes {
  plegado: boolean;
  vistas: Vista[]; // la última elegida, al final
  dos: boolean;
  ire: boolean;
}
const DE_FABRICA: Ajustes = { plegado: false, vistas: ['onda'], dos: false, ire: true };
function leer(): Ajustes {
  try {
    const a = JSON.parse(localStorage.getItem('film.medidores') || '{}');
    const vistas = (Array.isArray(a.vistas) ? a.vistas : []).filter((v: Vista) => VISTAS.some((x) => x[0] === v)).slice(-2);
    return { ...DE_FABRICA, plegado: a.plegado === true, dos: a.dos === true, ire: a.ire !== false, ...(vistas.length ? { vistas } : {}) };
  } catch {
    return DE_FABRICA;
  }
}

export function Medidores() {
  const [a, setA] = useState(leer);
  const poner = (x: Partial<Ajustes>) =>
    setA((v) => {
      const n = { ...v, ...x };
      localStorage.setItem('film.medidores', JSON.stringify(n));
      return n;
    });
  // Con dos a la vez, al elegir otro se va el que llevaba más tiempo.
  const elegir = (v: Vista) => poner({ vistas: a.dos ? [...a.vistas.filter((x) => x !== v), v].slice(-2) : [v] });
  const vistas = VISTAS.map((x) => x[0]).filter((v) => a.vistas.includes(v));
  return (
    <section className={`medidores${a.plegado ? ' plegados' : ''}`} aria-label="Medidores de color">
      <div className="medidores-titulo">
        <button className="plegar" aria-expanded={!a.plegado} title={a.plegado ? 'Ver los medidores de color' : 'Plegar los medidores'} onClick={() => poner({ plegado: !a.plegado })}>
          <span aria-hidden>{a.plegado ? '▸' : '▾'}</span> Medidores
        </button>
        {!a.plegado && (
          <>
            <button className={`mini${a.dos ? ' activo' : ''}`} aria-pressed={a.dos} title="Ver dos medidores a la vez" onClick={() => poner(a.dos ? { dos: false, vistas: a.vistas.slice(-1) } : { dos: true, vistas: a.vistas[0] === 'vector' ? ['onda', 'vector'] : ['vector', a.vistas[0]] })}>
              Dos
            </button>
            <button className="mini" title="Escala: 0-100 IRE o niveles de 0 a 255" onClick={() => poner({ ire: !a.ire })}>
              {a.ire ? 'IRE' : '0-255'}
            </button>
          </>
        )}
      </div>
      {!a.plegado && (
        <>
          <div className="segmentado">
            {VISTAS.map(([v, nombre, ayuda]) => (
              <button key={v} className={a.vistas.includes(v) ? 'activo' : ''} aria-pressed={a.vistas.includes(v)} title={ayuda} onClick={() => elegir(v)}>
                {nombre}
              </button>
            ))}
          </div>
          <Pantallas vistas={vistas} ire={a.ire} />
        </>
      )}
    </section>
  );
}

function Pantallas({ vistas, ire }: { vistas: Vista[]; ire: boolean }) {
  const lienzos = useRef(new Map<Vista, HTMLCanvasElement>());
  const aviso = useRef<HTMLDivElement>(null);
  const ultimas = useRef<Muestras | null>(null);
  const [falla, setFalla] = useState<string | null>(null);
  const [intento, setIntento] = useState(0);
  const pintar = useRef(() => {});
  pintar.current = () => {
    const m = ultimas.current;
    if (!m) return;
    for (const v of vistas) {
      const cv = lienzos.current.get(v);
      if (cv?.clientWidth) PINTORES[v](cv, m, ire);
    }
    avisar(aviso.current, m);
  };
  useEffect(() => {
    let captura: Captura | null = null;
    let fuera = false;
    let sonando = false;
    const el = document.querySelector<HTMLElement>('.pila-capas');
    if (!el) return;
    setFalla(null);
    const abrir = (veces: number): Promise<Captura> => capturarVisor(
      el,
      (m) => {
        ultimas.current = m;
        (window as any).__medidores = { n: ((window as any).__medidores?.n ?? 0) + 1, muestras: m }; // para las pruebas sin ventana
        pintar.current();
      },
      () => !fuera && setFalla('Los medidores se han parado. Pulsa para volver a encenderlos.'),
    ).catch(async (e) => {
      // Recién cerrada la de antes (plegar y desplegar), Chromium tarda un momento en soltarla.
      if (e?.name !== 'NotReadableError' || !veces || fuera) throw e;
      await new Promise((r) => setTimeout(r, 250));
      return abrir(veces - 1);
    });
    const alReloj = () => {
      const si = reloj.get().reproduciendo;
      if (!captura || si === sonando) return;
      sonando = si;
      captura.reproduciendo(si);
    };
    const quitar = reloj.suscribir(alReloj);
    abrir(6).then(
      (c) => {
        if (fuera) return c.parar();
        captura = c;
        alReloj();
      },
      (e) => !fuera && setFalla(e?.name === 'InvalidStateError' ? 'Pulsa para encender los medidores.' : `No se puede leer el visor: ${e?.message || e}`),
    );
    return () => {
      fuera = true;
      quitar();
      captura?.parar();
    };
  }, [intento]);
  // Parado se mide el último cambio, sea cual sea (un color, mover el cabezal, un vídeo que acaba de cargar): un poco
  // después de que todo se quede quieto se pide otra vez.
  useEffect(() => {
    let espera = 0;
    const luego = () => {
      if (reloj.get().reproduciendo) return;
      clearTimeout(espera);
      espera = window.setTimeout(() => {
        const el = document.querySelector<HTMLElement>('.pila-capas');
        if (el) avivar(el);
      }, 200);
    };
    const bajas = [reloj.suscribir(luego), almacen.suscribir(luego), medios.suscribir(luego)];
    return () => {
      clearTimeout(espera);
      bajas.forEach((f) => f());
    };
  }, []);
  // Otra vista u otra escala, o el panel más ancho: con lo último que se midió.
  useEffect(() => pintar.current(), [vistas.join(), ire]);
  useEffect(() => {
    const ro = new ResizeObserver(() => pintar.current());
    lienzos.current.forEach((c) => ro.observe(c));
    return () => ro.disconnect();
  }, [vistas.join()]);
  return (
    <div className={`medidores-pantallas n${vistas.length}`}>
      {vistas.map((v) => (
        <canvas
          key={v}
          data-medidor={v}
          aria-label={VISTAS.find((x) => x[0] === v)![1]}
          ref={(c) => {
            if (c) lienzos.current.set(v, c);
            else lienzos.current.delete(v);
          }}
        />
      ))}
      <div className="recorte" ref={aviso} title="Parte de la imagen sin detalle: en negro del todo, o clara con algún color en el tope (quemada)" />
      {falla && (
        <button className="medidores-falla" onClick={() => setIntento((n) => n + 1)}>
          {falla}
        </button>
      )}
    </div>
  );
}
const pct = (x: number) => `${(x * 100).toFixed(x < 0.0995 ? 1 : 0).replace('.', ',')} %`;
function avisar(el: HTMLElement | null, m: Muestras) {
  if (!el) return;
  const { negros, blancos } = recorte(m);
  const [n, b] = [negros >= AVISO_RECORTE, blancos >= AVISO_RECORTE];
  const texto = [n && `Negros sin detalle ${pct(negros)}`, b && `Quemado ${pct(blancos)}`].filter(Boolean).join(' · ') || 'Sin recorte';
  if (el.textContent !== texto) el.textContent = texto;
  el.classList.toggle('avisa', n || b);
}

// ── Cómo se pinta cada uno ──
type Rgb = [number, number, number];
const FOSFORO: Rgb = [196, 214, 202];
const CANALES: Record<'r' | 'g' | 'b', Rgb> = { r: [222, 122, 112], g: [128, 196, 140], b: [124, 152, 224] };
const ROTULO = '9px "Geist Mono", ui-monospace, Menlo, monospace';
const IZQ = 24; // sitio de los números

function preparar(cv: HTMLCanvasElement) {
  const k = window.devicePixelRatio || 1;
  const [w, h] = [cv.clientWidth, cv.clientHeight];
  if (cv.width !== Math.round(w * k) || cv.height !== Math.round(h * k)) {
    cv.width = Math.round(w * k);
    cv.height = Math.round(h * k);
  }
  const g = cv.getContext('2d')!;
  g.setTransform(k, 0, 0, k, 0, 0);
  g.fillStyle = '#0b0c0e';
  g.fillRect(0, 0, w, h);
  g.font = ROTULO;
  return { g, w, h };
}
const auxiliares = new Map<string, HTMLCanvasElement>();
/** La traza, a su resolución y llevada a su sitio. */
function ponerTraza(g: CanvasRenderingContext2D, cual: string, w: number, h: number, rgba: Uint8ClampedArray<ArrayBuffer>, x: number, y: number, ancho: number, alto: number) {
  const aux = auxiliares.get(cual) ?? auxiliares.set(cual, document.createElement('canvas')).get(cual)!;
  if (aux.width !== w || aux.height !== h) [aux.width, aux.height] = [w, h];
  aux.getContext('2d')!.putImageData(new ImageData(rgba, w, h), 0, 0);
  g.globalCompositeOperation = 'lighter';
  g.drawImage(aux, x, y, ancho, alto);
  // El halo del fósforo: un color liso es un solo punto y sin él no se vería.
  g.filter = 'blur(0.8px) brightness(0.9)';
  g.drawImage(aux, x, y, ancho, alto);
  g.filter = 'none';
  g.globalCompositeOperation = 'source-over';
}
const MARCAS = { ire: [0, 25, 50, 75, 100].map((v) => [(v / 100) * 255, String(v)] as const), nivel: [0, 64, 128, 192, 255].map((v) => [v, String(v)] as const) };
/** Las rayas de la escala, con el negro abajo. */
function escala(g: CanvasRenderingContext2D, w: number, y0: number, alto: number, ire: boolean) {
  g.textBaseline = 'middle';
  g.textAlign = 'right';
  for (const [v, texto] of MARCAS[ire ? 'ire' : 'nivel']) {
    const y = Math.round(y0 + alto - (v / 255) * alto) + 0.5;
    g.fillStyle = v === 0 || v === 255 ? '#4a4e58' : '#24262b';
    g.fillRect(IZQ, y - 0.5, w - IZQ, 1);
    g.fillStyle = '#858a95';
    g.fillText(texto, IZQ - 4, y);
  }
}

const PINTORES: Record<Vista, (cv: HTMLCanvasElement, m: Muestras, ire: boolean) => void> = {
  histograma(cv, m, ire) {
    const { g, w, h } = preparar(cv);
    const [x0, ancho, base] = [8, w - 16, h - 16];
    const c = histograma(m);
    const s = { r: suavizar(c.r), g: suavizar(c.g), b: suavizar(c.b), y: suavizar(c.y) };
    // Los negros y blancos del todo suelen ser un pico enorme: no mandan en la altura de lo demás.
    let tope = 1;
    for (const k of ['r', 'g', 'b', 'y'] as const) for (let i = 4; i < 252; i++) tope = Math.max(tope, s[k][i]);
    const X = (v: number) => x0 + (v / 255) * ancho;
    g.textBaseline = 'middle';
    for (const [v, texto] of MARCAS[ire ? 'ire' : 'nivel']) {
      g.fillStyle = v === 0 || v === 255 ? '#4a4e58' : '#24262b';
      g.fillRect(Math.round(X(v)), 4, 1, base - 4);
      g.fillStyle = '#858a95';
      g.textAlign = v === 0 ? 'left' : v === 255 ? 'right' : 'center';
      g.fillText(texto, X(v), h - 7);
    }
    const curva = (v: Float32Array) => {
      g.beginPath();
      g.moveTo(X(0), base);
      for (let i = 0; i < 256; i++) g.lineTo(X(i), base - Math.min(1, v[i] / tope) * (base - 8));
      g.lineTo(X(255), base);
    };
    g.globalCompositeOperation = 'lighter';
    for (const k of ['r', 'g', 'b'] as const) {
      curva(s[k]);
      g.fillStyle = `rgba(${CANALES[k].join()}, 0.42)`;
      g.fill();
    }
    g.globalCompositeOperation = 'source-over';
    curva(s.y);
    g.strokeStyle = `rgba(${FOSFORO.join()}, 0.9)`;
    g.lineWidth = 1;
    g.stroke();
  },
  onda(cv, m, ire) {
    const { g, w, h } = preparar(cv);
    const n = 256;
    escala(g, w, 6, h - 12, ire);
    const rgba = trazar(onda(m, 'y', n), n, 256, FOSFORO, m.n / n / 40, new Uint8ClampedArray(n * 256 * 4), { abajo: true });
    ponerTraza(g, 'onda', n, 256, rgba, IZQ, 6, w - IZQ - 4, h - 12);
  },
  rgb(cv, m, ire) {
    const { g, w, h } = preparar(cv);
    const [n, hueco] = [120, 6];
    const total = n * 3 + hueco * 2;
    escala(g, w, 6, h - 12, ire);
    const rgba = new Uint8ClampedArray(total * 256 * 4);
    (['r', 'g', 'b'] as const).forEach((k, i) => trazar(onda(m, k, n), n, 256, CANALES[k], m.n / n / 40, rgba, { abajo: true, x0: i * (n + hueco), total }));
    ponerTraza(g, 'rgb', total, 256, rgba, IZQ, 6, w - IZQ - 4, h - 12);
  },
  vector(cv, m) {
    const { g, w, h } = preparar(cv);
    // El lado del cuadrado enseña hasta los colores puros del todo.
    const R = Math.min(w, h) / 2 - 3;
    const [cx, cy] = [w / 2, h / 2];
    const k = R / 128;
    g.strokeStyle = '#2c2f36';
    g.lineWidth = 1;
    for (const r of [1, 0.5]) {
      g.beginPath();
      g.arc(cx, cy, R * r, 0, 2 * Math.PI);
      g.stroke();
    }
    g.beginPath();
    g.moveTo(cx - R, cy);
    g.lineTo(cx + R, cy);
    g.moveTo(cx, cy - R);
    g.lineTo(cx, cy + R);
    g.stroke();
    // La línea de la piel.
    g.strokeStyle = '#a8865f';
    g.beginPath();
    g.moveTo(cx, cy);
    g.lineTo(cx + Math.cos(ANGULO_PIEL) * R, cy - Math.sin(ANGULO_PIEL) * R);
    g.stroke();
    g.fillStyle = '#a8865f';
    g.textBaseline = 'middle';
    g.textAlign = 'right';
    g.fillText('piel', cx + Math.cos(ANGULO_PIEL) * R - 4, cy - Math.sin(ANGULO_PIEL) * R + 4);
    const n = 256;
    const rgba = trazar(vectorscopio(m, n), n, n, FOSFORO, m.n / 6000, new Uint8ClampedArray(n * n * 4));
    ponerTraza(g, 'vector', n, n, rgba, cx - R, cy - R, 2 * R, 2 * R);
    g.textAlign = 'center';
    for (const o of OBJETIVOS) {
      const [x, y] = [cx + o.c[0] * k, cy - o.c[1] * k];
      g.strokeStyle = '#7d828d';
      g.strokeRect(Math.round(x) - 3.5, Math.round(y) - 3.5, 7, 7);
      g.fillStyle = '#858a95';
      // El nombre, por fuera de su casilla.
      const d = Math.hypot(o.c[0], o.c[1]);
      g.fillText(String(o.nombre), x + (o.c[0] / d) * 12, y - (o.c[1] / d) * 11);
    }
  },
};
