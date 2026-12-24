// Medios incluidos (shared/incluidos.mjs) y fondo del clip (shared/fondo.mjs) desde la interfaz:
// ponerlos en la línea de tiempo, cambiar sus ajustes y tener siempre al día el dibujo de cada uno.
import { escalaEntero, FONDO_DEFECTO } from '../shared/fondo.mjs';
import { editarIncluidos, medioIncluido, sinIncluidosSueltos } from '../shared/incluidos.mjs';
import { fin, FORMATOS, nuevoId, nuevaPista } from '../shared/modelo.mjs';
import { conMedio } from './acciones';
import { almacen, cambiar, cambiarEnGesto, reloj } from './estado';
import { reemplazarConNuevo } from './reemplazo';
import type { Clip, FondoClip, Incluido, Medio, Proyecto } from './tipos';

/** Lo que se arrastra desde Medios › Incluidos. */
export type DeGaleria = { nombre: string; d: Incluido };

/** Pone un incluido en la pista (o en una nueva encima, si `pistaId` es null) desde `t`, y lo deja elegido. */
export function colocarIncluido({ nombre, d }: DeGaleria, pistaId: string | null, t: number) {
  const id = nuevoId('m');
  const antes = new Set(almacen.get().proyecto.clips.map((c) => c.id));
  const hecho = (p: Proyecto) => {
    let q = { ...p, medios: { ...p.medios, [id]: medioIncluido(d, p.formato, nombre) as Medio } };
    if (!pistaId) {
      const n = nuevaPista(q, 'video');
      q = n.p;
      pistaId = n.id;
    }
    return sinIncluidosSueltos(conMedio(q, id, pistaId, t, 0, undefined, true)) as Proyecto;
  };
  const q = hecho(almacen.get().proyecto);
  const nuevo = q.clips.find((c) => !antes.has(c.id));
  if (nuevo) cambiar(() => q, { seleccion: [nuevo.id] });
}
/** Con ⌥ encima de un clip: lo cambia por el incluido. */
export const reemplazarPorIncluido = ({ nombre, d }: DeGaleria, clipId: string) => reemplazarConNuevo(medioIncluido(d, almacen.get().proyecto.formato, nombre) as Medio, [clipId]);

/** Doble clic: en el cabezal, en la pista de vídeo de más arriba (o en una nueva encima, si ahí ya hay algo). */
export function incluidoEnCabezal(x: DeGaleria) {
  const p = almacen.get().proyecto;
  const { t } = reloj.get();
  const arriba = p.pistas.find((k) => k.tipo === 'video' && !k.bloqueada);
  const ocupada = !arriba || p.clips.some((c) => c.pista === arriba.id && c.start < t + 5 && t < fin(c));
  colocarIncluido(x, ocupada ? null : arriba.id, t);
}

/** Clips de vídeo elegidos que se pueden tocar (`clip`, siempre). */
function elegidos(p: Proyecto, clip: Clip) {
  const sel = new Set([...almacen.get().seleccion, clip.id]);
  return p.clips.filter((c) => sel.has(c.id) && p.pistas.some((t) => t.id === c.pista && t.tipo === 'video' && !t.bloqueada));
}

/** Cambia ajustes de un incluido: en su clip y en los demás elegidos de su mismo tipo. */
export function editarIncluido(clip: Clip, cambios: Partial<Incluido>) {
  cambiarEnGesto(`incluido|${clip.id}|${Object.keys(cambios)}`, (p) => {
    const tipo = p.medios[clip.medio]?.incluido?.tipo;
    const actual = p.clips.find((c) => c.id === clip.id);
    if (!tipo && !actual) return p;
    const ids = elegidos(p, clip).filter((c) => p.medios[c.medio]?.incluido?.tipo === p.medios[actual!.medio]?.incluido?.tipo).map((c) => c.id);
    return editarIncluidos(p, ids, cambios, nuevoId) as Proyecto;
  });
}

/** Pone, cambia o quita (null) el fondo del clip y de los demás vídeos elegidos. */
export function ponerFondo(clip: Clip, cambios: Partial<FondoClip> | null) {
  cambiarEnGesto(`fondo|${clip.id}|${cambios ? Object.keys(cambios) : ''}`, (p) => {
    const ids = new Set(elegidos(p, clip).map((c) => c.id));
    return { ...p, clips: p.clips.map((c) => (!ids.has(c.id) ? c : cambios ? { ...c, fondo: { ...(c.fondo ?? { tipo: FONDO_DEFECTO.tipo as FondoClip['tipo'] }), ...cambios } } : (({ fondo: _f, ...r }) => r)(c))) };
  });
}

/** Encoge los vídeos elegidos hasta que se ven enteros, centrados (los que tienen zoom o posición animados, no). */
export function verEntero(clip: Clip) {
  cambiar((p) => {
    const { w, h } = FORMATOS[p.formato];
    const ids = new Set(elegidos(p, clip).filter((c) => !c.claves?.escala?.length && !c.claves?.x?.length && !c.claves?.y?.length && p.medios[c.medio]?.ancho).map((c) => c.id));
    if (!ids.size) return p;
    return { ...p, clips: p.clips.map((c) => (ids.has(c.id) ? { ...c, escala: Math.round(escalaEntero(p.medios[c.medio], c, w, h) * 1e4) / 1e4, x: 0, y: 0 } : c)) };
  });
}

// ── El dibujo de cada uno ─────────────────────────────────────────────
// Lo pinta el proceso principal (electron/incluidos.mjs) y llega como el archivo de cualquier foto. Se
// pide al abrir, al poner uno, al cambiar sus ajustes y también al deshacer: siempre que cambia su clave.
const pedidos = new Map<string, string>(); // medio → última clave pedida
let pidiendo = false;
async function alDia() {
  if (pidiendo) return;
  pidiendo = true;
  try {
    for (;;) {
      const { medios } = almacen.get().proyecto;
      const id = Object.keys(medios).find((k) => medios[k].incluido && pedidos.get(k) !== medios[k].clave);
      if (!id) return;
      pedidos.set(id, medios[id].clave);
      // De uno en uno y siempre el último: arrastrando un ajuste no se hace cola.
      await window.film.preparar(id, medios[id]);
    }
  } finally {
    pidiendo = false;
  }
}
let medios: Proyecto['medios'] | null = null;
almacen.suscribir(() => {
  const m = almacen.get().proyecto.medios;
  if (m === medios) return;
  medios = m;
  alDia();
});
