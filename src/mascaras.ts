// Máscaras desde la interfaz: cuál se está editando o dibujando en el visor y los cambios de cada una. Las
// cuentas, en shared/mascaras.mjs; la caja del visor, en src/componentes/CajaMascara.tsx.
import { alternarPunto, anadirMascara, cambiarMascara, duplicarMascara, insertarPunto, matrizContenido, propMascara, quitarMascara, quitarPunto, reposoDe, valoresMascara } from '../shared/mascaras.mjs';
import { capaTexto } from '../shared/animar-texto.mjs';
import { FORMATOS } from '../shared/modelo.mjs';
import { esRotuloDocumental } from './componentes/Documental';
import { pivoteTexto } from './componentes/Graficos';
import { almacen, cambiar, cambiarSinPaso, crearAlmacen } from './estado';
import { conCambio, enUno } from './pila';
import type { Clip, Mascara, PropClave, Proyecto, PuntoPluma } from './tipos';

export type TipoMascara = Mascara['tipo'];
/**
 * Lo que se edita en el visor: la máscara `id` del clip o, sin ella, la que se va a dibujar (`dibujar`; en la
 * pluma, `puntos` = los que lleva, en px del contenido en reposo). `punto` = el elegido de la pluma.
 */
export interface EdicionMascara {
  clip: string;
  id?: string;
  dibujar?: TipoMascara;
  efecto?: string;
  puntos?: PuntoPluma[];
  punto?: number;
}
export const edicion = crearAlmacen<EdicionMascara | null>(null);
export const salirMascara = () => void (edicion.get() && edicion.set(null));
export const editarMascara = (clip: Clip, id: string) => {
  const e = edicion.get();
  edicion.set(e?.clip === clip.id && e.id === id ? null : { clip: clip.id, id });
};
export const dibujarMascara = (clip: Clip, dibujar: TipoMascara, efecto?: string) => {
  const e = edicion.get();
  edicion.set(e?.dibujar === dibujar && e.clip === clip.id && e.efecto === efecto ? null : { clip: clip.id, dibujar, efecto, puntos: [] });
};

/** Pone una máscara nueva (un paso de deshacer) y la deja editándose. */
export function ponerMascara(clip: string, tipo: TipoMascara, v: Record<string, any>, efecto?: string) {
  let id = '';
  cambiar(
    enUno(clip, (c) => {
      const r = anadirMascara(c, tipo, v, efecto);
      id = r.id;
      return r.clip as Clip;
    }),
  );
  if (id) edicion.set({ clip, id });
  return id;
}
export function fueraMascara(clip: Clip, id: string) {
  if (edicion.get()?.id === id) salirMascara();
  cambiar(enUno(clip.id, (c) => quitarMascara(c, id) as Clip));
}
export const otraMascara = (clip: Clip, id: string) =>
  cambiar(
    enUno(clip.id, (c) => {
      const r = duplicarMascara(c, id);
      setTimeout(() => edicion.set({ clip: clip.id, id: r.id }));
      return r.clip as Clip;
    }),
  );
export const ajustesMascara = (clip: Clip, id: string, x: Partial<Pick<Mascara, 'modo' | 'invertir' | 'apagada'>>) => cambiar(enUno(clip.id, (c) => cambiarMascara(c, id, x) as Clip));

/** Varios ajustes a la vez: con keyframes, ponen o mueven el del cabezal. `paso` = deja un paso de deshacer. */
export function ponerValores(clip: string, id: string, v: Record<string, unknown>, paso = false) {
  (paso ? cambiar : cambiarSinPaso)(enUno(clip, (c) => Object.entries(v).reduce((x, [k, y]) => conCambio(x, propMascara({ id }, k) as PropClave, y as number), c)));
}
export const nuevoPunto = (clip: string, id: string, i: number, u: number) => cambiar(enUno(clip, (c) => insertarPunto(c, id, i, u) as Clip));
export const sinPunto = (clip: string, id: string, i: number) => cambiar(enUno(clip, (c) => quitarPunto(c, id, i) as Clip));
export const curvaPunto = (clip: string, id: string, i: number, local: number) =>
  cambiar((p) => {
    const { w, h } = FORMATOS[p.formato];
    return enUno(clip, (c) => alternarPunto(c, id, i, valoresMascara(c, c.mascaras!.find((m) => m.id === id)!, local) as { ancho: number; alto: number }, reposoDe(p, c, w, h)) as Clip)(p);
  });

/** Matriz de la capa de un texto o un gráfico en `t` (px del lienzo), o null si es un vídeo, una foto o un ajuste. */
export function matrizTexto(p: Proyecto, c: Clip, t: number): number[] | null {
  if (!c.texto && !c.grafico) return null;
  const { w: W, h: H } = FORMATOS[p.formato];
  return capaTexto(p, c, t, { W, H, k: 1, pivote: pivoteTexto(p, c), porSuCuenta: esRotuloDocumental(c.grafico) }).M;
}
/** Dónde está el contenido del clip en `t`: { A: px del contenido en reposo → px del lienzo, base: lo que mide en reposo }. */
export function sitioDe(p: Proyecto, c: Clip, t: number) {
  const { w: W, h: H } = FORMATOS[p.formato];
  return { A: matrizContenido(p, c, Math.max(0, t - c.start), W, H, matrizTexto(p, c, t)) as number[], base: reposoDe(p, c, W, H) as { bw: number; bh: number } };
}
/** El clip que se edita, si sigue elegido y está en `t`. */
export function clipEditado(t: number) {
  const e = edicion.get();
  const { proyecto, seleccion } = almacen.get();
  const c = e && seleccion.includes(e.clip) ? proyecto.clips.find((x) => x.id === e.clip) : undefined;
  return c && t >= c.start - 1e-4 && t < c.start + c.dur - 1e-4 ? c : undefined;
}
