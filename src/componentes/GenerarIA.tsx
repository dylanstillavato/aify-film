// «Con IA» en Medios: describes un plano y Higgsfield lo genera con tu cuenta y tus créditos.
// El clip se guarda junto al proyecto (carpeta ia/) y entra en Medios como un bruto más.
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { colocar, importar } from '../acciones';
import { almacen, reloj, useMedios } from '../estado';
import type { EstadoGen, PedidoGen } from '../tipos';
import './generar-ia.css';

const fmt = (n: number) => n.toLocaleString('es-ES', { maximumFractionDigits: 1 });

export function GenerarIA({ cerrar }: { cerrar: () => void }) {
  const proyecto = almacen.get().proyecto;
  const estados = useMedios();
  const [est, setEst] = useState<EstadoGen | null>(null);
  const [modelo, setModelo] = useState(() => localStorage.getItem('film.gen.modelo') || 'seedance_2_0_mini');
  const [prompt, setPrompt] = useState('');
  const [duracion, setDuracion] = useState(5);
  const [imagen, setImagen] = useState<string | null>(null);
  const [alCabezal, setAlCabezal] = useState(true);
  const [coste, setCoste] = useState<number | null>(null);
  const [generando, setGenerando] = useState<number | null>(null); // segundo en que empezó
  const [ahora, setAhora] = useState(Date.now());
  const [error, setError] = useState('');

  useEffect(() => {
    window.film2.genEstado().then(setEst);
  }, []);
  const pedido: PedidoGen = { modelo, prompt: prompt.trim(), duracion, formato: proyecto.formato, imagen: imagen ? proyecto.medios[imagen]?.ruta : null };
  useEffect(() => {
    if (!est?.sesion) return;
    setCoste(null);
    const t = setTimeout(() => window.film2.genCoste(pedido).then(setCoste), 250);
    return () => clearTimeout(t);
  }, [est?.sesion, modelo, duracion, proyecto.formato]);
  useEffect(() => {
    if (generando == null) return;
    const i = setInterval(() => setAhora(Date.now()), 1000);
    return () => clearInterval(i);
  }, [generando]);

  const fotos = Object.entries(proyecto.medios).filter(([, m]) => m.tipo === 'imagen');
  const sinCreditos = !!est?.sesion && coste != null && (est.creditos ?? 0) < coste;

  async function generar() {
    setError('');
    setGenerando(Date.now());
    localStorage.setItem('film.gen.modelo', modelo);
    const r = await window.film2.genGenerar(pedido, almacen.get().ruta);
    setGenerando(null);
    if (!r.ruta) {
      if (r.error !== 'cancelado') setError(r.error || 'No se pudo generar.');
      return;
    }
    const [id] = await importar([r.ruta]);
    if (id && alCabezal) colocar(id, null, reloj.get().t, 0, undefined, true);
    cerrar();
  }

  const seg = generando != null ? Math.round((ahora - generando) / 1000) : 0;
  return createPortal(
    <div className="modal-fondo" onPointerDown={(e) => e.target === e.currentTarget && generando == null && cerrar()}>
      <div className="modal modal-ancho generar-ia">
        <h3>Vídeo con IA</h3>
        {!est ? (
          <p className="ayuda">Mirando tu cuenta de Higgsfield…</p>
        ) : !est.instalado ? (
          <p className="ayuda">
            Hace falta la herramienta de Higgsfield en este Mac. En la Terminal: <code>npm i -g @higgsfield/cli</code> y luego <code>higgsfield auth login</code>.
          </p>
        ) : !est.sesion ? (
          <p className="ayuda">
            No hay sesión en Higgsfield. En la Terminal: <code>higgsfield auth login</code> y vuelve a abrir esta ventana.
          </p>
        ) : (
          <>
            <p className="ayuda">
              Se genera con tu cuenta de Higgsfield y gasta sus créditos. Te quedan <b>{fmt(est.creditos ?? 0)}</b>
.{' '}
              <button className="boton-enlace" onClick={() => window.film2.genCuenta()}>
                Comprar créditos
              </button>
            </p>
            <label className="gen-campo">
              Qué se ve
              <textarea
                rows={3}
                autoFocus
                value={prompt}
                disabled={generando != null}
                placeholder="Plano lento de un salón luminoso con ventanales y vistas al mar, luz de tarde, cámara que avanza despacio"
                onChange={(e) => setPrompt(e.target.value)}
              />
            </label>
            <div className="gen-fila">
              <label className="gen-campo">
                Modelo
                <select value={modelo} disabled={generando != null} onChange={(e) => setModelo(e.target.value)}>
                  {est.modelos.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.nombre}
                    </option>
                  ))}
                </select>
              </label>
              <label className="gen-campo">
                Duración
                <select value={duracion} disabled={generando != null} onChange={(e) => setDuracion(Number(e.target.value))}>
                  {[5, 8, 10].map((d) => (
                    <option key={d} value={d}>
                      {d} s
                    </option>
                  ))}
                </select>
              </label>
              <div className="gen-campo">
                Formato
                <span className="gen-valor">{proyecto.formato}</span>
              </div>
            </div>
            <p className="ayuda">{est.modelos.find((m) => m.id === modelo)?.nota}</p>
            {fotos.length > 0 && (
              <div className="gen-campo">
                Empezar desde una foto (opcional)
                <div className="gen-fotos">
                  {fotos.map(([id, m]) => {
                    const url = estados[id]?.urlProxy;
                    return (
                      <button key={id} className={imagen === id ? 'activo' : ''} disabled={generando != null} title={m.nombre} onClick={() => setImagen(imagen === id ? null : id)}>
                        {url && <img src={url} alt="" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            <label className="casilla">
              <input type="checkbox" checked={alCabezal} onChange={(e) => setAlCabezal(e.target.checked)} />
              Ponerlo en la línea de tiempo, en el cabezal
            </label>
            {generando != null && (
              <p className="ayuda gen-esperando">
                Generando… {Math.floor(seg / 60)}:{String(seg % 60).padStart(2, '0')}. Suele tardar entre 1 y 5 minutos.
              </p>
            )}
            {error && <div className="error">{error}</div>}
          </>
        )}
        <div className="modal-botones">
          {generando != null ? (
            <button className="boton-enlace" title="Los créditos ya enviados no se devuelven" onClick={() => window.film2.genCancelar()}>
              Dejar de esperar
            </button>
          ) : (
            <button className="boton-enlace" onClick={cerrar}>
              Cerrar
            </button>
          )}
          {est?.sesion && (
            <button className="boton" disabled={!prompt.trim() || generando != null || sinCreditos} onClick={generar}>
              {sinCreditos ? 'Sin créditos suficientes' : `Generar${coste != null ? ` · ${fmt(coste)} créditos` : ''}`}
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
