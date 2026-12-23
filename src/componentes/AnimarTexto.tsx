// Keyframes de textos y gráficos (escala, posición, rotación y opacidad) y «Seguir el zoom de la
// escena», para el inspector. Los keyframes son los mismos que los de vídeo (shared/modelo.mjs:
// ponerClave, valorEn) y la capa los pinta con shared/animar-texto.mjs, en el visor y al exportar.
import { ajustarCaja, encuadreTexto, escenaDe, PROPS_TEXTO, puedeSeguirEscena } from '../../shared/animar-texto.mjs';
import { FORMATOS, fuenteEn, ponerClave, quitarClave, valorEn } from '../../shared/modelo.mjs';
import { almacen, cambiar, reloj, useEstado } from '../estado';
import type { Clip, Proyecto, PropAnimable } from '../tipos';
import { conCaja, tipoTransformable } from './CajaTransformar';

const localCabezal = (c: Clip) => Math.min(c.dur, Math.max(0, reloj.get().t - c.start));
const fuenteCabezal = (c: Clip) => fuenteEn(c, localCabezal(c));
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
    if (c.claves?.[prop]?.length) return ponerClave(c, prop, fuenteCabezal(c), v) as Clip;
    // El giro fijo va sobre el recuadro del texto: si no se ve en el cabezal, no se puede medir.
    if (prop === 'giro' && !c.cajaTexto) return c;
    return { ...c, [prop]: v };
  });
}
export function alternarClaveTexto(prop: PropAnimable) {
  editar((c) => {
    const f = fuenteCabezal(c);
    const hay = c.claves?.[prop]?.some((k) => Math.abs(k.t - f) <= 1 / 120);
    return (hay ? quitarClave(c, prop, f) : ponerClave(c, prop, f, valorEn(c, prop, f))) as Clip;
  });
}
/** «◆ Keyframe»: escala, posición, rotación y opacidad a la vez, en el cabezal. */
export function claveTexto() {
  editar((c) => {
    const f = fuenteCabezal(c);
    return (PROPS_TEXTO as PropAnimable[]).reduce((x, k) => ponerClave(x, k, f, valorEn(c, k, f)) as Clip, c);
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
