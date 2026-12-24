// «Con IA» en Medios: describes un plano y se genera con IA. Dos formas de pagar:
// - BytePlus (Seedance, de ByteDance): pagas solo lo que generas, con tu clave de API.
// - Higgsfield: gasta los créditos de tu plan (CLI con tu sesión).
// El clip se guarda junto al proyecto (carpeta ia/) y entra en Medios como un bruto más.
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { colocar, importar } from '../acciones';
import { almacen, reloj, useMedios } from '../estado';
import type { EstadoGen, PedidoGen, Proveedor } from '../tipos';
import './generar-ia.css';

const fmt = (n: number, d = 1) => n.toLocaleString('es-ES', { minimumFractionDigits: d === 2 ? 2 : 0, maximumFractionDigits: d });

export function GenerarIA({ cerrar }: { cerrar: () => void }) {
  const proyecto = almacen.get().proyecto;
  const estados = useMedios();
  const [est, setEst] = useState<EstadoGen | null>(null);
  const [proveedor, setProveedor] = useState<Proveedor>(() => (localStorage.getItem('film.gen.proveedor') as Proveedor) || 'byteplus');
  const [modelos, setModelos] = useState<Record<Proveedor, string>>(() => ({
    byteplus: localStorage.getItem('film.gen.modelo.byteplus') || 'dreamina-seedance-2-0-mini-260615',
    higgsfield: localStorage.getItem('film.gen.modelo') || 'seedance_2_0_mini',
  }));
  const modelo = modelos[proveedor];
  const [prompt, setPrompt] = useState('');
  const [duracion, setDuracion] = useState(5);
  const [imagen, setImagen] = useState<string | null>(null);
  const [alCabezal, setAlCabezal] = useState(true);
  const [coste, setCoste] = useState<number | null>(null);
  const [clave, setClave] = useState('');
  const [generando, setGenerando] = useState<number | null>(null);
  const [ahora, setAhora] = useState(Date.now());
  const [error, setError] = useState('');

  const cargar = () => window.film2.genEstado().then(setEst);
  useEffect(() => {
    cargar();
  }, []);
  const listo = proveedor === 'byteplus' ? !!est?.byteplus.clave : !!est?.sesion;
  const pedido: PedidoGen = { proveedor, modelo, prompt: prompt.trim(), duracion, formato: proyecto.formato, imagen: imagen ? proyecto.medios[imagen]?.ruta : null };
  useEffect(() => {
    if (!listo) return;
    setCoste(null);
    const t = setTimeout(() => window.film2.genCoste(pedido).then(setCoste), 250);
    return () => clearTimeout(t);
  }, [listo, proveedor, modelo, duracion, proyecto.formato]);
  useEffect(() => {
    if (generando == null) return;
    const i = setInterval(() => setAhora(Date.now()), 1000);
    return () => clearInterval(i);
  }, [generando]);

  const fotos = Object.entries(proyecto.medios).filter(([, m]) => m.tipo === 'imagen' && !m.incluido);
  const sinCreditos = proveedor === 'higgsfield' && !!est?.sesion && coste != null && (est.creditos ?? 0) < coste;
  const lista = proveedor === 'byteplus' ? est?.byteplus.modelos || [] : est?.modelos || [];

  const elegirProveedor = (p: Proveedor) => {
    setProveedor(p);
    setError('');
    localStorage.setItem('film.gen.proveedor', p);
  };

  async function guardarClave() {
    await window.film2.genClave(clave);
    setClave('');
    cargar();
  }

  async function generar() {
    setError('');
    setGenerando(Date.now());
    localStorage.setItem(proveedor === 'byteplus' ? 'film.gen.modelo.byteplus' : 'film.gen.modelo', modelo);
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
  const ocupado = generando != null;

  function cuenta() {
    if (!est) return <p className="ayuda">Mirando tus cuentas…</p>;
    if (proveedor === 'byteplus') {
      if (est.byteplus.clave)
        return (
          <p className="ayuda">
            Pagas a BytePlus solo lo que generas, de tu saldo.{' '}
            <button className="boton-enlace" onClick={() => window.film2.genCuenta('byteplus')}>
              Tu cuenta
            </button>{' '}
            ·{' '}
            <button className="boton-enlace" onClick={() => window.film2.genClave('').then(cargar)}>
              Quitar la clave
            </button>
          </p>
        );
      return (
        <div className="gen-campo">
          <p className="ayuda">
            Crea una clave de API en BytePlus ModelArk y pégala aquí. Se guarda cifrada en este Mac. Para activar Seedance 2.0, BytePlus pide tener al menos 30 $ de saldo, que luego se gastan en vídeos.{' '}
            <button className="boton-enlace" onClick={() => window.film2.genCuenta('byteplus')}>
              Crear la clave
            </button>
          </p>
          <div className="gen-fila">
            <input type="password" className="gen-clave" placeholder="Clave de API de BytePlus" value={clave} onChange={(e) => setClave(e.target.value)} />
            <button className="boton-sec" disabled={!clave.trim()} onClick={guardarClave}>
              Guardar
            </button>
          </div>
        </div>
      );
    }
    if (!est.instalado)
      return (
        <p className="ayuda">
          Hace falta la herramienta de Higgsfield en este Mac. En la Terminal: <code>npm i -g @higgsfield/cli</code> y luego <code>higgsfield auth login</code>.
        </p>
      );
    if (!est.sesion)
      return (
        <p className="ayuda">
          No hay sesión en Higgsfield. En la Terminal: <code>higgsfield auth login</code> y vuelve a abrir esta ventana.
        </p>
      );
    return (
      <p className="ayuda">
        Gasta créditos de tu plan de Higgsfield (caducan cada mes). Te quedan <b>{fmt(est.creditos ?? 0)}</b>.{' '}
        <button className="boton-enlace" onClick={() => window.film2.genCuenta('higgsfield')}>
          Comprar créditos
        </button>
      </p>
    );
  }

  return createPortal(
    <div className="modal-fondo" onPointerDown={(e) => e.target === e.currentTarget && !ocupado && cerrar()}>
      <div className="modal modal-ancho generar-ia">
        <h3>Vídeo con IA</h3>
        <div className="segmentado gen-proveedor">
          <button className={proveedor === 'byteplus' ? 'activo' : ''} disabled={ocupado} onClick={() => elegirProveedor('byteplus')}>
            BytePlus · pagas lo que usas
          </button>
          <button className={proveedor === 'higgsfield' ? 'activo' : ''} disabled={ocupado} onClick={() => elegirProveedor('higgsfield')}>
            Higgsfield · créditos del plan
          </button>
        </div>
        {cuenta()}
        {listo && (
          <>
            <label className="gen-campo">
              Qué se ve
              <textarea
                rows={3}
                autoFocus
                value={prompt}
                disabled={ocupado}
                placeholder="Plano lento de un salón luminoso con ventanales y vistas al mar, luz de tarde, cámara que avanza despacio"
                onChange={(e) => setPrompt(e.target.value)}
              />
            </label>
            <div className="gen-fila">
              <label className="gen-campo">
                Modelo
                <select value={modelo} disabled={ocupado} onChange={(e) => setModelos({ ...modelos, [proveedor]: e.target.value })}>
                  {lista.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.nombre}
                    </option>
                  ))}
                </select>
              </label>
              <label className="gen-campo">
                Duración
                <select value={duracion} disabled={ocupado} onChange={(e) => setDuracion(Number(e.target.value))}>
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
            <p className="ayuda">{lista.find((m) => m.id === modelo)?.nota}</p>
            {fotos.length > 0 && (
              <div className="gen-campo">
                Empezar desde una foto (opcional)
                <div className="gen-fotos">
                  {fotos.map(([id, m]) => {
                    const url = estados[id]?.urlProxy;
                    return (
                      <button key={id} className={imagen === id ? 'activo' : ''} disabled={ocupado} title={m.nombre} onClick={() => setImagen(imagen === id ? null : id)}>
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
            {ocupado && (
              <p className="ayuda gen-esperando">
                Generando… {Math.floor(seg / 60)}:{String(seg % 60).padStart(2, '0')}. Suele tardar entre 1 y 5 minutos.
              </p>
            )}
            {error && <div className="error">{error}</div>}
          </>
        )}
        <div className="modal-botones">
          {ocupado ? (
            <button className="boton-enlace" title="Lo ya enviado se cobra igual si sale bien" onClick={() => window.film2.genCancelar()}>
              Dejar de esperar
            </button>
          ) : (
            <button className="boton-enlace" onClick={cerrar}>
              Cerrar
            </button>
          )}
          {listo && (
            <button className="boton" disabled={!prompt.trim() || ocupado || sinCreditos} onClick={generar}>
              {sinCreditos
                ? 'Sin créditos suficientes'
                : `Generar${coste != null ? (proveedor === 'byteplus' ? ` · unos ${fmt(coste, 2)} $` : ` · ${fmt(coste)} créditos`) : ''}`}
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
