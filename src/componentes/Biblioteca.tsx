import { useState } from 'react';
import { anadirAlFinal, importar } from '../acciones';
import { cambiar, useEstado, useMedios, vistaMedio } from '../estado';
import { GenerarIA } from './GenerarIA';
import { Icono } from './Iconos';
import { GaleriaIncluidos } from './Incluidos';
import { SecuenciasEnMedios } from './Secuencias';
import { quitarMedio } from '../../shared/secuencias.mjs';
import type { Proyecto } from '../tipos';

const dur = (s: number) => {
  const m = Math.floor(s / 60);
  return `${m}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
};

export function Biblioteca() {
  const medios = useEstado((e) => e.proyecto.medios);
  const usados = useEstado((e) => new Set(e.proyecto.clips.map((c) => c.medio).filter((id) => !e.proyecto.medios[id]?.incluido && !e.proyecto.medios[id]?.secuencia)).size);
  const est = useMedios();
  const [encima, setEncima] = useState(false);
  const [conIA, setConIA] = useState(false);
  const lista = Object.entries(medios).filter(([, m]) => !m.incluido && !m.secuencia); // los incluidos, abajo; las secuencias, arriba

  const quitar = (id: string) =>
    cambiar((p) => quitarMedio(p, id) as Proyecto); // (de todas las secuencias)

  return (
    <div
      className={`panel biblioteca${encima ? ' encima' : ''}`}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          setEncima(true);
        }
      }}
      onDragLeave={() => setEncima(false)}
      onDrop={(e) => {
        e.preventDefault();
        setEncima(false);
        importar([...e.dataTransfer.files].map((f) => window.film.rutaDeArchivo(f)).filter(Boolean));
      }}
    >
      <div className="panel-titulo">
        <span>Medios</span>
        <span className="tenue">
          {lista.length} · {usados} en uso
        </span>
        <button className="boton-sec" onClick={async () => importar(await window.film.elegirMedios())}>
          <Icono n="mas" t={14} /> Importar
        </button>
        <button className="boton-sec" title="Generar un plano con IA (Higgsfield, con tus créditos)" onClick={() => setConIA(true)}>
          Con IA
        </button>
        {conIA && <GenerarIA cerrar={() => setConIA(false)} />}
      </div>
      <div className="medios">
        <SecuenciasEnMedios />
        {!lista.length && <div className="vacio">Arrastra aquí brutos, música o fotos (también desde el USB), o pulsa Importar.</div>}
        {lista.map(([id, m]) => {
          const s = est[id] || {};
          const pct = s.proxyPct ?? 0;
          return (
            <div
              key={id}
              className="medio"
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData('x-medio', id);
                e.dataTransfer.effectAllowed = 'copy';
                (window as any).__arrastrandoMedio = id;
              }}
              onDragEnd={() => ((window as any).__arrastrandoMedio = undefined)}
              onClick={() => vistaMedio.set(id)}
              onDoubleClick={() => anadirAlFinal(id)}
              title={`${m.ruta}\n${m.ancho ? `${m.ancho}×${m.alto} · ${m.fps} fps · ` : ''}${m.codec}\nClic: abrirlo en el monitor (I y O marcan un tramo; coma lo inserta y punto lo sobrescribe) · Doble clic: añadir al final`}
            >
              <div
                className={`miniatura mini-${m.tipo}`}
                style={s.tira ? { backgroundImage: `url("${s.tira.url}")`, backgroundSize: `${s.tira.n * 100}% 100%`, backgroundPosition: `${s.tira.n > 1 ? (Math.min(s.tira.n - 1, 1) / (s.tira.n - 1)) * 100 : 0}% 0` } : undefined}
              >
                {m.tipo === 'audio' && <Icono n="altavoz" t={20} />}
              </div>
              <div className="medio-info">
                <div className="medio-nombre">{m.nombre}</div>
                <div className="medio-meta">
                  {m.tipo !== 'imagen' ? dur(m.duracion) : 'foto'}
                  {m.ancho ? ` · ${m.ancho}×${m.alto}` : ''}
                  {m.log ? ' · LOG' : ''}
                </div>
                {s.error ? (
                  <div className="medio-error">No se pudo preparar</div>
                ) : pct < 1 ? (
                  <div className="barra-mini">
                    <div style={{ width: `${pct * 100}%` }} />
                  </div>
                ) : null}
              </div>
              <button className="medio-quitar" title="Quitar del proyecto" onClick={() => quitar(id)}>
                ×
              </button>
            </div>
          );
        })}
        <GaleriaIncluidos />
      </div>
    </div>
  );
}
