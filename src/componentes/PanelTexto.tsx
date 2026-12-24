import { useEffect, useMemo, useRef, useState } from 'react';
import { palabrasDelMontaje } from '../../shared/modelo.mjs';
import { quitarMuletillas, quitarSilencios, quitarTramos, rangoDePalabras, transcribirMontaje } from '../acciones';
import { irA, reloj, reproducir, useEstado, useProgresoTexto, useTextos } from '../estado';
import type { Palabra } from '../tipos';
import { GenerarSubtitulos } from './PanelIA';

export function PanelTexto() {
  const proyecto = useEstado((e) => e.proyecto);
  const textos = useTextos();
  const progreso = useProgresoTexto();
  const [disponible, setDisponible] = useState<boolean | null>(null);
  const [sel, setSel] = useState<[number, number] | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [umbral, setUmbral] = useState(0.45);
  const caja = useRef<HTMLDivElement>(null);
  const ws = useMemo(() => palabrasDelMontaje(proyecto, textos) as (Palabra & { clip: string })[], [proyecto, textos]);

  useEffect(() => {
    window.film2.textoDisponible().then(setDisponible);
  }, []);

  // Resaltar la palabra que suena (sin repintar React 60 veces por segundo).
  useEffect(() => {
    let previa: Element | null = null;
    const pintar = () => {
      const t = reloj.get().t;
      let lo = 0;
      let hi = ws.length - 1;
      let idx = -1;
      while (lo <= hi) {
        const m = (lo + hi) >> 1;
        if (ws[m].s <= t) {
          idx = m;
          lo = m + 1;
        } else hi = m - 1;
      }
      const el = idx >= 0 && t < ws[idx].e + 0.25 ? caja.current?.querySelector(`[data-i="${idx}"]`) : null;
      if (el !== previa) {
        previa?.classList.remove('suena');
        el?.classList.add('suena');
        if (el && reloj.get().reproduciendo) (el as HTMLElement).scrollIntoView({ block: 'nearest' });
        previa = el || null;
      }
    };
    pintar();
    const quitar = reloj.suscribir(pintar);
    return () => {
      quitar();
    };
  }, [ws]);

  const voz = new Set(proyecto.pistas.filter((t) => t.papel === 'voz').map((t) => t.id));
  const pendientes = [...new Set(proyecto.clips.filter((c) => voz.has(c.pista)).map((c) => proyecto.medios[c.medio]))].filter((m) => m && !textos[m.clave]);
  const enCurso = Object.entries(progreso).filter(([, v]) => v >= 0);

  const transcribir = async () => {
    setAviso(null);
    try {
      await transcribirMontaje();
    } catch (e: any) {
      setAviso(String(e?.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''));
    }
  };
  const borrarSel = () => {
    if (!sel) return;
    const q = quitarTramos([rangoDePalabras(ws, sel[0], sel[1])]);
    setSel(null);
    setAviso(q ? `Quitados ${q.toFixed(1)} s` : null);
  };

  // Párrafos: se parte donde hay una pausa larga.
  const parrafos: number[][] = [];
  ws.forEach((w, i) => {
    if (!i || w.s - ws[i - 1].e > 1.2) parrafos.push([]);
    parrafos[parrafos.length - 1].push(i);
  });
  const dentro = (i: number) => sel && i >= Math.min(...sel) && i <= Math.max(...sel);

  return (
    <div className="panel-texto">
      {disponible === false && <div className="aviso">Para transcribir hace falta whisper.cpp: en la Terminal, <code>brew install whisper-cpp</code> y un modelo en ~/.config/aify-tools/whisper-models.</div>}
      <div className="fila-botones">
        <button className="boton" disabled={!disponible || !pendientes.length || enCurso.length > 0} onClick={transcribir}>
          {enCurso.length ? `Transcribiendo ${Math.round(enCurso[0][1] * 100)}%` : pendientes.length ? `Transcribir (${pendientes.length})` : 'Transcrito'}
        </button>
        <button className="boton-sec" disabled={!ws.length} onClick={() => setAviso(`Muletillas fuera: ${quitarMuletillas().toFixed(1)} s`)}>
          Quitar muletillas
        </button>
      </div>
      <div className="fila-botones">
        <button className="boton-sec" disabled={!ws.length} onClick={() => setAviso(`Silencios fuera: ${quitarSilencios(umbral).toFixed(1)} s`)}>
          Quitar silencios
        </button>
        <label className="tenue mini">
          de más de {umbral.toFixed(2)} s
          <input type="range" min={0.2} max={1.2} step={0.05} value={umbral} onChange={(e) => setUmbral(Number(e.target.value))} />
        </label>
      </div>
      {aviso && <div className="aviso">{aviso}</div>}
      <GenerarSubtitulos />
      <h4>Transcripción</h4>
      <p className="ayuda">Clic en una palabra para ir a ella; mayúsculas + clic para elegir un trozo y ⌫ para quitarlo del vídeo (cierra el hueco en todas las pistas).</p>
      <div
        className="texto-montaje"
        ref={caja}
        tabIndex={0}
        onKeyDown={(e) => {
          if ((e.key === 'Backspace' || e.key === 'Delete') && sel) {
            e.preventDefault();
            e.stopPropagation();
            borrarSel();
          } else if (e.key === 'Escape') setSel(null);
        }}
      >
        {!ws.length && <div className="vacio">Pon el bruto en la pista de vídeo (su voz va a la de audio) y pulsa Transcribir.</div>}
        {parrafos.map((par, k) => (
          <p key={k}>
            {par.map((i) => (
              <span
                key={i}
                data-i={i}
                className={`palabra${dentro(i) ? ' elegida' : ''}`}
                onClick={(e) => {
                  reproducir(false);
                  irA(ws[i].s);
                  setSel(e.shiftKey && sel ? [sel[0], i] : [i, i]);
                  caja.current?.focus();
                }}
              >
                {ws[i].t}{' '}
              </span>
            ))}
          </p>
        ))}
      </div>
      {sel && (
        <button className="boton-sec" onClick={borrarSel}>
          Quitar «{ws.slice(Math.min(...sel), Math.max(...sel) + 1).map((w) => w.t).join(' ').slice(0, 40)}»
        </button>
      )}
    </div>
  );
}
