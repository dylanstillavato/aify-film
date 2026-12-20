import { ajustar, almacen } from '../estado';
import { EditorBloque, EditorEfecto, efectoEnTodos, EntradaSalida } from './EditorBloque';
import { EditorGrafico } from './PanelGraficos';
import { encuadreEn, extremosRampa, fuenteEn, valorEn, INTENSIDADES, RAMPAS, FORMATOS, timecode, esConstante, factorConstante, finFuente, largoFuente, limitarFactor, FACTOR_MIN, FACTOR_MAX } from '../../shared/modelo.mjs';
import { alternarClave, cambiarPropiedad, claveEncuadre, ponerVelocidad, quitarClaves, saltarClave, seguirCara, seguirCaraEnTodos, quitarSeguimientoCara } from '../acciones';
import type { FormaRampa, PropAnimable } from '../tipos';
import './claves.css';
import { EditorEstilo } from './PanelPlantilla';
import { editarEstiloClip, escalarTexto, estiloATodos } from '../acciones';
import { useEffect, useState } from 'react';
import { desenlazar, editarClip, ponerLook, editarSeleccion, rotarSeleccion, voltearSeleccion, editarTexto, borrarSubtitulos, insertarJunto, editarGrafico, borrarSeleccion } from '../acciones';
import { cambiar, useEstado, useMedios, useReloj } from '../estado';
import type { Clip, Formato } from '../tipos';

const db = (v: number) => (v <= 0.0001 ? '-∞' : (20 * Math.log10(v)).toFixed(1));

function Deslizador(props: { etiqueta: string; valor: number; min: number; max: number; paso: number; mostrar: (v: number) => string; onChange: (v: number) => void; reiniciar: number }) {
  return (
    <label className="campo">
      <span>{props.etiqueta}</span>
      <input type="range" min={props.min} max={props.max} step={props.paso} value={props.valor} onChange={(e) => props.onChange(Number(e.target.value))} onDoubleClick={() => props.onChange(props.reiniciar)} />
      <span className="valor">{props.mostrar(props.valor)}</span>
    </label>
  );
}

export function Inspector() {
  const proyecto = useEstado((e) => e.proyecto);
  const seleccion = useEstado((e) => e.seleccion);
  const clips = proyecto.clips.filter((c) => seleccion.includes(c.id));
  const clip: Clip | undefined = clips[0];
  const medio = clip ? proyecto.medios[clip.medio] : null;
  const pista = clip ? proyecto.pistas.find((t) => t.id === clip.pista) : null;

  if (clip && pista?.tipo === 'texto') return <InspectorTexto clip={clip} rol={pista.papel === 'titulo' ? 'Título' : pista.papel === 'grafico' ? 'Gráfico' : 'Subtítulo'} bloques={pista.papel === 'subtitulo' && !!proyecto.estilos.subtitulo.bloques} />;
  if (!clip || !medio || !pista) {
    return (
      <div className="panel inspector">
        <div className="panel-titulo">
          <span>Proyecto</span>
        </div>
        <div className="inspector-cuerpo">
          <label className="campo campo-texto">
            <span>Nombre</span>
            <input value={proyecto.nombre} onChange={(e) => cambiar((p) => ({ ...p, nombre: e.target.value }))} />
          </label>
          <label className="campo campo-texto">
            <span>Formato</span>
            <select value={proyecto.formato} onChange={(e) => cambiar((p) => ({ ...p, formato: e.target.value as Formato }))}>
              {Object.entries(FORMATOS).map(([k, f]) => (
                <option key={k} value={k}>
                  {k} · {f.w}×{f.h}
                </option>
              ))}
            </select>
          </label>
          <label className="campo campo-texto">
            <span>Fotogramas</span>
            <select value={proyecto.fps} onChange={(e) => cambiar((p) => ({ ...p, fps: Number(e.target.value) }))}>
              {[24, 25, 30, 50, 60].map((f) => (
                <option key={f} value={f}>
                  {f} fps
                </option>
              ))}
            </select>
          </label>
          <p className="ayuda">
            Selecciona un clip para cambiar su encuadre o su volumen. Arrastra en una zona vacía de la línea de tiempo o pulsa ⌘A para seleccionar varios: lo que cambies se aplica a todos. Clic derecho (o control + clic) en un clip para rotar, voltear, copiar y pegar ajustes.
            <br />
            <br />
            <b>Atajos</b>
            <br />
            Espacio reproducir · J/K/L · ←/→ fotograma · ↑/↓ punto de edición · ⌘B cortar en el cabezal · B cuchilla · A selección · ⌫ borrar · ⇧⌫ borrar y cerrar hueco · N imán · ⌘Z deshacer · ⇧Z ver todo · ⌘A seleccionar todo · ⌥⌘←/→ rotar · Alt al arrastrar = solo ese clip, sin su enlazado
          </p>
        </div>
      </div>
    );
  }

  // Con varios clips seleccionados, el cambio va a todos los de ese tipo (el mismo edit en todos).
  const ed = (c: Partial<Clip>) => editarSeleccion(c, pista.tipo as 'video' | 'audio');
  return (
    <div className="panel inspector">
      <div className="panel-titulo">
        <span>{clips.length > 1 ? `${clips.length} clips` : 'Clip'}</span>
        <span className="tenue">{pista.nombre}</span>
      </div>
      <div className="inspector-cuerpo">
        <div className="dato">
          <b>{medio.nombre}</b>
        </div>
        <div className="dato tenue">
          Entra {timecode(clip.start, proyecto.fps)} · dura {clip.dur.toFixed(2)} s
          <br />
          Del bruto: {timecode(clip.in, proyecto.fps)} → {timecode(finFuente(clip), proyecto.fps)}
        </div>
        {pista.tipo === 'video' && (
          <>
            <h4>Encuadre{clips.length > 1 ? ` · ${clips.filter((c) => c.pista === clip.pista || proyecto.pistas.find((t) => t.id === c.pista)?.tipo === 'video').length} clips` : ''}</h4>
            <div className="fila-giro">
              <button className="boton-sec" onClick={() => rotarSeleccion(-90)} title="Rotar a la izquierda (⌥⌘←)">
                ↺ Izquierda
              </button>
              <button className="boton-sec" onClick={() => rotarSeleccion(90)} title="Rotar a la derecha (⌥⌘→)">
                ↻ Derecha
              </button>
              <button className="boton-sec" onClick={() => voltearSeleccion('H')} title="Voltear en horizontal">
                ⇋
              </button>
              <span className="tenue mini">{clip.rot ? `${clip.rot}°` : ''}</span>
            </div>
            <Encuadre clip={clip} />
            {medio.tipo === 'video' && <SeguirCara clip={clip} seleccion={seleccion} />}
            {medio.tipo === 'video' && <Velocidad clip={clip} video />}
            <p className="ayuda">El color (look y a mano) está en la pestaña Color, a la izquierda.</p>
          </>
        )}
        {pista.tipo === 'audio' && (
          <>
            <h4>Sonido</h4>
            <VolumenAnimable clip={clip} />
            {(clip.volumen ?? 1) > 1 && <p className="ayuda">Por encima de 0 dB se oye al exportar; la vista previa llega hasta 0 dB.</p>}
            <Deslizador etiqueta="Entrada" valor={clip.fundidoEntra ?? 0} min={0} max={Math.min(5, clip.dur)} paso={0.01} reiniciar={0} mostrar={(v) => (v ? `${v.toFixed(2)} s` : 'en seco')} onChange={(v) => ed({ fundidoEntra: v || undefined })} />
            <Deslizador etiqueta="Salida" valor={clip.fundidoSale ?? 0} min={0} max={Math.min(5, clip.dur)} paso={0.01} reiniciar={0} mostrar={(v) => (v ? `${v.toFixed(2)} s` : 'en seco')} onChange={(v) => ed({ fundidoSale: v || undefined })} />
            <div className="fila-botones">
              {[0.1, 0.5, 1, 2].map((s) => (
                <button key={s} className="boton-sec mini" title={`Fundido de ${s} s al entrar y al salir`} onClick={() => ed({ fundidoEntra: s, fundidoSale: s })}>
                  {String(s).replace('.', ',')} s
                </button>
              ))}
            </div>
            <p className="ayuda">También con los tiradores de las esquinas de arriba del clip en la línea de tiempo.</p>
            {medio.tipo !== 'imagen' && <Velocidad clip={clip} video={false} />}
          </>
        )}
        {clip.enlace && (
          <button className="boton-sec" onClick={desenlazar}>
            Desenlazar vídeo y audio
          </button>
        )}
      </div>
    </div>
  );
}

function InspectorTexto({ clip, rol, bloques }: { clip: Clip; rol: string; bloques: boolean }) {
  const { id, dur } = clip;
  const texto = clip.texto || '';
  return (
    <div className="panel inspector">
      <div className="panel-titulo">
        <span>{rol}</span>
        <span className="tenue">{dur.toFixed(2)} s</span>
        <button className="boton-enlace" title="Deja de editar este texto y vuelve a la transcripción" onClick={() => ajustar({ seleccion: [] })}>
          Transcripción
        </button>
      </div>
      <div className="inspector-cuerpo">
        {clip.grafico && (
          <>
            <EditorGrafico c={clip} editar={(cambios) => editarGrafico(id, cambios)} />
            <div className="fila-botones">
              <button className="boton-sec" onClick={() => borrarSeleccion(false)}>
                Borrar este gráfico
              </button>
            </div>
          </>
        )}
        {!clip.grafico && (<>
        {/* Bloque: se edita parte a parte abajo (texto, tiempos, delante). Lo demás, aquí. */}
        {!clip.diseno && <textarea className="texto-clip" rows={4} value={texto} onChange={(e) => editarTexto(id, e.target.value)} />}
        {bloques && !clip.diseno && !!almacen.get().proyecto.estilos.subtitulo.detras && (
          <label className="casilla" title="Este texto por encima de la silueta en vez de detrás">
            <input type="checkbox" checked={!!clip.delante} onChange={(e) => cambiar((p) => ({ ...p, clips: p.clips.map((x) => (x.id === id ? { ...x, delante: e.target.checked || undefined } : x)) }))} />{' '}
            Delante de la persona
          </label>
        )}
        {bloques && !clip.diseno && rol === 'Subtítulo' && <EntradaSalida c={clip} />}
        {bloques && !clip.diseno && rol === 'Subtítulo' && (
          <>
            <h4 className="seccion-editor">Sombra y resplandor</h4>
            <EditorEfecto
              valor={clip.efecto}
              poner={(efecto) => cambiar((p) => ({ ...p, clips: p.clips.map((x) => (x.id === id ? { ...x, efecto } : x)) }))}
              enTodos={() => efectoEnTodos(clip, clip.efecto)}
            />
          </>
        )}
        {bloques ? <EditorBloque c={clip} /> : <EstiloDeTexto clip={clip} rol={rol === 'Título' ? 'titulo' : 'subtitulo'} />}
        <div className="fila-botones">
          <button className="boton-sec" title="Añade un subtítulo nuevo justo antes de este (sin borrar nada)" onClick={() => insertarJunto(id, -1)}>
            + Añadir antes
          </button>
          <button className="boton-sec" title="Añade un subtítulo nuevo justo después de este (sin borrar nada)" onClick={() => insertarJunto(id, 1)}>
            + Añadir después
          </button>
        </div>
        {rol === 'Subtítulo' && (
          <div className="fila-botones">
            <button className="boton-sec" onClick={() => borrarSubtitulos(almacen.get().seleccion.length > 1 ? almacen.get().seleccion : [id])}>
              {almacen.get().seleccion.length > 1 ? `Borrar ${almacen.get().seleccion.length} subtítulos` : 'Borrar este subtítulo'}
            </button>
            <button className="boton-sec" onClick={() => borrarSubtitulos()}>
              Borrar todos
            </button>
          </div>
        )}
        </>)}
      </div>
    </div>
  );
}

/** Estilo de este texto (fuente, trazo, sombra, mayúsculas…) y botones para llevarlo a todos. */
function EstiloDeTexto({ clip, rol }: { clip: Clip; rol: 'subtitulo' | 'titulo' }) {
  const estilos = useEstado((e) => e.proyecto.estilos);
  const e = clip.estilo ?? estilos[rol];
  return (
    <>
      <p className="ayuda">Pon *entre asteriscos* las palabras que van en el color destacado.</p>
      <h4 className="seccion-editor">Estilo de este texto{clip.estilo ? '' : ` (el de todos los ${rol === 'titulo' ? 'títulos' : 'subtítulos'})`}</h4>
      <label className="campo" title="Agranda o encoge este texto tal cual, sin cambiar la letra ni cómo se parten las líneas. Doble clic: 100 %">
        <span>Escala</span>
        <input type="range" min={0.3} max={3} step={0.01} value={clip.escala ?? 1} onChange={(x) => escalarTexto(clip.id, Number(x.target.value))} onDoubleClick={() => escalarTexto(clip.id, 1)} />
        <span className="valor">{Math.round((clip.escala ?? 1) * 100)}%</span>
      </label>
      <div className="fila-botones">
        <button className="boton-sec mini" onClick={() => escalarTexto(clip.id, clip.escala ?? 1, true)}>
          Esta escala a todos los {rol === 'titulo' ? 'títulos' : 'subtítulos'}
        </button>
      </div>
      <EditorEstilo rol={rol} e={e} editar={(c) => editarEstiloClip(clip.id, rol, c)} />
      <div className="fila-botones">
        <button className="boton-sec" title="Este estilo pasa a todos los textos de su pista (tamaño incluido; la altura de la pista se queda)" onClick={() => estiloATodos(clip.id, rol, 'pista')}>
          Aplicar a todos los {rol === 'titulo' ? 'títulos' : 'subtítulos'}
        </button>
        <button className="boton-sec" title="Fuente, color, trazo, sombra y mayúsculas a subtítulos y títulos (cada pista guarda su tamaño y altura)" onClick={() => estiloATodos(clip.id, rol, 'todo')}>
          Aplicar a todo el texto
        </button>
      </div>
    </>
  );
}

let looksCache: { nombre: string; ruta: string; nota?: string }[] | null = null;

/** Un look con su vista previa: el fotograma del medio del clip con ese color. */
function MuestraLook({ medioId, t, rot = 0, ruta, nombre, nota, activo, alPulsar }: { medioId: string; t: number; rot?: number; ruta: string | null; nombre: string; nota?: string; activo: boolean; alPulsar: () => void }) {
  const medio = useEstado((e) => e.proyecto.medios[medioId]);
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let vivo = true;
    setUrl(null);
    if (medio) window.film2.fotogramaLook(medio, t, ruta).then((u) => vivo && setUrl(u));
    return () => {
      vivo = false;
    };
  }, [medio?.clave, t, ruta]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <button className={`muestra-look${activo ? ' activa' : ''}`} onClick={alPulsar} title={nota || nombre}>
      <span className="muestra-look-img">{url ? <img src={url} alt="" style={rot % 180 ? { position: 'absolute', width: '177.78%', height: '56.25%', transform: `rotate(${rot}deg)` } : rot ? { transform: `rotate(${rot}deg)` } : undefined} /> : <span className="tenue mini">…</span>}</span>
      <span className="muestra-look-nombre">{nombre}</span>
    </button>
  );
}

export function SelectorLook({ ids, look, medioId, t = 0, rot = 0 }: { ids: Set<string>; look: string | null; medioId: string; t?: number; rot?: number }) {
  const [looks, setLooks] = useState(looksCache || []);
  const st = useMedios()[medioId];
  useEffect(() => {
    if (!looksCache) window.film2.looks().then((l) => setLooks((looksCache = l)));
  }, []);
  const ajeno = look && !looks.some((l) => l.ruta === look) ? { nombre: look.split('/').pop()!.replace(/\.(cube|ffgraph)$/, ''), ruta: look } : null;
  const pct = look ? st?.lookPct?.[look] : undefined;
  const tq = Math.round(t * 10) / 10;
  return (
    <>
      <h4>Color</h4>
      <div className="rejilla-looks">
        <MuestraLook medioId={medioId} t={tq} rot={rot} ruta={null} nombre="Sin color" activo={!look} alPulsar={() => ponerLook(ids, null)} />
        {looks.map((l) => (
          <MuestraLook key={l.ruta} medioId={medioId} t={tq} ruta={l.ruta} nombre={l.nombre} nota={l.nota} activo={look === l.ruta} alPulsar={() => ponerLook(ids, l.ruta)} />
        ))}
        {ajeno && <MuestraLook medioId={medioId} t={tq} rot={rot} ruta={ajeno.ruta} nombre={ajeno.nombre} activo alPulsar={() => {}} />}
      </div>
      {look && !st?.lookUrl?.[look] && <div className="tenue mini">Preparando la vista previa con color{pct ? ` ${Math.round(pct * 100)}%` : '…'}</div>}
      <div className="fila-botones">
        <button className="boton-sec" onClick={() => ponerLook('todos', look)}>
          Aplicar a todos los clips de vídeo
        </button>
        <button
          className="boton-sec"
          onClick={async () => {
            const v = await window.film2.elegirLook();
            if (v) ponerLook(ids, v);
          }}
        >
          Otro archivo…
        </button>
      </div>
    </>
  );
}

const PROPS: { prop: PropAnimable; etiqueta: string; min: number; max: number; paso: number; base: number; mostrar: (v: number) => string }[] = [
  { prop: 'escala', etiqueta: 'Zoom', min: 0.3, max: 4, paso: 0.01, base: 1, mostrar: (v) => `${Math.round(v * 100)}%` },
  { prop: 'x', etiqueta: 'Horizontal', min: -1, max: 1, paso: 0.005, base: 0, mostrar: (v) => `${Math.round(v * 100)}` },
  { prop: 'y', etiqueta: 'Vertical', min: -1, max: 1, paso: 0.005, base: 0, mostrar: (v) => `${Math.round(v * 100)}` },
];

/** Zoom y posición con keyframes: el rombo pone/quita un keyframe en el cabezal; con keyframes, mover el deslizador lo pone ahí. */
function Encuadre({ clip }: { clip: Clip }) {
  const { t } = useReloj();
  const local = Math.min(clip.dur, Math.max(0, t - clip.start));
  const dentro = t >= clip.start - 1e-3 && t <= clip.start + clip.dur + 1e-3;
  const ahora = encuadreEn(clip, local);
  const f = fuenteEn(clip, local);
  const animado = !!clip.claves && Object.values(clip.claves).some((x) => x?.length);
  return (
    <>
      {PROPS.map((d) => {
        const ks = clip.claves?.[d.prop] || [];
        const enCabezal = ks.some((k) => Math.abs(k.t - f) <= 1 / 120);
        return (
          <div className="fila-animable" key={d.prop}>
            <Deslizador etiqueta={d.etiqueta} valor={ahora[d.prop] ?? d.base} min={d.min} max={d.max} paso={d.paso} reiniciar={d.base} mostrar={d.mostrar} onChange={(v) => cambiarPropiedad(d.prop, v)} />
            <button
              className={`rombo-boton${enCabezal ? ' en' : ks.length ? ' animado' : ''}`}
              title={enCabezal ? 'Quitar este keyframe' : `Poner un keyframe de ${d.etiqueta.toLowerCase()} en el cabezal`}
              onClick={() => alternarClave(d.prop)}
            />
          </div>
        );
      })}
      <div className="fila-botones">
        <button className="boton-sec mini" title="Keyframe de zoom y posición en el cabezal" onClick={claveEncuadre}>
          ◆ Keyframe
        </button>
        {animado && (
          <>
            <button className="boton-sec mini" title="Keyframe anterior" onClick={() => saltarClave(-1)}>
              ◀
            </button>
            <button className="boton-sec mini" title="Keyframe siguiente" onClick={() => saltarClave(1)}>
              ▶
            </button>
            <button className="boton-sec mini" title="Quita todos los keyframes y deja el encuadre de ahora" onClick={() => quitarClaves()}>
              Quitar keyframes
            </button>
          </>
        )}
      </div>
      <p className="ayuda">
        {!dentro
          ? 'Pon el cabezal dentro del clip para poner keyframes.'
          : animado
            ? 'Con keyframes, lo que cambies (aquí o arrastrando en el visor) se guarda en el cabezal. Entre uno y otro, el movimiento va suave.'
            : 'Para animar: pon el cabezal, pulsa ◆, muévete a otro momento y cambia el zoom o la posición. Doble clic en un deslizador lo devuelve a su valor inicial.'}
      </p>
    </>
  );
}

/** Seguir la cara: zoom con la cara siempre en el centro (keyframes de posición suaves). Solo mira dónde hay una cara, no quién es. */
function SeguirCara({ clip, seleccion }: { clip: Clip; seleccion: string[] }) {
  const [zoom, setZoom] = useState(clip.seguirCara?.zoom ?? 1.6);
  const [suavidad, setSuavidad] = useState(clip.seguirCara?.suavidad ?? 0.6);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  useEffect(() => {
    setZoom(clip.seguirCara?.zoom ?? 1.6);
    setSuavidad(clip.seguirCara?.suavidad ?? 0.6);
    setAviso(null);
  }, [clip.id]);
  const seguir = async () => {
    setOcupado('Buscando la cara…');
    setAviso(null);
    try {
      const r = await seguirCara(seleccion, { zoom, suavidad }, (hecho, total) => setOcupado(`Buscando la cara… ${hecho}/${total}`));
      setAviso(r.ok ? (r.n === r.total ? null : `Hecho en ${r.n} de ${r.total} clips: en el resto no sale nadie a cámara.`) : r.motivo || null);
    } finally {
      setOcupado(null);
    }
  };
  const enTodos = async () => {
    setOcupado('Cambiando el zoom de todos…');
    setAviso(null);
    try {
      const r = await seguirCaraEnTodos({ zoom, suavidad }, (hecho, total) => setOcupado(`Cambiando el zoom de todos… ${hecho}/${total}`));
      setAviso(r.ok ? `Zoom ${Math.round(zoom * 100)}% en todos los clips que siguen la cara.` : r.motivo || null);
    } finally {
      setOcupado(null);
    }
  };
  return (
    <>
      <h4>Seguir la cara</h4>
      <Deslizador etiqueta="Zoom" valor={zoom} min={1} max={3} paso={0.05} reiniciar={1.6} mostrar={(v) => `${Math.round(v * 100)}%`} onChange={setZoom} />
      <Deslizador etiqueta="Suavidad" valor={suavidad} min={0} max={1} paso={0.05} reiniciar={0.6} mostrar={(v) => `${Math.round(v * 100)}`} onChange={setSuavidad} />
      <div className="fila-botones">
        <button className="boton-sec mini" disabled={!!ocupado} title="Zoom con la cara siempre en el centro del encuadre" onClick={seguir}>
          {clip.seguirCara ? 'Volver a seguir' : 'Seguir la cara'}
        </button>
        <button className="boton-sec mini" disabled={!!ocupado} title="Pone este zoom y esta suavidad en todos los clips que siguen la cara (acercar o alejar todo a la vez)" onClick={enTodos}>
          Este zoom en todos
        </button>
        {clip.seguirCara && (
          <button className="boton-sec mini" disabled={!!ocupado} title="Vuelve al encuadre de antes" onClick={() => quitarSeguimientoCara(seleccion)}>
            Quitar seguimiento
          </button>
        )}
      </div>
      <p className="ayuda">{ocupado || aviso || 'El zoom es siempre el mismo y el encuadre se mueve para que la cara quede en el centro. «Este zoom en todos» acerca o aleja todos los clips a la vez. Solo mira dónde hay una cara, no quién es.'}</p>
    </>
  );
}

const coma = (x: number, dec = 2) => String(Math.round(x * 10 ** dec) / 10 ** dec).replace('.', ',');
const leerNumero = (txt: string) => Number(txt.replace(',', '.'));
// Deslizador del factor en escala logarítmica: ×1 cae en el centro aproximado y ×0,5 y ×2 quedan simétricos.
const PASOS_LOG = 1000;
const aLog = (k: number) => Math.round(((Math.log(k) - Math.log(FACTOR_MIN)) / (Math.log(FACTOR_MAX) - Math.log(FACTOR_MIN))) * PASOS_LOG);
const deLog = (i: number) => Math.exp(Math.log(FACTOR_MIN) + (i / PASOS_LOG) * (Math.log(FACTOR_MAX) - Math.log(FACTOR_MIN)));

/** Número editable con coma: se aplica al pulsar Intro o al salir del campo. */
function CampoNumero(props: { valor: number; min: number; max: number; dec?: number; prefijo?: string; onAplicar: (v: number) => void; titulo: string }) {
  const [txt, setTxt] = useState(coma(props.valor, props.dec));
  useEffect(() => setTxt(coma(props.valor, props.dec)), [props.valor, props.dec]);
  const aplicar = () => {
    const v = leerNumero(txt);
    if (!Number.isFinite(v) || v <= 0) return setTxt(coma(props.valor, props.dec));
    props.onAplicar(Math.min(props.max, Math.max(props.min, v)));
  };
  return (
    <label className="campo-numero" title={props.titulo}>
      {props.prefijo}
      <input
        inputMode="decimal"
        value={txt}
        onChange={(e) => setTxt(e.target.value)}
        onBlur={aplicar}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          if (e.key === 'Escape') setTxt(coma(props.valor, props.dec));
          e.stopPropagation(); // que las teclas no lleguen a los atajos de la línea de tiempo
        }}
      />
    </label>
  );
}

/**
 * Velocidad del clip.
 * - Constante (vídeo y audio): mismo tramo del bruto, cambia la duración; lo de después se recorre.
 * - Rampas (solo vídeo): misma duración, mismo tramo del bruto; solo cambia el ritmo.
 */
function Velocidad({ clip, video }: { clip: Clip; video: boolean }) {
  const v = clip.velocidad;
  const rampa = v && v.forma !== 'constante' ? v : null;
  const constante = esConstante(clip);
  const factor = factorConstante(clip);
  const largo = largoFuente(clip);
  // «Constante» abierto sin factor todavía (a ×1 el clip sigue en Normal).
  const [abierto, setAbierto] = useState(false);
  useEffect(() => setAbierto(false), [clip.id]);
  const verConstante = constante || abierto;
  // Borradores mientras se arrastra: se aplica al soltar (un solo paso de deshacer y sin recorrer la pista a cada píxel).
  const [kBorrador, setKBorrador] = useState<number | null>(null);
  const [lBorrador, setLBorrador] = useState<number | null>(null);
  const k = kBorrador ?? factor;
  const lento = lBorrador ?? rampa?.lento ?? INTENSIDADES.media;
  const ponerFactor = (x: number) => {
    setKBorrador(null);
    ponerVelocidad({ forma: 'constante', factor: limitarFactor(x) });
  };
  const ponerLento = (x: number) => {
    setLBorrador(null);
    if (rampa) ponerVelocidad({ forma: rampa.forma, lento: Math.min(0.95, Math.max(0.05, x)) });
  };
  const intensidad = rampa ? Object.entries(INTENSIDADES).find(([, l]) => Math.abs(l - rampa.lento) < 0.005)?.[0] : null;
  const ext = rampa ? extremosRampa({ forma: rampa.forma, lento }) : null;
  const fmt = (x: number) => `×${x.toFixed(x < 1 ? 2 : 1).replace('.', ',')}`;
  const soltarK = () => kBorrador !== null && ponerFactor(kBorrador);
  const soltarL = () => lBorrador !== null && ponerLento(lBorrador);
  return (
    <>
      <h4>Velocidad</h4>
      <div className="rampas">
        <button className={`boton-sec mini${!v && !abierto ? ' activo' : ''}`} onClick={() => (setAbierto(false), ponerVelocidad(null))}>
          Normal
        </button>
        <button className={`boton-sec mini${verConstante ? ' activo' : ''}`} title="Más rápido o más lento todo el clip: cambia su duración" onClick={() => (rampa ? (setAbierto(true), ponerVelocidad(null)) : setAbierto(true))}>
          Constante
        </button>
        {video &&
          (Object.keys(RAMPAS) as FormaRampa[]).map((f) => (
            <button key={f} className={`boton-sec mini${rampa?.forma === f ? ' activo' : ''}`} title={RAMPAS[f].nombre} onClick={() => (setAbierto(false), ponerVelocidad({ forma: f, lento: rampa?.lento ?? INTENSIDADES.media }))}>
              <CurvaRampa forma={f} /> {RAMPAS[f].nombre}
            </button>
          ))}
      </div>
      {verConstante && !rampa && (
        <>
          <div className="fila-velocidad">
            <input
              type="range"
              min={0}
              max={PASOS_LOG}
              step={1}
              value={aLog(k)}
              onChange={(e) => setKBorrador(Math.round(deLog(Number(e.target.value)) * 100) / 100)}
              onPointerUp={soltarK}
              onKeyUp={soltarK}
              onBlur={soltarK}
              onDoubleClick={() => ponerFactor(1)}
              title="Doble clic: velocidad normal"
            />
            <CampoNumero valor={k} min={FACTOR_MIN} max={FACTOR_MAX} prefijo="×" titulo={`Velocidad (×${coma(FACTOR_MIN)} a ×${FACTOR_MAX})`} onAplicar={ponerFactor} />
          </div>
          <div className="fila-botones">
            {[0.5, 1.5, 2].map((x) => (
              <button key={x} className={`boton-sec mini${Math.abs(factor - x) < 1e-3 && constante ? ' activo' : ''}`} onClick={() => ponerFactor(x)}>
                ×{coma(x)}
              </button>
            ))}
          </div>
          <p className="ayuda">
            Dura {coma(largo / k)} s (usa {coma(largo)} s del bruto). Lo que va detrás en la pista se mueve para que no se pise.
            {clip.enlace ? ' Su sonido enlazado va a la misma velocidad, sin cambiar el tono.' : ''}
          </p>
        </>
      )}
      {rampa && (
        <>
          <div className="fila-botones">
            {Object.entries(INTENSIDADES).map(([n, l]) => (
              <button key={n} className={`boton-sec mini${intensidad === n ? ' activo' : ''}`} onClick={() => ponerLento(l)}>
                {n[0].toUpperCase() + n.slice(1)}
              </button>
            ))}
          </div>
          <div className="fila-velocidad">
            <input
              type="range"
              min={0.05}
              max={0.95}
              step={0.01}
              value={lento}
              onChange={(e) => setLBorrador(Number(e.target.value))}
              onPointerUp={soltarL}
              onKeyUp={soltarL}
              onBlur={soltarL}
              title="Lo lento de la rampa"
            />
            <CampoNumero valor={lento} min={0.05} max={0.95} prefijo="lento ×" titulo="Lo lento de la rampa (×0,05 a ×0,95)" onAplicar={ponerLento} />
          </div>
          {ext && (
            <p className="ayuda">
              Rápido {fmt(ext.rapido)} · lento {fmt(ext.lento)}. El clip dura lo mismo y usa el mismo tramo del bruto.
              {clip.enlace ? ' Su sonido sigue a velocidad normal: mejor en planos sin voz (b-roll).' : ''}
            </p>
          )}
        </>
      )}
    </>
  );
}

/** Dibujito de la curva de velocidad (alto = rápido). */
function CurvaRampa({ forma }: { forma: FormaRampa }) {
  const pts = RAMPAS[forma].forma.map(([x, w]) => `${(x * 22).toFixed(1)},${(11 - w * 9).toFixed(1)}`).join(' ');
  return (
    <svg width="22" height="12" viewBox="0 0 22 12" className="curva-rampa">
      <polyline points={pts} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  );
}

/** Volumen con keyframes: rombo para ponerlos; con keyframes, el deslizador cambia el del cabezal. */
function VolumenAnimable({ clip }: { clip: Clip }) {
  const { t } = useReloj();
  const local = Math.min(clip.dur, Math.max(0, t - clip.start));
  const f = fuenteEn(clip, local);
  const ks = clip.claves?.volumen || [];
  const enCabezal = ks.some((k) => Math.abs(k.t - f) <= 1 / 120);
  const ahora = ks.length ? valorEn(clip, 'volumen', f) : (clip.volumen ?? 1);
  return (
    <>
      <div className="fila-animable">
        <Deslizador etiqueta="Volumen" valor={ahora} min={0} max={2} paso={0.01} reiniciar={1} mostrar={(v) => `${db(v)} dB`} onChange={(v) => cambiarPropiedad('volumen', v)} />
        <button
          className={`rombo-boton${enCabezal ? ' en' : ks.length ? ' animado' : ''}`}
          title={enCabezal ? 'Quitar este keyframe' : 'Poner un keyframe de volumen en el cabezal'}
          onClick={() => alternarClave('volumen')}
        />
      </div>
      {ks.length > 0 && (
        <div className="fila-botones">
          <button className="boton-sec mini" title="Keyframe anterior" onClick={() => saltarClave(-1)}>
            ◀
          </button>
          <button className="boton-sec mini" title="Keyframe siguiente" onClick={() => saltarClave(1)}>
            ▶
          </button>
          <button className="boton-sec mini" title="Quita los keyframes de volumen y deja el de ahora" onClick={() => quitarClaves('volumen')}>
            Quitar keyframes
          </button>
        </div>
      )}
      <p className="ayuda">
        {ks.length
          ? 'Mueve el cabezal y cambia el volumen: se guarda un keyframe ahí. La línea amarilla del clip enseña cómo sube y baja.'
          : 'Para subir o bajar el volumen dentro del clip: pon el cabezal, pulsa ◆, muévete y cambia el volumen.'}
      </p>
    </>
  );
}
