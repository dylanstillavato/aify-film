import { useEffect, useState } from 'react';
import { ia, useEstado } from '../estado';

type Cliente = { id: string; nombre: string; redes?: string[] };
let clientesCache: Cliente[] | null = null;

const hoy = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' });

/** Programar en Aify Social el vídeo recién exportado, con tu Claude y el conector de Aify. */
export function Programar({ archivo, cerrar }: { archivo: string; cerrar: () => void }) {
  const proyecto = useEstado((e) => e.proyecto);
  const [clientes, setClientes] = useState<Cliente[] | null>(clientesCache);
  const [errorClientes, setErrorClientes] = useState<string | null>(null);
  const [clienteId, setClienteId] = useState('');
  const [titulo, setTitulo] = useState(proyecto.nombre);
  const [fecha, setFecha] = useState(hoy());
  const [hora, setHora] = useState('19:30');
  const [caption, setCaption] = useState(ia.get().propuestas?.caption || '');
  const [instagram, setInstagram] = useState(true);
  const [tiktok, setTiktok] = useState(false);
  const [trial, setTrial] = useState(false);
  const [privacidad, setPrivacidad] = useState('');
  const [comentarios, setComentarios] = useState(true);
  const [consentimiento, setConsentimiento] = useState(false);
  const [paso, setPaso] = useState<string | null>(null);
  const [resultado, setResultado] = useState<{ ok: boolean; resumen?: string; error?: string | null } | null>(null);

  useEffect(() => {
    if (!clientesCache)
      window.film2.clientesAify().then(
        (c) => setClientes((clientesCache = c)),
        (e) => setErrorClientes(String(e?.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')),
      );
    return window.film2.alProgresoAify(({ paso }) => setPaso(paso));
  }, []);

  const listo = clienteId && fecha && hora && (instagram || tiktok) && (!tiktok || (privacidad && consentimiento)) && !paso;
  const programar = async () => {
    setResultado(null);
    setPaso('Empezando');
    try {
      const r = await window.film2.programar({ archivo, clienteId, titulo, fecha, hora, caption, instagram, tiktok, trial: instagram && trial, privacidad, comentarios });
      setResultado(r);
    } catch (e: any) {
      setResultado({ ok: false, error: String(e?.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '') });
    }
    setPaso(null);
  };

  return (
    <div className="modal-fondo" onClick={(e) => e.target === e.currentTarget && !paso && cerrar()}>
      <div className="modal">
        <h3>Programar en Aify</h3>
        <p className="tenue mini">{archivo.split('/').pop()}</p>
        <label className="campo campo-texto">
          <span>Cliente</span>
          <select value={clienteId} onChange={(e) => setClienteId(e.target.value)} disabled={!clientes}>
            <option value="">{clientes ? 'Elige…' : errorClientes ? 'No he podido leer los clientes' : 'Preguntando a Aify…'}</option>
            {clientes?.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre}
              </option>
            ))}
          </select>
        </label>
        {errorClientes && <div className="aviso">{errorClientes}</div>}
        <label className="campo campo-texto">
          <span>Título</span>
          <input value={titulo} onChange={(e) => setTitulo(e.target.value)} />
        </label>
        <div className="fila-botones">
          <label className="campo campo-texto">
            <span>Día</span>
            <input type="date" value={fecha} min={hoy()} onChange={(e) => setFecha(e.target.value)} />
          </label>
          <label className="campo campo-texto">
            <span>Hora (Madrid)</span>
            <input type="time" value={hora} onChange={(e) => setHora(e.target.value)} />
          </label>
        </div>
        <label className="campo campo-texto">
          <span>Caption</span>
          <textarea rows={5} value={caption} onChange={(e) => setCaption(e.target.value)} />
        </label>
        <div className="fila-casillas">
          <label>
            <input type="checkbox" checked={instagram} onChange={(e) => setInstagram(e.target.checked)} /> Instagram
          </label>
          {instagram && (
            <label>
              <input type="checkbox" checked={trial} onChange={(e) => setTrial(e.target.checked)} /> Trial reel (lo compartes tú: MANUAL)
            </label>
          )}
          <label>
            <input type="checkbox" checked={tiktok} onChange={(e) => setTiktok(e.target.checked)} /> TikTok
          </label>
        </div>
        {tiktok && (
          <div className="caja-tiktok">
            <label className="campo campo-texto">
              <span>¿Quién puede verlo en TikTok?</span>
              <select value={privacidad} onChange={(e) => setPrivacidad(e.target.value)}>
                <option value="">Elige…</option>
                <option value="PUBLIC_TO_EVERYONE">Todo el mundo</option>
                <option value="MUTUAL_FOLLOW_FRIENDS">Amigos</option>
                <option value="FOLLOWER_OF_CREATOR">Seguidores</option>
                <option value="SELF_ONLY">Solo yo</option>
              </select>
            </label>
            <label>
              <input type="checkbox" checked={comentarios} onChange={(e) => setComentarios(e.target.checked)} /> Permitir comentarios
            </label>
            <label>
              <input type="checkbox" checked={consentimiento} onChange={(e) => setConsentimiento(e.target.checked)} /> Acepto que se publique en TikTok según su Music Usage Confirmation
            </label>
          </div>
        )}
        {paso && <div className="aviso">{paso}…</div>}
        {resultado && <div className={resultado.ok ? 'hecho' : 'aviso'}>{resultado.ok ? resultado.resumen || 'Programado' : resultado.error || 'No se ha podido programar'}</div>}
        <div className="modal-botones">
          <button className="boton-sec" disabled={!!paso} onClick={cerrar}>
            {resultado?.ok ? 'Cerrar' : 'Cancelar'}
          </button>
          {!resultado?.ok && (
            <button className="boton" disabled={!listo} onClick={programar}>
              Programar
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
