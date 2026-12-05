// Pestaña Gráficos: las plantillas de motion graphics con su animación en bucle; al pulsar una
// se pone en el cabezal. «Gráficos con IA»: tu Claude lee lo que se dice y los coloca.
import { useEffect, useState } from 'react';
import { anadirGrafico, graficosConIA } from '../acciones';
import { cambiar, reloj, useIa } from '../estado';
import { RECOMENDADAS, useFuentesMac } from './EditorBloque';
import type { Clip, TipoGrafico } from '../tipos';
import { GraficoEnPantalla, TIPOS_GRAFICO } from './Graficos';
import { acentoObjeto, PALETAS_DIFUSO } from './Objetos';
import { EfectosGraficos } from './ElegirMedios';

const ANCHO = 120;

const PALETA_POR_EMOJI = Object.keys(PALETAS_DIFUSO);

/** Catálogo de emojis (los del iPhone; con «Un color» salen en silueta). */
const EMOJIS: [string, string][] = [
  ['🇪🇸', 'España'], ['🇲🇦', 'Marruecos'], ['🌍', 'mundo'], ['🌎', 'mundo (América)'], ['🌏', 'mundo (Asia)'], ['✈️', 'avión'],
  ['👍', 'pulgar arriba'], ['👎', 'pulgar abajo'], ['👌', 'perfecto'], ['👏', 'aplausos'], ['🙌', 'manos arriba'], ['💪', 'fuerza'],
  ['🔍', 'lupa'], ['💻', 'portátil'], ['📱', 'móvil'], ['🏠', 'casa'], ['🔑', 'llave'], ['💡', 'bombilla'],
  ['⏰', 'reloj'], ['💰', 'dinero'], ['💶', 'billete'], ['📍', 'ubicación'], ['✅', 'hecho'], ['❌', 'no'],
  ['📈', 'sube'], ['📉', 'baja'], ['❤️', 'corazón'], ['🔥', 'fuego'], ['🚀', 'cohete'], ['⭐', 'estrella'],
  ['👀', 'ojos'], ['🎯', 'diana'], ['💬', 'mensaje'], ['📸', 'cámara'], ['🎬', 'claqueta'], ['🛋️', 'sofá'],
  ['🛁', 'bañera'], ['🍳', 'cocina'], ['🛏️', 'cama'], ['🪴', 'planta'], ['✨', 'brillo'], ['🎉', 'fiesta'],
  ['🤯', 'alucinar'], ['😱', 'sorpresa'], ['🤔', 'pensar'], ['👇', 'abajo'], ['👉', 'derecha'], ['⚠️', 'atención'],
];

const PILDORAS: [string, string][] = [
  ['🏥', 'hospital.'], ['🎓', 'escuelas.'], ['🏖️', 'playa.'], ['🚇', 'metro.'], ['🛒', 'súper.'], ['🌳', 'parque.'],
  ['🏋️', 'gimnasio.'], ['⛳', 'golf.'], ['✈️', 'aeropuerto.'], ['🏊', 'piscina.'], ['🚗', 'garaje.'], ['☀️', 'terraza.'],
];

function Muestra({ tipo, datos }: { tipo: TipoGrafico; datos?: Record<string, string> }) {
  const def = TIPOS_GRAFICO[tipo];
  const [t, setT] = useState(def.dur * 0.6);
  useEffect(() => {
    let vivo = true;
    const t0 = performance.now();
    let ultimo = 0;
    const paso = (ahora: number) => {
      if (!vivo) return;
      requestAnimationFrame(paso);
      // Quietas mientras reproduces (que no le quiten fluidez a la vista previa) y a 30 fps.
      if (reloj.get().reproduciendo) {
        // Quieta en un fotograma con el gráfico entero (no en el hueco entre vueltas).
        setT(def.dur * 0.6);
        return;
      }
      if (ahora - ultimo < 33) return;
      ultimo = ahora;
      setT(((ahora - t0) / 1000) % (def.dur + 0.6));
    };
    requestAnimationFrame(paso);
    return () => {
      vivo = false;
    };
  }, [def.dur]);
  // Los objetos, en tarjeta cuadrada y grandes (en el vídeo ocupan un tercio del ancho).
  const c: Clip = { id: 'muestra', medio: '', pista: 'g', start: 0, in: 0, dur: def.dur, grafico: { tipo, datos: datos || def.datos, y: 0.5, escala: def.objeto ? 1.7 : 1 } };
  return (
    <div className="muestra-grafico" style={{ width: '100%', aspectRatio: def.objeto ? '1' : '9 / 16' }}>
      {t < def.dur && <GraficoEnPantalla c={c} local={t} ancho={ANCHO} />}
    </div>
  );
}

export function PanelGraficos() {
  const [unicolor, setUnicolor] = useState<'' | 'si' | 'neg' | 'difuso'>('');
  const ia = useIa();
  const [aviso, setAviso] = useState<string | null>(null);
  return (
    <div className="panel-graficos">
      <button
        className="boton"
        disabled={ia.pensando}
        title="Tu Claude lee lo que se dice y pone emojis animados donde ayudan"
        onClick={async () => {
          setAviso(null);
          const r = await graficosConIA();
          setAviso(r.ok ? (r.puestos ? `Puestos ${r.puestos} gráficos en la pista «Gráficos». ⌘Z para quitarlos.` : 'Tu Claude no ha visto sitio para ningún gráfico.') : r.motivo || 'No se pudo.');
        }}
      >
        {ia.pensando ? 'Tu Claude está mirando…' : 'Gráficos con IA'}
      </button>
      {aviso && <p className="ayuda">{aviso}</p>}
      <EfectosGraficos />
      <h4>Emojis</h4>
      <p className="ayuda">Pulsa uno para ponerlo en el cabezal. Luego lo editas en la pestaña Texto y lo arrastras en el visor.</p>
      <div className="segmentado">
        {(['', 'si', 'neg', 'difuso'] as const).map((u) => (
          <button key={u} className={unicolor === u ? 'activo' : ''} onClick={() => setUnicolor(u)} title={u === 'neg' ? 'La silueta enseña el vídeo en negativo, teñido (como los subtítulos en negativo)' : u === 'difuso' ? 'Azulejo con degradado y el icono desenfocado, como una luz' : undefined}>
            {u === 'difuso' ? 'Difuminado' : u === 'neg' ? 'Negativo' : u ? 'Un color' : 'iPhone'}
          </button>
        ))}
      </div>
      <div className="rejilla-graficos emojis">
        {EMOJIS.map(([e, n]) => (
          <button key={e} className="tarjeta-grafico" onClick={() => anadirGrafico('emoji', undefined, { emoji: e, texto: '', unicolor, paleta: PALETA_POR_EMOJI[EMOJIS.findIndex((x) => x[0] === e) % PALETA_POR_EMOJI.length] })} title={`Poner ${n} en el cabezal`}>
            <Muestra tipo="emoji" datos={{ emoji: e, texto: '', unicolor, paleta: PALETA_POR_EMOJI[EMOJIS.findIndex((x) => x[0] === e) % PALETA_POR_EMOJI.length] }} />
          </button>
        ))}
      </div>
      <p className="ayuda">Cualquier otro: ponlo y cambia el emoji en la pestaña Texto.</p>
      <h4>Etiquetas con icono</h4>
      <p className="ayuda">Un punto que se abre en píldora (como en los reels inmobiliarios). Pon varias seguidas y muévelas a izquierda o derecha en la pestaña Texto.</p>
      <div className="rejilla-graficos">
        {PILDORAS.map(([icono, texto]) => (
          <button key={texto} className="tarjeta-grafico" onClick={() => anadirGrafico('pildora', undefined, { icono, texto, x: '0' })} title={`Poner «${texto}» en el cabezal`}>
            <Muestra tipo="pildora" datos={{ icono, texto, x: '0' }} />
          </button>
        ))}
      </div>
    </div>
  );
}

const COLORES_GRAFICO = ['#FFFFFF', '#0F0F0F', '#F2E14C', '#FF6A00', '#1E78FF', '#3DF0F5', '#22C55E', '#E0284B'];

function Colores({ valor, poner, defecto }: { valor?: string; poner: (c: string | undefined) => void; defecto: string }) {
  return (
    <div className="chips">
      {COLORES_GRAFICO.map((c) => (
        <button key={c} className={`chip-color${(valor || defecto).toLowerCase() === c.toLowerCase() ? ' activo' : ''}`} style={{ background: c }} title={c} onClick={() => poner(c)} />
      ))}
      <input type="color" value={valor || defecto} onChange={(e) => poner(e.target.value)} title="Otro color" />
      {valor && (
        <button className="boton-enlace" onClick={() => poner(undefined)}>
          El suyo
        </button>
      )}
    </div>
  );
}

/** Editor de un gráfico (pestaña Texto): datos, letra, colores, duración y sitio. */
export function EditorGrafico({ c, editar }: { c: Clip; editar: (cambios: Partial<NonNullable<Clip['grafico']>>) => void }) {
  const g = c.grafico!;
  const def = TIPOS_GRAFICO[g.tipo];
  const fuentesMac = useFuentesMac();
  const textoOscuro = g.tipo === 'comentario';
  const esObjeto = !!def.objeto;
  const conFondo = g.tipo === 'grafica' || g.tipo === 'comentario' || esObjeto;
  const conAcento = g.tipo === 'grafica' || g.tipo === 'titular' || g.tipo === 'etiqueta' || esObjeto;
  const moverClip = (cambios: Partial<Clip>) => cambiar((p) => ({ ...p, clips: p.clips.map((x) => (x.id === c.id ? { ...x, ...cambios } : x)) }));
  return (
    <div className="editor-grafico">
      <h4 className="seccion-editor">{def.nombre}</h4>
      {def.campos.map(([k, n]) => (
        <label key={k} className="campo campo-texto">
          <span>{n}</span>
          {k === 'texto' && g.tipo === 'comentario' ? (
            <textarea rows={3} value={g.datos[k] ?? ''} onChange={(e) => editar({ datos: { [k]: e.target.value } })} />
          ) : (
            <input value={g.datos[k] ?? ''} onChange={(e) => editar({ datos: { [k]: e.target.value } })} />
          )}
        </label>
      ))}

      {g.tipo === 'emoji' && (
        <div className="segmentado">
          {(['', 'si', 'neg', 'difuso'] as const).map((u) => (
            <button key={u} className={(g.datos.unicolor || '') === u ? 'activo' : ''} onClick={() => editar({ datos: { unicolor: u } })}>
              {u === 'difuso' ? 'Difuminado' : u === 'neg' ? 'Negativo' : u ? 'Un color' : 'iPhone'}
            </button>
          ))}
        </div>
      )}
      {g.tipo === 'emoji' && g.datos.unicolor === 'difuso' && (
        <div className="paletas-difuso">
          {Object.entries(PALETAS_DIFUSO).map(([k, p]) => (
            <button
              key={k}
              title={p.nombre}
              className={(g.datos.paleta || 'aurora') === k ? 'activo' : ''}
              style={{ background: `radial-gradient(circle at 50% 55%, ${p.icono} 0 18%, transparent 46%), linear-gradient(${p.arriba}, ${p.abajo})` }}
              onClick={() => editar({ datos: { paleta: k }, acento: undefined, fondo: undefined })}
            />
          ))}
        </div>
      )}
      {g.tipo === 'emoji' && g.datos.unicolor === 'difuso' && (
        <label className="campo">
          <span>Desenfoque</span>
          <input type="range" min={0} max={1} step={0.01} value={Number(g.datos.desenfoque ?? 0.5)} onChange={(e) => editar({ datos: { desenfoque: e.target.value } })} />
          <span className="valor">{Math.round(Number(g.datos.desenfoque ?? 0.5) * 100)}</span>
        </label>
      )}
      <h4 className="seccion-editor">Letra y color</h4>
      <select value={g.fuente || ''} onChange={(e) => editar({ fuente: e.target.value || undefined })}>
        <option value="">La suya</option>
        <optgroup label="Recomendadas">
          {RECOMENDADAS.map((f) => (
            <option key={f} value={f} style={{ fontFamily: f }}>
              {f}
            </option>
          ))}
        </optgroup>
        {fuentesMac.length > 0 && (
          <optgroup label="Todas las del Mac">
            {fuentesMac.map((f) => (
              <option key={f} value={f} style={{ fontFamily: f }}>
                {f}
              </option>
            ))}
          </optgroup>
        )}
      </select>
      <span className="etiqueta-mini">Texto</span>
      <Colores valor={g.color} defecto={textoOscuro ? '#0F0F0F' : '#FFFFFF'} poner={(color) => editar({ color })} />
      {conAcento && (
        <>
          <span className="etiqueta-mini">{g.tipo === 'emoji' ? (g.datos.unicolor === 'difuso' ? 'Color del icono' : g.datos.unicolor === 'neg' ? 'Tinte del negativo' : g.datos.unicolor === 'si' ? 'Color del emoji' : 'Destello al entrar') : esObjeto ? 'Color del objeto' : g.tipo === 'titular' ? 'Palabra destacada' : g.tipo === 'grafica' ? 'Último punto' : 'Destellos'}</span>
          <Colores valor={g.acento} defecto={g.tipo === 'emoji' ? (g.datos.unicolor === 'neg' ? '#1E78FF' : g.datos.unicolor === 'si' ? '#FFFFFF' : '#F2E14C') : esObjeto ? acentoObjeto(g.tipo) : g.tipo === 'etiqueta' ? '#FFFFFF' : '#F2E14C'} poner={(acento) => editar({ acento })} />
        </>
      )}
      {conFondo && (
        <>
          <span className="etiqueta-mini">{g.datos.unicolor === 'difuso' ? 'Color del azulejo' : esObjeto ? 'Fondo del texto' : 'Fondo'}</span>
          <Colores valor={g.fondo} defecto={g.tipo === 'grafica' ? '#1F2BD9' : esObjeto ? '#0F0F0F' : '#FFFFFF'} poner={(fondo) => editar({ fondo })} />
        </>
      )}

      <h4 className="seccion-editor">Duración y sitio</h4>
      <label className="campo">
        <span>Duración</span>
        <input type="range" min={0.5} max={10} step={0.1} value={c.dur} onChange={(e) => moverClip({ dur: Number(e.target.value) })} />
        <span className="valor">{c.dur.toFixed(1)} s</span>
      </label>
      <label className="campo">
        <span>Tamaño</span>
        <input type="range" min={0.3} max={2.5} step={0.05} value={g.escala ?? 1} onChange={(e) => editar({ escala: Number(e.target.value) })} />
        <span className="valor">{Math.round((g.escala ?? 1) * 100)}%</span>
      </label>
      <label className="campo">
        <span>Altura</span>
        <input type="range" min={0.03} max={0.97} step={0.01} value={g.y ?? def.y} onChange={(e) => editar({ y: Number(e.target.value) })} />
        <span className="valor">{Math.round((g.y ?? def.y) * 100)}%</span>
      </label>
      <label className="campo">
        <span>Horizontal</span>
        <input type="range" min={-0.5} max={0.5} step={0.01} value={c.x ?? 0} onChange={(e) => moverClip({ x: Number(e.target.value) })} />
        <span className="valor">{Math.round((c.x ?? 0) * 100)}</span>
      </label>
      <p className="ayuda">También lo puedes arrastrar en el visor, y estirar el clip en la línea de tiempo.</p>
    </div>
  );
}
