// El autoguardado, por partes (electron/autoguardado.mjs): la secuencia abierta va entera cada vez y las demás
// solo cuando son otras. Como no se tocan mientras están cerradas, su texto se hace una vez por objeto.
import { huellaTexto } from '../shared/compuestos.mjs';
import type { Estado } from './estado';

const textos = new WeakMap<object, { h: string; texto: string }>();
const mandadas = new Set<string>();

function textoDe(s: object) {
  let x = textos.get(s);
  if (!x) {
    const texto = JSON.stringify(s);
    textos.set(s, (x = { texto, h: huellaTexto(texto) }));
  }
  return x;
}

/** Lo que se manda, y nada más: `ya` son las huellas que el otro lado tiene. */
export function partesDe(e: Pick<Estado, 'proyecto' | 'ruta' | 'guardado'>, ya: Set<string> = mandadas) {
  const { secuencias, ...abierta } = e.proyecto;
  const xs = secuencias?.map(textoDe) ?? null;
  return { proyecto: JSON.stringify(abierta), ruta: e.ruta, guardado: e.guardado, secuencias: xs?.map((x) => x.h) ?? null, nuevas: Object.fromEntries((xs ?? []).filter((x) => !ya.has(x.h)).map((x) => [x.h, x.texto])) };
}

export async function autoguardar(e: Pick<Estado, 'proyecto' | 'ruta' | 'guardado'>) {
  const d = partesDe(e);
  const r = await window.film.autoguardar(d);
  // Solo se quedan las del último: las demás las olvida el proceso principal.
  mandadas.clear();
  if (r === true) return d.secuencias?.forEach((h) => mandadas.add(h));
  await window.film.autoguardar(partesDe(e, new Set()));
}
