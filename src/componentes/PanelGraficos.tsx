// Pestaña Gráficos: las plantillas de motion graphics con su animación en bucle; al pulsar una
// se pone en el cabezal. «Gráficos con IA»: tu Claude lee lo que se dice y los coloca.
import { useEffect, useState } from 'react';
import { anadirGrafico, graficosConIA } from '../acciones';
import { cambiar, reloj, useIa } from '../estado';
import { RECOMENDADAS, useFuentesMac } from './EditorBloque';
import type { Clip, TipoGrafico } from '../tipos';
import { GraficoEnPantalla, TIPOS_GRAFICO } from './Graficos';
import { acentoObjeto } from './Objetos';
import { EfectosGraficos } from './ElegirMedios';
import { SelectorColor } from './SelectorColor';
import { MuestraTarjeta } from './TarjetaFlotante';
import { EditorMarcador, MuestraMarcador } from './Marcador';
import { EditorLlamada, MuestraLlamada } from './GloboLlamada';
import { MuestraVentana, ponerVentanaAqui } from './VentanaFlotante';
import { MuestraDesenfoque, ponerDesenfoqueAqui } from './EditorDesenfoque';
import { useBucle } from './CamposGrafico';
import { EntradasPanel } from './EntradasClip';
import { EditorTarjeta } from './EditorTarjeta';
import { DATOS_TARJETA } from '../../shared/tarjeta.mjs';
import { AjustesDocumental } from './AjustesDocumental';
import { AJUSTES_DOCUMENTAL } from '../../shared/parametros-documental.mjs';
import { abrirLamina, disenoNuevo } from '../lamina';

const ANCHO = 120;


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

/** Las dos entradas de la tarjeta flotante que salen en el panel (luego se cambia todo en el Inspector). */
const TARJETAS: { nombre: string; ayuda: string; datos: Record<string, string> }[] = [
  { nombre: 'Tarjeta flotante', ayuda: 'Entra desde la izquierda y se llena línea a línea', datos: { entra: 'izquierda', sale: 'izquierda' } },
  { nombre: 'Tarjeta desde píldora', ayuda: 'Sale de una píldora oscura, como la Dynamic Island', datos: { entra: 'pop', sale: 'pop' } },
];
const DATOS_MUESTRA = { lineas: JSON.stringify([{ texto: 'Ir a casa', icono: 'casa', t: 0.45 }, { texto: 'Comer', icono: 'cubiertos', t: 0.9 }, { texto: 'Estudiar', icono: 'libro', t: 1.5 }]) };

function Tarjetas() {
  const [encima, setEncima] = useState<number | null>(null);
  const [t, setT] = useState(2.6);
  useEffect(() => {
    if (encima === null) {
      setT(2.6);
      return;
    }
    let vivo = true;
    const t0 = performance.now();
    let ultimo = 0;
    const paso = (ahora: number) => {
      if (!vivo) return;
      requestAnimationFrame(paso);
      if (ahora - ultimo < 33) return;
      ultimo = ahora;
      setT(((ahora - t0) / 1000) % 4.5);
    };
    requestAnimationFrame(paso);
    return () => {
      vivo = false;
    };
  }, [encima]);
  return (
    <>
      <h4>Tarjetas</h4>
      <p className="ayuda">Una lista que se llena mientras lo dices: título, logo, iconos y cada línea en su segundo. Pasa el ratón por encima para verla.</p>
      <div className="rejilla-efectos">
        {TARJETAS.map((x, i) => (
          <button
            key={x.nombre}
            className="tarjeta-efecto"
            title={`Poner «${x.nombre}» en el cabezal`}
            onPointerEnter={() => setEncima(i)}
            onPointerLeave={() => setEncima((e) => (e === i ? null : e))}
            onClick={() => anadirGrafico('tarjetaflotante', undefined, x.datos)}
          >
            <MuestraTarjeta datos={{ ...DATOS_TARJETA, ...DATOS_MUESTRA, ...x.datos }} t={encima === i ? t : 2.6} lado={132} />
            <b>{x.nombre}</b>
            <span>{x.ayuda}</span>
          </button>
        ))}
      </div>
    </>
  );
}

/** Gráficos del vlog con estilo Mejuto (grafito y acento naranja) y efectos de clip. */
const MEJUTO: { id: string; nombre: string; ayuda: string; vuelta: number; quieto: number }[] = [
  { id: 'marcador', nombre: 'Marcador de la semana', ayuda: 'Etiqueta, valor que sube, objetivo y barra', vuelta: 3.6, quieto: 2 },
  { id: 'llamada', nombre: 'Globo de llamada', ayuda: 'Llamando…, el tiempo y el estado final', vuelta: 3.9, quieto: 2.6 },
  { id: 'ventana', nombre: 'Ventana flotante', ayuda: 'El clip dentro de una ventana de navegador', vuelta: 3.4, quieto: 1.5 },
  { id: 'desenfoque', nombre: 'Desenfocar una zona', ayuda: 'Tapa datos de clientes en una pantalla', vuelta: 3, quieto: 1.5 },
];

function Mejuto() {
  const [encima, setEncima] = useState<string | null>(null);
  const [aviso, setAviso] = useState('');
  return (
    <>
      <h4>Marcadores y ventanas</h4>
      <p className="ayuda">Para el vlog: el marcador y el globo se ponen en el cabezal; la ventana y el desenfoque, en el clip de vídeo elegido (o el que hay bajo el cabezal). Todo se cambia luego en el Inspector.</p>
      <div className="rejilla-efectos">
        {MEJUTO.map((x) => (
          <button
            key={x.id}
            className="tarjeta-efecto"
            title={`Poner «${x.nombre}»`}
            onPointerEnter={() => setEncima(x.id)}
            onPointerLeave={() => setEncima((e) => (e === x.id ? null : e))}
            onClick={() => {
              setAviso('');
              if (x.id === 'marcador' || x.id === 'llamada') anadirGrafico(x.id as TipoGrafico);
              else if (!(x.id === 'ventana' ? ponerVentanaAqui() : ponerDesenfoqueAqui())) setAviso('Elige un clip de vídeo o pon el cabezal encima de uno.');
            }}
          >
            <MuestraMejuto id={x.id} activa={encima === x.id} vuelta={x.vuelta} quieto={x.quieto} />
            <b>{x.nombre}</b>
            <span>{x.ayuda}</span>
          </button>
        ))}
      </div>
      {aviso && <p className="ayuda">{aviso}</p>}
    </>
  );
}

function MuestraMejuto({ id, activa, vuelta, quieto }: { id: string; activa: boolean; vuelta: number; quieto: number }) {
  const t = useBucle(activa, quieto, vuelta);
  if (id === 'marcador') return <MuestraMarcador t={t} lado={132} />;
  if (id === 'llamada') return <MuestraLlamada t={t} lado={132} />;
  if (id === 'ventana') return <MuestraVentana t={t} lado={132} />;
  return <MuestraDesenfoque t={t} lado={132} />;
}

export function PanelGraficos() {
  const [unicolor, setUnicolor] = useState<'' | 'si' | 'neg'>('');
  const ia = useIa();
  const [aviso, setAviso] = useState<string | null>(null);
  return (
    <div className="panel-graficos">
      <button className="boton" title="Un lienzo en blanco sobre el fotograma del cabezal: formas, texto, imágenes, pluma y animación" onClick={() => void disenoNuevo()}>
        Diseño nuevo
      </button>
      <p className="ayuda">Dibuja un gráfico desde cero. Doble clic en él (en el visor o en la línea de tiempo) para volver a editarlo.</p>
      <button
        className="boton-sec"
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
      <EntradasPanel />
      <Tarjetas />
      <Mejuto />
      <EfectosGraficos />
      <h4>Emojis</h4>
      <p className="ayuda">Pulsa uno para ponerlo en el cabezal. Luego lo editas en la pestaña Texto y lo arrastras en el visor.</p>
      <div className="segmentado">
        {(['', 'si', 'neg'] as const).map((u) => (
          <button key={u} className={unicolor === u ? 'activo' : ''} onClick={() => setUnicolor(u)} title={u === 'neg' ? 'La silueta enseña el vídeo en negativo, teñido (como los subtítulos en negativo)' : undefined}>
            {u === 'neg' ? 'Negativo' : u ? 'Un color' : 'iPhone'}
          </button>
        ))}
      </div>
      <div className="rejilla-graficos emojis">
        {EMOJIS.map(([e, n]) => (
          <button key={e} className="tarjeta-grafico" onClick={() => anadirGrafico('emoji', undefined, { emoji: e, texto: '', unicolor })} title={`Poner ${n} en el cabezal`}>
            <Muestra tipo="emoji" datos={{ emoji: e, texto: '', unicolor }} />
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
      <SelectorColor value={valor || defecto} title="Otro color" onChange={(hex) => poner(hex)} />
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
  // Efectos sin letra ni sitio (cámara, glitch, película): solo fuerza y duración.
  const sinSitio = ['zoomgolpe', 'temblor', 'latido', 'glitch', 'pelicula'].includes(g.tipo);
  // Vlog documental: letra, color, sitio y animación de cada parte en sus propios ajustes.
  const documental = g.tipo in AJUSTES_DOCUMENTAL;
  const pantallaEntera = ['flashcorte', 'velonegro', 'bandas', 'siluetanegro', 'siluetaparpadeo'].includes(g.tipo);
  // Con su propio editor de letra, color y sitio (Marcador.tsx, GloboLlamada.tsx).
  const propio = g.tipo === 'marcador' || g.tipo === 'llamada';
  const diseno = g.tipo === 'diseno';
  const esObjeto = !!def.objeto;
  const conFondo = g.tipo === 'grafica' || g.tipo === 'comentario' || esObjeto;
  const conAcento = g.tipo === 'grafica' || g.tipo === 'titular' || g.tipo === 'etiqueta' || esObjeto;
  const moverClip = (cambios: Partial<Clip>) => cambiar((p) => ({ ...p, clips: p.clips.map((x) => (x.id === c.id ? { ...x, ...cambios } : x)) }));
  return (
    <div className="editor-grafico">
      <h4 className="seccion-editor">{def.nombre}</h4>
      {def.campos.map(([k, n]) => (
        <label key={k} className={k === 'fuerza' ? 'campo' : 'campo campo-texto'}>
          <span>{k === 'fuerza' ? 'Fuerza' : n}</span>
          {k === 'fuerza' ? (
            <>
              <input type="range" min={0.5} max={2} step={0.05} value={Number(String(g.datos[k] ?? '1').replace(',', '.')) || 1} onChange={(e) => editar({ datos: { [k]: e.target.value } })} />
              <span className="valor">{Math.round((Number(String(g.datos[k] ?? '1').replace(',', '.')) || 1) * 100)}%</span>
            </>
          ) : k === 'texto' && g.tipo === 'comentario' ? (
            <textarea rows={3} value={g.datos[k] ?? ''} onChange={(e) => editar({ datos: { [k]: e.target.value } })} />
          ) : (
            <input value={g.datos[k] ?? ''} onChange={(e) => editar({ datos: { [k]: e.target.value } })} />
          )}
        </label>
      ))}

      {diseno && (
        <button className="boton" onClick={() => void abrirLamina(c.id)}>
          Editar diseño
        </button>
      )}
      {g.tipo === 'tarjetaflotante' && <EditorTarjeta c={c} editar={editar} />}
      {g.tipo === 'marcador' && <EditorMarcador c={c} editar={editar} />}
      {g.tipo === 'llamada' && <EditorLlamada c={c} editar={editar} />}
      {g.tipo === 'emoji' && (
        <div className="segmentado">
          {(['', 'si', 'neg'] as const).map((u) => (
            <button key={u} className={(g.datos.unicolor === 'difuso' ? '' : g.datos.unicolor || '') === u ? 'activo' : ''} onClick={() => editar({ datos: { unicolor: u } })}>
              {u === 'neg' ? 'Negativo' : u ? 'Un color' : 'iPhone'}
            </button>
          ))}
        </div>
      )}
      {documental && <AjustesDocumental c={c} />}
      {!sinSitio && !documental && !propio && !diseno && g.tipo !== 'tarjetaflotante' && (<>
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
          <span className="etiqueta-mini">{g.tipo === 'emoji' ? (g.datos.unicolor === 'neg' ? 'Tinte del negativo' : g.datos.unicolor === 'si' ? 'Color del emoji' : 'Destello al entrar') : esObjeto ? 'Color del objeto' : g.tipo === 'titular' ? 'Palabra destacada' : g.tipo === 'grafica' ? 'Último punto' : 'Destellos'}</span>
          <Colores valor={g.acento} defecto={g.tipo === 'emoji' ? (g.datos.unicolor === 'neg' ? '#1E78FF' : g.datos.unicolor === 'si' ? '#FFFFFF' : '#F2E14C') : esObjeto ? acentoObjeto(g.tipo) : g.tipo === 'etiqueta' ? '#FFFFFF' : '#F2E14C'} poner={(acento) => editar({ acento })} />
        </>
      )}
      {conFondo && (
        <>
          <span className="etiqueta-mini">{esObjeto ? 'Fondo del texto' : 'Fondo'}</span>
          <Colores valor={g.fondo} defecto={g.tipo === 'grafica' ? '#1F2BD9' : esObjeto ? '#0F0F0F' : '#FFFFFF'} poner={(fondo) => editar({ fondo })} />
        </>
      )}

      </>)}
      <h4 className="seccion-editor">{sinSitio ? 'Duración' : 'Duración y sitio'}</h4>
      <label className="campo">
        <span>Duración</span>
        <input type="range" min={sinSitio ? 0.1 : 0.5} max={Math.max(10, Math.ceil(c.dur))} step={0.05} value={c.dur} onChange={(e) => moverClip({ dur: Number(e.target.value) })} />
        <span className="valor">{c.dur.toFixed(2)} s</span>
      </label>
      {!sinSitio && !pantallaEntera && !propio && !diseno && (<>
      <label className="campo">
        <span>Tamaño</span>
        <input type="range" min={0.3} max={2.5} step={0.05} value={g.escala ?? 1} onChange={(e) => editar({ escala: Number(e.target.value) })} />
        <span className="valor">{Math.round((g.escala ?? 1) * 100)}%</span>
      </label>
      {documental ? (
        <label className="campo">
          <span>Vertical</span>
          <input type="range" min={-0.5} max={0.5} step={0.005} value={c.y ?? 0} onChange={(e) => moverClip({ y: Number(e.target.value) })} />
          <span className="valor">{Math.round((c.y ?? 0) * 100)}</span>
        </label>
      ) : (
      <label className="campo">
        <span>Altura</span>
        <input type="range" min={0.03} max={0.97} step={0.01} value={g.y ?? def.y} onChange={(e) => editar({ y: Number(e.target.value) })} />
        <span className="valor">{Math.round((g.y ?? def.y) * 100)}%</span>
      </label>
      )}
      {documental && (
        <label className="campo">
          <span>Giro</span>
          <input type="range" min={-180} max={180} step={0.5} value={c.giro ?? 0} onChange={(e) => moverClip({ giro: Number(e.target.value) || undefined })} onDoubleClick={() => moverClip({ giro: undefined })} />
          <span className="valor">{(c.giro ?? 0).toFixed(1)}°</span>
        </label>
      )}
      <label className="campo">
        <span>Horizontal</span>
        <input type="range" min={-0.5} max={0.5} step={0.01} value={c.x ?? 0} onChange={(e) => moverClip({ x: Number(e.target.value) })} />
        <span className="valor">{Math.round((c.x ?? 0) * 100)}</span>
      </label>
      </>)}
      <p className="ayuda">{sinSitio ? 'Estira o acorta el clip en la línea de tiempo para que dure lo que quieras.' : 'También lo puedes arrastrar en el visor, y estirar el clip en la línea de tiempo.'}</p>
    </div>
  );
}
