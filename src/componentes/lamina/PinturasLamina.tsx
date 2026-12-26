// Rellenos y bordes en lista: cada pintura con su color, degradado (con sus paradas) o imagen, su opacidad y su ojo.
import { useRef, useState } from 'react';
import * as L from '../../../shared/lamina.mjs';
import { useEstado, useMedios } from '../../estado';
import { ed, imagenesDelProyecto, pinturaDe, traerImagenes } from '../../lamina';
import type { Nodo, Parada, Pintura } from '../../tipos';
import { SelectorColor } from '../SelectorColor';
import { CampoNum } from './CampoNum';
import { Ic } from './IconosLamina';
import { RomboCampo } from './RomboCampo';

const TIPOS: [Pintura['tipo'], string][] = [['solido', 'Color'], ['lineal', 'Lineal'], ['radial', 'Radial'], ['angular', 'Angular'], ['imagen', 'Imagen']];

export function CampoColor({ color, poner, titulo }: { color: string; poner: (c: string) => void; titulo: string }) {
  const [texto, setTexto] = useState<string | null>(null);
  const aplicar = (t: string) => {
    const m = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(t.trim());
    if (m) poner(`#${m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1]}`.toUpperCase());
    setTexto(null);
  };
  return (
    <span className="lm-color" title={titulo}>
      <SelectorColor value={color} title={titulo} onChange={(c) => poner(c.toUpperCase())} />
      <input
        aria-label={titulo}
        spellCheck={false}
        value={texto ?? color.replace('#', '').toUpperCase()}
        onFocus={(ev) => ev.target.select()}
        onChange={(ev) => setTexto(ev.target.value)}
        onBlur={() => texto !== null && aplicar(texto)}
        onKeyDown={(ev) => {
          if (ev.key === 'Enter') ev.currentTarget.blur();
          if (ev.key === 'Escape') setTexto(null);
        }}
      />
    </span>
  );
}
export const Pct = ({ v, poner, titulo = 'Opacidad' }: { v: number | undefined; poner: (fn: (v: number) => number) => void; titulo?: string }) => <CampoNum etq={null} titulo={titulo} valor={v === undefined ? undefined : v * 100} poner={(fn) => poner((x) => L.red(fn(x * 100) / 100, 4))} min={0} max={100} decimales={0} sufijo="%" />;

/** La lista de rellenos o de bordes de lo elegido (si no son iguales en todos, se ofrece poner uno). */
export function Pinturas({ nodos, lista, titulo, nuevo, cambiar, children }: { nodos: Nodo[]; lista: 'rellenos' | 'bordes'; titulo: string; nuevo: Pintura; cambiar: (fn: (n: Nodo) => Nodo, que?: string) => void; children?: React.ReactNode }) {
  const [abierta, setAbierta] = useState<number | null>(null);
  const suyas = nodos.map((n) => n[lista] ?? []);
  const iguales = suyas.every((s) => s === suyas[0] || JSON.stringify(s) === JSON.stringify(suyas[0]));
  const ps = iguales ? suyas[0] : [];
  const poner = (fn: (ps: Pintura[]) => Pintura[], que?: string) => cambiar((n) => ({ ...n, [lista]: fn(n[lista] ?? []) }), que);
  const una = (i: number, c: Partial<Pintura> | ((p: Pintura) => Pintura), que?: string) => poner((x) => x.map((p, j) => (j === i ? (typeof c === 'function' ? c(p) : { ...p, ...c }) : p)), que);
  return (
    <section className="lm-seccion">
      <header>
        <h5>{titulo}</h5>
        <button className="lm-mini puesto" title={`Añadir ${lista === 'rellenos' ? 'un relleno' : 'un borde'}`} onClick={() => poner((x) => (iguales ? [...x, nuevo] : [nuevo]))}>
          <Ic n="mas" t={14} />
        </button>
      </header>
      {!iguales && <p className="lm-ayuda">Son distintos. Pulsa + para poner el mismo en todos.</p>}
      {/* Lo de encima, arriba: como en la lista de capas. */}
      {ps
        .map((p, i) => ({ p, i }))
        .reverse()
        .map(({ p, i }) => (
          <div key={i} className={`lm-pintura${p.oculta ? ' oculta' : ''}`}>
            <div className="lm-fila">
              {p.tipo === 'solido' ? (
                <CampoColor color={p.color!} titulo="Color" poner={(color) => una(i, { color }, `${lista}${i}`)} />
              ) : (
                <button className="lm-color" title="Cambiarlo" onClick={() => setAbierta(abierta === i ? null : i)}>
                  <Muestra p={p} />
                  <span>{TIPOS.find((x) => x[0] === p.tipo)![1]}</span>
                </button>
              )}
              {i === L.indiceSolido(ps) && <RomboCampo props={[lista === 'rellenos' ? 'relleno' : 'borde']} />}
              <Pct v={p.op ?? 1} poner={(fn) => una(i, (q) => ({ ...q, op: fn(q.op ?? 1) }), `${lista}op${i}`)} />
              <button className="lm-mini puesto" title="Tipo y ajustes" onClick={() => setAbierta(abierta === i ? null : i)}>
                <Ic n={abierta === i ? 'abajo' : 'derecha'} t={12} />
              </button>
              <button className="lm-mini puesto" title={p.oculta ? 'Enseñar' : 'Esconder'} onClick={() => una(i, { oculta: p.oculta ? undefined : true })}>
                <Ic n={p.oculta ? 'ojoNo' : 'ojo'} t={13} />
              </button>
              <button className="lm-mini puesto" title="Quitar" onClick={() => poner((x) => x.filter((_, j) => j !== i))}>
                <Ic n="menos" t={13} />
              </button>
            </div>
            {abierta === i && <Ajustes p={p} i={i} lista={lista} nodo={nodos[0]} poner={(c, que) => una(i, c, que)} />}
          </div>
        ))}
      {children}
    </section>
  );
}

function Muestra({ p }: { p: Pintura }) {
  const ms = useMedios();
  const fondo = p.tipo === 'imagen' ? `center / cover no-repeat url("${ms[p.medio!]?.urlProxy ?? ''}")` : L.fondoCss(p, 18, 18);
  return <i className="lm-muestra" style={{ background: fondo }} />;
}

/** El mismo relleno pasado a otro tipo, sin perder lo que se pueda (el color, las paradas). */
function aTipo(p: Pintura, tipo: Pintura['tipo'], imagen?: string): Pintura {
  if (tipo === p.tipo) return p;
  const base = { op: p.op ?? 1, ...(p.oculta ? { oculta: true } : {}) };
  if (tipo === 'solido') return { ...base, tipo, color: p.paradas?.[0]?.color ?? '#D9D9D9' };
  if (tipo === 'imagen') return imagen ? { ...pinturaDe(imagen), ...base } : p;
  const color = p.color ?? p.paradas?.[0]?.color ?? '#FFFFFF';
  return { ...base, tipo, paradas: p.paradas ?? [{ p: 0, color }, { p: 1, color, op: 0 }] };
}

function Ajustes({ p, i, lista, nodo, poner }: { p: Pintura; i: number; lista: 'rellenos' | 'bordes'; nodo: Nodo; poner: (c: Partial<Pintura> | ((p: Pintura) => Pintura), que?: string) => void }) {
  const proyecto = useEstado((e) => e.proyecto);
  const ms = useMedios();
  const imagenes = imagenesDelProyecto(proyecto);
  const [eligiendo, setEligiendo] = useState(false);
  const degradado = ['lineal', 'radial', 'angular'].includes(p.tipo);
  const cambiarTipo = (t: Pintura['tipo']) => {
    if (t === 'imagen') return setEligiendo(true);
    setEligiendo(false);
    poner((q) => aTipo(q, t));
    ed.set((e) => ({ ...e, degradado: t !== 'solido' && e.sel.length === 1 ? { id: nodo.id, lista, i } : null, puntos: null }));
  };
  const elegida = (id: string) => {
    setEligiendo(false);
    poner((q) => (q.tipo === 'imagen' ? { ...q, medio: id, razon: pinturaDe(id).razon, zoom: undefined, fx: undefined, fy: undefined } : aTipo(q, 'imagen', id)));
  };
  return (
    <div className="lm-ajustes">
      <div className="lm-segmento">
        {TIPOS.map(([t, n]) => (
          <button key={t} className={(eligiendo ? 'imagen' : p.tipo) === t ? 'activo' : ''} onClick={() => cambiarTipo(t)}>
            {n}
          </button>
        ))}
      </div>
      {(eligiendo || p.tipo === 'imagen') && (
        <div className="lm-imagenes">
          {imagenes.map(([id, m]) => (
            <button key={id} className={p.medio === id ? 'activo' : ''} title={m.nombre} style={{ backgroundImage: `url("${ms[id]?.urlProxy ?? ''}")` }} onClick={() => elegida(id)} />
          ))}
          <button
            title="Una imagen de este Mac"
            onClick={async () => {
              const [id] = await traerImagenes((await window.filmDiseno.elegirImagenes()).slice(0, 1));
              if (id) elegida(id);
            }}
          >
            <Ic n="mas" />
          </button>
        </div>
      )}
      {p.tipo === 'imagen' && !eligiendo && (
        <>
          <div className="lm-segmento">
            {([['llenar', 'Rellenar'], ['encajar', 'Ajustar'], ['estirar', 'Estirar']] as const).map(([a, n]) => (
              <button key={a} className={(p.ajuste ?? 'llenar') === a ? 'activo' : ''} onClick={() => poner({ ajuste: a })}>
                {n}
              </button>
            ))}
          </div>
          {(p.ajuste ?? 'llenar') === 'llenar' && (
            <div className="lm-dos">
              <CampoNum etq="Zoom" titulo="Ampliar la imagen dentro de la figura" valor={(p.zoom ?? 1) * 100} poner={(fn) => poner((q) => ({ ...q, zoom: L.red(fn((q.zoom ?? 1) * 100) / 100, 4) }), 'zoom')} min={100} max={1000} decimales={0} sufijo="%" />
              <span />
              <CampoNum etq="X" titulo="Qué parte se ve, de izquierda (0) a derecha (100)" valor={(p.fx ?? 0.5) * 100} poner={(fn) => poner((q) => ({ ...q, fx: L.red(fn((q.fx ?? 0.5) * 100) / 100, 4) }), 'fx')} min={0} max={100} decimales={0} />
              <CampoNum etq="Y" titulo="Qué parte se ve, de arriba (0) a abajo (100)" valor={(p.fy ?? 0.5) * 100} poner={(fn) => poner((q) => ({ ...q, fy: L.red(fn((q.fy ?? 0.5) * 100) / 100, 4) }), 'fy')} min={0} max={100} decimales={0} />
            </div>
          )}
        </>
      )}
      {degradado && !eligiendo && <Paradas p={p} poner={poner} editar={() => ed.set((e) => ({ ...e, degradado: e.degradado ? null : { id: nodo.id, lista, i }, puntos: null }))} />}
    </div>
  );
}

/** La barra de un degradado: pulsar pone una parada, arrastrar la mueve y sacarla hacia abajo la quita. */
function Paradas({ p, poner, editar }: { p: Pintura; poner: (c: Partial<Pintura> | ((p: Pintura) => Pintura), que?: string) => void; editar: () => void }) {
  const barra = useRef<HTMLDivElement>(null);
  const ps = L.paradasDe(p) as Parada[];
  const [activa, setActiva] = useState(0);
  const k = Math.min(activa, ps.length - 1);
  const una = (c: Partial<Parada>, que: string) => poner((q) => ({ ...q, paradas: (L.paradasDe(q) as Parada[]).map((s, j) => (j === k ? { ...s, ...c } : s)) }), que);
  const enBarra = (x: number) => {
    const b = barra.current!.getBoundingClientRect();
    return Math.min(1, Math.max(0, (x - b.left) / b.width));
  };
  const arrastrar = (ev: React.PointerEvent, j: number, base: Parada[]) => {
    ev.preventDefault();
    ev.stopPropagation();
    setActiva(j);
    const s = base[j];
    const otras = base.filter((_, i) => i !== j);
    const y0 = ev.clientY;
    const mm = (m: PointerEvent) => {
      if (Math.abs(m.clientY - y0) > 36 && base.length > 2) {
        poner((q) => ({ ...q, paradas: otras }), 'parada');
        return setActiva(0);
      }
      const nueva = { ...s, p: L.red(enBarra(m.clientX), 3) };
      const lista = [...otras, nueva].sort((a, b) => a.p - b.p);
      poner((q) => ({ ...q, paradas: lista }), 'parada');
      setActiva(lista.indexOf(nueva));
    };
    const fin = () => {
      window.removeEventListener('pointermove', mm);
      window.removeEventListener('pointerup', fin);
    };
    window.addEventListener('pointermove', mm);
    window.addEventListener('pointerup', fin);
  };
  const css = `linear-gradient(90deg,${ps.map((s) => `${L.rgba(s.color, s.op)} ${s.p * 100}%`).join(',')})`;
  return (
    <>
      <div
        ref={barra}
        className="lm-barra-grad"
        title="Pulsa para poner una parada; arrástrala hacia abajo para quitarla"
        onPointerDown={(ev) => {
          if (ev.button !== 0) return;
          const x = L.red(enBarra(ev.clientX), 3);
          const cerca = ps.reduce((a, b) => (Math.abs(b.p - x) < Math.abs(a.p - x) ? b : a));
          const nueva = { ...cerca, p: x };
          const lista = [...ps, nueva].sort((a, b) => a.p - b.p);
          poner((q) => ({ ...q, paradas: lista }), 'parada');
          arrastrar(ev, lista.indexOf(nueva), lista);
        }}
      >
        <i style={{ background: css }} />
        {ps.map((s, j) => (
          <b key={j} className={j === k ? 'activa' : ''} style={{ left: `${s.p * 100}%`, background: s.color }} onPointerDown={(ev) => ev.button === 0 && arrastrar(ev, j, ps)} />
        ))}
      </div>
      <div className="lm-fila">
        <CampoColor color={ps[k].color} titulo="Color de la parada" poner={(color) => una({ color }, `parada${k}`)} />
        <Pct v={ps[k].op ?? 1} titulo="Opacidad de la parada" poner={(fn) => una({ op: fn(ps[k].op ?? 1) }, `paradaop${k}`)} />
        <CampoNum etq={null} titulo="Sitio de la parada" valor={ps[k].p * 100} poner={(fn) => una({ p: L.red(fn(ps[k].p * 100) / 100, 4) }, `paradap${k}`)} min={0} max={100} decimales={0} sufijo="%" />
      </div>
      <div className="lm-fila">
        <button className="lm-boton" title="Mover el principio y el final encima del dibujo" onClick={editar}>
          Ajustar en el lienzo
        </button>
        <button className="lm-boton" title="Las paradas, al revés" onClick={() => poner((q) => ({ ...q, paradas: (L.paradasDe(q) as Parada[]).map((s) => ({ ...s, p: L.red(1 - s.p, 4) })).reverse() }))}>
          Invertir
        </button>
      </div>
    </>
  );
}
