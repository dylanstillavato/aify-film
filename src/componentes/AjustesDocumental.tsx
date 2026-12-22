// Inspector de un rótulo o efecto de «Vlog documental»: todos sus ajustes (letra, grosor, tamaño,
// espaciado y color de cada parte, sitio, sombra, curva y tiempos de la animación, la flecha del
// featuring…) agrupados, con su valor de siempre y «Restablecer». En los subtítulos de la cabeza,
// además, cada palabra con su momento (deslizadores) y «Repartir».
//
// Con varios gráficos del mismo tipo seleccionados, el cambio va a todos (un paso de deshacer).
import { useState } from 'react';
import { AJUSTES_DOCUMENTAL, ajusteDe, ajustePorDefecto, repartirTiempos, subtituloATerminal } from '../../shared/parametros-documental.mjs';
import { almacen, cambiar, cambiarSinPaso, useEstado } from '../estado';
import type { Clip, Grafico } from '../tipos';
import { RECOMENDADAS, useFuentesMac } from './EditorBloque';
import { SelectorColor } from './SelectorColor';

type Ajuste = { k: string; n: string; t: string; d: unknown; min?: number; max?: number; paso?: number; u?: string; ver?: (v: number) => string; ops?: [string, string][]; grupo: string };
const PESOS: [number, string][] = [[100, 'Fina'], [200, 'Extraligera'], [300, 'Ligera'], [400, 'Normal'], [500, 'Media'], [600, 'Seminegrita'], [700, 'Negrita'], [800, 'Extranegrita'], [900, 'Negra']];

/** Cambia `datos` del gráfico en todos los seleccionados del mismo tipo (o solo en este). */
function editarDatos(c: Clip, ids: string[], datos: Record<string, string>) {
  const tipo = c.grafico!.tipo;
  const todos = new Set([c.id, ...ids]);
  cambiar((p) => ({
    ...p,
    clips: p.clips.map((x) => (todos.has(x.id) && x.grafico?.tipo === tipo ? { ...x, grafico: { ...x.grafico, datos: { ...x.grafico.datos, ...datos } } } : x)),
  }));
}

export function AjustesDocumental({ c }: { c: Clip }) {
  const g = c.grafico!;
  const seleccion = useEstado((e) => e.seleccion);
  const fuentesMac = useFuentesMac();
  const lista = (AJUSTES_DOCUMENTAL as Record<string, Ajuste[]>)[g.tipo];
  const [abierto, setAbierto] = useState<string | null>(null);
  if (!lista) return null;
  const grupos = [...new Set(lista.map((a) => a.grupo))];
  const otros = seleccion.filter((id) => id !== c.id).length;
  const poner = (k: string, v: string | number | undefined) => {
    editarDatos(c, seleccion, { [k]: v === undefined ? '' : String(v) });
    // Flash de corte: con más fotogramas por paso, el clip se alarga para que quepan los dos pasos.
    if (g.tipo === 'flashcorte' && k === 'pasos' && (g.datos.modo || 'corte') !== 'lineal') alargarFlash(c, seleccion, Number(v ?? 1) || 1);
  };
  const cambiado = (a: Ajuste) => g.datos[a.k] !== undefined && g.datos[a.k] !== '';
  return (
    <div className="ajustes-documental">
      {otros > 0 && <p className="ayuda">Lo que cambies va también a los otros {otros} seleccionados de este tipo.</p>}
      {(g.tipo === 'cabeza' || g.tipo === 'terminal') && <PalabrasCabeza c={c} />}
      {grupos.map((gr) => {
        const items = lista.filter((a) => a.grupo === gr);
        const n = items.filter(cambiado).length;
        const ver = abierto === gr;
        return (
          <div key={gr} className="grupo-ajustes">
            <button className="boton-enlace titulo-grupo" onClick={() => setAbierto(ver ? null : gr)}>
              {ver ? '▾' : '▸'} {gr}
              {n ? ` · ${n} cambiado${n > 1 ? 's' : ''}` : ''}
            </button>
            {ver && (
              <>
                {items.map((a) => (
                  <Control key={a.k} a={a} g={g} fuentesMac={fuentesMac} poner={(v) => poner(a.k, v)} />
                ))}
                {n > 0 && (
                  <button className="boton-sec mini" onClick={() => editarDatos(c, seleccion, Object.fromEntries(items.map((a) => [a.k, ''])))}>
                    Restablecer {gr.toLowerCase()}
                  </button>
                )}
              </>
            )}
          </div>
        );
      })}
      <div className="fila-botones">
        <button className="boton-sec" title="Todos sus ajustes (letra, colores, caja, sitio, animación…) pasan a los demás de este tipo en su pista; el texto de cada uno se queda" onClick={() => estiloAPista(c, lista)}>
          Aplicar a todos los de la pista
        </button>
      </div>
    </div>
  );
}

/** Los flashes de corte seleccionados duran sus dos pasos (`pasos` fotogramas cada uno), en el mismo paso de deshacer. */
function alargarFlash(c: Clip, ids: string[], pasos: number) {
  const todos = new Set([c.id, ...ids]);
  const fps = almacen.get().proyecto.fps;
  cambiarSinPaso((p) => ({ ...p, clips: p.clips.map((x) => (todos.has(x.id) && x.grafico?.tipo === 'flashcorte' && (x.grafico.datos.modo || 'corte') !== 'lineal' ? { ...x, dur: (2 * pasos) / fps } : x)) }));
}

/** Copia los ajustes de este gráfico a todos los del mismo tipo en su pista (un paso de deshacer). */
function estiloAPista(c: Clip, lista: Ajuste[]) {
  const g = c.grafico!;
  const estilo = Object.fromEntries(lista.map((a) => [a.k, g.datos[a.k] ?? '']));
  cambiar((p) => ({
    ...p,
    clips: p.clips.map((x) => (x.id !== c.id && x.pista === c.pista && x.grafico?.tipo === g.tipo ? { ...x, grafico: { ...x.grafico, datos: { ...x.grafico.datos, ...estilo } } } : x)),
  }));
}

function Control({ a, g, fuentesMac, poner }: { a: Ajuste; g: Grafico; fuentesMac: string[]; poner: (v: string | number | undefined) => void }) {
  const v = ajusteDe(g, a.k) as any;
  const d = ajustePorDefecto(g, a as any) as any;
  if (a.t === 'num') {
    const x = Number(v);
    const texto = a.ver ? a.ver(x) : `${Math.round(x * 1000) / 1000}${a.u ? ` ${a.u}` : ''}`;
    return (
      <label className="campo" title="Doble clic: el de siempre">
        <span>{a.n}</span>
        <input type="range" min={a.min} max={a.max} step={a.paso} value={x} onChange={(e) => poner(Number(e.target.value) === d ? undefined : Number(e.target.value))} onDoubleClick={() => poner(undefined)} />
        <input className="valor-num" type="number" min={a.min} max={a.max} step={a.paso} value={Math.round(x * 1000) / 1000} onChange={(e) => e.target.value !== '' && poner(Number(e.target.value))} title={texto} />
      </label>
    );
  }
  if (a.t === 'color')
    return (
      <label className="campo">
        <span>{a.n}</span>
        <SelectorColor value={String(v)} title={a.n} onChange={(hex) => poner(hex.toLowerCase() === String(d).toLowerCase() ? undefined : hex)} />
        <span className="valor">{String(v).toUpperCase()}</span>
      </label>
    );
  if (a.t === 'fuente')
    return (
      <label className="campo campo-texto">
        <span>{a.n}</span>
        <select value={String(v)} onChange={(e) => poner(e.target.value === d ? undefined : e.target.value)} style={{ fontFamily: String(v) }}>
          <option value={String(d)}>{String(d)} (la de siempre)</option>
          <optgroup label="Recomendadas">
            {RECOMENDADAS.map((f) => (
              <option key={f} value={f} style={{ fontFamily: f }}>
                {f}
              </option>
            ))}
          </optgroup>
          {fuentesMac.length > 0 && (
            <optgroup label="Todas las del Mac">
              {fuentesMac.map((f) => (
                <option key={f} value={f} style={{ fontFamily: f }}>
                  {f}
                </option>
              ))}
            </optgroup>
          )}
        </select>
      </label>
    );
  if (a.t === 'peso')
    return (
      <label className="campo campo-texto">
        <span>{a.n}</span>
        <select value={Number(v)} onChange={(e) => poner(Number(e.target.value) === d ? undefined : Number(e.target.value))}>
          {PESOS.map(([p, n]) => (
            <option key={p} value={p}>
              {n} ({p})
            </option>
          ))}
        </select>
      </label>
    );
  if (a.t === 'si')
    return (
      <label className="casilla">
        <input type="checkbox" checked={v !== 'no'} onChange={(e) => poner((e.target.checked ? 'si' : 'no') === d ? undefined : e.target.checked ? 'si' : 'no')} /> {a.n}
      </label>
    );
  if (a.t === 'texto')
    return (
      <label className="campo campo-texto">
        <span>{a.n}</span>
        <input value={String(v ?? '')} onChange={(e) => poner(e.target.value === d ? undefined : e.target.value)} />
      </label>
    );
  if (a.t === 'sel')
    return (
      <label className="campo campo-texto">
        <span>{a.n}</span>
        <select value={String(v)} onChange={(e) => poner(e.target.value === d ? undefined : e.target.value)}>
          {a.ops!.map(([k, n]) => (
            <option key={k} value={k}>
              {n}
            </option>
          ))}
        </select>
      </label>
    );
  return null;
}

/** Palabras de los subtítulos de la cabeza, cada una con su momento (s desde que empieza el clip). */
function PalabrasCabeza({ c }: { c: Clip }) {
  const g = c.grafico!;
  const ps = String(g.datos.palabras || '').split('|');
  const ts = String(g.datos.tiempos || '').split('|').map(Number);
  const [intervalo, setIntervalo] = useState(0.2);
  const guardar = (palabras: string[], tiempos: number[]) => {
    const orden = palabras.map((w, i) => [w, Math.max(0, Math.min(c.dur, tiempos[i] ?? 0))] as const);
    cambiar((p) => ({
      ...p,
      clips: p.clips.map((x) => (x.id === c.id && x.grafico ? { ...x, grafico: { ...x.grafico, datos: { ...x.grafico.datos, palabras: orden.map((o) => o[0]).join('|'), tiempos: orden.map((o) => o[1].toFixed(4)).join('|') } } } : x)),
    }));
  };
  return (
    <div className="grupo-ajustes">
      <span className="etiqueta-mini">Palabras y cuándo entra cada una</span>
      {ps.map((w, i) => (
        <label key={i} className="campo">
          <input className="palabra-cabeza" value={w} onChange={(e) => guardar(ps.map((x, j) => (j === i ? e.target.value : x)), ts)} />
          <input type="range" min={0} max={c.dur} step={0.01} value={ts[i] ?? 0} onChange={(e) => guardar(ps, ts.map((x, j) => (j === i ? Number(e.target.value) : x)))} />
          <span className="valor">{(ts[i] ?? 0).toFixed(2)} s</span>
        </label>
      ))}
      <div className="fila-botones">
        <label className="campo">
          <span>Cada</span>
          <input type="number" min={0.02} max={2} step={0.01} value={intervalo} onChange={(e) => setIntervalo(Number(e.target.value) || 0.2)} />
          <span className="valor">s</span>
        </label>
        <button className="boton-sec mini" onClick={() => guardar(ps, repartirTiempos(ps.length, ts[0] ?? 0, intervalo))} title="Desde la primera palabra, una cada tantos segundos">
          Repartir
        </button>
      </div>
    </div>
  );
}

/**
 * Pasa este subtítulo (o los seleccionados) a «Subtítulos tipo terminal» (el «/subtitulos» naranja
 * del vlog de Gonzalo), en su sitio y con sus momentos por palabra. Un paso de deshacer.
 */
export function PasarATerminal({ id }: { id: string }) {
  const sel = useEstado((e) => e.seleccion);
  const ids = new Set(sel.length > 1 && sel.includes(id) ? sel : [id]);
  return (
    <div className="fila-botones">
      <button
        className="boton-sec"
        title="Caja oscura con «/subtitulos» en naranja y la frase tecleada al ritmo de sus palabras (Gráficos › Vlog documental). Se edita como un gráfico."
        onClick={() => {
          const p0 = almacen.get().proyecto;
          if (!p0.clips.some((x) => ids.has(x.id) && !x.grafico && x.texto)) return;
          cambiar((p) => ({ ...p, clips: p.clips.map((x) => (ids.has(x.id) && !x.grafico && x.texto ? (subtituloATerminal(x) as Clip) : x)) }));
        }}
      >
        {ids.size > 1 ? `Pasar los ${ids.size} a tipo terminal` : 'Pasar a tipo terminal'}
      </button>
    </div>
  );
}
