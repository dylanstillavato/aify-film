// Pistas de la línea de tiempo: nombres, papel de los textos y orden (sin dependencias: lo usan el
// modelo, el visor, la exportación y la IA de edición).
//
// Hay cuatro clases de pista: vídeo, texto, gráficos y audio. Las de texto y las de gráficos son el
// mismo tipo por dentro (`tipo: 'texto'`; las de gráficos, con `papel: 'grafico'`): cualquier clip
// de texto o gráfico puede ir en cualquiera de ellas y se ve igual.

/** Clase de la pista, la que sale en su nombre. */
export const clasePista = (t) => (t.tipo === 'texto' ? (t.papel === 'grafico' ? 'graficos' : 'texto') : t.tipo);

const NOMBRE_CLASE = { video: 'Vídeo', audio: 'Audio', texto: 'Texto', graficos: 'Gráficos' };

/**
 * Nombre de una pista: el que le ha puesto el usuario o, si no, el automático: «Vídeo 1», «Texto 2»…
 * numerado por posición. Como en Premiere, los de imagen cuentan desde abajo y los de audio desde arriba.
 */
export function nombrePista(p, pista) {
  if (pista.nombre) return pista.nombre;
  const clase = clasePista(pista);
  const iguales = p.pistas.filter((t) => clasePista(t) === clase);
  const i = iguales.findIndex((t) => t.id === pista.id);
  return `${NOMBRE_CLASE[clase]} ${clase === 'audio' ? i + 1 : iguales.length - i}`;
}

/** Nombres que ponía @Film (o sus plantillas) antes de los automáticos: «V2 B-roll», «SFX textos»… */
const DE_ANTES = /^([TVAG]\d+(\s.*)?|Gráficos(\s\d+)?|SFX (textos|vídeo|\d+)|B-roll IA)$/;

/**
 * Pista guardada con una versión anterior, sin el nombre que le puso @Film. Las de texto y gráficos
 * no se podían renombrar, así que su nombre nunca es del usuario. Lo que se sabía por el nombre
 * (pista de voz, la de los sonidos de los textos, la del b-roll con IA) pasa a su propio campo.
 */
export function sinNombreDeAntes(t) {
  const { nombre, ...resto } = t;
  if (nombre === undefined) return t;
  if (t.tipo === 'audio' && t.papel !== 'voz' && /voz/i.test(nombre)) resto.esVoz = true;
  if (nombre === 'SFX textos') resto.uso = 'sfx-textos';
  if (nombre === 'SFX vídeo') resto.uso = 'sfx-video';
  if (t.tipo === 'texto' || !nombre.trim() || DE_ANTES.test(nombre.trim())) return resto;
  return t;
}

/** Pista con voz (por su papel o porque se llama así). */
export const esPistaVoz = (t) => t.tipo === 'audio' && (t.papel === 'voz' || !!t.esVoz || /voz/i.test(t.nombre || ''));

const pistaDe = (p, id) => (p.pistas || []).find((t) => t.id === id);

/**
 * Papel de un texto ('titulo', 'subtitulo' o 'grafico'): de él sale su estilo. Es el de su pista,
 * salvo que el clip venga de otra con otro papel: entonces lleva el suyo (`clip.papel`).
 */
export const papelTexto = (p, c) => c.papel ?? pistaDe(p, c.pista)?.papel ?? 'subtitulo';
export const esTitulo = (p, c) => papelTexto(p, c) === 'titulo';

/** Un subtítulo o texto suelto (ni título ni gráfico), esté en la pista que esté. */
export const esSubtitulo = (p, c) => !!c.texto && !c.grafico && !esTitulo(p, c);

/**
 * La pista donde van los textos nuevos de ese papel: la de siempre (t1, subtítulos; t2, títulos) o,
 * si ya no está, la primera que lo tenga. undefined si no hay ninguna.
 */
export function pistaDePapel(p, papel) {
  const de = p.pistas.filter((t) => t.tipo === 'texto' && t.papel === papel);
  return de.find((t) => t.id === (papel === 'titulo' ? 't2' : 't1')) ?? de[0];
}

/**
 * El clip en otra pista. Un texto conserva su papel (y con él su aspecto exacto): si el de la pista
 * nueva es otro, se lo lleva puesto. Los gráficos llevan todo lo suyo dentro.
 */
export function enPista(p, c, pistaId, papel = papelTexto(p, c)) {
  const destino = pistaDe(p, pistaId);
  const { papel: _p, ...resto } = c;
  const r = { ...resto, pista: pistaId };
  if (destino?.tipo === 'texto' && c.texto && !c.grafico && papel !== (destino.papel ?? 'subtitulo')) r.papel = papel;
  return r;
}

/** Audio siempre debajo; lo demás, en el orden que tenga. */
export const audioAbajo = (pistas) => [...pistas.filter((t) => t.tipo !== 'audio'), ...pistas.filter((t) => t.tipo === 'audio')];

/**
 * Lleva la pista `id` al hueco `hueco` de la lista de ahora (0 = arriba del todo, n = debajo de la
 * última). Las de imagen se mezclan como se quiera; las de audio se quedan debajo de ellas.
 */
export function reordenarPista(p, id, hueco) {
  const i = p.pistas.findIndex((t) => t.id === id);
  if (i < 0) return p;
  const pistas = [...p.pistas];
  const [t] = pistas.splice(i, 1);
  pistas.splice(Math.max(0, Math.min(pistas.length, hueco > i ? hueco - 1 : hueco)), 0, t);
  const nuevas = audioAbajo(pistas);
  return nuevas.every((x, j) => x.id === p.pistas[j].id) ? p : { ...p, pistas: nuevas };
}

/** Pistas que van por debajo de `id` en pantalla (sin el audio), de arriba abajo. */
export function pistasDebajo(p, id) {
  const i = p.pistas.findIndex((t) => t.id === id);
  return p.pistas.slice(i + 1).filter((t) => t.tipo !== 'audio');
}
