// La línea de tiempo del editor de diseño: una fila por elemento animado, en el orden de las capas y con su misma
// selección, que se abre en una por propiedad con sus rombos y su editor de curvas. Las entradas y las salidas son
// barras que se estiran. El estado está en src/lineaLamina.ts y los gestos en src/clavesLamina.ts.
import { memo, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { tiradoresDe } from '../../../shared/curvas.mjs';
import * as L from '../../../shared/lamina.mjs';
import { abrirLinea, curvaElegidas, grabar, irAL, irAVecina, nombreK, pulsarBarra, pulsarRombo, pulsarTiradorL, recuadro, type Recuadro } from '../../clavesLamina';
import { useEstado } from '../../estado';
import { abierta, ed, elegir, encima, reproducirL } from '../../lamina';
import { ALTO_TL, clavesL, iniL, relojL, tiempo, type RefK } from '../../lineaLamina';
import type { AtajoCurva, ClaveNodo, Lamina, Nodo, PropNodo } from '../../tipos';
import { Ic, ICONO_NODO } from './IconosLamina';
import { RomboCampo } from './RomboCampo';
import './linea-lamina.css';

const IZQ = 236; // lo mismo que la columna de capas
const MARGEN = 10; // para poder coger lo que hay en el segundo 0
const coma = (x: number, dec: number) => x.toFixed(dec).replace('.', ',');
const useTiempo = <S,>(fn: (t: ReturnType<typeof tiempo.get>) => S) => useSyncExternalStore(tiempo.suscribir, () => fn(tiempo.get()));
const useDoc = () => useSyncExternalStore(ed.suscribir, () => ed.get().l);

export function LineaLamina() {
  const abierto = useTiempo((t) => t.abierta);
  const alto = useTiempo((t) => t.alto);
  const foco = useTiempo((t) => t.foco);
  const agrandar = (e: React.PointerEvent) => {
    e.preventDefault();
    const [y0, a0] = [e.clientY, alto];
    const mm = (m: PointerEvent) => tiempo.set((t) => ({ ...t, alto: Math.min(ALTO_TL.max, window.innerHeight - 260, Math.max(ALTO_TL.min, a0 + y0 - m.clientY)) }));
    const fin = () => {
      window.removeEventListener('pointermove', mm);
      window.removeEventListener('pointerup', fin);
    };
    window.addEventListener('pointermove', mm);
    window.addEventListener('pointerup', fin);
  };
  return (
    <section className={`lt${abierto ? ' abierta' : ''}${foco ? ' foco' : ''}`} style={{ height: abierto ? alto : 30 }} aria-label="Línea de tiempo del diseño">
      {abierto && <div className="lt-agrandar" title="Arrastra para hacerla más alta" onPointerDown={agrandar} />}
      <Barra abierta={abierto} />
      {abierto && <Cuerpo />}
    </section>
  );
}

const CURVAS: { id: AtajoCurva; t: string; ayuda: string; d: string }[] = [
  { id: 'lineal', t: 'Lineal', ayuda: 'Llega y sale en línea recta', d: 'M2 12L12 2' },
  { id: 'suave', t: 'Suave', ayuda: 'Frena al llegar y arranca despacio (F9)', d: 'M2 12C7 12 7 2 12 2' },
  { id: 'suaveEntrar', t: 'Suave al llegar', ayuda: 'Frena al llegar; la salida no cambia (⇧F9)', d: 'M2 12C4 6 7 2 12 2' },
  { id: 'suaveSalir', t: 'Suave al salir', ayuda: 'Arranca despacio; la llegada no cambia (⇧⌘F9)', d: 'M2 12C7 12 10 8 12 2' },
  { id: 'mantener', t: 'Mantener', ayuda: 'Se queda con su valor hasta el siguiente keyframe, y ahí salta', d: 'M2 12H9V2h3' },
];
function Barra({ abierta }: { abierta: boolean }) {
  const reproduce = useSyncExternalStore(ed.suscribir, () => ed.get().reproduce);
  const graba = useTiempo((t) => t.graba);
  const solo = useTiempo((t) => t.solo);
  const hay = useSyncExternalStore(clavesL.suscribir, () => clavesL.get().length);
  return (
    <header className="lt-barra">
      <button className="lt-abrir" title={abierta ? 'Recoger la línea de tiempo del diseño' : 'Animar con keyframes: abre la línea de tiempo del diseño'} onClick={() => abrirLinea()}>
        <Ic n={abierta ? 'abajo' : 'derecha'} t={12} /> Línea de tiempo
      </button>
      <button className={`lt-grabar${graba ? ' activo' : ''}`} title={graba ? 'Dejar de grabar (G)' : 'Grabar keyframes (G): con esto encendido, lo que muevas o cambies crea o cambia el keyframe del cabezal'} aria-pressed={graba} onClick={() => grabar()}>
        <i /> {graba ? 'Grabando' : 'Grabar keyframes'}
      </button>
      {abierta && (
        <>
          <span className="lm-iconos">
            <button title="Al keyframe anterior (J)" onClick={() => irAVecina(-1)}>
              <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3v10M13 3L6 8l7 5z" fill="currentColor" stroke="currentColor" strokeWidth="1.2" /></svg>
            </button>
            <button title={reproduce ? 'Parar (espacio)' : 'Reproducir desde el cabezal (espacio)'} onClick={reproducirL}>
              <Ic n={reproduce ? 'parar' : 'play'} t={13} />
            </button>
            <button title="Al keyframe siguiente (K)" onClick={() => irAVecina(1)}>
              <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden="true"><path d="M13 3v10M3 3l7 5-7 5z" fill="currentColor" stroke="currentColor" strokeWidth="1.2" /></svg>
            </button>
          </span>
          <Hora />
          {solo && (
            <button className="lm-boton activo" title="Volver a enseñar todas las propiedades con keyframes (U)" onClick={() => tiempo.set((t) => ({ ...t, solo: null }))}>
              Solo {solo[0] === 'mx' ? 'posición' : L.PROPS_NODO[solo[0]].nombre.toLowerCase()} ×
            </button>
          )}
          <span className="lm-hueco" />
          <span className="lt-curvas">
            {CURVAS.map((c) => (
              <button key={c.id} data-curva={c.id} disabled={!hay} title={hay ? `${c.t}: ${c.ayuda.charAt(0).toLowerCase()}${c.ayuda.slice(1)}` : 'Elige antes uno o varios keyframes'} onClick={() => curvaElegidas(c.id)}>
                <svg width="14" height="14" viewBox="0 0 14 14" aria-label={c.t}><path d={c.d} fill="none" stroke="currentColor" strokeWidth="1.4" /></svg>
              </button>
            ))}
          </span>
          <span className="lm-zoom">
            <button title="Alejar (⌘ + rueda)" onClick={() => zoomTiempo(1 / 1.5)}>
              <Ic n="menos" t={13} />
            </button>
            <button title="Ver el clip entero" onClick={() => tiempo.set((t) => ({ ...t, zoom: 0 }))}>
              Todo
            </button>
            <button title="Acercar (⌘ + rueda)" onClick={() => zoomTiempo(1.5)}>
              <Ic n="mas" t={13} />
            </button>
          </span>
        </>
      )}
    </header>
  );
}
function Hora() {
  const t = useSyncExternalStore(relojL.suscribir, relojL.get);
  const dur = useDur();
  const fps = useEstado((e) => e.proyecto.fps);
  const f = Math.round(t * fps);
  return (
    <span className="lt-hora" title="Segundo y fotograma del cabezal">
      {coma(t, 2)} s <span>· fotograma {f} de {Math.round(dur * fps)}</span>
    </span>
  );
}
const useDur = () => useEstado((e) => e.proyecto.clips.find((c) => c.id === abierta.get()?.clip)?.dur ?? 4);

/** Ancho del carril, y la escala: con `zoom` 0, el clip entero. */
let anchoCarril = 600;
let durAhora = 4;
const entero = () => (anchoCarril - 2 * MARGEN) / Math.max(0.01, durAhora);
function acotar(zoom: number, x0: number) {
  const z = Math.min(4000, Math.max(entero() * 0.5, zoom));
  const vista = anchoCarril / z;
  const m = MARGEN / z;
  return { zoom: z, x0: Math.max(-m, Math.min(Math.max(-m, durAhora + m - vista), x0)) };
}
/** Acerca dejando quieto un punto (px del carril; sin él, el cabezal si se ve, o el centro). */
export function zoomTiempo(k: number, px?: number) {
  tiempo.set((t) => {
    const c = (relojL.get() - t.x0) * t.zoom;
    const x = px ?? (c >= 0 && c <= anchoCarril ? c : anchoCarril / 2);
    const s = t.x0 + x / t.zoom;
    const z = Math.min(4000, Math.max(entero() * 0.5, t.zoom * k));
    return { ...t, ...acotar(z, s - x / z) };
  });
}

interface FilaEl {
  n: Nodo;
  hereda: any;
  hondo: number;
  props: PropNodo[];
}
/** Las filas: lo animado y lo elegido, lo de arriba primero (como en las capas). */
function filasDe(l: Lamina, sel: string[], solo: PropNodo[] | null, plegados: string[]): FilaEl[] {
  const S = new Set(sel);
  const out: FilaEl[] = [];
  const andar = (nodos: Nodo[], hereda: any, padre: Nodo | null, hondo: number) => {
    for (let i = nodos.length - 1; i >= 0; i--) {
      const n = nodos[i];
      const h = padre ? L.herencia(padre, hereda, i, nodos.length) : null;
      const suyas = L.propsConClavesNodo(n) as PropNodo[];
      const animado = suyas.length > 0 || !!L.pasosDe(n, h);
      if (animado || S.has(n.id)) {
        const pide = solo && (S.size ? S.has(n.id) : true);
        const props = plegados.includes(n.id) ? [] : solo ? (pide ? solo.filter((p) => L.tieneClave(n, p) || (p !== 'escalaX' && p !== 'escalaY' && L.puedeAnimar(n, p, false))) : []) : suyas;
        out.push({ n, hereda: h, hondo, props });
      }
      if (n.hijos) andar(n.hijos, h, n, hondo + 1);
    }
  };
  andar(l.nodos, null, null, 0);
  return out;
}

function Cuerpo() {
  const l = useDoc();
  const sel = useSyncExternalStore(ed.suscribir, () => ed.get().sel);
  const solo = useTiempo((t) => t.solo);
  const plegados = useTiempo((t) => t.plegados);
  const curva = useTiempo((t) => t.curva);
  const zoom = useTiempo((t) => t.zoom);
  const x0 = useTiempo((t) => t.x0);
  const dur = useDur();
  durAhora = dur;
  const [caja, setCaja] = useState<Recuadro | null>(null);
  const raiz = useRef<HTMLDivElement>(null);
  const lista = useRef<HTMLDivElement>(null);
  const [ancho, setAncho] = useState(0);
  const fs = useMemo(() => filasDe(l, sel, solo, plegados), [l, sel, solo, plegados]);
  const elegidas = useMemo(() => new Set(sel), [sel]);

  useLayoutEffect(() => {
    const el = raiz.current!;
    const medirlo = () => {
      anchoCarril = Math.max(80, el.clientWidth - IZQ);
      setAncho(anchoCarril);
    };
    const ro = new ResizeObserver(medirlo);
    ro.observe(el);
    medirlo();
    const rueda = (e: WheelEvent) => {
      const b = el.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        zoomTiempo(Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) * (e.ctrlKey && !e.metaKey ? 0.012 : 0.006)), Math.max(0, e.clientX - b.left - IZQ));
        return;
      }
      const dx = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX;
      if (Math.abs(dx) <= Math.abs(e.shiftKey ? 0 : e.deltaY)) return;
      e.preventDefault();
      tiempo.set((t) => ({ ...t, ...acotar(t.zoom, t.x0 + dx / t.zoom) }));
    };
    el.addEventListener('wheel', rueda, { passive: false });
    return () => {
      ro.disconnect();
      el.removeEventListener('wheel', rueda);
    };
  }, []);
  // «Todo» (y al abrir): el clip entero.
  useLayoutEffect(() => {
    if (!zoom && ancho) tiempo.set((t) => ({ ...t, zoom: entero(), x0: -MARGEN / entero() }));
  }, [zoom, ancho, dur]);
  // Lo que se elige en el lienzo se lleva a la vista.
  useLayoutEffect(() => {
    if (sel.length === 1) lista.current?.querySelector(`[data-fila="${CSS.escape(sel[0])}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [sel]);

  const arrastrarCabezal = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    if (ed.get().reproduce) reproducirL();
    const b = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const ir = (m: { clientX: number }) => {
      const t = tiempo.get();
      irAL(t.x0 + (m.clientX - b.left) / t.zoom);
    };
    ir(e);
    let raf = 0;
    let u: PointerEvent | null = null;
    const mm = (m: PointerEvent) => {
      u = m;
      if (!raf) raf = requestAnimationFrame(() => ((raf = 0), u && ir(u)));
    };
    const fin = () => {
      if (u) ir(u);
      cancelAnimationFrame(raf);
      window.removeEventListener('pointermove', mm);
      window.removeEventListener('pointerup', fin);
    };
    window.addEventListener('pointermove', mm);
    window.addEventListener('pointerup', fin);
  };
  const z = zoom || 100;
  return (
    <div className="lt-cuerpo" ref={raiz}>
      <div className="lt-regla">
        <div className="lt-cab">{fs.length ? '' : 'Elige un elemento y pulsa el rombo de una propiedad'}</div>
        <div className="lt-carril" onPointerDown={arrastrarCabezal}>
          <Regla ancho={ancho} zoom={z} x0={x0} dur={dur} />
        </div>
      </div>
      <div className="lt-filas" ref={lista}>
        {fs.map((f) => (
          <Elemento key={f.n.id} n={f.n} hereda={f.hereda} hondo={f.hondo} props={f.props} elegido={elegidas.has(f.n.id)} plegado={plegados.includes(f.n.id)} curva={curva?.id === f.n.id ? curva.prop : null} zoom={z} x0={x0} dur={dur} ini={iniL()} alRecuadro={setCaja} />
        ))}
        <div className="lt-fila resto">
          <div className="lt-cab" />
          <div className="lt-carril" onPointerDown={(e) => recuadro(e, setCaja)}>
            <Fondo zoom={z} x0={x0} dur={dur} />
          </div>
        </div>
      </div>
      <Cabezal zoom={z} x0={x0} ancho={ancho} />
      {caja && <div className="caja-seleccion" style={{ position: 'fixed', left: caja.x0, top: caja.y0, width: caja.x1 - caja.x0, height: caja.y1 - caja.y0 }} />}
    </div>
  );
}

/** El trozo de carril que es del clip (fuera de él no se ve nada). */
const Fondo = ({ zoom, x0, dur }: { zoom: number; x0: number; dur: number }) => <i className="lt-clip" style={{ left: -x0 * zoom, width: dur * zoom }} />;
function Cabezal({ zoom, x0, ancho }: { zoom: number; x0: number; ancho: number }) {
  const t = useSyncExternalStore(relojL.suscribir, relojL.get);
  const graba = useTiempo((q) => q.graba);
  const x = (t - x0) * zoom;
  if (x < -1 || x > ancho + 1) return null;
  return <div className={`lt-cabezal${graba ? ' graba' : ''}`} style={{ transform: `translateX(${(IZQ + x).toFixed(1)}px)` }} />;
}
const PASOS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600];
const Regla = memo(function Regla({ ancho, zoom, x0, dur }: { ancho: number; zoom: number; x0: number; dur: number }) {
  const fps = useEstado((e) => e.proyecto.fps);
  // Rayas cada fotograma, medio segundo, segundo…: la que deje al menos 60 px entre números y 6 entre rayas.
  const enFps = [1, 2, 5, 10, Math.round(fps / 2)].filter((x) => x < fps).map((x) => x / fps);
  const pasos = [...enFps, ...PASOS];
  const grande = pasos.find((p) => p * zoom >= 60) ?? 600;
  const chico = pasos.find((p) => p * zoom >= 7 && Math.abs(grande / p - Math.round(grande / p)) < 1e-6) ?? grande;
  const out: React.ReactNode[] = [];
  for (let i = Math.max(0, Math.floor(x0 / chico)); i * chico <= Math.min(dur, x0 + ancho / zoom) + 1e-6; i++) {
    const s = i * chico;
    const x = (s - x0) * zoom;
    const g = Math.abs(s / grande - Math.round(s / grande)) < 1e-6;
    out.push(<line key={i} x1={x} x2={x} y1={g ? 9 : 16} y2={22} />);
    if (g) out.push(<text key={`t${i}`} x={x + 3} y={13}>{grande >= 1 ? `${Math.round(s)} s` : Math.abs(s - Math.round(s)) < 1e-6 ? `${Math.round(s)} s` : `${Math.round((s % 1) * fps)} f`}</text>);
  }
  return (
    <svg width={ancho} height={22} aria-hidden="true">
      <rect x={-x0 * zoom} y={0} width={dur * zoom} height={22} className="clip" />
      {out}
    </svg>
  );
});

const refsJson = (rs: RefK[]) => JSON.stringify(rs);
/** De los elegidos, los de este nodo, en una cadena: la fila solo se repinta si cambian los suyos. */
const useSuyas = (id: string) => {
  const s = useSyncExternalStore(clavesL.suscribir, () => clavesL.get().filter((r) => r.id === id).map(nombreK).join(' '));
  return useMemo(() => new Set(s ? s.split(' ') : []), [s]);
};
function Rombo({ x, refs, elegida, resumen, titulo }: { x: number; refs: RefK[]; elegida: boolean; resumen?: boolean; titulo: string }) {
  return <div className={`rombo-clave${elegida ? ' elegida' : ''}${resumen ? ' resumen' : ''}`} style={{ left: x - 5 }} data-claves={refsJson(refs)} title={`${titulo}\nClic: elegirlo (⇧ suma) · arrastrar: moverlo · ⌥ + arrastrar: duplicarlo`} onPointerDown={(e) => pulsarRombo(e, refs)} />;
}
const NOMBRE_PASO: Record<string, string> = { fundido: 'Fundido', sube: 'Sube', baja: 'Baja', desliza: 'Desliza', pop: 'Pop', encoge: 'Encoge', desenfocado: 'Desenfocado', dibuja: 'Se dibuja' };

interface PropsEl { n: Nodo; hereda: any; hondo: number; props: PropNodo[]; elegido: boolean; plegado: boolean; curva: PropNodo | null; zoom: number; x0: number; dur: number; ini: number; alRecuadro: (r: Recuadro | null) => void }
const mismas = (a: PropsEl, b: PropsEl) => (Object.keys(a) as (keyof PropsEl)[]).every((k) => (k === 'props' ? a.props.join() === b.props.join() : k === 'hereda' ? JSON.stringify(a.hereda) === JSON.stringify(b.hereda) : a[k] === b[k]));
const Elemento = memo(function Elemento({ n, hereda, hondo, props, elegido, plegado, curva, zoom, x0, dur, ini, alRecuadro }: PropsEl) {
  const suyas = useSuyas(n.id);
  const X = (s: number) => (s - x0) * zoom;
  const dentro = (k: ClaveNodo) => k.t - ini >= -1e-3 && k.t - ini <= dur + 1e-3;
  const conClaves = L.propsConClavesNodo(n) as PropNodo[];
  // Todos los suyos juntos en su fila, por instantes.
  const sitios = new Map<number, RefK[]>();
  for (const prop of conClaves) for (const k of L.clavesDe(n, prop) as ClaveNodo[]) if (dentro(k)) (sitios.get(Math.round(k.t * 1000)) ?? sitios.set(Math.round(k.t * 1000), []).get(Math.round(k.t * 1000))!).push({ id: n.id, prop, t: k.t });
  const pasos = L.pasosDe(n, hereda);
  const plegar = () => tiempo.set((t) => ({ ...t, plegados: plegado ? t.plegados.filter((x) => x !== n.id) : [...t.plegados, n.id] }));
  const elegirlo = (e: React.PointerEvent) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest('button')) return;
    const { sel } = ed.get();
    elegir(e.shiftKey || e.metaKey ? (sel.includes(n.id) ? sel.filter((x) => x !== n.id) : [...sel, n.id]) : [n.id]);
  };
  const barra = (lado: 'entra' | 'sale') => {
    const c = pasos?.[lado];
    if (!c) return null;
    const propia = !!n.anima?.[lado];
    const [a, b] = lado === 'entra' ? [c.retraso, c.retraso + c.dur] : [dur - c.retraso - c.dur, dur - c.retraso];
    const w = (b - a) * zoom;
    return (
      <div
        className={`lt-paso ${lado}${propia ? '' : ' heredada'}`}
        data-barra={lado}
        style={{ left: X(a), width: Math.max(6, w) }}
        title={`${lado === 'entra' ? 'Entrada' : 'Salida'}: ${NOMBRE_PASO[c.tipo] ?? c.tipo}, ${coma(c.dur, 2)} s${propia ? '\nArrastra para moverla, o el borde para que dure más o menos' : '\nViene de «Uno detrás de otro» de su grupo'}`}
        onPointerDown={propia ? (e) => pulsarBarra(e, n.id, lado, 'todo') : undefined}
      >
        {w > 46 && <span>{NOMBRE_PASO[c.tipo] ?? c.tipo}</span>}
        {propia && <b onPointerDown={(e) => pulsarBarra(e, n.id, lado, 'borde')} />}
      </div>
    );
  };
  return (
    <div className={`lt-elemento${elegido ? ' elegido' : ''}${n.oculto ? ' oculto' : ''}`} data-fila={n.id} style={{ containIntrinsicHeight: `auto ${24 + props.length * 22 + (curva ? ALTO : 0)}px` }} onPointerEnter={() => encima.set(n.id)} onPointerLeave={() => encima.set(null)}>
      <div className="lt-fila">
        <div className="lt-cab" style={{ paddingLeft: 6 + Math.min(4, hondo) * 10 }} onPointerDown={elegirlo}>
          {conClaves.length ? (
            <button className="lm-plegar" title={plegado ? 'Ver sus propiedades' : 'Recoger sus propiedades'} onClick={plegar}>
              <Ic n={plegado ? 'derecha' : 'abajo'} t={12} />
            </button>
          ) : (
            <span className="lm-plegar" />
          )}
          <span className="lm-tipo">
            <Ic n={ICONO_NODO[n.tipo]} t={13} />
          </span>
          <span className="lm-nombre">{L.nombreNodo(n)}</span>
        </div>
        <div className="lt-carril" onPointerDown={(e) => recuadro(e, alRecuadro)}>
          <Fondo zoom={zoom} x0={x0} dur={dur} />
          {barra('entra')}
          {barra('sale')}
          {[...sitios].map(([k, refs]) => (
            <Rombo key={k} resumen x={X(refs[0].t - ini)} refs={refs} elegida={refs.some((r) => suyas.has(nombreK(r)))} titulo={refs.map((r) => L.PROPS_NODO[r.prop].nombre).join(', ')} />
          ))}
        </div>
      </div>
      {props.map((prop) => (
        <div key={prop}>
          <div className="lt-fila prop">
            <div className="lt-cab" style={{ paddingLeft: 28 + Math.min(4, hondo) * 10 }}>
              <span className="lm-nombre" title={`${L.PROPS_NODO[prop].nombre}: pulsa para elegir todos sus keyframes`} onPointerDown={() => clavesL.set((L.clavesDe(n, prop) as ClaveNodo[]).filter(dentro).map((k) => ({ id: n.id, prop, t: k.t })))}>
                {L.PROPS_NODO[prop].nombre}
              </span>
              <ValorAhora n={n} prop={prop} ini={ini} />
              <RomboCampo ids={[n.id]} props={[prop]} />
              <button
                className={`lt-boton-curva${curva === prop ? ' activo' : ''}`}
                data-editor-curvas={prop}
                disabled={(L.clavesDe(n, prop) as ClaveNodo[]).length < 2}
                title={curva === prop ? 'Cerrar el editor de curvas' : 'Editor de curvas: el valor en el tiempo, con los tiradores de cada keyframe'}
                onClick={() => tiempo.set((t) => ({ ...t, curva: curva === prop ? null : { id: n.id, prop } }))}
              >
                <svg width="14" height="10" viewBox="0 0 14 10" aria-hidden="true">
                  <path d="M1 9C6 9 8 1 13 1" fill="none" stroke="currentColor" strokeWidth="1.5" />
                </svg>
              </button>
            </div>
            <div className="lt-carril" onPointerDown={(e) => recuadro(e, alRecuadro)}>
              <Fondo zoom={zoom} x0={x0} dur={dur} />
              {(L.clavesDe(n, prop) as ClaveNodo[]).filter(dentro).map((k) => {
                const r = { id: n.id, prop, t: k.t };
                return <Rombo key={k.t} x={X(k.t - ini)} refs={[r]} elegida={suyas.has(nombreK(r))} titulo={`${L.PROPS_NODO[prop].nombre}: ${mostrar(prop, k.v)}`} />;
              })}
            </div>
          </div>
          {curva === prop && (L.clavesDe(n, prop) as ClaveNodo[]).length > 1 && <Curvas n={n} prop={prop} zoom={zoom} x0={x0} dur={dur} ini={ini} suyas={suyas} alRecuadro={alRecuadro} />}
        </div>
      ))}
    </div>
  );
}, mismas);

export function mostrar(prop: PropNodo, v: ClaveNodo['v']) {
  const d = L.PROPS_NODO[prop] as { k?: number; dec?: number; sufijo?: string };
  if (typeof v === 'string') return v;
  const uno = (x: number) => `${String(L.red(x * (d.k ?? 1), d.dec ?? 1)).replace('.', ',')}${d.sufijo ?? ''}`;
  return Array.isArray(v) ? v.map(uno).join(' ') : uno(v);
}
function ValorAhora({ n, prop, ini }: { n: Nodo; prop: PropNodo; ini: number }) {
  const s = useSyncExternalStore(relojL.suscribir, () => (ed.get().reproduce ? -1 : relojL.get()));
  if (s < 0) return null;
  const v = L.valorNodo(n, prop, ini + s) as ClaveNodo['v'];
  return <span className="lt-valor">{typeof v === 'string' && <i style={{ background: v }} />}{mostrar(prop, v)}</span>;
}

// ── Editor de curvas ──────────────────────────────────────────────────
const ALTO = 150;
const AIRE = 14;
const COLORES = ['#ffd84a', '#6fb6ff', '#8fe3b8', '#ff9db0'];
/** Un valor en números: él mismo, los cuatro radios o el rojo, el verde y el azul. */
const partes = (v: ClaveNodo['v'], n = 1): number[] => (typeof v === 'string' ? [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16)) : Array.isArray(v) ? v : Array(n).fill(v));
/**
 * El valor en el tiempo, alineado con las filas. Cada keyframe se arrastra (también en vertical, si es un número) y tiene
 * un tirador hacia el de antes y otro hacia el de después (⇧ los deja horizontales).
 */
function Curvas({ n, prop, zoom, x0, dur, ini, suyas, alRecuadro }: { n: Nodo; prop: PropNodo; zoom: number; x0: number; dur: number; ini: number; suyas: Set<string>; alRecuadro: (r: Recuadro | null) => void }) {
  // La escala vertical no cambia mientras se arrastra: si no, el punto se escapa del ratón.
  const fijo = useRef<[number, number] | null>(null);
  const [, repintar] = useState(0);
  const ks = L.clavesDe(n, prop) as ClaveNodo[];
  const N = ks.some((k) => Array.isArray(k.v)) ? 4 : 1;
  const vs = ks.map((k) => partes(k.v, N));
  const color = typeof ks[0].v === 'string';
  const muestras: { t: number; v: number[] }[] = [{ t: ini, v: vs[0] }];
  for (let i = 1; i < ks.length; i++) {
    const [a, b] = [ks[i - 1].t, ks[i].t];
    const m = Math.max(2, Math.min(80, Math.round(((b - a) * zoom) / 4)));
    for (let j = 0; j < m; j++) muestras.push({ t: a + ((b - a) * j) / m, v: partes(L.valorClaves(ks, prop, a + ((b - a) * j) / m) as ClaveNodo['v'], N) });
    // Justo antes del keyframe: así el salto de «mantener» sale recto.
    muestras.push({ t: b, v: partes(L.valorClaves(ks, prop, Math.max(a, b - 2e-4)) as ClaveNodo['v'], N) });
  }
  muestras.push({ t: Math.max(ini + dur, ks[ks.length - 1].t), v: vs[vs.length - 1] });
  const tiradores: { i: number; tramo: number; lado: 'entra' | 'sale'; parte: number; t: number; v: number; y: number }[] = [];
  for (let i = 1; i < ks.length; i++) {
    const c = tiradoresDe(ks[i].curva);
    if (!c || ks[i].t - ks[i - 1].t < 1e-6) continue;
    const cambio = vs[i].map((v, j) => Math.abs(v - vs[i - 1][j]));
    const parte = cambio.indexOf(Math.max(...cambio));
    const [va, vb] = [vs[i - 1][parte], vs[i][parte]];
    for (const [k, lado, x, y] of [[i - 1, 'sale', c[0], c[1]], [i, 'entra', c[2], c[3]]] as [number, 'entra' | 'sale', number, number][]) {
      if (ks.length > 8 && !suyas.has(nombreK({ id: n.id, prop, t: ks[k].t }))) continue;
      tiradores.push({ i: k, tramo: i, lado, parte, t: ks[i - 1].t + (ks[i].t - ks[i - 1].t) * x, v: va + (vb - va) * y, y });
    }
  }
  const todos = [...muestras.flatMap((m) => m.v), ...tiradores.map((t) => t.v)];
  let [min, max] = [Math.min(...todos), Math.max(...todos)];
  if (max - min < 1e-4) [min, max] = [min - Math.max(0.1, Math.abs(min) * 0.2), max + Math.max(0.1, Math.abs(max) * 0.2)];
  if (fijo.current) [min, max] = fijo.current;
  const Y = (v: number) => AIRE + (1 - (v - min) / (max - min)) * (ALTO - 2 * AIRE);
  const X = (t: number) => (t - ini - x0) * zoom;
  const congelar = () => {
    fijo.current = [min, max];
    const soltar = () => {
      window.removeEventListener('pointerup', soltar);
      window.removeEventListener('pointercancel', soltar);
      fijo.current = null;
      repintar((k) => k + 1);
    };
    window.addEventListener('pointerup', soltar);
    window.addEventListener('pointercancel', soltar);
  };
  const arrastrarTirador = (e: React.PointerEvent, t: (typeof tiradores)[number]) => {
    const r = (e.currentTarget as SVGElement).ownerSVGElement!.getBoundingClientRect();
    const [a, b] = [ks[t.tramo - 1].t, ks[t.tramo].t];
    const [va, vb] = [vs[t.tramo - 1][t.parte], vs[t.tramo][t.parte]];
    pulsarTiradorL(e, { id: n.id, prop, t: ks[t.i].t }, t.lado, (m) => {
      const x = ((m.clientX - r.left) / zoom + x0 + ini - a) / (b - a);
      const v = max - ((m.clientY - r.top - AIRE) / (ALTO - 2 * AIRE)) * (max - min);
      const y = m.shiftKey ? (t.lado === 'sale' ? 0 : 1) : Math.abs(vb - va) < 1e-9 ? t.y : (v - va) / (vb - va);
      return [Math.min(1, Math.max(0, x)), y];
    });
  };
  return (
    <div className="lt-fila curvas" style={{ height: ALTO }}>
      <div className="lt-cab">
        <span className="tope">{color ? '' : mostrar(prop, max)}</span>
        <span className="suelo">{color ? '' : mostrar(prop, min)}</span>
      </div>
      <div className="lt-carril" onPointerDown={(e) => recuadro(e, alRecuadro)}>
        <Fondo zoom={zoom} x0={x0} dur={dur} />
        <svg width="100%" height={ALTO} onPointerDownCapture={congelar}>
          {[min, max].map((v) => (
            <line key={v} className="guia" x1={X(ini)} x2={X(ini + dur)} y1={Y(v)} y2={Y(v)} />
          ))}
          {vs[0].map((_, j) => (
            <polyline key={j} points={muestras.map((m) => `${X(m.t).toFixed(1)},${Y(m.v[j]).toFixed(1)}`).join(' ')} fill="none" stroke={color ? ['#ff6b6b', '#5fd38a', '#6fa8ff'][j] : COLORES[j]} strokeWidth="1.5" />
          ))}
          {tiradores.map((t) => (
            <g key={`${t.i}-${t.lado}`} className="tirador-curva" data-tirador={`${t.i}${t.lado}`} onPointerDown={(e) => arrastrarTirador(e, t)}>
              <line x1={X(ks[t.i].t)} y1={Y(vs[t.i][t.parte])} x2={X(t.t)} y2={Y(t.v)} />
              <circle className="zona" cx={X(t.t)} cy={Y(t.v)} r={8} />
              <circle cx={X(t.t)} cy={Y(t.v)} r={3.5} />
              <title>Tirador de {t.lado === 'sale' ? 'salida' : 'llegada'} (⇧: horizontal)</title>
            </g>
          ))}
          {ks.map((k, i) =>
            (color ? [0, 1, 2] : N === 4 ? [0, 1, 2, 3] : [0]).map((j) => {
              const r: RefK = { id: n.id, prop, t: k.t };
              return (
                <rect
                  key={`${i}-${j}`}
                  className={`punto-curva${suyas.has(nombreK(r)) ? ' elegida' : ''}`}
                  x={X(k.t) - 4}
                  y={Y(vs[i][j]) - 4}
                  width={8}
                  height={8}
                  transform={`rotate(45 ${X(k.t)} ${Y(vs[i][j])})`}
                  data-claves={refsJson([r])}
                  data-punto={i}
                  onPointerDown={(e) => pulsarRombo(e, [r], typeof k.v === 'number' ? (max - min) / (ALTO - 2 * AIRE) : 0)}
                >
                  <title>{mostrar(prop, k.v)}</title>
                </rect>
              );
            }),
          )}
        </svg>
      </div>
    </div>
  );
}
