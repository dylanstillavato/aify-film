// «Edita con IA» en la interfaz: analizar los brutos, tomas repetidas, pedir versiones a tu Claude,
// cambiar de versión y apuntar lo que eliges para que la próxima vez acierte más.
import { useSyncExternalStore } from 'react';
import { agruparTomas, anadirVersion, anotarEleccion, cambiarToma, cambiarVersion, duracionDeNota, frases, mejoresMomentos, montarVersion, notas, notaTramo, ordenarTomas, PESOS_POR_DEFECTO, referencia, resumenPreferencias, validarVersion } from '../shared/brutos.mjs';
import { almacen, anclarSecuencia, cambiar, crearAlmacen, textos } from './estado';
import type { Medio, Palabra, Proyecto } from './tipos';
import type { AnalisisBruto, Pesos, Preferencias } from './tipos-edita';

export type Toma = { id: string; medio: string; desde: number; hasta: number; texto: string; nota: number };

export const edita = crearAlmacen<{
  analisis: Record<string, AnalisisBruto | { error: string } | null>;
  progreso: { hecho: number; total: number; fase: string } | null;
  pensando: boolean;
  error: string | null;
  aviso: string | null;
  pesos: Pesos;
}>({ analisis: {}, progreso: null, pensando: false, error: null, aviso: null, pesos: { ...PESOS_POR_DEFECTO } });
export const useEdita = () => useSyncExternalStore(edita.suscribir, edita.get);

const proy = () => almacen.get().proyecto;
const poner = (x: Partial<ReturnType<typeof edita.get>>) => edita.set((e) => ({ ...e, ...x }));
const bueno = (a: unknown): a is AnalisisBruto => !!a && !(a as any).error && Array.isArray((a as any).ventanas);

/** Brutos que cuentan: vídeos y fotos del proyecto. */
export function brutosDe(p: Proyecto): [string, Medio][] {
  return Object.entries(p.medios).filter(([, m]) => (m.tipo === 'video' || m.tipo === 'imagen') && !m.incluido && !m.secuencia);
}

/** Transcribe (si hace falta) y analiza todos los brutos. */
export async function analizarBrutos() {
  const p = proy();
  const lista = brutosDe(p);
  poner({ error: null, aviso: null });
  try {
    // 1. Lo que se dice (whisper, una vez por bruto; si ya está en caché, al momento).
    const conVoz = lista.filter(([, m]) => m.tipo === 'video' && m.audio);
    const hayWhisper = await window.film2.textoDisponible();
    for (let i = 0; i < conVoz.length; i++) {
      const [, m] = conVoz[i];
      poner({ progreso: { hecho: i, total: conVoz.length, fase: 'Escuchando lo que se dice' } });
      if (textos.get()[m.clave]) continue;
      let ws = await window.film2.textoCache(m);
      if (!ws && hayWhisper) ws = await window.film2.transcribir(m).catch(() => null);
      if (ws) textos.set((t) => ({ ...t, [m.clave]: ws! }));
    }
    // 2. Nitidez, estabilidad, exposición y movimiento (ffmpeg, en local).
    const videos = lista.filter(([, m]) => m.tipo === 'video').map(([id, medio]) => ({ id, medio }));
    poner({ progreso: { hecho: 0, total: videos.length, fase: 'Mirando cada bruto' } });
    const quitar = window.filmEdita.alProgreso((d) => poner({ progreso: { hecho: d.hecho, total: d.total, fase: 'Mirando cada bruto' } }));
    try {
      const r = await window.filmEdita.analizar(videos);
      poner({ analisis: { ...edita.get().analisis, ...r } });
    } finally {
      quitar();
    }
    if (!hayWhisper) poner({ aviso: 'No está whisper en este Mac: tu Claude solo verá los fotogramas, no lo que se dice.' });
  } catch (e: any) {
    poner({ error: e?.message || String(e) });
  } finally {
    poner({ progreso: null });
  }
}

export function cancelarAnalisis() {
  window.filmEdita.cancelar();
}

/** Referencia de nitidez de todos los brutos analizados. */
function ref() {
  return referencia(Object.values(edita.get().analisis).filter(bueno));
}

/** Notas 0-1 de un bruto entero (media de sus ventanas), o null si no se ha analizado. */
export function notasBruto(id: string) {
  const a = edita.get().analisis[id];
  if (!bueno(a) || !a.ventanas.length) return null;
  const r = ref();
  const suma = { nitidez: 0, estabilidad: 0, exposicion: 0, movimiento: 0 };
  for (const v of a.ventanas) {
    const k = notas(v, r);
    for (const c of Object.keys(suma) as (keyof typeof suma)[]) suma[c] += k[c] / a.ventanas.length;
  }
  return suma;
}

export function momentosBruto(id: string, pesos = edita.get().pesos) {
  const a = edita.get().analisis[id];
  return bueno(a) ? mejoresMomentos(a, pesos, ref(), { n: 3 }) : [];
}

/** Frases de cada bruto (con su id). */
function frasesDe(p: Proyecto) {
  const out: { medio: string; desde: number; hasta: number; texto: string }[] = [];
  for (const [id, m] of brutosDe(p)) out.push(...frases(id, (textos.get()[m.clave] || []) as Palabra[]));
  return out;
}

/** Grupos de tomas repetidas, cada uno de mejor a peor con los pesos de ahora. */
export function tomasRepetidas(pesos = edita.get().pesos): Toma[][] {
  const p = proy();
  const r = ref();
  const nota = (t: { medio: string; desde: number; hasta: number }) => {
    const a = edita.get().analisis[t.medio];
    return bueno(a) ? notaTramo(a, t.desde, t.hasta, pesos, r) : null;
  };
  return agruparTomas(frasesDe(p)).map((g: any[]) => ordenarTomas(g, nota));
}

/** Clip de V1 que ahora usa alguna toma del grupo (para poder cambiarla). */
export function clipDeGrupo(grupo: Toma[]) {
  const p = proy();
  const v1 = p.pistas.find((t) => t.id === 'v1');
  return p.clips.find((c) => c.pista === v1?.id && grupo.some((t) => t.medio === c.medio && c.in < t.hasta && c.in + c.dur > t.desde));
}

let prefs: Preferencias | null = null;
async function preferencias() {
  if (!prefs) prefs = await window.filmEdita.preferencias().catch(() => ({ eventos: [] }));
  return prefs!;
}
async function apuntar(evento: Parameters<typeof anotarEleccion>[1]) {
  prefs = anotarEleccion(await preferencias(), evento) as Preferencias;
  window.filmEdita.guardarPreferencias(prefs).catch(() => {});
}

export function duracionPedida(p = proy()) {
  return p.duracionObjetivo || duracionDeNota(p.nota || '') || null;
}

const f1 = (x: number) => x.toFixed(1);

/** Pide una versión a tu Claude y la monta (un paso de deshacer). `otra` = distinta de las que hay. */
export async function hacerVersion(otra = false) {
  const volver = anclarSecuencia(); // si mientras se abre otra secuencia, la versión es de esta
  const p = proy();
  const pesos = edita.get().pesos;
  poner({ pensando: true, error: null, aviso: null });
  try {
    const grupos = tomasRepetidas(pesos);
    const brutos = brutosDe(p).map(([id, medio]) => {
      const ws = (textos.get()[medio.clave] || []) as Palabra[];
      const fr = frases(id, ws).map((f: any) => `[${f1(f.desde)}-${f1(f.hasta)}] ${f.texto}`).join('\n');
      const n = notasBruto(id);
      const mom = momentosBruto(id, pesos).map((x: any) => `${f1(x.desde)}-${f1(x.hasta)} s (${x.nota})`).join(', ');
      return { id, medio, rot: 0, frases: fr, notas: n ? Object.entries(n).map(([k, v]) => `${k} ${(v as number).toFixed(2)}`).join(', ') : '', momentos: mom };
    });
    const tomas = grupos
      .slice(0, 40)
      .map((g, i) => `Grupo ${i + 1}: ${g.map((t) => `${t.medio} ${f1(t.desde)}-${f1(t.hasta)} (${t.nota.toFixed(2)}) «${t.texto.slice(0, 70)}»`).join(' | ')}`)
      .join('\n');
    const otras = otra ? (p.versiones || []).filter((v) => v.origen === 'ia').map((v) => v.resumen || v.nombre) : [];
    const duracion = duracionPedida(p);
    const json = await window.filmEdita.version({ nota: p.nota || '', duracion, formato: p.formato, preferencias: resumenPreferencias(await preferencias()), otras, brutos, tomas });
    const v = validarVersion(json, p.medios, { duracion, fps: p.fps });
    if (!v.cortes.length) throw new Error('Tu Claude no ha devuelto ningún corte que sirva. Prueba otra vez o escribe más en la nota.');
    volver();
    cambiar((x) => anadirVersion(x, montarVersion(x, v), { resumen: v.resumen }) as Proyecto, { seleccion: [] });
    apuntar({ tipo: 'pesos', pesos });
    poner({ aviso: `${v.resumen ? `${v.resumen} ` : ''}(${Math.round(v.duracion)} s, ${v.cortes.length} cortes${v.brolls.length ? `, ${v.brolls.length} b-roll` : ''}${v.titulos.length ? `, ${v.titulos.length} títulos` : ''}). ⌘Z la quita.${v.avisos.length ? ` ${v.avisos.slice(0, 3).join(' ')}` : ''}` });
  } catch (e: any) {
    poner({ error: e?.message || String(e) });
  } finally {
    poner({ pensando: false });
  }
}

/** Pasa a otra versión (lo tocado a mano en la de ahora se queda guardado en ella). */
export function elegirVersion(id: string) {
  const p = proy();
  if (id === p.versionActiva) return;
  cambiar((x) => cambiarVersion(x, id) as Proyecto, { seleccion: [] });
  const v = p.versiones?.find((x) => x.id === id);
  if (v?.origen === 'ia')
    apuntar({ tipo: 'version', elegida: v.resumen || v.nombre, descartadas: (p.versiones || []).filter((x) => x.id !== id && x.origen === 'ia').map((x) => x.resumen || x.nombre).slice(0, 4) });
}

/** Usa otra toma de un grupo en el clip que lo tiene en V1. */
export function usarToma(grupo: Toma[], toma: Toma) {
  const c = clipDeGrupo(grupo);
  if (!c) return false;
  cambiar((p) => cambiarToma(p, c.id, toma) as Proyecto);
  const mejor = grupo[0];
  const k = notasBruto(toma.medio);
  apuntar({ tipo: 'toma', elegida: toma.texto, por: toma.id === mejor.id ? 'la mejor según las notas' : k ? `prefirió esta aunque puntúa ${toma.nota.toFixed(2)} frente a ${mejor.nota.toFixed(2)}` : undefined });
  return true;
}

export function ponerPesos(cambios: Partial<Pesos>) {
  poner({ pesos: { ...edita.get().pesos, ...cambios } });
}
