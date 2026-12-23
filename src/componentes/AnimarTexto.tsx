// Keyframes de textos y gráficos (escala, posición, rotación y opacidad) y «Seguir el zoom de la
// escena», para el inspector. Los keyframes son los mismos que los de vídeo (shared/modelo.mjs:
// ponerClave, valorEn) y la capa los pinta con shared/animar-texto.mjs, en el visor y al exportar.
import { ajustarCaja, encuadreTexto, escenaDe, PROPS_TEXTO, puedeSeguirEscena } from '../../shared/animar-texto.mjs';
import { claveEn, FORMATOS, fuenteEn, medioFotograma, ponerClave, ponerCurva, quitarClave, valorEn } from '../../shared/modelo.mjs';
import { cfgProfundidad, PROFUNDIDAD } from '../../shared/profundidad.mjs';
import { almacen, cambiar, reloj, useEstado } from '../estado';
import type { Clip, Proyecto, PropAnimable } from '../tipos';
import { conCaja, tipoTransformable } from './CajaTransformar';

const localCabezal = (c: Clip) => Math.min(c.dur, Math.max(0, reloj.get().t - c.start));
const fuenteCabezal = (c: Clip) => fuenteEn(c, localCabezal(c));
const tol = () => medioFotograma(almacen.get().proyecto.fps);
export const textoEnCabezal = (c: Clip) => encuadreTexto(c, localCabezal(c)) as Clip;

/** Textos y gráficos seleccionados que se pueden animar (en pistas sin candado). */
function elegidos(p: Proyecto) {
  const sel = new Set(almacen.get().seleccion);
  return p.clips.filter((c) => sel.has(c.id) && tipoTransformable(p, c) === 'texto' && !p.pistas.find((t) => t.id === c.pista)?.bloqueada);
}

/** El mismo cambio a todos los textos y gráficos elegidos (un paso de deshacer). */
function editar(fn: (c: Clip) => Clip) {
  cambiar((p) => {
    const ids = new Set(elegidos(p).map((c) => c.id));
    return {
      ...p,
      clips: p.clips.map((c) => {
        if (!ids.has(c.id)) return c;
        // Con su recuadro medido: gira y crece alrededor de su centro.
        const base = conCaja(c);
        const r = fn(base);
        return r === base ? c : (ajustarCaja(p, base, r) as Clip);
      }),
    };
  });
}

/** Con keyframes de esa propiedad, pone o mueve el del cabezal; si no, cambia el valor fijo. */
export function cambiarPropiedadTexto(prop: PropAnimable, v: number) {
  editar((c) => {
    if (c.claves?.[prop]?.length) return ponerClave(c, prop, fuenteCabezal(c), v, tol()) as Clip;
    // El giro fijo va sobre el recuadro del texto: si no se ve en el cabezal, no se puede medir.
    if (prop === 'giro' && !c.cajaTexto) return c;
    return { ...c, [prop]: v };
  });
}
export function alternarClaveTexto(prop: PropAnimable) {
  editar((c) => {
    const f = fuenteCabezal(c);
    const hay = claveEn(c, prop, f, tol());
    return (hay ? quitarClave(c, prop, f, tol()) : ponerClave(c, prop, f, valorEn(c, prop, f), tol())) as Clip;
  });
}
/** Curva con la que se llega a los keyframes del cabezal. */
export const curvaClaveTexto = (curva: 'suave' | 'lineal' | 'frena') => editar((c) => ponerCurva(c, PROPS_TEXTO, fuenteCabezal(c), curva, tol()) as Clip);
/** «◆ Keyframe»: escala, posición, rotación y opacidad a la vez, en el cabezal. */
export function claveTexto() {
  editar((c) => {
    const f = fuenteCabezal(c);
    return (PROPS_TEXTO as PropAnimable[]).reduce((x, k) => ponerClave(x, k, f, valorEn(c, k, f), tol()) as Clip, c);
  });
}
/** Quita todos los keyframes y deja el texto como se ve en el cabezal. */
export function quitarClavesTexto() {
  editar((c) => {
    if (!c.claves) return c;
    const v = textoEnCabezal(c);
    const claves = { ...c.claves };
    const fijos: Partial<Clip> = {};
    for (const k of PROPS_TEXTO as Exclude<PropAnimable, 'volumen'>[]) {
      if (!claves[k]) continue;
      fijos[k] = v[k];
      delete claves[k];
    }
    return { ...c, ...fijos, claves: Object.keys(claves).length ? claves : undefined };
  });
}

/** «Seguir el zoom de la escena», para todos los textos y gráficos seleccionados. */
export function CasillaEscena() {
  const p = useEstado((e) => e.proyecto);
  useEstado((e) => e.seleccion);
  const cs = elegidos(p).filter(puedeSeguirEscena);
  if (!cs.length) return null;
  const v = cs.every((c) => c.seguirEscena);
  const { w, h } = FORMATOS[p.formato];
  const animada = (c: Clip) => {
    const x = escenaDe(p, c.start, w, h) as Clip | null;
    return !!x && (!!x.escenaFinal || (['escala', 'x', 'y'] as const).some((k) => x.claves?.[k]?.length));
  };
  return (
    <>
      <label className="casilla" title="El texto se acerca y se aleja a la vez que el vídeo de debajo (sus keyframes de zoom y posición). Donde lo pongas es donde queda cuando acaba el zoom.">
        <input
          type="checkbox"
          checked={v}
          onChange={(e) => {
            const si = e.target.checked;
            const ids = new Set(cs.map((c) => c.id));
            cambiar((q) => ({
              ...q,
              clips: q.clips.map((c) => {
                if (!ids.has(c.id)) return c;
                const { seguirEscena: _s, ...resto } = c;
                return si ? { ...resto, seguirEscena: true } : resto;
              }),
            }));
          }}
        />{' '}
        Seguir el zoom de la escena{cs.length > 1 ? ' (todos los seleccionados)' : ''}
      </label>
      {v && !cs.some(animada) && <p className="ayuda">El vídeo de debajo no tiene keyframes de zoom ni de posición: de momento el texto se queda quieto.</p>}
    </>
  );
}

/** «Se queda atrás al alejarse»: solo en los subtítulos en bloque, que entran palabra a palabra. */
export function CasillaProfundidad() {
  const p = useEstado((e) => e.proyecto);
  useEstado((e) => e.seleccion);
  const cs = elegidos(p).filter((c) => c.diseno && !c.grafico);
  if (!cs.length) return null;
  const ids = new Set(cs.map((c) => c.id));
  const poner = (fn: (c: Clip) => Clip) => cambiar((q) => ({ ...q, clips: q.clips.map((c) => (ids.has(c.id) ? fn(c) : c)) }));
  const cfg = cs.every((c) => c.profundidad) ? cfgProfundidad(cs[0]) : null;
  const ajuste = (k: 'desenfoque' | 'encoge', nombre: string, max: number, paso: number, ver: string) => (
    <label className="deslizador">
      <span>{nombre}</span>
      <input
        type="range"
        min={0}
        max={max}
        step={paso}
        value={cfg![k]}
        onChange={(e) => poner((c) => ({ ...c, profundidad: { ...c.profundidad, [k]: Number(e.target.value) } }))}
        onDoubleClick={() => poner((c) => ({ ...c, profundidad: { ...c.profundidad, [k]: PROFUNDIDAD[k] } }))}
      />
      <em>{ver}</em>
    </label>
  );
  return (
    <>
      <label className="casilla" title="Las palabras ya dichas se quedan atrás en la escena: encogen y se desenfocan mientras la cámara se aleja. La última que se dice está siempre nítida.">
        <input
          type="checkbox"
          checked={!!cfg}
          onChange={(e) => {
            const si = e.target.checked;
            poner((c) => {
              const { profundidad: _p, ...resto } = c;
              return si ? { ...resto, profundidad: { ...PROFUNDIDAD } } : resto;
            });
          }}
        />{' '}
        Las palabras se quedan atrás y se desenfocan{cs.length > 1 ? ' (todos los seleccionados)' : ''}
      </label>
      {cfg && (
        <>
          {ajuste('desenfoque', 'Desenfoque', 30, 0.5, cfg.desenfoque.toFixed(1))}
          {ajuste('encoge', 'Encoge', 0.6, 0.01, `${Math.round(cfg.encoge * 100)} %`)}
        </>
      )}
    </>
  );
}
