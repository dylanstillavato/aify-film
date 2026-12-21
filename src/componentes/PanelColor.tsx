// Pestaña Color: corrección a mano de cada clip (encima del look) y «Aplicar a todo el vídeo».
import { useState } from 'react';
import { COLOR_NEUTRO, colorNeutro, fin, fuenteEn, valoresFeColor } from '../../shared/modelo.mjs';
import { colorAPista, colorATodo, copiarColor, hayColorCopiado, pegarColor, ponerColor, ponerTrato } from '../acciones';
import { EditorTrato } from './EditorDocumental';
import { ajustar, useEstado, useReloj } from '../estado';
import type { Clip, ColorManual, Proyecto, Trato } from '../tipos';
import { SelectorLook } from './Inspector';
import './color.css';

/** Filtros SVG (uno por clip con color) que usan el visor y la capa de la persona. */
export function DefsColor() {
  const clips = useEstado((e) => e.proyecto.clips);
  const con = clips.filter((c) => !colorNeutro(c.color));
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden>
      <defs>
        {con.map((c) => (
          <filter key={c.id} id={`color-${c.id}`} colorInterpolationFilters="sRGB">
            <feColorMatrix type="matrix" values={valoresFeColor(c.color)!} />
          </filter>
        ))}
      </defs>
    </svg>
  );
}

const CONTROLES: { k: keyof ColorManual; nombre: string; min: number; max: number; paso: number; ver: (v: number) => string }[] = [
  { k: 'exposicion', nombre: 'Exposición', min: -2, max: 2, paso: 0.05, ver: (v) => `${v > 0 ? '+' : ''}${v.toFixed(2)}` },
  { k: 'contraste', nombre: 'Contraste', min: 0.5, max: 1.6, paso: 0.01, ver: (v) => `${Math.round(v * 100)}%` },
  { k: 'saturacion', nombre: 'Saturación', min: 0, max: 2, paso: 0.01, ver: (v) => `${Math.round(v * 100)}%` },
  { k: 'temperatura', nombre: 'Temperatura', min: -1, max: 1, paso: 0.01, ver: (v) => (Math.abs(v) < 0.005 ? '0' : `${v > 0 ? 'cálida' : 'fría'} ${Math.round(Math.abs(v) * 100)}`) },
  { k: 'tinte', nombre: 'Tinte', min: -1, max: 1, paso: 0.01, ver: (v) => (Math.abs(v) < 0.005 ? '0' : `${v > 0 ? 'magenta' : 'verde'} ${Math.round(Math.abs(v) * 100)}`) },
];

/** Clip de vídeo o imagen que se colorea: el seleccionado o, si no, el que se ve bajo el cabezal. */
function clipDeColor(p: Proyecto, seleccion: string[], t: number): Clip | undefined {
  const visual = (c: Clip) => ['video', 'imagen'].includes(p.medios[c.medio]?.tipo as string) && p.pistas.find((x) => x.id === c.pista)?.tipo === 'video';
  const sel = p.clips.find((c) => seleccion.includes(c.id) && visual(c));
  if (sel) return sel;
  for (const pista of p.pistas) {
    if (pista.tipo !== 'video' || pista.oculta) continue;
    const c = p.clips.find((x) => x.pista === pista.id && t >= x.start && t < fin(x) && visual(x));
    if (c) return c;
  }
}

export function PanelColor() {
  const proyecto = useEstado((e) => e.proyecto);
  const seleccion = useEstado((e) => e.seleccion);
  const { t } = useReloj();
  const [aviso, setAviso] = useState<string | null>(null);
  const [conTrato, setConTrato] = useState(false);
  const clip = clipDeColor(proyecto, seleccion, t);
  if (!clip) return <div className="panel-color"><p className="ayuda">Selecciona un clip de vídeo (o pon el cabezal encima de uno) para corregir su color.</p></div>;
  const elegido = seleccion.includes(clip.id);
  const col = { ...COLOR_NEUTRO, ...(clip.color || {}) };
  const medio = proyecto.medios[clip.medio];
  // Si el clip no está seleccionado (es el del cabezal), los cambios van a él.
  const poner = (x: Partial<ColorManual> | null) => {
    if (!elegido) ajustar({ seleccion: [clip.id] });
    ponerColor(x);
  };
  const ponerT = (x: Partial<Trato> | null) => {
    if (!elegido) ajustar({ seleccion: [clip.id] });
    ponerTrato(x);
  };
  const nSel = proyecto.clips.filter((c) => seleccion.includes(c.id) && ['video', 'imagen'].includes(proyecto.medios[c.medio]?.tipo as string)).length;
  return (
    <div className="panel-color">
      <div className="dato">
        <b>{medio?.nombre}</b> {nSel > 1 ? <span className="tenue">· y {nSel - 1} clips más seleccionados</span> : !elegido ? <span className="tenue">· el del cabezal</span> : null}
      </div>
      {medio?.tipo === 'video' && <SelectorLook ids={new Set(nSel ? seleccion : [clip.id])} look={clip.look ?? null} medioId={clip.medio} t={fuenteEn(clip, clip.dur / 2)} rot={clip.rot || 0} />}
      <h4>A mano</h4>
      {CONTROLES.map((d) => (
        <label className="campo" key={d.k}>
          <span>{d.nombre}</span>
          <input type="range" min={d.min} max={d.max} step={d.paso} value={col[d.k]} onChange={(e) => poner({ [d.k]: Number(e.target.value) })} onDoubleClick={() => poner({ [d.k]: COLOR_NEUTRO[d.k] })} />
          <span className="valor">{d.ver(col[d.k])}</span>
        </label>
      ))}
      {medio?.tipo === 'video' && <EditorTrato t={clip.trato || {}} poner={ponerT} />}
      <p className="ayuda">Doble clic en un deslizador lo deja como estaba. Con varios clips seleccionados, el cambio va a todos. Va encima del look y sale igual al exportar.</p>
      <div className="fila-botones">
        <button
          className="boton-sec"
          title="Color, look y trato de este clip (⌥⌘C copia también el encuadre)"
          onClick={() => {
            copiarColor(clip.id);
            setAviso('Color copiado. Selecciona otros clips y pulsa «Pegar color».');
          }}
        >
          Copiar color
        </button>
        <button
          className="boton-sec"
          disabled={!hayColorCopiado()}
          onClick={() => {
            if (!elegido) ajustar({ seleccion: [clip.id] });
            pegarColor();
            setAviso('Color pegado. ⌘Z para deshacer.');
          }}
        >
          Pegar color
        </button>
      </div>
      <label className="casilla">
        <input type="checkbox" checked={conTrato} onChange={(e) => setConTrato(e.target.checked)} /> Al aplicar, también el trato de cine
      </label>
      <div className="fila-botones">
        <button
          className="boton-sec"
          onClick={() => {
            const n = colorAPista(clip.id, conTrato);
            setAviso(`Color${clip.look ? ' y look' : ''}${conTrato ? ' y trato' : ''} aplicados a ${n} clips de la pista. ⌘Z para deshacer.`);
          }}
        >
          Aplicar a toda la pista
        </button>
        <button
          className="boton"
          onClick={() => {
            const n = colorATodo(clip.id, conTrato);
            setAviso(`Color${clip.look ? ' y look' : ''}${conTrato ? ' y trato' : ''} aplicados a ${n} clips del vídeo. ⌘Z para deshacer.`);
          }}
        >
          Aplicar a todo el vídeo
        </button>
        <button className="boton-sec" disabled={colorNeutro(clip.color)} onClick={() => poner(null)}>
          Restablecer
        </button>
      </div>
      {aviso && <div className="aviso">{aviso}</div>}
    </div>
  );
}
