// Orden de las capas: el de las pistas en la línea de tiempo ES el de la pantalla, de arriba abajo,
// mezclando tipos (un vídeo por encima de un texto lo tapa, y al revés), como en Premiere. Lo usan la
// vista previa (Visor, CapaTextos, CapaPersona, CamaraVisor) y la exportación (electron/main.mjs hace
// las fotos y electron/exportar.mjs las compone), así que las dos deciden lo mismo.
//
// El vídeo lo monta ffmpeg; los textos y gráficos se fotografían de la vista previa. Fotografiar una
// capa por pista saldría carísimo, así que las pistas de texto y gráficos seguidas se agrupan en
// TANDAS, una capa por tanda. Con todos los textos encima de los vídeos (lo de siempre) hay una sola
// tanda: el mismo camino y el mismo coste que antes de esto.
//
// Reglas:
// - Un vídeo parte la tanda solo si coincide en el tiempo con algo de las pistas de debajo.
// - «Detrás de la persona»: va pegado a su escena (el vídeo que se ve arriba de los que hay por
//   debajo de su pista) y debajo de todo lo demás de su tanda; la silueta, encima de él.
// - Flash en la persona y siluetas, cámara (zoom de golpe, temblor, latido, glitch) y negativo:
//   actúan sobre lo que tienen debajo. La cámara mueve solo los vídeos, nunca los textos.
// - Barra y sombra de una ventana flotante: con su clip, debajo de lo que haya en pistas superiores.
import { EFECTOS_PERSONA, detrasAMano, detrasEfectivo, hayDetrasAMano } from './detras.mjs';
import { EFECTOS_SILUETA } from './documental.mjs';
import { textoConCapa } from './animar-texto.mjs';
import { esCamara } from './efectos.mjs';
import { hayFusion, hayPila } from './pila.mjs';
import { esTitulo } from './pistas.mjs';

/**
 * @typedef {{ tipo: 'tanda', id: string, pistas: string[], pistasDetras: string[], cromos: string[], videos: string[], tituloTapado: boolean, fusion?: string }} Tanda
 * @typedef {{ capa: 'detras' | 'delante' | null, pistas: string[], cromos: string[] }} Foto
 */

/** Efectos que no pintan nada en la capa fotografiada (mueven el vídeo). */
const SOLO_CAMARA = ['zoomgolpe', 'temblor', 'latido'];
/** Efectos que cambian la escena de debajo (los pinta ffmpeg o la capa de la persona). */
const efectoEscena = (c) => c.grafico?.tipo === 'flashpersona' || EFECTOS_SILUETA.includes(c.grafico?.tipo);
const efectoPersona = (c) => EFECTOS_PERSONA.includes(c.grafico?.tipo);
/** Gráfico que pinta algo en la capa fotografiada. */
const pintaGrafico = (c) => !!c.grafico && !SOLO_CAMARA.includes(c.grafico.tipo);

const fin = (c) => c.start + c.dur;
const seTocan = (a, b) => a.start < fin(b) - 1e-6 && b.start < fin(a) - 1e-6;

/** ¿Coincide en el tiempo algún clip de `a` con alguno de `b` que cumpla `vale`? */
function coinciden(a, b, vale = () => true) {
  const orden = [...b].sort((x, y) => x.start - y.start);
  const largo = orden.reduce((m, c) => Math.max(m, c.dur), 0);
  for (const x of a) {
    // Primer clip de b que puede llegar a tocar a x (los de antes acaban antes de que empiece).
    let i = 0;
    for (let hi = orden.length; i < hi; ) {
      const m = (i + hi) >> 1;
      if (orden[m].start < x.start - largo) i = m + 1;
      else hi = m;
    }
    for (; i < orden.length && orden[i].start < fin(x); i++) if (seTocan(x, orden[i]) && vale(x, orden[i])) return true;
  }
  return false;
}

/** ¿Clip con ventana flotante en una pista de vídeo que se ve? (su barra y su sombra se fotografían). */
export function conVentana(p, c) {
  if (!c.ventana || !p.medios?.[c.medio]) return false;
  const pista = p.pistas.find((t) => t.id === c.pista);
  return !!pista && pista.tipo === 'video' && !pista.oculta;
}

/**
 * Lo que pinta un texto o gráfico: por cada parte, si va en negativo y si va detrás de la persona
 * (los bloques, línea a línea; muro, órbita y cabeza, mitad y mitad). [] si no pinta nada.
 */
export function partesDe(p, c) {
  if (c.grafico) {
    if (!pintaGrafico(c) || efectoEscena(c)) return [];
    if (efectoPersona(c)) return c.detras === undefined ? [{ neg: false, detras: true }, { neg: false, detras: false }] : [{ neg: false, detras: c.detras }];
    return [{ neg: c.grafico.tipo === 'emoji' && c.grafico.datos?.unicolor === 'neg', detras: c.detras === true }];
  }
  if (!c.texto) return [];
  const e = c.estilo ?? (esTitulo(p, c) ? p.estilos?.titulo : p.estilos?.subtitulo) ?? {};
  if (!esTitulo(p, c) && e.bloques && c.diseno)
    return c.diseno.lineas.map((l) => ({ neg: l.negativo ?? (l.tipo !== 'pequena' && !!e.negativo), detras: c.detras ?? !(l.delante ?? c.delante) }));
  return [{ neg: false, detras: esTitulo(p, c) ? c.detras === true : detrasEfectivo(p, c) }];
}

/**
 * La pila del montaje, de abajo arriba:
 * (`fusion`: la única pista de la tanda, que lleva algún clip con modo de fusión)
 *   { tipo: 'video', pista } | { tipo: 'tanda', id, pistas, pistasDetras, cromos, videos, tituloTapado }
 * `pistas`: las de texto y gráficos de la tanda (de abajo arriba); `pistasDetras`: de las que sale lo
 * que va detrás de la persona; `cromos`: pistas de vídeo cuyas ventanas flotantes pintan aquí su barra
 * y su sombra; `videos`: pistas de vídeo por debajo; `tituloTapado`: hay algo por encima de un título
 * (libass los pinta encima de todo: hay que fotografiarlos).
 * `conPersona`: hay cosas detrás y cosas delante de la persona (dos fotos por tanda).
 * @returns {({ tipo: 'video', pista: string } | Tanda)[]}
 */
export function pilaDeCapas(p, { conPersona = banderasEstilo(p).lados } = {}) {
  const visibles = p.pistas.filter((t) => t.tipo !== 'audio' && !t.oculta).reverse();
  const clipsDe = new Map(visibles.map((t) => [t.id, []]));
  const tipo = new Map(visibles.map((t) => [t.id, t.tipo]));
  for (const c of p.clips || []) {
    if (!clipsDe.has(c.pista)) continue;
    const vale = tipo.get(c.pista) === 'video' ? p.medios?.[c.medio] && p.medios[c.medio].tipo !== 'audio' : c.texto || c.grafico;
    if (vale) clipsDe.get(c.pista).push(c);
  }
  const pila = [];
  const videos = [];
  const nuevo = () => ({ cromos: [], pistas: [], clips: [] });
  let grupo = nuevo();
  let n = 0;
  const cerrar = () => {
    if (!grupo.cromos.length && !grupo.pistas.length) return;
    // Dentro del grupo cada tanda se compone por pasos (efectos de la escena, lo normal y lo que va en
    // negativo): se parte solo donde ese orden no sería el de las pistas.
    const partes = [{ pistas: [], clips: [], tituloTapado: false }];
    for (const id of grupo.pistas) {
      const cs = clipsDe.get(id);
      let u = partes[partes.length - 1];
      const delante = (c) => partesDe(p, c).filter((x) => !conPersona || !x.detras);
      const choca = (arriba, abajo) => {
        const y = delante(abajo);
        if (efectoEscena(arriba)) return y.length > 0;
        return y.some((q) => q.neg) && delante(arriba).some((q) => !q.neg);
      };
      if (u.clips.length && coinciden(cs, u.clips, choca)) partes.push((u = { pistas: [], clips: [], tituloTapado: false }));
      const esLibre = (c) => c.texto && !c.grafico && esTitulo(p, c);
      if (u.clips.length && coinciden(cs, u.clips, (arriba, abajo) => esLibre(abajo) && !esLibre(arriba) && partesDe(p, arriba).length > 0)) u.tituloTapado = true;
      u.pistas.push(id);
      u.clips.push(...cs);
    }
    partes.forEach((u, i) =>
      pila.push({
        tipo: 'tanda',
        id: `t${n++}`,
        pistas: u.pistas,
        pistasDetras: i === 0 ? [...grupo.pistas] : [],
        cromos: i === 0 ? grupo.cromos : [],
        videos: [...videos],
        tituloTapado: u.tituloTapado,
        ...(grupo.fusion ? { fusion: grupo.fusion } : {}),
      }),
    );
    grupo = nuevo();
  };
  for (const t of visibles) {
    const cs = clipsDe.get(t.id);
    if (!cs.length) continue;
    if (t.tipo === 'video') {
      if (grupo.clips.length && coinciden(cs, grupo.clips)) cerrar();
      pila.push({ tipo: 'video', pista: t.id });
      videos.push(t.id);
      const ventanas = cs.filter((c) => c.ventana);
      if (ventanas.length) {
        grupo.cromos.push(t.id);
        grupo.clips.push(...ventanas);
      }
    } else {
      // Con un modo de fusión, la pista va sola: se mezcla con todo lo que tiene debajo.
      const sola = cs.some(hayFusion);
      if (sola) cerrar();
      grupo.pistas.push(t.id);
      grupo.clips.push(...cs);
      if (sola) {
        grupo.fusion = t.id;
        cerrar();
      }
    }
  }
  cerrar();
  return pila;
}

/** @returns {Tanda[]} */
export const tandasDe = (pila) => pila.filter((x) => x.tipo === 'tanda');

/** El proyecto visto desde una tanda: solo las pistas de vídeo que tiene debajo (para buscar su escena). */
export const escenaDeTanda = (p, tanda) => ({ ...p, pistas: p.pistas.filter((t) => tanda.videos.includes(t.id)) });

/** Lo que piden los estilos, sin mirar el orden de las pistas. */
function banderasEstilo(p) {
  const sub = p.estilos?.subtitulo || {};
  const clips = p.clips || [];
  const visible = new Set((p.pistas || []).filter((t) => t.tipo === 'texto' && !t.oculta).map((t) => t.id));
  const hayGraficos = clips.some(pintaGrafico) || clips.some((c) => conVentana(p, c));
  // Plantillas por tramo: detrás de la persona / negativo si lo pide el proyecto o algún tramo.
  const subDetras = !!sub.detras || clips.some((c) => c.estilo?.detras || efectoPersona(c)) || hayDetrasAMano(p);
  const subNegativo = !!sub.negativo || clips.some((c) => c.estilo?.negativo || (c.grafico?.tipo === 'emoji' && c.grafico.datos?.unicolor === 'neg'));
  // Títulos con transformación libre, escala, keyframes o que siguen la escena: se fotografían con los
  // subtítulos (y los marcados «detrás de la persona»: tienen que ir en la capa de detrás).
  const titulos = clips.some((c) => c.texto && !c.grafico && visible.has(c.pista) && esTitulo(p, c) && (textoConCapa(p, c) || c.detras === true || hayPila(c) || hayFusion(c)));
  const lados = (conTitulos) =>
    subDetras &&
    (conTitulos ||
      clips.some((c) => c.delante || c.detras === false || pintaGrafico(c) || c.diseno?.lineas?.some((l) => l.delante)) ||
      (hayDetrasAMano(p) && clips.some((c) => !!c.texto && !detrasEfectivo(p, c))));
  return { sub, hayGraficos, subDetras, subNegativo, titulos, lados: lados(titulos), conLados: lados };
}

/**
 * Qué capas lleva la exportación. Se decide con el proyecto entero (también en cada trozo: si no,
 * un trozo sin gráficos sacaría los subtítulos por libass y se verían distintos).
 */
export function banderasCapas(p) {
  const b = banderasEstilo(p);
  // Algo por encima de un título: libass lo pintaría encima de todo, así que se fotografían.
  const titulos = b.titulos || tandasDe(pilaDeCapas(p, { conPersona: b.lados })).some((t) => t.tituloTapado);
  const capas = !!(b.sub.bloques || b.subDetras || b.subNegativo || b.hayGraficos || titulos || (p.clips || []).some((c) => c.estilo || (c.texto && (textoConCapa(p, c) || hayPila(c) || hayFusion(c)))));
  // Textos marcados «delante de la persona»: otra pasada que va encima de la silueta. Con algo
  // marcado «detrás» a mano, lo demás (subtítulos de estilo normal…) va delante.
  return { capas, subDetras: b.subDetras, subNegativo: b.subNegativo, delante: b.conLados(titulos), titulos };
}

/**
 * Las fotos de una tanda. `unica`: es la única del trozo (lo de siempre: las que digan las banderas);
 * con varias, solo las que tienen algo que pintar.
 * @returns {{ persona: boolean, negativo: boolean, base: Foto | null, delante: Foto | null }}
 */
export function fotosDeTanda(p, tanda, b, unica) {
  const de = (ids) => {
    const s = new Set(ids);
    return (p.clips || []).filter((c) => s.has(c.pista)).flatMap((c) => partesDe(p, c));
  };
  const abajo = de(tanda.pistasDetras);
  const arriba = de(tanda.pistas);
  const base = b.delante
    ? unica || tanda.cromos.length || abajo.some((x) => x.detras)
      ? { capa: 'detras', pistas: tanda.pistasDetras, cromos: tanda.cromos }
      : null
    : { capa: null, pistas: tanda.pistas, cromos: tanda.cromos };
  return {
    persona: b.subDetras && (unica || abajo.some((x) => x.detras)),
    negativo: b.subNegativo && (unica || [...abajo, ...arriba].some((x) => x.neg)),
    base,
    delante: b.delante && (unica || arriba.some((x) => !x.detras)) ? { capa: 'delante', pistas: tanda.pistas, cromos: [] } : null,
  };
}

/** Subtítulos y efectos de una tanda que piden la silueta de la persona por delante. */
export function pideSilueta(p, tanda, c) {
  if (!tanda.pistasDetras.includes(c.pista) || c.detras === false) return false;
  if (detrasAMano(p, c) || efectoPersona(c)) return true;
  // Solo los bloques con alguna parte detrás de la persona.
  if (!c.texto || !c.diseno || esTitulo(p, c) || !(c.estilo ?? p.estilos.subtitulo).detras) return false;
  return c.diseno.lineas.some((l) => !(l.delante ?? c.delante));
}

/** Clips de cámara que mueven la pista de vídeo `id`: los de las pistas que tiene por encima. */
export function camaraDePista(p, id) {
  const i = p.pistas.findIndex((t) => t.id === id);
  const encima = new Set(p.pistas.slice(0, Math.max(0, i)).filter((t) => t.tipo === 'texto' && !t.oculta).map((t) => t.id));
  return (p.clips || []).filter((c) => esCamara(c.grafico) && encima.has(c.pista));
}

/**
 * Pistas de un proyecto de antes (versión 1 o 2) en el orden de ahora. Antes los textos y gráficos se
 * pintaban al revés de como salían en la línea de tiempo (la pista de más abajo, encima), con los
 * títulos y lo que va en negativo encima de lo demás y las siluetas debajo. Aquí se recolocan las
 * pistas para que el orden nuevo dé la misma imagen, moviendo solo las que coinciden en el tiempo.
 * Devuelve { pistas, clips } (los clips solo cambian si hay que sacar los gráficos de una pista de títulos).
 */
export function ordenDeAntes(p) {
  let { pistas, clips } = p;
  for (let vuelta = 0; ; vuelta++) {
    const q = { ...p, pistas, clips };
    const b = banderasEstilo(q);
    const textos = pistas.filter((t) => t.tipo === 'texto');
    const de = new Map(textos.map((t) => [t.id, clips.filter((c) => c.pista === t.id && (c.texto || c.grafico))]));
    const quemado = (c) => !!c.texto && !c.grafico && esTitulo(q, c) && !b.titulos;
    // ¿`x` (pista de más arriba en la lista) se pintaba encima de `y`? true, false o null (da igual).
    const encima = (x, y) => {
      const [px, py] = [partesDe(q, x), partesDe(q, y)];
      if (efectoEscena(x) || efectoEscena(y)) return efectoEscena(x) && py.length ? false : efectoEscena(y) && px.length ? true : null;
      if (!px.length || !py.length) return null;
      if (quemado(x) || quemado(y)) return quemado(x);
      for (const lado of b.lados ? [false, true] : [null]) {
        const a = px.filter((k) => lado === null || k.detras === lado);
        const z = py.filter((k) => lado === null || k.detras === lado);
        if (!a.length || !z.length) continue;
        if (a.every((k) => k.neg) && z.every((k) => !k.neg)) return true;
        return false; // el de la pista de más abajo se pintaba después (y con el negativo, igual)
      }
      return null;
    };
    const arribaDe = new Map(textos.map((t) => [t.id, new Set()])); // pista → las que tienen que ir encima
    let partir = null;
    for (let i = 0; i < textos.length; i++)
      for (let j = i + 1; j < textos.length; j++) {
        const [a, c] = [textos[i].id, textos[j].id];
        const si = coinciden(de.get(a), de.get(c), (x, y) => encima(x, y) === true);
        const no = coinciden(de.get(a), de.get(c), (x, y) => encima(x, y) === false);
        if (si) arribaDe.get(c).add(a);
        if (no) arribaDe.get(a).add(c);
        // Una pista de títulos con gráficos: el título iba encima y sus gráficos debajo.
        if (si && no) partir ??= [textos[i], textos[j]].find((t) => t.papel === 'titulo' && de.get(t.id).some(quemado) && de.get(t.id).some((k) => !quemado(k)));
      }
    if (partir && vuelta < 8) {
      const id = `${partir.id}g`;
      const nueva = { ...partir, id, papel: 'grafico' };
      pistas = pistas.flatMap((t) => (t.id === partir.id ? [t, nueva] : [t]));
      clips = clips.map((c) => (c.pista === partir.id && !quemado(c) ? { ...c, pista: id, ...(c.texto && !c.grafico ? { papel: 'titulo' } : {}) } : c));
      continue;
    }
    const quedan = [...textos];
    const orden = [];
    while (quedan.length) {
      let i = quedan.findIndex((t) => !quedan.some((o) => arribaDe.get(t.id).has(o.id)));
      if (i < 0) i = quedan.length - 1; // no se puede cumplir todo: como se pintaba, la de más abajo encima
      orden.push(...quedan.splice(i, 1));
    }
    const it = orden[Symbol.iterator]();
    return { pistas: pistas.map((t) => (t.tipo === 'texto' ? it.next().value : t)), clips };
  }
}
