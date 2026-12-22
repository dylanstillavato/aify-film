// Piezas de los editores de los gráficos nuevos (marcador, globo de llamada) y de los ajustes de
// clip (ventana flotante, desenfoque): deslizadores con su valor de fábrica, casillas, colores y
// fuentes. Todo va en datos de texto (Record<string, string>) para deshacer, copiar y guardar.
import { useEffect, useState, type ReactNode } from 'react';
import { RECOMENDADAS, useFuentesMac } from './EditorBloque';
import { SelectorColor } from './SelectorColor';

export type Poner = (x: Record<string, string>) => void;

/** Número de un dato de texto (con coma o punto), o `d`. */
export function numDato(d: Record<string, string> | undefined, k: string, def: number) {
  const s = String(d?.[k] ?? '').trim();
  if (s === '') return def;
  const v = Number(s.replace(',', '.'));
  return Number.isFinite(v) ? v : def;
}

/** Deslizador de un dato (doble clic: el de fábrica). */
export function Desl({ d, fab, poner, etq, k, min, max, paso, fmt, ayuda }: { d: Record<string, string>; fab: Record<string, string>; poner: Poner; etq: string; k: string; min: number; max: number; paso: number; fmt: (v: number) => string; ayuda?: string }) {
  const def = numDato(fab, k, 0);
  const v = numDato(d, k, def);
  return (
    <label className="campo" title={`${ayuda ? ayuda + '. ' : ''}Doble clic: el de fábrica`}>
      <span>{etq}</span>
      <input type="range" min={min} max={max} step={paso} value={v} onChange={(e) => poner({ [k]: e.target.value })} onDoubleClick={() => poner({ [k]: String(def) })} />
      <span className="valor">{fmt(v)}</span>
    </label>
  );
}

/** Casilla de un dato «si»/«no» (sin poner = `porDefecto`). */
export function Casilla({ d, poner, k, etq, ayuda, porDefecto = true }: { d: Record<string, string>; poner: Poner; k: string; etq: string; ayuda?: string; porDefecto?: boolean }) {
  const on = d[k] === undefined || d[k] === '' ? porDefecto : d[k] !== 'no';
  return (
    <label className="casilla" title={ayuda}>
      <input type="checkbox" checked={on} onChange={(e) => poner({ [k]: e.target.checked ? 'si' : 'no' })} /> {etq}
    </label>
  );
}

/** Botones para elegir una opción de una lista. */
export function Opciones<T extends string>({ valor, opciones, nombres, poner }: { valor: T; opciones: readonly T[]; nombres: Record<string, string>; poner: (v: T) => void }) {
  return (
    <div className="segmentado">
      {opciones.map((x) => (
        <button key={x} className={valor === x ? 'activo' : ''} onClick={() => poner(x)}>
          {nombres[x] ?? x}
        </button>
      ))}
    </div>
  );
}

const COLORES = ['#1C1C1F', '#2A2A2E', '#FFFFFF', '#FF7A1A', '#FFB347', '#F2E14C', '#1E78FF', '#22C55E'];

export function FilaColor({ valor, defecto, poner, titulo }: { valor?: string; defecto: string; poner: (c: string | undefined) => void; titulo?: string }) {
  return (
    <>
      {titulo && <span className="etiqueta-mini">{titulo}</span>}
      <div className="chips">
        {COLORES.map((c) => (
          <button key={c} className={`chip-color${(valor || defecto).toLowerCase() === c.toLowerCase() ? ' activo' : ''}`} style={{ background: c }} title={c} onClick={() => poner(c)} />
        ))}
        <SelectorColor value={valor || defecto} title="Otro color" onChange={(hex) => poner(hex)} />
        {valor && (
          <button className="boton-enlace" onClick={() => poner(undefined)}>
            El de fábrica
          </button>
        )}
      </div>
    </>
  );
}

export function SelectorFuente({ valor, poner, suya = 'SF Pro (la suya)' }: { valor?: string; poner: (f: string | undefined) => void; suya?: string }) {
  const fuentesMac = useFuentesMac();
  return (
    <select value={valor || ''} onChange={(e) => poner(e.target.value || undefined)}>
      <option value="">{suya}</option>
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
  );
}

export function CampoTexto({ etq, valor, poner, placeholder }: { etq: string; valor: string; poner: (v: string) => void; placeholder?: string }) {
  return (
    <label className="campo campo-texto">
      <span>{etq}</span>
      <input value={valor} placeholder={placeholder} onChange={(e) => poner(e.target.value)} />
    </label>
  );
}

export function Seccion({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <>
      <h4 className="seccion-editor">{titulo}</h4>
      {children}
    </>
  );
}

/** Segundo del cabezal dentro de un clip que empieza en `start` y dura `dur`. */
export function segundoAqui(t: number, start: number, dur: number) {
  return Math.round(Math.max(0, Math.min(dur, t - start)) * 100) / 100;
}

/** Bucle de 30 fps para las miniaturas que se animan al pasar el ratón (t en s, vuelve a 0 cada `vuelta`). */
export function useBucle(activa: boolean, quieto: number, vuelta: number) {
  const [t, setT] = useState(quieto);
  useEffect(() => {
    if (!activa) {
      setT(quieto);
      return;
    }
    let vivo = true;
    const t0 = performance.now();
    let ultimo = 0;
    const paso = (ahora: number) => {
      if (!vivo) return;
      requestAnimationFrame(paso);
      if (ahora - ultimo < 33) return;
      ultimo = ahora;
      setT(((ahora - t0) / 1000) % vuelta);
    };
    requestAnimationFrame(paso);
    return () => {
      vivo = false;
    };
  }, [activa, quieto, vuelta]);
  return t;
}
