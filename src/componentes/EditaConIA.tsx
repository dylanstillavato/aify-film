// Ventana «Edita con IA»: la nota (qué quieres), la duración, los cuatro criterios para elegir
// entre tomas, el análisis de los brutos, las tomas repetidas y las versiones v1, v2…
import { useMemo, useState } from 'react';
import { cambiar, useEstado, useTextos } from '../estado';
import { analizarBrutos, brutosDe, cancelarAnalisis, clipDeGrupo, duracionPedida, elegirVersion, hacerVersion, momentosBruto, notasBruto, ponerPesos, tomasRepetidas, useEdita, usarToma } from '../edita';
import { borrarVersion } from '../../shared/brutos.mjs';
import type { Proyecto } from '../tipos';
import type { Pesos } from '../tipos-edita';
import './edita-con-ia.css';

const CRITERIOS: [keyof Pesos, string, string][] = [
  ['nitidez', 'Nitidez', 'Enfocado y sin desenfoque de movimiento'],
  ['estabilidad', 'Estabilidad', 'Sin temblores de cámara en mano'],
  ['exposicion', 'Exposición', 'Ni quemado ni oscuro'],
  ['movimiento', 'Movimiento', 'Más acción en el plano (a 0 da igual)'],
];

const pct = (x: number) => `${Math.round(x * 100)}`;
const s1 = (x: number) => `${x.toFixed(1)} s`;

export function EditaConIA({ cerrar }: { cerrar: () => void }) {
  const p = useEstado((e) => e.proyecto);
  const e = useEdita();
  const tx = useTextos();
  const [verTomas, setVerTomas] = useState(true);
  const brutos = brutosDe(p);
  const analizados = brutos.filter(([id]) => e.analisis[id] && !(e.analisis[id] as any).error).length;
  const grupos = useMemo(() => tomasRepetidas(e.pesos), [e.pesos, e.analisis, tx, p.medios]);
  const pedida = duracionPedida(p);
  const versiones = p.versiones || [];
  const hayIA = versiones.some((v) => v.origen === 'ia');
  const ocupado = !!e.progreso || e.pensando;
  const editarNota = (nota: string) => cambiar((x) => ({ ...x, nota }) as Proyecto);
  return (
    <div className="modal-fondo" onPointerDown={(ev) => ev.target === ev.currentTarget && !ocupado && cerrar()}>
      <div className="modal modal-ancho edita-ia">
        <div className="edita-cabecera">
          <h3>Edita con IA</h3>
          <button className="boton-enlace" onClick={cerrar} disabled={ocupado}>
            Cerrar
          </button>
        </div>
        <p className="ayuda">Tu Claude mira cada bruto, elige la mejor toma de lo que se repite y te deja una versión montada en la línea de tiempo. Lo que toques a mano se guarda en su versión.</p>

        <div className="edita-columnas">
          <section className="edita-col">
            <label className="gen-campo">
              Qué quieres (duración, tono, público, qué cortar)
              <textarea rows={4} value={p.nota || ''} placeholder="Ej.: reel de 45 s, tono cercano, para dueños de restaurantes; fuera las partes en las que me equivoco y el final largo." onChange={(ev) => editarNota(ev.target.value)} />
            </label>
            <label className="campo">
              <span>Duración</span>
              <input
                type="number"
                min={0}
                step={5}
                placeholder={pedida ? String(Math.round(pedida)) : 'libre'}
                value={p.duracionObjetivo ?? ''}
                onChange={(ev) => cambiar((x) => ({ ...x, duracionObjetivo: ev.target.value ? Number(ev.target.value) : null }) as Proyecto)}
              />
              <span className="valor">{pedida ? `${Math.round(pedida)} s` : 'libre'}</span>
            </label>

            <h4>Cómo elegir entre tomas</h4>
            {CRITERIOS.map(([k, nombre, ayuda]) => (
              <label key={k} className="campo" title={ayuda}>
                <span>{nombre}</span>
                <input type="range" min={0} max={1} step={0.05} value={e.pesos[k]} onChange={(ev) => ponerPesos({ [k]: Number(ev.target.value) })} />
                <span className="valor">{pct(e.pesos[k])} %</span>
              </label>
            ))}

            <div className="edita-botones">
              {e.progreso ? (
                <>
                  <span className="tenue mini">
                    {e.progreso.fase}… {e.progreso.hecho}/{e.progreso.total}
                  </span>
                  <button className="boton-sec" onClick={cancelarAnalisis}>
                    Parar
                  </button>
                </>
              ) : (
                <button className="boton-sec" disabled={ocupado || !brutos.length} onClick={analizarBrutos}>
                  {analizados ? 'Volver a analizar' : 'Analizar brutos'}
                </button>
              )}
              <button className="boton" disabled={ocupado || !brutos.length} onClick={() => hacerVersion(hayIA)}>
                {e.pensando ? 'Tu Claude está montando…' : hayIA ? 'Otra versión' : 'Hacer versión 1'}
              </button>
            </div>
            {!analizados && brutos.length > 0 && !e.progreso && <p className="ayuda">Analiza primero para que elija por nitidez, estabilidad y exposición (si no, solo mira lo que se dice).</p>}
            {!brutos.length && <p className="ayuda">Importa los brutos en Medios y vuelve aquí.</p>}
            {e.error && <p className="error">{e.error}</p>}
            {e.aviso && <p className="ayuda">{e.aviso}</p>}

            {versiones.length > 0 && (
              <>
                <h4>Versiones</h4>
                <div className="edita-versiones">
                  {versiones.map((v) => (
                    <div key={v.id} className={`edita-version${v.id === p.versionActiva ? ' activa' : ''}`}>
                      <button className="edita-version-boton" onClick={() => elegirVersion(v.id)} title={v.resumen || v.nombre} disabled={ocupado}>
                        <b>{v.nombre}</b>
                        <span className="tenue mini">{v.resumen || (v.origen === 'mano' ? 'Lo que había antes' : '')}</span>
                      </button>
                      {v.id !== p.versionActiva && (
                        <button className="boton-enlace" title="Quitar esta versión" onClick={() => cambiar((x) => borrarVersion(x, v.id) as Proyecto)}>
                          Quitar
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </>
            )}
          </section>

          <section className="edita-col edita-lista">
            <div className="segmentado">
              <button className={verTomas ? 'activo' : ''} onClick={() => setVerTomas(true)}>
                Tomas repetidas ({grupos.length})
              </button>
              <button className={!verTomas ? 'activo' : ''} onClick={() => setVerTomas(false)}>
                Brutos ({brutos.length})
              </button>
            </div>
            {verTomas ? (
              grupos.length ? (
                grupos.map((g, i) => {
                  const enUso = clipDeGrupo(g);
                  return (
                    <div key={i} className="edita-grupo">
                      <div className="tenue mini">Se dice {g.length} veces</div>
                      {g.map((t, j) => {
                        const usada = !!enUso && enUso.medio === t.medio && enUso.in < t.hasta && enUso.in + enUso.dur > t.desde;
                        return (
                          <div key={t.id} className={`edita-toma${j === 0 ? ' mejor' : ''}${usada ? ' usada' : ''}`}>
                            <span className="edita-nota">{pct(t.nota)}</span>
                            <span className="edita-texto">
                              {j === 0 && <b className="edita-etiqueta">Mejor</b>}
                              {usada && <b className="edita-etiqueta en-uso">En el montaje</b>}«{t.texto}»
                              <span className="tenue mini">
                                {' '}
                                {p.medios[t.medio]?.nombre} · {s1(t.desde)}
                              </span>
                            </span>
                            {enUso && !usada && (
                              <button className="boton-enlace" onClick={() => usarToma(g, t)}>
                                Usar esta
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  );
                })
              ) : (
                <p className="ayuda">{analizados || Object.keys(tx).length ? 'No hay frases repetidas entre los brutos.' : 'Aparecen al analizar: las frases que dices varias veces, de mejor a peor toma.'}</p>
              )
            ) : (
              brutos.map(([id, m]) => {
                const n = notasBruto(id);
                const a = e.analisis[id] as any;
                const mom = momentosBruto(id, e.pesos);
                return (
                  <div key={id} className="edita-bruto">
                    <div>
                      <b>{m.nombre}</b>
                      <span className="tenue mini"> · {m.tipo === 'imagen' ? 'foto' : s1(m.duracion)}</span>
                    </div>
                    {a?.error && <div className="error mini">{a.error}</div>}
                    {n && (
                      <div className="edita-barras">
                        {CRITERIOS.map(([k, nombre]) => (
                          <span key={k} title={`${nombre}: ${pct(n[k])}`}>
                            <i style={{ width: `${pct(n[k])}%` }} />
                            {nombre}
                          </span>
                        ))}
                      </div>
                    )}
                    {mom.length > 0 && (
                      <div className="mini">
                        Mejores momentos:{' '}
                        {mom.map((x: any, i: number) => (
                          <span key={i} className="edita-momento" title={`Nota ${pct(x.nota)}`}>
                            {s1(x.desde)}-{s1(x.hasta)}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
