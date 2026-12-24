import { ajustar, almacen } from '../estado';
import { EditorBloque, EditorEfecto, efectoEnTodos, EntradaSalida } from './EditorBloque';
import { EditorGrafico } from './PanelGraficos';
import { PanelTransformar } from './CajaTransformar';
import { encuadreEn, extremosRampa, fuenteEn, valorEn, INTENSIDADES, RAMPAS, FORMATOS, timecode, esConstante, factorConstante, finFuente, largoFuente, limitarFactor, FACTOR_MIN, FACTOR_MAX } from '../../shared/modelo.mjs';
import { alternarClave, cambiarPropiedad, claveEncuadre, ponerVelocidad, quitarClaves, saltarClave } from '../acciones';
import type { FormaRampa, PropAnimable } from '../tipos';
import './claves.css';
import { EditorAudioFx } from './EditorDocumental';
import { CasillaDetras } from './CasillaDetras';
import { alternarClaveTexto, cambiarPropiedadTexto, CasillaEscena, CasillaProfundidad, claveTexto, curvaClaveTexto, quitarClavesTexto, textoEnCabezal } from './AnimarTexto';
import { tipoTransformable } from './CajaTransformar';
import { EditorFundido } from './EditorFundido';
import { EditorMovimiento } from './EntradasClip';
import { lookEnDirecto } from '../lutVivo';
import { EditorEstilo } from './PanelPlantilla';
import { PasarATerminal } from './AjustesDocumental';
import { editarEstiloClip, escalarTexto, estiloATodos } from '../acciones';
import { useEffect, useState } from 'react';
import { desenlazar, editarClip, ponerLook, editarSeleccion, rotarSeleccion, voltearSeleccion, editarTexto, borrarSubtitulos, insertarJunto, editarGrafico, borrarSeleccion } from '../acciones';
import { cambiar, useEstado, useMedios, useReloj } from '../estado';
import type { Clip, Formato } from '../tipos';
import { claveEn, localDeFuente, medioFotograma, velocidadEn } from '../../shared/modelo.mjs';
import { nombrePista, papelTexto } from '../../shared/pistas.mjs';
import { curvaClaveEncuadre } from '../acciones';
import { alternarClaveVelocidad, cambiarVelocidadCabezal, curvaClaveVelocidad, quitarClavesVelocidad } from '../acciones';
import { irA } from '../estado';
import { OrigenClip } from './Reemplazar';
import { partesDe } from '../../shared/capas.mjs';
import { esAjuste } from '../../shared/pila.mjs';
import { EditorMascaras } from './Mascaras';
import { EditorSeguir } from './SeguirPunto';
import { EditorEfectos, EditorObturador, EditorFusion } from './PilaEfectos';
import { EditorFondo, EditorIncluido } from './Incluidos';
import { EditorVentana } from './VentanaFlotante';
import { EditorDesenfoque } from './EditorDesenfoque';
import { congelarAqui, duracionCongelado, ponerDuracionCongelado } from '../acciones';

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

const ROL = { titulo: 'Título', subtitulo: 'Subtítulo', grafico: 'Gráfico' } as const;

export function Inspector() {
  const proyecto = useEstado((e) => e.proyecto);
  const seleccion = useEstado((e) => e.seleccion);
  const clips = proyecto.clips.filter((c) => seleccion.includes(c.id));
  // Un vídeo se elige con su audio: se enseñan los ajustes del que se ha pulsado (el primero de la
  // selección), no los del que esté antes en el proyecto. Con los dos, arriba se cambia de uno a otro.
  const tipoDe = (c: Clip) => proyecto.pistas.find((t) => t.id === c.pista)?.tipo;
  const [ver, setVer] = useState<{ de: string[]; tipo: 'video' | 'audio' } | null>(null);
  const pulsado = clips.find((c) => c.id === seleccion[0]) ?? clips[0];
  const elegido = ver && ver.de === seleccion ? clips.find((c) => tipoDe(c) === ver.tipo) : undefined;
  const clip: Clip | undefined = elegido ?? pulsado;
  const ambos = (['video', 'audio'] as const).every((k) => clips.some((c) => tipoDe(c) === k));
  const medio = clip ? proyecto.medios[clip.medio] : null;
  const pista = clip ? proyecto.pistas.find((t) => t.id === clip.pista) : null;

  if (clip && pista?.tipo === 'texto') return <InspectorTexto clip={clip} rol={clip.grafico ? 'Gráfico' : ROL[papelTexto(proyecto, clip)]} bloques={!clip.grafico && papelTexto(proyecto, clip) === 'subtitulo' && !!(clip.diseno || (clip.estilo ?? proyecto.estilos.subtitulo).bloques)} />;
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
            Espacio reproducir · J atrás, K parar, L adelante (otra vez, más deprisa) · Q / W quitar hasta el cabezal lo de antes / lo de después · M marcador (⇧M, el siguiente) · arrastrar un corte lo mueve; ⌘ + arrastrar un borde recorta y cierra el hueco; ⌥⌘ + arrastrar un clip lo desliza entre sus vecinos · en el monitor de un medio: I / O marcan el tramo, coma lo inserta y punto lo sobrescribe · ←/→ fotograma · ↑/↓ punto de edición · ⌘B cortar en el cabezal · B cuchilla · A selección · ⌫ borrar · ⇧⌫ borrar y cerrar hueco · G pegar a la izquierda (⇧G, todos los huecos) · Esc deseleccionar · N imán · ⌘Z deshacer · ⇧Z ver todo · ⌘A seleccionar todo · ⌥⌘←/→ rotar · U ver los keyframes del clip por propiedades (con ellos elegidos: arrastrar, ⌥ + arrastrar duplica, ⌘C / ⌘V y ⌫; F9 suave) · ⌘T transformar en el visor (escala, giro, perspectiva, recorte) · ⇧F congelar el fotograma del cabezal · Alt al arrastrar un borde = solo ese clip, sin su enlazado · Y deslizar · ⌥ + arrastrar dentro de un clip = deslizar (qué parte del bruto se ve) · ⌥, / ⌥. deslizar un fotograma · ⌥ + soltar un medio encima de un clip = reemplazarlo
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
        <span className="tenue">{nombrePista(proyecto, pista)}</span>
      </div>
      <div className="inspector-cuerpo">
        {ambos && (
          <div className="segmentado">
            {(['video', 'audio'] as const).map((k) => (
              <button key={k} className={pista.tipo === k ? 'activo' : ''} onClick={() => setVer({ de: seleccion, tipo: k })}>
                {k === 'video' ? 'Vídeo' : 'Audio'}
              </button>
            ))}
          </div>
        )}
        <div className="dato">
          <b>{medio.nombre}</b>
        </div>
        <div className="dato tenue">
          Entra {timecode(clip.start, proyecto.fps)} · dura {clip.dur.toFixed(2)} s
          {!esAjuste(medio) && (
            <>
              <br />
              Del bruto: {timecode(clip.in, proyecto.fps)} → {timecode(finFuente(clip), proyecto.fps)}
            </>
          )}
        </div>
        {esAjuste(medio) && (
          <>
            <EditorFusion clip={clip} />
            <EditorMascaras clip={clip} ajuste />
            <EditorEfectos clip={clip} />
          </>
        )}
        {!esAjuste(medio) && <OrigenClip clip={clip} />}
        {pista.tipo === 'video' && !esAjuste(medio) && (
          <>
            <EditorIncluido clip={clip} />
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
            <PanelTransformar clip={clip} ids={seleccion} />
            <EditorFusion clip={clip} />
            <EditorMascaras clip={clip} />
            <EditorEfectos clip={clip} />
            <EditorObturador clip={clip} />
            <EditorSeguir clip={clip} />
            {medio.tipo === 'video' && clip.seguirCara && <p className="ayuda">Sigue la cara ({Math.round(clip.seguirCara.zoom * 100)} %) · cámbialo en Gráficos → Efectos.</p>}
            {medio.tipo === 'video' && !clip.congelado && <Velocidad clip={clip} video />}
            <EditorMovimiento clip={clip} />
            <EditorFundido clip={clip} />
            <Congelar clip={clip} fps={proyecto.fps} />
            {!medio.incluido && <EditorFondo clip={clip} />}
            <EditorVentana clip={clip} />
            <EditorDesenfoque clip={clip} fps={proyecto.fps} />
            <p className="ayuda">El color (look, a mano y trato de cine) está en la pestaña Color, a la izquierda.</p>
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
            <EditorAudioFx clip={clip} ed={ed} />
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
        <CasillaDetras />
        <CasillaEscena />
        <CasillaProfundidad />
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
        {rol === 'Subtítulo' && <PasarATerminal id={id} />}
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
        {tipoTransformable(almacen.get().proyecto, clip) === 'texto' && (
          <>
            <EditorMovimiento clip={clip} />
            <h4 className="seccion-editor">Movimiento</h4>
            <Encuadre clip={clip} texto />
          </>
        )}
        {/* Los efectos de cámara, el flash y las siluetas no pintan nada propio: cambian el vídeo de debajo. */}
        {!(clip.grafico && !partesDe(almacen.get().proyecto, clip).length) && (
          <>
            <EditorFusion clip={clip} texto />
            <EditorMascaras clip={clip} />
            <EditorEfectos clip={clip} />
            <EditorObturador clip={clip} />
          </>
        )}
        <PanelTransformar clip={clip} ids={almacen.get().seleccion} />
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
      <div className="fila-botones">
        <button className="boton-sec mini" title="La escala de este texto (abajo, en Movimiento), la que tiene en el cabezal, a los demás de su pista que no tengan keyframes de escala" onClick={() => escalarTexto(clip.id, textoEnCabezal(clip).escala ?? 1)}>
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
      {look && !lookEnDirecto(look) && !st?.lookUrl?.[look] && <div className="tenue mini">Preparando la vista previa con color{pct ? ` ${Math.round(pct * 100)}%` : '…'}</div>}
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
  { prop: 'giro', etiqueta: 'Rotación', min: -180, max: 180, paso: 0.5, base: 0, mostrar: (v) => `${String(Math.round(v * 10) / 10).replace('.', ',')}°` },
];

/** Lo mismo para textos y gráficos, con la opacidad. */
const PROPS_DE_TEXTO: typeof PROPS = [
  { ...PROPS[0], etiqueta: 'Escala', min: 0.1 },
  ...PROPS.slice(1),
  { prop: 'opacidad', etiqueta: 'Opacidad', min: 0, max: 1, paso: 0.01, base: 1, mostrar: (v) => `${Math.round(v * 100)}%` },
];
const ACCIONES_VIDEO = { cambiar: cambiarPropiedad, alternar: alternarClave, todas: claveEncuadre, quitar: () => quitarClaves(), curva: curvaClaveEncuadre };
const ACCIONES_TEXTO = { cambiar: cambiarPropiedadTexto, alternar: alternarClaveTexto, todas: claveTexto, quitar: quitarClavesTexto, curva: curvaClaveTexto };

/** Zoom y posición con keyframes: el rombo pone/quita un keyframe en el cabezal; con keyframes, mover el deslizador lo pone ahí. */
function Encuadre({ clip, texto = false }: { clip: Clip; texto?: boolean }) {
  const hacer = texto ? ACCIONES_TEXTO : ACCIONES_VIDEO;
  const { t } = useReloj();
  const local = Math.min(clip.dur, Math.max(0, t - clip.start));
  const dentro = t >= clip.start - 1e-3 && t <= clip.start + clip.dur + 1e-3;
  const ahora: Clip = texto ? textoEnCabezal(clip) : encuadreEn(clip, local);
  const f = fuenteEn(clip, local);
  const animado = !!clip.claves && Object.values(clip.claves).some((x) => x?.length);
  const tol = medioFotograma(useEstado((e) => e.proyecto.fps));
  // El keyframe del cabezal al que se llega desde otro: ahí se elige la curva.
  const llega = (['escala', 'x', 'y', 'giro', 'opacidad'] as PropAnimable[]).map((k) => ({ k, c: claveEn(clip, k, f, tol) })).find((x) => x.c && clip.claves![x.k]![0] !== x.c)?.c;
  return (
    <>
      {(texto ? PROPS_DE_TEXTO : PROPS).map((d) => {
        const ks = clip.claves?.[d.prop] || [];
        const enCabezal = !!claveEn(clip, d.prop, f, tol);
        return (
          <div className="fila-animable" key={d.prop}>
            <Deslizador etiqueta={d.etiqueta} valor={ahora[d.prop] ?? d.base} min={d.min} max={d.max} paso={d.paso} reiniciar={d.base} mostrar={d.mostrar} onChange={(v) => hacer.cambiar(d.prop, v)} />
            <button
              className={`rombo-boton${enCabezal ? ' en' : ks.length ? ' animado' : ''}`}
              title={enCabezal ? 'Quitar este keyframe' : `Poner un keyframe de ${d.etiqueta.toLowerCase()} en el cabezal`}
              onClick={() => hacer.alternar(d.prop)}
            />
          </div>
        );
      })}
      <div className="fila-botones">
        <button className="boton-sec mini" title={texto ? 'Keyframe de escala, posición, rotación y opacidad en el cabezal' : 'Keyframe de zoom y posición en el cabezal'} onClick={hacer.todas}>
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
            <button className="boton-sec mini" title={texto ? 'Quita todos los keyframes y deja el texto como se ve ahora' : 'Quita todos los keyframes y deja el encuadre de ahora'} onClick={hacer.quitar}>
              Quitar keyframes
            </button>
          </>
        )}
      </div>
      {llega && (
        <div className="fila-botones">
          {([['suave', 'Suave'], ['frena', 'Frena al final'], ['lineal', 'Lineal']] as const).map(([cu, nombre]) => (
            <button key={cu} className={`boton-sec mini${(llega.curva ?? 'suave') === cu ? ' activo' : ''}`} title="Cómo se llega a este keyframe desde el anterior" onClick={() => hacer.curva(cu)}>
              {nombre}
            </button>
          ))}
        </div>
      )}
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
 * Velocidad del clip, con keyframes como las demás propiedades (de ×0,1 a ×8; vídeo y audio).
 * Los keyframes van pegados al bruto y el clip conserva su tramo del bruto: su duración sigue a la
 * curva y lo de después en la pista se mueve. Las formas (rampa, frenada…) ponen keyframes que se
 * pueden retocar después.
 */
function Velocidad({ clip, video }: { clip: Clip; video: boolean }) {
  const fps = useEstado((e) => e.proyecto.fps);
  const { t } = useReloj();
  const local = Math.min(clip.dur, Math.max(0, t - clip.start));
  const dentro = t >= clip.start - 1e-3 && t <= clip.start + clip.dur + 1e-3;
  const f = fuenteEn(clip, local);
  const ks = clip.claves?.velocidad || [];
  const animada = ks.length > 0;
  const enCabezal = ks.find((k) => Math.abs(k.t - f) <= 1 / 120);
  const constante = esConstante(clip);
  const factor = factorConstante(clip);
  const ahora = velocidadEn(clip, local);
  const largo = largoFuente(clip);
  // Borrador mientras se arrastra: se aplica al soltar (un solo paso de deshacer y sin recorrer la pista a cada píxel).
  const [borrador, setBorrador] = useState<number | null>(null);
  // Última forma puesta en este clip (para cambiarle la intensidad) y la intensidad elegida.
  const [forma, setForma] = useState<FormaRampa | null>(null);
  const [intensidad, setIntensidad] = useState<keyof typeof INTENSIDADES>('media');
  useEffect(() => {
    setForma(null);
    setBorrador(null);
  }, [clip.id]);
  const k = borrador ?? ahora;
  const aplicar = (x: number) => {
    setBorrador(null);
    cambiarVelocidadCabezal(limitarFactor(x));
  };
  const soltar = () => borrador !== null && aplicar(borrador);
  const ponerForma = (fo: FormaRampa, i: keyof typeof INTENSIDADES) => {
    setForma(fo);
    setIntensidad(i);
    ponerVelocidad({ forma: fo, lento: INTENSIDADES[i] });
  };
  const ext = forma ? extremosRampa({ forma, lento: INTENSIDADES[intensidad] }) : null;
  const fmt = (x: number) => `×${x.toFixed(x < 1 ? 2 : 1).replace('.', ',')}`;
  return (
    <>
      <h4>Velocidad</h4>
      <div className="fila-velocidad">
        <input
          type="range"
          min={0}
          max={PASOS_LOG}
          step={1}
          value={aLog(k)}
          onChange={(e) => setBorrador(Math.round(deLog(Number(e.target.value)) * 100) / 100)}
          onPointerUp={soltar}
          onKeyUp={soltar}
          onBlur={soltar}
          onDoubleClick={() => aplicar(1)}
          title={animada ? 'Velocidad en el cabezal (se guarda en su keyframe). Doble clic: ×1' : 'Velocidad de todo el clip. Doble clic: normal'}
        />
        <CampoNumero valor={k} min={FACTOR_MIN} max={FACTOR_MAX} prefijo="×" titulo={`Velocidad (×${coma(FACTOR_MIN)} a ×${FACTOR_MAX})`} onAplicar={aplicar} />
        <button
          className={`rombo-boton velocidad${enCabezal ? ' en' : animada ? ' animado' : ''}`}
          title={!dentro ? 'Pon el cabezal dentro del clip' : enCabezal ? 'Quitar este keyframe de velocidad' : 'Poner un keyframe de velocidad en el cabezal'}
          disabled={!dentro}
          onClick={alternarClaveVelocidad}
        />
      </div>
      {animada && <CurvaVelocidad clip={clip} local={local} />}
      {animada && (
        <div className="fila-botones">
          <button className="boton-sec mini" title="Keyframe anterior" onClick={() => saltarClave(-1)}>
            ◀
          </button>
          <button className="boton-sec mini" title="Keyframe siguiente" onClick={() => saltarClave(1)}>
            ▶
          </button>
          {(['suave', 'lineal'] as const).map((cu) => (
            <button
              key={cu}
              className={`boton-sec mini${enCabezal && (enCabezal.curva ?? 'suave') === cu ? ' activo' : ''}`}
              disabled={!enCabezal}
              title={enCabezal ? `Del keyframe anterior a este, la velocidad cambia ${cu === 'suave' ? 'suave' : 'en línea recta'}` : 'Pon el cabezal en un keyframe de velocidad'}
              onClick={() => curvaClaveVelocidad(cu)}
            >
              {cu === 'suave' ? 'Suave' : 'Lineal'}
            </button>
          ))}
          <button className="boton-sec mini" title="Quita los keyframes de velocidad y deja todo el clip a la del cabezal" onClick={quitarClavesVelocidad}>
            Quitar keyframes
          </button>
        </div>
      )}
      <div className="rampas">
        <button className={`boton-sec mini${!animada && !constante ? ' activo' : ''}`} onClick={() => (setForma(null), ponerVelocidad(null))}>
          Normal
        </button>
        {[0.5, 1.5, 2].map((x) => (
          <button key={x} className={`boton-sec mini${!animada && constante && Math.abs(factor - x) < 1e-3 ? ' activo' : ''}`} title="Todo el clip a esta velocidad (cambia su duración)" onClick={() => (setForma(null), ponerVelocidad({ forma: 'constante', factor: x }))}>
            ×{coma(x)}
          </button>
        ))}
      </div>
      <div className="rampas">
        {(Object.keys(RAMPAS) as FormaRampa[]).map((fo) => (
          <button key={fo} className={`boton-sec mini${forma === fo && animada ? ' activo' : ''}`} title={`${RAMPAS[fo].nombre}: pone keyframes de velocidad (misma duración)`} onClick={() => ponerForma(fo, intensidad)}>
            <CurvaRampa forma={fo} /> {RAMPAS[fo].nombre}
          </button>
        ))}
      </div>
      <div className="fila-botones">
        {(Object.keys(INTENSIDADES) as (keyof typeof INTENSIDADES)[]).map((i) => (
          <button
            key={i}
            className={`boton-sec mini${intensidad === i ? ' activo' : ''}`}
            title={forma ? 'Vuelve a poner la forma con esta intensidad' : 'Intensidad de la próxima forma'}
            onClick={() => (forma && animada ? ponerForma(forma, i) : setIntensidad(i))}
          >
            {i[0].toUpperCase() + i.slice(1)}
          </button>
        ))}
      </div>
      <p className="ayuda">
        Usa del bruto {timecode(clip.in, fps)} → {timecode(finFuente(clip), fps)} ({coma(largo)} s) y dura {coma(clip.dur)} s en el montaje
        {ext && animada ? ` (rápido ${fmt(ext.rapido)}, lento ${fmt(ext.lento)})` : ''}.{' '}
        {!dentro
          ? 'Pon el cabezal dentro del clip para poner keyframes.'
          : animada
            ? 'Con keyframes, la velocidad que pongas se guarda en el cabezal. El clip se alarga o se acorta y lo de después se mueve.'
            : 'Para animarla: pon el cabezal, pulsa ◆, muévete a otro momento y cambia la velocidad.'}
        {video ? (clip.enlace ? ' Su sonido enlazado sigue la velocidad sin cambiar el tono.' : '') : ' El sonido sigue la velocidad sin cambiar el tono.'}
      </p>
    </>
  );
}

/** Curva de la velocidad del clip (escala logarítmica, raya en ×1), con sus keyframes y el cabezal. Clic: llevar el cabezal ahí. */
function CurvaVelocidad({ clip, local }: { clip: Clip; local: number }) {
  const W = 200;
  const H = 56;
  const y = (v: number) => 5 + (1 - (Math.log(v) - Math.log(FACTOR_MIN)) / (Math.log(FACTOR_MAX) - Math.log(FACTOR_MIN))) * (H - 10);
  const x = (l: number) => (l / Math.max(1e-6, clip.dur)) * W;
  const n = 120;
  const pts = Array.from({ length: n + 1 }, (_, i) => {
    const l = (clip.dur * i) / n;
    return `${x(l).toFixed(1)},${y(velocidadEn(clip, l)).toFixed(1)}`;
  }).join(' ');
  const claves = (clip.claves?.velocidad || []).map((k) => ({ l: localDeFuente(clip, k.t), v: k.v })).filter((k) => k.l >= -1e-6 && k.l <= clip.dur + 1e-6);
  return (
    <svg
      className="curva-velocidad"
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="none"
      onPointerDown={(e) => {
        const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
        irA(clip.start + Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * clip.dur);
      }}
    >
      <title>Velocidad del clip (arriba, más rápido). Clic: llevar el cabezal ahí</title>
      <line className="uno" x1={0} x2={W} y1={y(1)} y2={y(1)} vectorEffect="non-scaling-stroke" />
      <polyline points={pts} fill="none" stroke="#6fb6ff" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
      {claves.map((k, i) => (
        <circle key={i} className={`punto${Math.abs(k.l - local) < 1 / 60 ? ' en' : ''}`} cx={x(k.l)} cy={y(k.v)} r={3} vectorEffect="non-scaling-stroke" />
      ))}
      <line className="cabezal" x1={x(local)} x2={x(local)} y1={0} y2={H} vectorEffect="non-scaling-stroke" />
    </svg>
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

/** Congelar fotograma: parte el clip en el cabezal y mete N s de ese fotograma (⇧F). */
function Congelar({ clip, fps }: { clip: Clip; fps: number }) {
  const [dur, setDur] = useState(duracionCongelado());
  const { t } = useReloj();
  const dentro = t >= clip.start - 1e-6 && t < clip.start + clip.dur - 0.5 / fps;
  if (clip.congelado)
    return (
      <>
        <h4 className="seccion-editor">Fotograma congelado</h4>
        <p className="ayuda">Este clip es un fotograma quieto ({clip.dur.toFixed(2)} s): alárgalo o acórtalo con sus bordes. Va con «Detrás de la persona» y con los gráficos encima como cualquier clip.</p>
      </>
    );
  return (
    <>
      <h4 className="seccion-editor">Congelar fotograma</h4>
      <div className="fila-botones">
        <label className="campo campo-texto" style={{ flex: 1 }}>
          <span>Dura</span>
          <input
            type="number"
            min={1 / fps}
            step={0.1}
            value={dur}
            onChange={(e) => {
              const v = Number(e.target.value);
              setDur(v);
              ponerDuracionCongelado(v);
            }}
          />
        </label>
        <button className="boton-sec" disabled={!dentro || !(dur > 0)} onClick={() => congelarAqui(dur)} title="Parte el clip en el cabezal y mete ese fotograma quieto; lo de después se retrasa (⇧F)">
          Congelar aquí
        </button>
      </div>
    </>
  );
}
