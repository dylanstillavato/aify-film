// Keyframes en la línea de tiempo: los rombos del clip, sus filas (una por propiedad) al desplegarlo y
// el editor de curvas de una propiedad. El estado y los gestos, en src/claves.ts; las cuentas, en
// shared/claves.mjs y shared/curvas.mjs.
import { useRef, useState, useSyncExternalStore } from 'react';
import { clavesVisibles, idClave, propsConClaves } from '../../shared/claves.mjs';
import { tiradoresDe } from '../../shared/curvas.mjs';
import { deProp, nombreFx } from '../../shared/pila.mjs';
import { fuenteEn, localDeFuente, valorEn, velocidadEn } from '../../shared/modelo.mjs';
import { clavesSel, clavesVista, desplegar, ponerCurvaElegidas, pulsarClave, pulsarTirador, recuadroClaves, type RefClave } from '../claves';
import { useEstado, useReloj } from '../estado';
import type { AtajoCurva, Clave, Clip, PropClave } from '../tipos';
import './claves-linea.css';

const FIJOS: Partial<Record<PropClave, string>> = { escala: 'Zoom', x: 'Horizontal', y: 'Vertical', giro: 'Rotación', opacidad: 'Opacidad', recorte: 'Recorte', esquinas: 'Perspectiva', volumen: 'Volumen', velocidad: 'Velocidad' };
const nombreDe = (prop: PropClave) => FIJOS[prop] ?? nombreFx(prop);
const COLORES = ['#ffd84a', '#6fb6ff', '#8fe3b8', '#ff9db0', '#b9a6ff', '#ffb547', '#c6ff3d', '#e6e7ea'];
const ATAJOS: { id: AtajoCurva; t: string; ayuda: string }[] = [
  { id: 'lineal', t: 'Lineal', ayuda: 'Llega y sale en línea recta' },
  { id: 'mantener', t: 'Mantener', ayuda: 'Se queda con su valor hasta el siguiente keyframe, y ahí salta' },
  { id: 'suave', t: 'Suave', ayuda: 'Frena al llegar y arranca despacio (F9)' },
  { id: 'suaveEntrar', t: 'Suave al entrar', ayuda: 'Frena al llegar; la salida no cambia (⇧F9)' },
  { id: 'suaveSalir', t: 'Suave al salir', ayuda: 'Arranca despacio; la llegada no cambia (⇧⌘F9)' },
];

const coma = (x: number, dec: number) => String(Math.round(x * 10 ** dec) / 10 ** dec).replace('.', ',');
function mostrar(prop: PropClave, v: unknown) {
  if (typeof v !== 'number') return '';
  const fx = deProp(prop);
  if (fx) return (fx.a as { fmt: (v: number) => string }).fmt(v);
  if (prop === 'velocidad') return `×${coma(v, 2)}`;
  if (prop === 'giro') return `${coma(v, 1)}°`;
  return `${coma(v * 100, 1)}${prop === 'x' || prop === 'y' ? '' : '%'}`;
}

const useElegidas = () => useSyncExternalStore(clavesSel.suscribir, clavesSel.get);
const useVista = () => useSyncExternalStore(clavesVista.suscribir, clavesVista.get);

/** Rombos de los keyframes del clip (todas las propiedades juntas; los de velocidad sola, en azul) y el botón de desplegarlos. */
export function RombosClip({ c, zoom, seleccionado }: { c: Clip; zoom: number; seleccionado: boolean }) {
  const sel = new Set(useElegidas().map(idClave));
  const abierto = useVista().abiertos.includes(c.id);
  const sitios = new Map<number, { local: number; refs: RefClave[] }>();
  for (const k of clavesVisibles(c)) {
    const s = Math.round(k.local * 1000);
    if (!sitios.has(s)) sitios.set(s, { local: k.local, refs: [] });
    sitios.get(s)!.refs.push({ clip: c.id, prop: k.prop as PropClave, t: k.t });
  }
  if (!sitios.size) return null;
  return (
    <>
      {[...sitios].map(([s, { local, refs }]) => (
        <Rombo key={s} c={c} zoom={zoom} left={local * zoom - 5} refs={refs} elegida={refs.some((r) => sel.has(idClave(r)))} />
      ))}
      {(seleccionado || abierto) && c.dur * zoom > 46 && (
        <button
          className={`desplegar-claves${abierto ? ' abierto' : ''}`}
          title={abierto ? 'Ocultar las filas de keyframes (U)' : 'Ver una fila por propiedad con sus keyframes (U)'}
          onPointerDown={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
          onClick={() => desplegar([c.id])}
        >
          ▸
        </button>
      )}
    </>
  );
}

function Rombo({ c, zoom, left, refs, elegida }: { c: Clip; zoom: number; left: number; refs: RefClave[]; elegida: boolean }) {
  const velocidad = refs.every((r) => r.prop === 'velocidad');
  return (
    <div
      className={`rombo-clave${velocidad ? ' velocidad' : ''}${elegida ? ' elegida' : ''}`}
      style={{ left }}
      data-claves={JSON.stringify(refs)}
      title={`${refs.map((r) => nombreDe(r.prop)).join(', ')}\nClic: elegirlo (⇧ suma) · arrastrar: moverlo · ⌥ + arrastrar: duplicarlo · ⌘C / ⌘V en el cabezal · ⌫ lo borra`}
      onPointerDown={(e) => pulsarClave(e, c, refs, zoom)}
      onDoubleClick={(e) => e.stopPropagation()}
    />
  );
}

/** Debajo de su pista, las filas de los clips desplegados. */
export function FilasClaves({ pista, zoom }: { pista: string; zoom: number }) {
  const { abiertos, curva } = useVista();
  const clips = useEstado((e) => e.proyecto.clips);
  const elegidas = useElegidas();
  const [caja, setCaja] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const suyos = abiertos.length ? clips.filter((c) => c.pista === pista && abiertos.includes(c.id)) : [];
  if (!suyos.length) return null;
  const sel = new Set(elegidas.map(idClave));
  return (
    <div className="filas-claves">
      {suyos.map((c) =>
        (propsConClaves(c) as PropClave[]).map((prop) => {
          const conCurva = curva?.clip === c.id && curva.prop === prop;
          return (
            <div key={`${c.id}-${prop}`}>
              <div className="fila fila-clave">
                <div className="cab cab-clave">
                  <span className="cab-nombre" title={nombreDe(prop)}>{nombreDe(prop)}</span>
                  <ValorAhora c={c} prop={prop} />
                  <button
                    className={conCurva ? 'activo' : ''}
                    title={conCurva ? 'Cerrar el editor de curvas' : 'Editor de curvas: el valor en el tiempo, con los tiradores de cada keyframe'}
                    onClick={() => clavesVista.set((v) => ({ ...v, curva: conCurva ? null : { clip: c.id, prop } }))}
                  >
                    <svg width="14" height="10" viewBox="0 0 14 10" aria-hidden="true">
                      <path d="M1 9C6 9 8 1 13 1" fill="none" stroke="currentColor" strokeWidth="1.5" />
                    </svg>
                  </button>
                </div>
                <div className="carril" onPointerDown={(e) => recuadroClaves(e, setCaja)}>
                  <div className="barra-clave" style={{ left: c.start * zoom, width: c.dur * zoom }} />
                  {clavesVisibles(c, [prop]).map((k) => {
                    const r = { clip: c.id, prop, t: k.t };
                    return <Rombo key={k.t} c={c} zoom={zoom} left={(c.start + k.local) * zoom - 5} refs={[r]} elegida={sel.has(idClave(r))} />;
                  })}
                </div>
              </div>
              {conCurva && <EditorCurvas c={c} prop={prop} zoom={zoom} sel={sel} alRecuadro={(e) => recuadroClaves(e, setCaja)} />}
            </div>
          );
        }),
      )}
      {caja && <div className="caja-seleccion" style={{ position: 'fixed', left: caja.x0, top: caja.y0, width: caja.x1 - caja.x0, height: caja.y1 - caja.y0 }} />}
    </div>
  );
}

const valorDe = (c: Clip, prop: PropClave, local: number) => (prop === 'velocidad' ? velocidadEn(c, local) : valorEn(c, prop, fuenteEn(c, local)));

function ValorAhora({ c, prop }: { c: Clip; prop: PropClave }) {
  const { t } = useReloj();
  return <span className="tenue mini">{mostrar(prop, valorDe(c, prop, Math.min(c.dur, Math.max(0, t - c.start))))}</span>;
}

/** Los números de un valor: uno, los 4 lados del recorte o las 8 coordenadas de la perspectiva. */
function partes(prop: PropClave, v: any): number[] {
  if (prop === 'recorte') return ['izq', 'der', 'arriba', 'abajo'].map((k) => Number(v?.[k]) || 0);
  if (prop === 'esquinas') return [0, 1, 2, 3].flatMap((i) => [Number(v?.[i]?.x) || 0, Number(v?.[i]?.y) || 0]);
  // La forma de una pluma: dónde está cada punto.
  if (Array.isArray(v)) return v.flatMap((q) => [Number(q?.x) || 0, Number(q?.y) || 0]);
  return [Number(v) || 0];
}

const ALTO = 150;
const MARGEN = 14;

/**
 * Valor de la propiedad en el tiempo, alineado con la línea de tiempo. Cada keyframe se arrastra
 * (también en vertical, si es un número) y tiene un tirador hacia el de antes y otro hacia el de
 * después; ⇧ los deja horizontales. En el recorte y la perspectiva, los tiradores van sobre la
 * parte que más cambia en cada tramo.
 */
function EditorCurvas({ c, prop, zoom, sel, alRecuadro }: { c: Clip; prop: PropClave; zoom: number; sel: Set<string>; alRecuadro: (e: React.PointerEvent) => void }) {
  // La escala vertical no cambia mientras se arrastra: si no, el punto se escapa del ratón.
  const fijo = useRef<[number, number] | null>(null);
  const [, repintar] = useState(0);
  const ks = (c.claves?.[prop] || []) as Clave[];
  const locales = ks.map((k) => localDeFuente(c, k.t));
  const vs = ks.map((k) => partes(prop, k.v));
  const dentro = (l: number) => l >= -1e-3 && l <= c.dur + 1e-3;

  // La curva: puntos en cada tramo que se ve (los tramos largos no llevan miles).
  const bordes = [0, ...locales.filter((l) => l > 1e-4 && l < c.dur - 1e-4), c.dur];
  const muestras: { l: number; v: number[] }[] = [];
  bordes.slice(1).forEach((b, i) => {
    const a = bordes[i];
    const n = Math.max(2, Math.min(80, Math.round(((b - a) * zoom) / 4)));
    for (let j = 0; j < n; j++) muestras.push({ l: a + ((b - a) * j) / n, v: partes(prop, valorDe(c, prop, a + ((b - a) * j) / n)) });
    // Justo antes del keyframe: así el salto de «mantener» sale recto.
    muestras.push({ l: b, v: partes(prop, valorDe(c, prop, Math.max(a, b - 2e-4))) });
  });
  muestras.push({ l: c.dur, v: partes(prop, valorDe(c, prop, c.dur)) });

  // Tiradores: los de los keyframes elegidos, o todos si hay pocos.
  const alTiempo = (i: number, x: number) => (prop === 'velocidad' ? locales[i - 1] + (locales[i] - locales[i - 1]) * x : localDeFuente(c, ks[i - 1].t + (ks[i].t - ks[i - 1].t) * x));
  const tiradores: { i: number; tramo: number; lado: 'entra' | 'sale'; parte: number; l: number; v: number; y: number }[] = [];
  for (let i = 1; i < ks.length; i++) {
    const t = tiradoresDe(ks[i].curva);
    if (!t || ks[i].t - ks[i - 1].t < 1e-6) continue;
    const cambio = vs[i].map((v, j) => Math.abs(v - vs[i - 1][j]));
    const parte = cambio.indexOf(Math.max(...cambio));
    const [va, vb] = [vs[i - 1][parte], vs[i][parte]];
    for (const [k, lado, x, y] of [[i - 1, 'sale', t[0], t[1]], [i, 'entra', t[2], t[3]]] as [number, 'entra' | 'sale', number, number][]) {
      if (!dentro(locales[k]) || (ks.length > 8 && !sel.has(idClave({ clip: c.id, prop, t: ks[k].t })))) continue;
      tiradores.push({ i: k, tramo: i, lado, parte, l: alTiempo(i, x), v: va + (vb - va) * y, y });
    }
  }

  const todos = [...muestras.flatMap((m) => m.v), ...tiradores.map((t) => t.v)];
  let [min, max] = [Math.min(...todos), Math.max(...todos)];
  if (max - min < 1e-4) [min, max] = [min - Math.max(0.1, Math.abs(min) * 0.2), max + Math.max(0.1, Math.abs(max) * 0.2)];
  if (fijo.current) [min, max] = fijo.current;
  const Y = (v: number) => MARGEN + (1 - (v - min) / (max - min)) * (ALTO - 2 * MARGEN);
  const X = (l: number) => l * zoom;

  const congelar = () => {
    fijo.current = [min, max];
    const soltar = () => {
      window.removeEventListener('pointerup', soltar);
      window.removeEventListener('pointercancel', soltar);
      fijo.current = null;
      repintar((n) => n + 1);
    };
    window.addEventListener('pointerup', soltar);
    window.addEventListener('pointercancel', soltar);
  };
  const arrastrarTirador = (e: React.PointerEvent, t: (typeof tiradores)[number]) => {
    const r = (e.currentTarget as SVGElement).ownerSVGElement!.getBoundingClientRect();
    const [a, b] = [t.tramo - 1, t.tramo];
    const [va, vb] = [vs[a][t.parte], vs[b][t.parte]];
    pulsarTirador(e, { clip: c.id, prop, t: ks[t.i].t }, t.lado, (ev) => {
      const l = (ev.clientX - r.left) / zoom;
      const x = prop === 'velocidad' ? (l - locales[a]) / (locales[b] - locales[a]) : (fuenteEn(c, l) - ks[a].t) / (ks[b].t - ks[a].t);
      const v = max - ((ev.clientY - r.top - MARGEN) / (ALTO - 2 * MARGEN)) * (max - min);
      const y = ev.shiftKey ? (t.lado === 'sale' ? 0 : 1) : Math.abs(vb - va) < 1e-9 ? t.y : (v - va) / (vb - va);
      return [Math.min(1, Math.max(0, x)), y];
    });
  };
  const hay = [...sel].some((id) => id.startsWith(`${c.id}|${prop}|`));
  return (
    <div className="fila editor-curvas" style={{ height: ALTO }}>
      <div className="cab">
        {ATAJOS.map((a) => (
          <button key={a.id} disabled={!hay} title={hay ? a.ayuda : 'Elige antes uno o varios keyframes'} onClick={() => ponerCurvaElegidas(a.id)}>
            {a.t}
          </button>
        ))}
        <span className="tope mini tenue">{mostrar(prop, max)}</span>
        <span className="suelo mini tenue">{mostrar(prop, min)}</span>
      </div>
      <div className="carril" onPointerDown={alRecuadro}>
        <svg style={{ left: c.start * zoom }} width={Math.max(1, c.dur * zoom)} height={ALTO} onPointerDownCapture={congelar}>
          <rect className="fondo" x={0} y={0} width={Math.max(1, c.dur * zoom)} height={ALTO} />
          {[min, max].map((v) => (
            <line key={v} className="guia" x1={0} x2={X(c.dur)} y1={Y(v)} y2={Y(v)} />
          ))}
          {vs[0]?.map((_, j) => (
            <polyline key={j} points={muestras.map((m) => `${X(m.l).toFixed(1)},${Y(m.v[j]).toFixed(1)}`).join(' ')} fill="none" stroke={prop === 'velocidad' ? '#6fb6ff' : COLORES[j % COLORES.length]} strokeWidth="1.5" />
          ))}
          {tiradores.map((t) => (
            <g key={`${t.i}-${t.lado}`} className="tirador-curva" onPointerDown={(e) => arrastrarTirador(e, t)}>
              <line x1={X(locales[t.i])} y1={Y(vs[t.i][t.parte])} x2={X(t.l)} y2={Y(t.v)} />
              <circle className="zona" cx={X(t.l)} cy={Y(t.v)} r={8} />
              <circle cx={X(t.l)} cy={Y(t.v)} r={3.5} />
              <title>Tirador de {t.lado === 'sale' ? 'salida' : 'entrada'} (⇧: horizontal)</title>
            </g>
          ))}
          {ks.map((k, i) =>
            !dentro(locales[i])
              ? null
              : vs[i].map((v, j) => {
                  const r: RefClave = { clip: c.id, prop, t: k.t };
                  return (
                    <rect
                      key={`${i}-${j}`}
                      className={`punto-curva${sel.has(idClave(r)) ? ' elegida' : ''}`}
                      x={X(locales[i]) - 4}
                      y={Y(v) - 4}
                      width={8}
                      height={8}
                      transform={`rotate(45 ${X(locales[i])} ${Y(v)})`}
                      data-claves={JSON.stringify([r])}
                      onPointerDown={(e) => pulsarClave(e, c, [r], zoom, typeof k.v === 'number' ? (max - min) / (ALTO - 2 * MARGEN) : 0)}
                    >
                      <title>{mostrar(prop, k.v) || nombreDe(prop)}</title>
                    </rect>
                  );
                }),
          )}
        </svg>
      </div>
    </div>
  );
}
