// «Entrada y salida» de un clip: las miniaturas de Gráficos y efectos (clic: al clip elegido; o se
// arrastran encima de un clip de la línea de tiempo) y sus ajustes en el Inspector.
import { useEffect, useRef, useState } from 'react';
import { escenaDe, puedeSeguirEscena } from '../../shared/animar-texto.mjs';
import { ATRAS_DEF, cfgAtras, cfgEntrada, DUR_MIN, FUERZA_MAX, localAtras, pasoAtras, pasoEntrada, ponerAtras, ponerEntrada, TIPOS_ENTRADA } from '../../shared/entradas.mjs';
import { FORMATOS, fuenteEn } from '../../shared/modelo.mjs';
import { admiteMovimiento, aplicarReceta, lleva, porPalabras, type Lado, type Receta } from '../entradasClip';
import { cambiar, useEstado, useReloj } from '../estado';
import type { Clip, PasoEntrada, TipoEntrada } from '../tipos';
import { useBucle } from './CamposGrafico';
import './entradas.css';

const NOMBRES: Record<TipoEntrada, { n: string; entra: string; sale: string }> = {
  desenfocado: { n: 'Desenfocado', entra: 'Llega grande y borroso y queda nítido, como los subtítulos', sale: 'Crece y se desenfoca hasta irse' },
  fundido: { n: 'Fundido', entra: 'Aparece poco a poco', sale: 'Se desvanece' },
  pop: { n: 'Pop', entra: 'Crece con un pequeño rebote', sale: 'Coge impulso y se hace pequeño' },
  sube: { n: 'Sube', entra: 'Entra desde abajo', sale: 'Se va hacia arriba' },
  baja: { n: 'Baja', entra: 'Entra desde arriba', sale: 'Se va hacia abajo' },
  desliza: { n: 'Desliza', entra: 'Entra desde la izquierda', sale: 'Se va hacia la derecha' },
  encoge: { n: 'Encoge', entra: 'Llega grande y se encoge a su sitio', sale: 'Se hace pequeño hasta desaparecer' },
};
const TIPOS = TIPOS_ENTRADA as TipoEntrada[];

type Paso = { s: number; dx: number; dy: number; op: number; blur: number };
const VUELTA = 1.9;
/** Cómo está la muestra en el segundo `t` de su vuelta (la entrada, más despacio que en el vídeo para que se vea). */
function pasoMuestra(r: Receta, t: number): Paso {
  const q = { fuerza: 1, curva: 'subtitulos' };
  if ('especial' in r) {
    const atras = pasoAtras({ ...ATRAS_DEF, encoge: 0.3 }, (t - 0.55) * 2.6) as Paso;
    return r.especial === 'atras' || t > 0.55 ? atras : (pasoEntrada({ ...q, tipo: 'desenfocado' }, t / 0.45) as Paso);
  }
  if (r.lado === 'entra') return pasoEntrada({ ...q, tipo: r.tipo }, (t - 0.1) / 0.5) as Paso;
  return pasoEntrada({ ...q, tipo: r.tipo }, 1 - (t - 0.6) / 0.5, true) as Paso;
}

function Miniatura({ r, nombre, ayuda, activa, alPulsar }: { r: Receta; nombre: string; ayuda: string; activa?: boolean; alPulsar: (r: Receta) => void }) {
  const [encima, setEncima] = useState(false);
  // Quieta, en el fotograma en que mejor se reconoce.
  const quieto = 'especial' in r ? (r.especial === 'atras' ? 1.3 : 0.12) : r.lado === 'entra' ? 0.24 : 0.92;
  const t = useBucle(encima, quieto, VUELTA);
  const e = pasoMuestra(r, t);
  return (
    <button
      className={`miniatura-entrada${activa ? ' activa' : ''}`}
      title={`${ayuda}. Clic: al clip elegido. O arrástrala encima de un clip de la línea de tiempo.`}
      draggable
      onDragStart={(ev) => {
        ev.dataTransfer.setData('x-movimiento', JSON.stringify(r));
        ev.dataTransfer.effectAllowed = 'copy';
      }}
      onPointerEnter={() => setEncima(true)}
      onPointerLeave={() => setEncima(false)}
      onClick={() => alPulsar(r)}
    >
      <span className="miniatura-escena">
        <span
          className="miniatura-logo"
          style={{ opacity: e.op, transform: `translate(${(e.dx * 260).toFixed(1)}%, ${(e.dy * 420).toFixed(1)}%) scale(${e.s.toFixed(3)})`, filter: e.blur > 0.2 ? `blur(${(e.blur * 0.28).toFixed(2)}px)` : undefined }}
        >
          logo
        </span>
      </span>
      <b>{nombre}</b>
    </button>
  );
}

/** Clip de la línea de tiempo bajo el puntero. */
const clipBajo = (ev: DragEvent) => (document.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null)?.closest<HTMLElement>('.linea .clip[data-clip]') ?? null;

/** Soltar una miniatura encima de un clip de la línea de tiempo. */
function useSoltarEnClip(alAplicar: (n: number) => void) {
  const avisar = useRef(alAplicar);
  avisar.current = alAplicar;
  useEffect(() => {
    let marcado: HTMLElement | null = null;
    const marcar = (el: HTMLElement | null) => {
      if (el === marcado) return;
      marcado?.removeAttribute('data-soltar');
      el?.setAttribute('data-soltar', '');
      marcado = el;
    };
    const es = (ev: DragEvent) => !!ev.dataTransfer?.types.includes('x-movimiento');
    const sobre = (ev: DragEvent) => {
      if (!es(ev)) return;
      const el = clipBajo(ev);
      marcar(el);
      if (!el) return;
      ev.preventDefault();
      ev.stopPropagation();
      ev.dataTransfer!.dropEffect = 'copy';
    };
    const soltar = (ev: DragEvent) => {
      if (!es(ev)) return;
      const el = clipBajo(ev);
      marcar(null);
      if (!el) return;
      ev.preventDefault();
      ev.stopPropagation();
      avisar.current(aplicarReceta([el.dataset.clip!], JSON.parse(ev.dataTransfer!.getData('x-movimiento'))));
    };
    const fin = () => marcar(null);
    window.addEventListener('dragover', sobre, true);
    window.addEventListener('drop', soltar, true);
    window.addEventListener('dragend', fin, true);
    return () => {
      marcar(null);
      window.removeEventListener('dragover', sobre, true);
      window.removeEventListener('drop', soltar, true);
      window.removeEventListener('dragend', fin, true);
    };
  }, []);
}

/** Gráficos y efectos › Entrada y salida. */
export function EntradasPanel() {
  const proyecto = useEstado((e) => e.proyecto);
  const seleccion = useEstado((e) => e.seleccion);
  const [lado, setLado] = useState<Lado>('entra');
  const [aviso, setAviso] = useState('');
  const cs = proyecto.clips.filter((c) => seleccion.includes(c.id) && admiteMovimiento(proyecto, c));
  const dicho = (n: number) => setAviso(n ? '' : seleccion.length || !n ? 'Elige antes un clip que se vea (imagen, vídeo, texto o gráfico; una ventana flotante lleva su propia entrada).' : '');
  useSoltarEnClip(dicho);
  useEffect(() => setAviso(''), [seleccion]);
  const poner = (r: Receta) => dicho(aplicarReceta(seleccion, r));
  return (
    <>
      <h4>Entrada y salida</h4>
      <p className="ayuda">Para una imagen (un logo), un vídeo, un texto o un gráfico. Elige el clip y pulsa una, o arrástrala encima del clip. Se ajusta en el Inspector.</p>
      <div className="rejilla-entradas dos">
        <Miniatura r={{ especial: 'subtitulos' }} nombre="Como los subtítulos" ayuda="Entra desenfocado y luego se queda atrás con la escena" alPulsar={poner} />
        <Miniatura r={{ especial: 'atras' }} nombre="Se queda atrás y se desenfoca" ayuda="Encoge y se desenfoca poco a poco, siguiendo el zoom del vídeo de debajo" activa={cs.length > 0 && cs.every((c) => c.movimiento?.atras || c.profundidad)} alPulsar={poner} />
      </div>
      <div className="segmentado">
        {(['entra', 'sale'] as const).map((l) => (
          <button key={l} className={lado === l ? 'activo' : ''} onClick={() => setLado(l)}>
            {l === 'entra' ? 'Cómo entra' : 'Cómo sale'}
          </button>
        ))}
      </div>
      <div className="rejilla-entradas">
        {TIPOS.map((tipo) => (
          <Miniatura key={`${lado}-${tipo}`} r={{ lado, tipo }} nombre={NOMBRES[tipo].n} ayuda={NOMBRES[tipo][lado]} activa={cs.length > 0 && cs.every((c) => lleva(proyecto, c, lado, tipo))} alPulsar={poner} />
        ))}
      </div>
      {aviso && <p className="ayuda">{aviso}</p>}
    </>
  );
}

const CURVAS = [['subtitulos', 'Como los subtítulos'], ['suave', 'Suave'], ['frena', 'Frena al final'], ['lineal', 'Lineal']] as const;
const s2 = (x: number) => `${x.toFixed(2).replace('.', ',')} s`;

function Desl({ etq, valor, min, max, paso, ver, base, poner, ayuda }: { etq: string; valor: number; min: number; max: number; paso: number; ver: string; base: number; poner: (v: number) => void; ayuda?: string }) {
  return (
    <label className="campo" title={`${ayuda ? `${ayuda}. ` : ''}Doble clic: el de fábrica`}>
      <span>{etq}</span>
      <input type="range" min={min} max={max} step={paso} value={valor} onChange={(e) => poner(Number(e.target.value))} onDoubleClick={() => poner(base)} />
      <span className="valor">{ver}</span>
    </label>
  );
}

/** Inspector: entrada, salida, «se queda atrás» y «Seguir el zoom de la escena» de los clips elegidos. */
export function EditorMovimiento({ clip }: { clip: Clip }) {
  const p = useEstado((e) => e.proyecto);
  const seleccion = useEstado((e) => e.seleccion);
  const { t } = useReloj();
  if (!admiteMovimiento(p, clip) || (porPalabras(p, clip) && !clip.movimiento)) return null;
  const ids = new Set(p.clips.filter((c) => (c.id === clip.id || seleccion.includes(c.id)) && admiteMovimiento(p, c) && !porPalabras(p, c)).map((c) => c.id));
  const editar = (fn: (c: Clip) => Clip) => cambiar((q) => ({ ...q, clips: q.clips.map((c) => (ids.has(c.id) ? fn(c) : c)) }));
  const medio = p.medios[clip.medio];
  const largo = Math.max(1, Math.min(5, clip.dur));
  const { w, h } = FORMATOS[p.formato];
  const escena = medio ? (escenaDe(p, Math.min(Math.max(t, clip.start), clip.start + clip.dur - 1e-3), w, h, clip as never) as Clip | null) : null;
  const animada = !!escena && (!!escena.escenaFinal || (['escala', 'x', 'y'] as const).some((k) => escena.claves?.[k]?.length));

  const bloque = (lado: Lado) => {
    const e = cfgEntrada(clip, lado) as Required<PasoEntrada> | null;
    const poner = (cambios: Partial<PasoEntrada> | null) => editar((c) => ponerEntrada(c, lado, cambios) as Clip);
    return (
      <div key={lado}>
        <label className="campo campo-texto">
          <span>{lado === 'entra' ? 'Entra' : 'Sale'}</span>
          <select value={e?.tipo ?? ''} onChange={(ev) => poner(ev.target.value ? { tipo: ev.target.value as TipoEntrada } : null)}>
            <option value="">Sin animación</option>
            {TIPOS.map((x) => (
              <option key={x} value={x}>
                {NOMBRES[x].n}
              </option>
            ))}
          </select>
        </label>
        {e && (
          <>
            <Desl etq="Duración" valor={e.dur} min={DUR_MIN} max={Math.max(largo, e.dur)} paso={0.01} base={e.tipo === 'desenfocado' ? 0.16 : 0.35} ver={s2(e.dur)} poner={(v) => poner({ dur: v })} />
            {e.tipo !== 'fundido' && <Desl etq="Intensidad" valor={e.fuerza} min={0} max={FUERZA_MAX} paso={0.05} base={1} ver={`${Math.round(e.fuerza * 100)} %`} poner={(v) => poner({ fuerza: v })} />}
            {e.tipo !== 'pop' && (
              <label className="campo campo-texto">
                <span>Curva</span>
                <select value={e.curva} onChange={(ev) => poner({ curva: ev.target.value as PasoEntrada['curva'] })}>
                  {CURVAS.map(([k, n]) => (
                    <option key={k} value={k}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <button className="boton-sec mini" onClick={() => poner(null)}>
              Quitar la {lado === 'entra' ? 'entrada' : 'salida'}
            </button>
          </>
        )}
      </div>
    );
  };

  const atras = cfgAtras(clip) as { t: number; desenfoque: number; encoge: number } | null;
  const ponerA = (cambios: { t?: number; desenfoque?: number; encoge?: number } | null) => editar((c) => ponerAtras(c, cambios) as Clip);
  // El momento se guarda en segundos del bruto de cada clip (como los keyframes).
  const desde = (local: number) => editar((c) => ponerAtras(c, { t: c.congelado ? (c.in ?? 0) + local : fuenteEn(c, Math.min(c.dur, Math.max(0, local))) }) as Clip);
  const empieza = atras ? localAtras(clip, atras) : 0;
  const dentro = t >= clip.start && t < clip.start + clip.dur;
  return (
    <div className="editor-movimiento">
      <h4 className="seccion-editor">Entrada y salida{ids.size > 1 ? ` · ${ids.size} clips` : ''}</h4>
      {bloque('entra')}
      {bloque('sale')}
      <label className="casilla" title="Encoge y se desenfoca poco a poco, como las palabras que ya se han dicho en los subtítulos">
        <input type="checkbox" checked={!!atras} onChange={(e) => (e.target.checked ? aplicarReceta([...ids], { especial: 'atras' }) : ponerA(null))} /> Se queda atrás y se desenfoca
      </label>
      {atras && (
        <>
          <Desl etq="Empieza" valor={Math.max(0, Math.min(clip.dur, empieza))} min={0} max={clip.dur} paso={0.01} base={cfgEntrada(clip, 'entra')?.dur ?? 0} ver={s2(empieza)} poner={desde} ayuda="Segundo del clip en que empieza a quedarse atrás" />
          <button className="boton-sec mini" disabled={!dentro} title="Empieza a quedarse atrás donde está el cabezal" onClick={() => desde(t - clip.start)}>
            Empieza en el cabezal
          </button>
          <Desl etq="Desenfoque" valor={atras.desenfoque} min={0} max={30} paso={0.5} base={ATRAS_DEF.desenfoque} ver={atras.desenfoque.toFixed(1)} poner={(v) => ponerA({ desenfoque: v })} />
          <Desl etq="Encoge" valor={atras.encoge} min={0} max={0.6} paso={0.01} base={ATRAS_DEF.encoge} ver={`${Math.round(atras.encoge * 100)} %`} poner={(v) => ponerA({ encoge: v })} />
        </>
      )}
      {/* (los textos y los gráficos la tienen arriba, con sus casillas) */}
      {medio && puedeSeguirEscena(clip) && (
        <>
          <label className="casilla" title="Se acerca y se aleja a la vez que el vídeo de debajo (sus keyframes de zoom y posición). Donde lo pones es donde queda cuando acaba el zoom.">
            <input
              type="checkbox"
              checked={!!clip.seguirEscena}
              onChange={(e) => {
                const si = e.target.checked;
                editar((c) => {
                  const { seguirEscena: _s, ...resto } = c;
                  return si ? { ...resto, seguirEscena: true } : resto;
                });
              }}
            />{' '}
            Seguir el zoom de la escena
          </label>
          {clip.seguirEscena && !animada && <p className="ayuda">{escena ? 'El vídeo de debajo no tiene keyframes de zoom ni de posición aquí: de momento se queda quieto.' : 'No hay ningún vídeo en una pista por debajo.'}</p>}
        </>
      )}
    </div>
  );
}
