// Chat de edición: escribes lo que quieres cambiar («quita los silencios de más de 1 s»,
// «sube la música 3 dB en el minuto 2») y Claude (tu cuenta, `claude -p`) responde con
// operaciones de un vocabulario fijo. Se enseñan antes de aplicarlas y se aplican todas en
// un solo paso: un ⌘Z lo deshace entero.

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { aplicarOperaciones, diferencia, leerRespuesta, promptChat } from '../../shared/chat-edicion.mjs';
import { palabrasMontaje } from '../acciones';
import { abrirSecuencia, ajustar, almacen, anclarSecuencia, cambiar, crearAlmacen, deshacer, laUnica, reloj, useEstado } from '../estado';
import type { Proyecto } from '../tipos';
import './chat.css';

type Mensaje =
  | { id: number; quien: 'yo'; texto: string }
  | {
      id: number;
      quien: 'claude';
      texto: string;
      ops: any[];
      hechos: string[];
      cambio: string;
      estado: 'propuesta' | 'aplicado' | 'descartado' | 'error' | 'nada';
      error?: string;
      secuencia?: string; // en la que se pidió: se aplica en esa, aunque se haya abierto otra
      resultado?: Proyecto; // el proyecto justo después de aplicarlo (para el botón Deshacer)
    };

// Fuera del componente: la conversación sigue ahí al cambiar de pestaña.
const chat = crearAlmacen<{ mensajes: Mensaje[]; pensando: boolean; directo: boolean }>({ mensajes: [], pensando: false, directo: false });
let siguienteId = 1;

const limpiarError = (e: any) => String(e?.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');

function contexto() {
  const ws = palabrasMontaje();
  return { palabras: ws.map((w) => ({ s: w.s, e: w.e, t: w.t })) };
}

function editarMensaje(id: number, cambios: Partial<Extract<Mensaje, { quien: 'claude' }>>) {
  chat.set((x) => ({ ...x, mensajes: x.mensajes.map((m) => (m.id === id && m.quien === 'claude' ? { ...m, ...cambios } : m)) }));
}

/** Aplica las operaciones sobre el proyecto de ahora, en un solo paso de deshacer. */
function aplicar(id: number, ops: any[], secuencia = laUnica.id) {
  if (secuencia && !almacen.get().proyecto.secuencias?.some((s) => s.id === secuencia)) return editarMensaje(id, { estado: 'error', error: 'Eso era para una secuencia que ya no está.' });
  if (secuencia) abrirSecuencia(secuencia);
  let res: ReturnType<typeof aplicarOperaciones> | null = null;
  cambiar((p) => {
    res = aplicarOperaciones(p, ops, contexto());
    return res.error ? p : (res.proyecto as Proyecto);
  });
  const r = res as ReturnType<typeof aplicarOperaciones> | null;
  if (!r || r.error) return editarMensaje(id, { estado: 'error', error: r?.error || 'No se ha podido aplicar.' });
  const p = almacen.get().proyecto;
  ajustar({ seleccion: almacen.get().seleccion.filter((s) => p.clips.some((c) => c.id === s)) });
  editarMensaje(id, { estado: 'aplicado', hechos: r.hechos, resultado: p });
}

async function enviar(peticion: string) {
  const texto = peticion.trim();
  if (!texto || chat.get().pensando) return;
  const historial = chat
    .get()
    .mensajes.filter((m) => m.texto)
    .map((m) => ({ quien: m.quien, texto: m.quien === 'claude' && m.hechos.length ? `${m.texto} (${m.estado}: ${m.hechos.join('; ')})` : m.texto }));
  chat.set((x) => ({ ...x, pensando: true, mensajes: [...x.mensajes, { id: siguienteId++, quien: 'yo', texto }] }));
  const { proyecto, seleccion } = almacen.get();
  const ctx = contexto();
  const id = siguienteId++;
  const volver = anclarSecuencia();
  try {
    const crudo = await window.film2.chatEdicion(promptChat(proyecto, texto, { seleccion, t: reloj.get().t, palabras: ctx.palabras, historial }));
    const { respuesta, operaciones } = leerRespuesta(crudo);
    const base: Extract<Mensaje, { quien: 'claude' }> = { id, quien: 'claude', secuencia: proyecto.secuencia, texto: respuesta, ops: operaciones, hechos: [], cambio: '', estado: 'nada' };
    if (!operaciones.length) {
      chat.set((x) => ({ ...x, mensajes: [...x.mensajes, { ...base, texto: respuesta || 'No he encontrado nada que cambiar.' }] }));
      return;
    }
    // Vista previa sobre el montaje de ahora (puede haber cambiado mientras Claude pensaba).
    volver();
    const ahora = almacen.get().proyecto;
    const prev = aplicarOperaciones(ahora, operaciones, contexto());
    if (prev.error) {
      chat.set((x) => ({ ...x, mensajes: [...x.mensajes, { ...base, estado: 'error', error: prev.error! }] }));
      return;
    }
    chat.set((x) => ({ ...x, mensajes: [...x.mensajes, { ...base, hechos: prev.hechos, cambio: diferencia(ahora, prev.proyecto).texto, estado: 'propuesta' }] }));
    if (chat.get().directo) aplicar(id, operaciones, proyecto.secuencia);
  } catch (e) {
    const msg = limpiarError(e);
    chat.set((x) => ({ ...x, mensajes: [...x.mensajes, { id, quien: 'claude', texto: '', ops: [], hechos: [], cambio: '', estado: 'error', error: msg === 'cancelado' ? 'Cancelado.' : msg }] }));
  } finally {
    chat.set((x) => ({ ...x, pensando: false }));
  }
}

const EJEMPLOS = ['Quita los silencios de más de 1 s', 'Sube la música 3 dB en el minuto 2', 'Pon un flash en cada corte', 'Borra el clip seleccionado', 'Mueve los subtítulos arriba'];

export function PanelChat() {
  const { mensajes, pensando, directo } = useSyncChat();
  const proyecto = useEstado((e) => e.proyecto);
  const [texto, setTexto] = useState('');
  const [disponible, setDisponible] = useState<boolean | null>(null);
  const fondo = useRef<HTMLDivElement>(null);

  useEffect(() => {
    window.film2.iaDisponible().then(setDisponible);
  }, []);
  useEffect(() => {
    fondo.current?.scrollIntoView({ block: 'end' });
  }, [mensajes.length, pensando]);

  const mandar = () => {
    if (!texto.trim() || pensando) return;
    enviar(texto);
    setTexto('');
  };

  return (
    <div className="panel-chat">
      {disponible === false && <div className="aviso">No encuentro Claude Code en este Mac. Instálalo y entra con «claude auth login»: @Film usa tu propia cuenta.</div>}
      <div className="chat-mensajes">
        {!mensajes.length && (
          <div className="chat-vacio">
            <p className="ayuda">Di qué quieres cambiar del montaje. Claude lo convierte en cambios que ves antes de aplicarlos; un ⌘Z los deshace todos de una vez.</p>
            {EJEMPLOS.map((e) => (
              <button key={e} className="propuesta" disabled={pensando || disponible === false} onClick={() => enviar(e)}>
                {e}
              </button>
            ))}
          </div>
        )}
        {mensajes.map((m) =>
          m.quien === 'yo' ? (
            <div key={m.id} className="chat-yo">
              {m.texto}
            </div>
          ) : (
            <div key={m.id} className={`chat-claude ${m.estado}`}>
              {m.texto && <p>{m.texto}</p>}
              {!!m.hechos.length && (
                <ul className="chat-cambios">
                  {m.hechos.map((h, i) => (
                    <li key={i}>{h}</li>
                  ))}
                </ul>
              )}
              {m.estado === 'propuesta' && (
                <>
                  {m.cambio && <p className="tenue mini">{m.cambio}</p>}
                  <div className="fila-botones">
                    <button className="boton" onClick={() => aplicar(m.id, m.ops, m.secuencia)}>
                      Aplicar
                    </button>
                    <button className="boton-sec" onClick={() => editarMensaje(m.id, { estado: 'descartado' })}>
                      Descartar
                    </button>
                  </div>
                </>
              )}
              {m.estado === 'aplicado' && (
                <div className="fila-botones">
                  <span className="tenue mini">Aplicado en un solo paso. Deshacer: ⌘Z</span>
                  {m.resultado === proyecto && (
                    <button
                      className="boton-sec mini"
                      onClick={() => {
                        deshacer();
                        editarMensaje(m.id, { estado: 'descartado', resultado: undefined });
                      }}
                    >
                      Deshacer
                    </button>
                  )}
                </div>
              )}
              {m.estado === 'descartado' && <p className="tenue mini">Sin aplicar.</p>}
              {m.estado === 'error' && <div className="aviso">{m.error}</div>}
            </div>
          ),
        )}
        {pensando && <Pensando />}
        <div ref={fondo} />
      </div>
      <div className="chat-entrada">
        <textarea
          rows={2}
          value={texto}
          placeholder="Ej.: quita los silencios de más de 1 s"
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              mandar();
            }
          }}
        />
        <div className="fila-botones">
          <label className="interruptor" title="Si está activado, los cambios se aplican en cuanto llegan (siguen deshaciéndose con ⌘Z)">
            <input type="checkbox" checked={directo} onChange={(e) => chat.set((x) => ({ ...x, directo: e.target.checked }))} />
            Aplicar sin preguntar
          </label>
          {pensando ? (
            <button className="boton-sec" onClick={() => window.film2.chatCancelar()}>
              Cancelar
            </button>
          ) : (
            <button className="boton" disabled={!texto.trim() || disponible === false} onClick={mandar}>
              Enviar
            </button>
          )}
        </div>
        {!!mensajes.length && !pensando && (
          <button className="boton-sec mini chat-limpiar" onClick={() => chat.set((x) => ({ ...x, mensajes: [] }))}>
            Empezar de cero
          </button>
        )}
      </div>
    </div>
  );
}

function useSyncChat() {
  return useSyncExternalStore(chat.suscribir, chat.get);
}

function Pensando() {
  const [s, setS] = useState(0);
  useEffect(() => {
    const t0 = Date.now();
    const id = setInterval(() => setS(Math.round((Date.now() - t0) / 1000)), 1000);
    return () => clearInterval(id);
  }, []);
  return (
    <div className="aviso-pensando">
      <span className="punto-pensando" /> Claude está mirando el montaje… {s} s
    </div>
  );
}
