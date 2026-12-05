import { ajustar, almacen } from '../estado';
import { EditorBloque, EditorEfecto, efectoEnTodos, EntradaSalida } from './EditorBloque';
import { EditorGrafico } from './PanelGraficos';
import { GaleriaSubtitulos } from './GaleriaSubtitulos';
import { FORMATOS, timecode } from '../../shared/modelo.mjs';
import { useEffect, useState } from 'react';
import { desenlazar, editarClip, ponerLook, editarSeleccion, rotarSeleccion, voltearSeleccion, editarTexto, borrarSubtitulos, insertarJunto, editarGrafico, borrarSeleccion } from '../acciones';
import { cambiar, useEstado, useMedios } from '../estado';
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
          {medio.tipo === 'video' && <GaleriaSubtitulos />}
        <div className="dato">
          <b>{medio.nombre}</b>
        </div>
        <div className="dato tenue">
          Entra {timecode(clip.start, proyecto.fps)} · dura {clip.dur.toFixed(2)} s
          <br />
          Del bruto: {timecode(clip.in, proyecto.fps)} → {timecode(clip.in + clip.dur, proyecto.fps)}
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
            <Deslizador etiqueta="Zoom" valor={clip.escala ?? 1} min={0.3} max={4} paso={0.01} reiniciar={1} mostrar={(v) => `${Math.round(v * 100)}%`} onChange={(v) => ed({ escala: v })} />
            <Deslizador etiqueta="Horizontal" valor={clip.x ?? 0} min={-1} max={1} paso={0.005} reiniciar={0} mostrar={(v) => `${Math.round(v * 100)}`} onChange={(v) => ed({ x: v })} />
            <Deslizador etiqueta="Vertical" valor={clip.y ?? 0} min={-1} max={1} paso={0.005} reiniciar={0} mostrar={(v) => `${Math.round(v * 100)}`} onChange={(v) => ed({ y: v })} />
            <p className="ayuda">Doble clic en un deslizador lo devuelve a su valor inicial.</p>
            {medio.tipo === 'video' && <SelectorLook ids={new Set(clips.map((c) => c.id))} look={clip.look ?? null} medioId={clip.medio} />}
          </>
        )}
        {pista.tipo === 'audio' && (
          <>
            <h4>Sonido</h4>
            <Deslizador etiqueta="Volumen" valor={clip.volumen ?? 1} min={0} max={2} paso={0.01} reiniciar={1} mostrar={(v) => `${db(v)} dB`} onChange={(v) => ed({ volumen: v })} />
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
        {bloques ? <EditorBloque c={clip} /> : <p className="ayuda">Pon *entre asteriscos* las palabras que van en el color destacado. El estilo se cambia en la pestaña Plantilla.</p>}
        <div className="fila-botones">
          <button className="boton-sec" title="Añade un subtítulo nuevo justo antes de este (sin borrar nada)" onClick={() => insertarJunto(id, -1)}>
            + Añadir antes
          </button>
          <button className="boton-sec" title="Añade un subtítulo nuevo justo después de este (sin borrar nada)" onClick={() => insertarJunto(id, 1)}>
            + Añadir después
          </button>
        </div>
        {rol === 'Subtítulo' && <GaleriaSubtitulos />}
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

let looksCache: { nombre: string; ruta: string }[] | null = null;

function SelectorLook({ ids, look, medioId }: { ids: Set<string>; look: string | null; medioId: string }) {
  const [looks, setLooks] = useState(looksCache || []);
  const st = useMedios()[medioId];
  useEffect(() => {
    if (!looksCache) window.film2.looks().then((l) => setLooks((looksCache = l)));
  }, []);
  const opciones = look && !looks.some((l) => l.ruta === look) ? [...looks, { nombre: look.split('/').pop()!, ruta: look }] : looks;
  const pct = look ? st?.lookPct?.[look] : undefined;
  return (
    <>
      <h4>Color</h4>
      <label className="campo campo-texto">
        <span>Look</span>
        <select
          value={look || ''}
          onChange={async (e) => {
            let v: string | null = e.target.value || null;
            if (v === '__elegir') v = await window.film2.elegirLook();
            if (v !== '__elegir') ponerLook(ids, v);
          }}
        >
          <option value="">Sin color</option>
          {opciones.map((l) => (
            <option key={l.ruta} value={l.ruta}>
              {l.nombre}
            </option>
          ))}
          <option value="__elegir">Elegir archivo (.cube / .ffgraph)…</option>
        </select>
      </label>
      {look && !st?.lookUrl?.[look] && <div className="tenue mini">Preparando la vista previa con color{pct ? ` ${Math.round(pct * 100)}%` : '…'}</div>}
      <button className="boton-sec" onClick={() => ponerLook('todos', look)}>
        Aplicar a todos los clips de vídeo
      </button>
    </>
  );
}
