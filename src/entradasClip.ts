// Poner entradas, salidas, «se queda atrás» y «Seguir el zoom de la escena» en los clips elegidos (o en
// el clip de la línea de tiempo sobre el que se suelta la miniatura). Un paso de deshacer.
//
// Los subtítulos en bloque ya entran palabra a palabra: ahí la miniatura cambia esa entrada
// (`clip.anim`) y su «se queda atrás» (`clip.profundidad`). La tarjeta flotante tiene su entrada
// propia: «Desenfocado» y «Fundido» cambian la suya. Todo lo demás va en `clip.movimiento`.
import { esTitulo } from '../shared/pistas.mjs';
import { puedeSeguirEscena } from '../shared/animar-texto.mjs';
import { cfgEntrada, ponerAtras, ponerEntrada } from '../shared/entradas.mjs';
import { cfgProfundidad, PROFUNDIDAD } from '../shared/profundidad.mjs';
import { tipoTransformable } from './componentes/CajaTransformar';
import { almacen, cambiar } from './estado';
import type { Clip, Entrada, Proyecto, Salida, TipoEntrada } from './tipos';

export type Lado = 'entra' | 'sale';
/** Lo que pone una miniatura: una entrada, una salida, «se queda atrás» o todo como los subtítulos. */
export type Receta = { lado: Lado; tipo: TipoEntrada } | { especial: 'atras' | 'subtitulos' };

const ANIM: Record<TipoEntrada, { entra: Entrada; sale: Salida }> = {
  desenfocado: { entra: 'zoom', sale: 'zoom' },
  fundido: { entra: 'fundido', sale: 'fundido' },
  pop: { entra: 'pop', sale: 'encoge' },
  sube: { entra: 'sube', sale: 'sube' },
  baja: { entra: 'baja', sale: 'baja' },
  desliza: { entra: 'desliza', sale: 'lados' },
  encoge: { entra: 'encoge', sale: 'encoge' },
};

/** Subtítulo que entra palabra a palabra (en bloque o suelto, con el estilo de bloques). */
export function porPalabras(p: Proyecto, c: Clip) {
  const pista = p.pistas.find((t) => t.id === c.pista);
  return pista?.tipo === 'texto' && !esTitulo(p, c) && !c.grafico && !!(c.estilo ?? p.estilos.subtitulo).bloques;
}
const esTarjeta = (c: Clip) => c.grafico?.tipo === 'tarjetaflotante';
const esMedio = (p: Proyecto, c: Clip) => tipoTransformable(p, c) === 'medio';

/** ¿Admite entrada y salida? (se ve, no tiene candado y no es una ventana flotante, que lleva las suyas). */
export const admiteMovimiento = (p: Proyecto, c: Clip) => !!tipoTransformable(p, c) && !c.ventana && !p.pistas.find((t) => t.id === c.pista)?.bloqueada;

/** ¿Hay algún vídeo en una pista por debajo, a la vez que él? */
const hayDebajo = (p: Proyecto, c: Clip) => {
  const i = p.pistas.findIndex((t) => t.id === c.pista);
  const abajo = new Set(p.pistas.filter((t, j) => j > i && t.tipo === 'video' && !t.oculta).map((t) => t.id));
  return p.clips.some((x) => abajo.has(x.pista) && x.start < c.start + c.dur - 1e-3 && x.start + x.dur > c.start + 1e-3);
};

/** Segundo del bruto en que acaba la entrada: por defecto, ahí empieza a quedarse atrás. */
const trasEntrar = (c: Clip) => (c.in ?? 0) + Math.min(c.dur, (cfgEntrada(c, 'entra') as { dur: number } | null)?.dur ?? 0);

/** El subtítulo en bloque que se queda atrás y suena a la vez: una imagen «como los subtítulos» lleva sus mismos ajustes. */
const subtituloVecino = (p: Proyecto, c: Clip) => p.clips.find((x) => x.id !== c.id && x.diseno && x.profundidad && x.start < c.start + c.dur - 1e-3 && x.start + x.dur > c.start + 1e-3 && !p.pistas.find((t) => t.id === x.pista)?.oculta);

function aplicarA(p: Proyecto, c: Clip, r: Receta): Clip {
  if ('especial' in r) {
    const sub = porPalabras(p, c) ? undefined : subtituloVecino(p, c);
    if (r.especial === 'subtitulos') {
      let x = aplicarA(p, c, { lado: 'entra', tipo: 'desenfocado' });
      if (x.movimiento?.entra && sub?.anim?.entra === 'zoom' && sub.anim.tEntra) x = ponerEntrada(x, 'entra', { dur: sub.anim.tEntra }) as Clip;
      return aplicarA(p, x, { especial: 'atras' });
    }
    let x: Clip = porPalabras(p, c) && c.diseno ? { ...c, profundidad: { ...PROFUNDIDAD, ...c.profundidad } } : (ponerAtras(c, { ...(sub && !c.movimiento?.atras ? (cfgProfundidad(sub) as { desenfoque: number; encoge: number }) : {}), t: c.movimiento?.atras?.t ?? trasEntrar(c) }) as Clip);
    // Y con la escena: encima de otro vídeo se acerca y se aleja con él.
    if (puedeSeguirEscena(x) && (!esMedio(p, x) || hayDebajo(p, x))) x = { ...x, seguirEscena: true };
    return x;
  }
  if (porPalabras(p, c)) return { ...c, anim: { ...c.anim, [r.lado]: ANIM[r.tipo][r.lado] } };
  if (esTarjeta(c) && (r.tipo === 'desenfocado' || r.tipo === 'fundido')) {
    const x = ponerEntrada(c, r.lado, null) as Clip;
    return { ...x, grafico: { ...x.grafico!, datos: { ...x.grafico!.datos, [r.lado]: r.tipo } } };
  }
  return ponerEntrada(c, r.lado, { tipo: r.tipo }) as Clip;
}

/** Aplica la receta a esos clips. Devuelve a cuántos (0: no hay ninguno que la admita). */
export function aplicarReceta(ids: string[], r: Receta) {
  const p = almacen.get().proyecto;
  const cuales = new Set(p.clips.filter((c) => ids.includes(c.id) && admiteMovimiento(p, c)).map((c) => c.id));
  if (cuales.size) cambiar((q) => ({ ...q, clips: q.clips.map((c) => (cuales.has(c.id) ? aplicarA(q, c, r) : c)) }));
  return cuales.size;
}

/** ¿Lleva ya puesta esta entrada o salida el clip? (para marcar su miniatura). */
export function lleva(p: Proyecto, c: Clip, lado: Lado, tipo: TipoEntrada) {
  if (porPalabras(p, c)) return c.anim?.[lado] === ANIM[tipo][lado] && !(lado === 'sale' && tipo === 'pop');
  if (c.movimiento?.[lado]) return c.movimiento[lado]!.tipo === tipo;
  return esTarjeta(c) && c.grafico!.datos[lado] === tipo;
}
