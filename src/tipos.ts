export type Formato = '9:16' | '16:9' | '4:3';

export interface Medio {
  ruta: string;
  nombre: string;
  tipo: 'video' | 'audio' | 'imagen';
  duracion: number;
  ancho: number;
  alto: number;
  fps: number;
  audio: boolean;
  codec: string;
  log: boolean;
  clave: string;
  /** Voz limpiada con IA (WAV aparte): la usan las pistas de audio en la vista previa y al exportar. */
  vozLimpia?: string;
  /** Color, degradado o textura hecho por código, sin archivo (shared/incluidos.mjs). */
  incluido?: Incluido;
  /** Clip unido: su «bruto» es este pequeño montaje (shared/compuestos.mjs), sin archivo propio. */
  compuesto?: { version: 1; formato: Formato; fps: number; origen: number; pistas: Pista[]; clips: Clip[]; medios: Record<string, Medio>; secuencia?: boolean };
  /** Otra secuencia del proyecto, puesta como un clip (shared/secuencias.mjs). Duración, tamaño y clave, al día al abrir la que la lleva. */
  secuencia?: string;
}
/** Una secuencia del proyecto. La abierta solo lleva id y nombre: su montaje está en el propio proyecto. */
export interface Secuencia extends Partial<Pick<Proyecto, 'formato' | 'fps' | 'pistas' | 'clips' | 'marcadores' | 'rango' | 'ducking' | 'sonoridad' | 'limitador'>> {
  id: string;
  nombre: string;
}

export interface Pista {
  id: string;
  tipo: 'video' | 'audio' | 'texto';
  papel?: 'voz' | 'musica' | 'sfx' | 'subtitulo' | 'titulo' | 'grafico';
  nombre?: string; // solo si se lo ha puesto el usuario; si no, el automático («Vídeo 1»: shared/pistas.mjs)
  uso?: 'sfx-textos' | 'sfx-video'; // pista que rellena @Film (los sonidos de los textos o del vídeo)
  esVoz?: boolean; // suena la voz aunque su papel sea otro (proyectos de antes: se sabía por el nombre)
  oculta?: boolean;
  muda?: boolean;
  bloqueada?: boolean;
  // Mezclador (shared/mezcla.mjs), solo en las de audio y solo si no están en su sitio:
  volumen?: number; // ganancia, como la del clip: 1 = 0 dB, 0 = −∞
  pan?: number; // −100 (izquierda) a 100 (derecha)
  solo?: boolean;
}

export interface Clip {
  grafico?: Grafico; // motion graphic (pista de gráficos)
  anim?: AnimTexto;
  efecto?: EfectoTexto; // palabra suelta: sombra o resplandor // cómo entra y cómo sale (si no, la de siempre)
  estilo?: EstiloTexto; // plantilla propia de este tramo de subtítulos (si no, la del proyecto)
  papel?: 'subtitulo' | 'titulo' | 'grafico'; // textos: si su papel no es el de la pista en la que está (de él sale su estilo)
  delante?: boolean; // texto entero por encima de la silueta (las líneas pueden decir lo suyo)
  detras?: boolean; // a mano: true = entero detrás de la persona, false = delante (sin poner = lo de su estilo o efecto)
  finPalabras?: Record<number, number>; // palabra i: segundo (desde el principio del clip) en que se va
  desplazaPalabras?: Record<number, PalabraColocada>; // palabra i del bloque colocada a mano (shared/palabras.mjs)
  origen?: 'broll-ia' | 'graficos-ia'; // puesto por «B-roll con IA» (se sustituye al volver a pedirlo)
  id: string;
  medio: string;
  pista: string;
  start: number;
  in: number;
  dur: number;
  volumen?: number;
  fundidoEntra?: number; // s: el audio sube desde 0 al empezar el clip
  fundidoSale?: number; // s: el audio baja a 0 al acabar el clip
  escala?: number;
  x?: number;
  y?: number;
  enlace?: string;
  look?: string;
  texto?: string;
  tiempos?: number[];
  rot?: number; // 0, 90, 180 o 270 (sentido de las agujas)
  // Transformación libre (como Ctrl+T): todo opcional, sin nada el clip se ve como siempre.
  giro?: number; // rotación libre en grados (sentido de las agujas), encima de `rot`; admite keyframes
  escalaX?: number; // estirado horizontal (× escala), 1 = igual
  escalaY?: number; // estirado vertical (× escala), 1 = igual
  recorte?: Recorte; // fracciones del contenido que se quitan por cada lado
  esquinas?: Esquina[]; // perspectiva: desplazamiento de las 4 esquinas (arriba izq., arriba dcha., abajo dcha., abajo izq.) en fracciones del contenido
  cajaTexto?: { x: number; y: number; w: number; h: number }; // textos y gráficos: recuadro del contenido sin transformar (fracciones del lienzo), medido al transformarlo
  opacidad?: number; // 0-1 (sin poner = 1); admite keyframes. En una capa de ajuste, cuánto se nota
  seguirEscena?: boolean; // textos, gráficos e imágenes o vídeos encima de otro: se mueve con el zoom animado del vídeo que tiene debajo (shared/animar-texto.mjs)
  profundidad?: { desenfoque?: number; encoge?: number; fuera?: number; camino?: { k?: number; puntos: number[][]; centros: Record<string, number[]> } }; // subtítulo en bloque: las palabras ya dichas se quedan atrás, encogen y se desenfocan (shared/profundidad.mjs)
  movimiento?: Movimiento; // entrada, salida y «se queda atrás» del clip entero: imagen, vídeo, texto o gráfico (shared/entradas.mjs)
  escenaFinal?: { escala: number; x: number; y: number }; // fotograma congelado a mitad de un zoom: dónde acababa el zoom (para seguirEscena)
  espejoH?: boolean;
  espejoV?: boolean;
  diseno?: Diseno; // subtítulo en bloque (estilo inmobiliaria): cómo se apilan sus palabras
  claves?: Partial<Record<PropAnimable | 'velocidad' | PropFx, Clave[]>> & { recorte?: ClaveDe<Recorte>[]; esquinas?: ClaveDe<Esquina[]>[] }; // keyframes, con t = segundo del BRUTO (en textos y gráficos, `in` + segundos desde el principio del clip; velocidad: v en ×, ver shared/modelo.mjs)
  velocidad?: Velocidad; // constante (lee in .. in + dur·factor); `{ forma, lento }` = rampa de antes (al abrir pasa a claves.velocidad)
  color?: ColorManual; // corrección de color a mano (encima del look)
  seguirCara?: { zoom: number; suavidad: number; antes?: Partial<Pick<Clip, 'escala' | 'x' | 'y' | 'claves'>> }; // encuadre puesto por «Seguir la cara»
  trato?: Trato; // tratamiento después del encuadre: viñeta, B/N, rojo, oscuro, aberración cromática (shared/documental.mjs)
  audio?: AudioFx; // filtros de audio del clip: paso bajo con barrido, paso alto, medio/lados, canales, al revés
  transicion?: { entra?: Fundido; sale?: Fundido }; // vídeo: fundido en el corte con el clip de antes (o desde negro) y a negro al final (shared/transiciones.mjs)
  congelado?: boolean; // fotograma congelado: enseña todo el rato el fotograma del bruto en `in` («Congelar aquí», ⇧F)
  radio?: number; // vídeo o imagen: esquinas redondeadas (px del lienzo a 1080 en el lado corto), con la transformación (⌘T)
  fondo?: FondoClip; // vídeo o imagen: con qué se rellena el lienzo donde no llega (shared/fondo.mjs)
  ventana?: Ventana; // vídeo o imagen dentro de una ventana de navegador (shared/ventana.mjs)
  pila?: EfectoPila[]; // efectos apilables, en el orden en que se aplican, después de todo lo demás (shared/pila.mjs)
  obturador?: number; // desenfoque de movimiento: grados que está abierto (180 = medio fotograma; sin poner, nada)
  siguePunto?: boolean; // pegado a un punto del vídeo: al exportar se coloca a fracciones de píxel (shared/seguimiento.mjs)
  mascaras?: Mascara[]; // recortan el clip o dicen dónde actúa cada efecto (shared/mascaras.mjs)
  fusion?: Fusion; // cómo se mezcla con lo que tiene debajo (sin poner = normal)
  desenfoque?: Desenfoque; // zonas desenfocadas (para tapar datos) o el clip entero (shared/desenfoque.mjs)
}

/** Un punto del vídeo en un fotograma del clip: dónde está (partes del bruto derecho), cuánto ha crecido y girado (radianes) y cuánto se parece. */
export interface PuntoSeguido {
  k: number;
  x: number;
  y: number;
  s: number;
  g: number;
  r: number;
}
export interface Perdido {
  k: number;
  motivo: string;
}
/** Punto de una pluma, en su caja (0 = el centro), con sus tiradores de llegada (a) y de salida (b). */
export interface PuntoPluma {
  x: number;
  y: number;
  ax: number;
  ay: number;
  bx: number;
  by: number;
}
/** Máscara de un clip. Los keyframes de sus ajustes van en `claves`, con el nombre «fx.mascara.id.ajuste». */
export interface Mascara {
  id: string;
  tipo: 'rect' | 'elipse' | 'pluma';
  modo?: 'sumar' | 'restar' | 'intersecar';
  invertir?: boolean;
  apagada?: boolean;
  efecto?: string; // id del efecto de la pila al que limita (sin él, recorta el clip)
  v: Record<string, any>; // AJUSTES_MASCARA y, en la pluma, forma: PuntoPluma[]
}
/** Efecto de la pila de un clip. Los keyframes de un ajuste van en `claves`, con el nombre «fx.tipo.id.ajuste». */
export interface EfectoPila {
  id: string;
  tipo: string; // EFECTOS_PILA (shared/pila.mjs)
  apagado?: boolean;
  v: Record<string, number | string>;
}
export type Fusion = 'normal' | 'oscurecer' | 'multiplicar' | 'aclarar' | 'trama' | 'anadir' | 'superponer' | 'luzsuave';

/** Fondo del clip: un color, un degradado o el propio plano ampliado y desenfocado. */
export interface FondoClip {
  tipo: 'desenfoque' | 'color' | 'degradado';
  color?: string;
  color2?: string; // degradado
  forma?: 'lineal' | 'radial';
  angulo?: number; // grados, como en CSS (180 = de arriba abajo)
  desenfoque?: number; // px a 1080
  oscurece?: number; // 0 igual … 1 negro
  zoom?: number; // cuánto se amplía el propio plano (1 = lo justo para llenar)
}

/** Ajustes de un medio incluido (cada tipo usa los suyos: shared/incluidos.mjs, INCLUIDOS). */
export interface Incluido {
  tipo: 'color' | 'degradado' | 'grano' | 'papel' | 'ruido' | 'vineta' | 'destellos' | 'ajuste';
  color?: string;
  color2?: string;
  forma?: 'lineal' | 'radial';
  angulo?: number;
  intensidad?: number;
  tamano?: number;
  contraste?: number;
  abierta?: number; // viñeta: centro sin tocar
  vivo?: boolean; // se mueve
  semilla?: number;
  opacidad?: number;
}

/** Palabra de un bloque colocada a mano: desplazamiento (fracción del lienzo), tamaño (×) y giro (grados) alrededor de su centro. */
export interface PalabraColocada {
  x: number;
  y: number;
  escala?: number;
  giro?: number;
}

export type TipoEntrada = 'desenfocado' | 'fundido' | 'pop' | 'sube' | 'baja' | 'desliza' | 'encoge';
export interface PasoEntrada {
  tipo: TipoEntrada;
  dur?: number; // s
  fuerza?: number; // 1 = lo de fábrica
  curva?: 'subtitulos' | 'suave' | 'lineal' | 'frena'; // «subtitulos» = la de las palabras de un bloque
}
export interface Movimiento {
  entra?: PasoEntrada;
  sale?: PasoEntrada;
  atras?: { t: number; desenfoque?: number; encoge?: number }; // t = segundo del bruto en que empieza a quedarse atrás; px por segundo y fracción por segundo
}

/** Ventana flotante: el clip encogido dentro de una ventana de navegador (todo opcional). */
export interface Ventana {
  tam?: number; // ancho del contenido, en fracción del ancho del lienzo (0,74)
  x?: number; // centro de la ventana: desplazamiento en fracción del ancho
  y?: number; // ... y del alto
  radio?: number; // esquinas, px a 1080 (lado corto del lienzo)
  sombra?: number; // 0 sin sombra … 2 muy marcada
  barra?: boolean; // la barra con los tres puntos y la URL (sí por defecto)
  url?: string;
  puntos?: 'gris' | 'acento' | 'mac';
  colorBarra?: string;
  colorTexto?: string;
  acento?: string;
  fondo?: 'grafito' | 'desenfoque' | 'color' | 'ninguno';
  color?: string; // con fondo «color» (y el grafito, si se cambia)
  desenfoque?: number; // fondo «desenfoque»: px a 1080
  oscurece?: number; // fondo «desenfoque»: 0 igual … 1 negro
  entra?: { tipo: 'escala' | 'desliza' | 'fundido' | 'lleno' | 'ninguno'; dur?: number; desde?: 'abajo' | 'arriba' | 'izquierda' | 'derecha' };
  sale?: { tipo: 'escala' | 'desliza' | 'fundido' | 'lleno' | 'ninguno'; dur?: number; desde?: 'abajo' | 'arriba' | 'izquierda' | 'derecha' };
}

/** Desenfoque de un clip: zonas (rectángulos con radio, con keyframes) y/o el clip entero. */
export interface Desenfoque {
  todo?: number; // desenfoque del clip entero, px a 1080 (0 = no)
  zonas?: ZonaDesenfoque[];
}
export interface RectZona {
  x: number; // arriba izq., fracción del ancho del lienzo
  y: number; // fracción del alto
  w: number;
  h: number;
}
export interface ZonaDesenfoque extends RectZona {
  id: string;
  radio?: number; // px a 1080
  fuerza?: number; // px a 1080 (sigma del desenfoque)
  claves?: (RectZona & { t: number; curva?: 'suave' | 'lineal' })[]; // t = segundo del bruto, como los keyframes del encuadre
}

/** Fundido de vídeo: encadenado (A se disuelve en B) o a negro; `dur` en s (0,2-2). */
export interface Fundido {
  tipo: 'encadenado' | 'negro';
  dur: number;
  audio?: boolean; // también la voz enlazada (fundido corto en el corte)
}

/** Tratamiento de un clip de vídeo después del encuadre (en este orden). */
export interface Trato {
  vineta?: number; // ángulo de la viñeta (PI/5 = la de los vlogs de cine)
  vinetaPegada?: boolean; // la viñeta crece con el zoom animado del clip (va «dentro» de la imagen)
  bn?: { modo: 'luma' | 'eq'; contraste: number; brillo: number }; // blanco y negro con contraste
  rojo?: boolean; // luz roja (×1,30 / 0,42 / 0,38 y +18 en el rojo)
  oscuro?: number; // multiplica la luz (0,55)
  cromatico?: number; // aberración cromática: px (a 1920 de ancho) que se separan el rojo y el azul
}

/** Filtros de audio de un clip (t de las curvas = segundo del bruto). */
export interface AudioFx {
  pasoBajo?: { t: number; v: number }[]; // Hz (≥ 20000 = sin filtro); entre dos claves, en escala logarítmica
  pasoAlto?: number; // Hz
  medio?: { t: number; v: number }[]; // ganancia del centro (M)
  lados?: { t: number; v: number }[]; // ganancia de los lados (S): ensancha el estéreo
  canales?: [number, number]; // ganancia de cada lado
  reverso?: boolean; // suena al revés (el tramo in … in + dur, de atrás adelante)
}

export interface ColorManual {
  exposicion: number; // pasos (EV), 0 = igual
  contraste: number; // 1 = igual
  saturacion: number; // 1 = igual, 0 = blanco y negro
  temperatura: number; // -1 frío … +1 cálido
  tinte: number; // -1 verde … +1 magenta
}

/** Cómo se llega a un keyframe desde el anterior: un nombre, o los dos tiradores de la Bézier [x1, y1, x2, y2] (shared/curvas.mjs). */
export type Curva = 'suave' | 'lineal' | 'frena' | 'mantener' | number[];
/** Atajos del editor de curvas (shared/curvas.mjs, CURVAS_ATAJO). */
export type AtajoCurva = 'lineal' | 'mantener' | 'suave' | 'suaveEntrar' | 'suaveSalir';
/** Ajuste de un efecto de la pila: «fx.tipo.id.ajuste» (shared/pila.mjs). */
export type PropFx = `fx.${string}`;
export type PropClave = PropFx | PropAnimable | 'recorte' | 'esquinas' | 'velocidad';
export type PropAnimable = 'escala' | 'x' | 'y' | 'giro' | 'opacidad' | 'volumen'; // opacidad: solo textos y gráficos
export type Recorte = { izq: number; der: number; arriba: number; abajo: number };
export type Esquina = { x: number; y: number };
/** Keyframe de una propiedad con varias partes (recorte, esquinas de la perspectiva). */
export interface ClaveDe<T> {
  t: number; // segundo del bruto
  v: T;
  curva?: Curva;
}

export interface Clave {
  t: number; // segundo del bruto
  v: number;
  curva?: Curva; // cómo se llega a este keyframe desde el anterior
}
export type FormaRampa = 'rampa' | 'frenada' | 'arranque' | 'pulso';
export type Velocidad = { forma: FormaRampa; lento: number } | { forma: 'constante'; factor: number };

/** Una línea de un bloque: sus `n` palabras siguientes y cómo se ven. */
/** Sombra o resplandor exterior de un texto (si no, el de siempre). */
export type EfectoTexto = { tipo: 'ninguno' | 'sombra' | 'resplandor'; color?: string; fuerza?: number };

export interface LineaDiseno {
  efecto?: EfectoTexto;
  n: number;
  tipo: 'pequena' | 'grande' | 'clave';
  color?: string;
  color2?: string; // degradado
  serif?: boolean; // serif en cursiva (la «ibérico» de la referencia)
  mayus?: boolean;
  brillo?: boolean;
  negativo?: boolean; // invierte lo que hay detrás (modo diferencia), sin trazo ni sombra
  fuente?: string; // familia de la fuente (si no, la del tipo de línea)
  cursiva?: boolean; // si no se dice, la serif va en cursiva
  delante?: boolean; // por encima de la silueta de la persona (si no, detrás)
  peso?: number; // grosor elegido a mano (200 fina … 900 black)
  unaAUna?: boolean; // palabra a palabra: cada palabra sustituye a la anterior en esa línea
  tam?: 'pequeno' | 'mediano' | 'grande' | 'enorme' | 'mega'; // tamaño elegido a mano (si no, el del tipo de línea)
  tono?: 'azul' | 'naranja'; // negativo: el color que debe salir (el de diferencia se calcula con el fondo)
  liquido?: boolean; // relleno de cristal irisado que se mueve (texto líquido)
}
export interface Diseno {
  y: number; // arriba del bloque, en fracción del alto
  alinear?: 'centro' | 'izquierda';
  lineas: LineaDiseno[];
}

export interface EstiloTexto {
  fuente: string;
  archivoFuente: string | null;
  tamano: number;
  color: string;
  colorDestacado: string | null;
  mayusculas: boolean;
  minusculas?: boolean; // todo en minúsculas (no a la vez que mayúsculas)
  posicionY: number;
  caja: { color: string; opacidad: number; franja?: boolean } | null; // franja = a todo el ancho (estilo Snapchat)
  contorno: { color: string; grosor: number } | null;
  sombra: boolean;
  brillo: boolean;
  ancho?: number;
  duracion?: number;
  negrita?: boolean;
  animacion?: 'ninguna' | 'pop' | 'karaoke' | 'pop-karaoke';
  cursiva?: boolean;
  espaciado?: number; // entre letras, en em (-0.03 = más juntas)
  escalaDestacado?: number; // tamaño de las *destacadas* (1.12 por defecto)
  sinBroll?: boolean; // subtítulos: no ponerlos mientras se ve un b-roll (V2)
  bloques?: boolean; // estilo inmobiliaria: frases clave en bloque grande, el resto palabra a palabra pequeño
  detras?: boolean; // los subtítulos van detrás de la persona (recorte con Vision)
  sonidos?: boolean; // whoosh al entrar y salir cada bloque
  negativo?: boolean; // las palabras grandes en negativo del vídeo
  variado?: boolean; // bloques con variantes: serif en cursiva, mayúsculas (inmobiliaria 1)
  soloClaves?: boolean; // casi todo palabra a palabra; solo algunas frases clave enormes (en colorDestacado)
  suelta?: { fuente?: string; peso?: number; escala?: number; y?: number }; // forma de la palabra suelta
}

export interface Plantilla {
  id: string;
  nombre: string;
  tipo?: 'plantilla' | 'estilo'; // 'estilo' = solo un estilo de subtítulos (va abajo, no en la lista de plantillas)
  destinoLinea: string | null;
  formato: Formato;
  look: string | null;
  subtitulos: EstiloTexto & { modo: 'palabra' | 'frase' | 'n-palabras'; palabras?: number; notas?: string };
  hook: EstiloTexto;
  musica: string | null;
  sfx?: string;
  reglasIA: string[];
  musicaOp?: { volumen: number; desde: number; entra: number; fundidoEntra?: number | null; fundidoSale?: number | null }; // cómo va la música
  sfxMomentos?: Proyecto['sfx']; // qué suena en cada momento (SFX del vídeo)
  ducking?: boolean;
  seguirCara?: { zoom: number; suavidad?: number }; // zoom con la cara siempre en el centro en los clips con alguien a cámara
}

export interface Palabra {
  s: number;
  e: number;
  t: string;
}

export interface Proyecto {
  sfx?: Record<string, { on: boolean; sonidos: string[]; ajuste: number; cada?: number }>; // SFX del vídeo por momento
  sonoridad?: boolean; // false = la mezcla tal cual (sin llevarla a −14 LUFS)
  master?: number; // ganancia de toda la mezcla (1 = 0 dB), antes de los −14 LUFS y del limitador
  limitador?: number; // techo de picos de la mezcla (0-1, p. ej. 0,891); sin él, nada
  version: number;
  nombre: string;
  formato: Formato;
  fps: number;
  cliente: string | null;
  plantilla?: string | null;
  reglasIA?: string[];
  ducking?: boolean;
  look?: string | null;
  modoSubtitulos?: { modo: 'palabra' | 'frase' | 'n-palabras'; palabras: number };
  estilos: { subtitulo: EstiloTexto; titulo: EstiloTexto };
  medios: Record<string, Medio>;
  pistas: Pista[];
  clips: Clip[];
  rango?: { a?: number; b?: number }; // tramo marcado con I y O, para exportar solo eso (shared/exportacion.mjs)
  marcadores?: Marcador[]; // marcas en la regla (M), en orden; no salen en el vídeo
  secuencias?: Secuencia[]; // en el orden de las pestañas; sin poner, una sola (shared/secuencias.mjs)
  secuencia?: string; // la abierta
}
/** Qué se exporta y cómo. */
export interface OpcionesExportar {
  carpeta: string;
  pieza: string;
  fecha: string;
  limpia: boolean;
  rapido: boolean;
  linea: string;
  que?: 'video' | 'audio' | 'foto' | 'srt';
  tramo?: boolean; // solo lo marcado con I y O
  t?: number; // «foto»: el segundo
  sustituir?: boolean; // si ya hay uno con ese nombre, encima (si no, «…-2»)
}
export interface Marcador {
  id: string;
  t: number;
  nombre?: string;
}

/** Lo que se calcula al abrir (no se guarda en el proyecto). */
export interface EstadoMedio {
  urlProxy?: string;
  proxyPct?: number;
  picos?: number[];
  tira?: { url: string; n: number; intervalo: number; ancho: number; alto: number };
  error?: string;
  lookUrl?: Record<string, string>;
  lookPct?: Record<string, number>;
  urlVoz?: string;
  mono?: boolean; // archivo de sonido de un solo canal (se oye el original, sin pasar por ffmpeg)
}

export interface Destino {
  etiqueta: string;
  linea: string;
  carpeta: string;
}

declare global {
  interface Window {
    film2: {
      porAbrir(): Promise<string | null>;
      alAbrirDeFuera(fn: (ruta: string) => void): () => void;
      textoDisponible(): Promise<boolean>;
      textoCache(m: Medio): Promise<Palabra[] | null>;
      transcribir(m: Medio): Promise<Palabra[]>;
      rellenarTexto(m: Medio, desde: number, hasta: number): Promise<Palabra[]>;
      brollIA(datos: { candidatos: { id: string; medio: Medio; rot: number }[]; frases: string; duracion: number; formato: string }): Promise<{ planos?: Record<string, string>; brolls?: { plano: string; en: number; dur: number; desde?: number; por?: string }[] }>;
      alProgresoTexto(fn: (d: { clave: string; pct: number }) => void): () => void;
      looks(): Promise<{ nombre: string; ruta: string; nota?: string }[]>;
      elegirLook(): Promise<string | null>;
      cuboLook(ruta: string): Promise<string | null>;
      proxyLook(id: string, m: Medio, look: string): Promise<boolean>;
      sonidos(): Promise<{ nombre: string; archivos: { nombre: string; ruta: string; url: string }[] }[]>;
      guardarSonido(nombre: string, datos: ArrayBuffer): Promise<{ ruta: string; url: string }>;
      descargarSonido(op: { url: string; desde?: number; hasta?: number; nombre?: string }): Promise<{ ruta: string; url: string; nombre: string }>;
      urlFuente(ruta: string | null): Promise<string | null>;
      proponer(prompt: string): Promise<any>;
      chatEdicion(prompt: string): Promise<any>;
      chatCancelar(): Promise<void>;
      iaDisponible(): Promise<boolean>;
      genEstado(): Promise<EstadoGen>;
      genCoste(op: PedidoGen): Promise<number | null>;
      genGenerar(op: PedidoGen, rutaProyecto: string | null): Promise<{ ruta?: string; error?: string }>;
      genCancelar(): Promise<void>;
      genCuenta(proveedor?: Proveedor): Promise<void>;
      genClave(k: string): Promise<boolean>;
      sonoridad(ruta: string, desde: number, dur: number): Promise<number | null>;
      limpiarVoz(m: Medio, rutaProyecto: string | null): Promise<{ ruta?: string; url?: string; ia?: boolean; error?: string }>;
      plantillas(): Promise<{ global: string[]; plantillas: Plantilla[] }>;
      guardarPlantilla(id: string, cambios: Partial<Plantilla>): Promise<{ ok: boolean; copia: string }>;
      crearPlantilla(plantilla: Partial<Plantilla> & { id: string; nombre: string }): Promise<{ ok: boolean; id: string }>;
      borrarPlantilla(id: string): Promise<{ ok: boolean }>;
      clientesAify(): Promise<{ id: string; nombre: string; redes?: string[] }[]>;
      programar(op: any): Promise<{ ok: boolean; post_id?: string; resumen?: string; error?: string | null }>;
      alProgresoAify(fn: (d: { paso: string }) => void): () => void;
      ordenarElegir(): Promise<string | null>;
      ordenarBuscar(carpeta: string, op: { dias: number | null; nuevos: boolean }): Promise<{ brutos: { ruta: string; tam: number; mtime: number }[]; yaOrdenados: number }>;
      ordenarAnalizar(brutos: any[], op: { frases: boolean }): Promise<any[]>;
      ordenarAgrupar(fichas: any[]): Promise<{ videos: any[]; descartes: any[]; ids: Record<string, string> }>;
      ordenarCopiar(videos: any[]): Promise<{ dir: string; rutas: string[]; proyecto: string }[]>;
      ordenarCancelar(): Promise<void>;
      alProgresoOrden(fn: (d: { fase: string; hecho?: number; total?: number; bytes?: boolean }) => void): () => void;
      alUsb(fn: (d: { nombre: string; ruta: string }) => void): () => void;
      leerProyecto(ruta: string): Promise<string>;
      priorizar(clave: string): Promise<void>;
      reverso(medio: Medio): Promise<string>;
      silueta(medio: Medio, rot: number): Promise<{ url: string; w: number; h: number; fps: number; n: number } | null>;
      fotograma(medio: Medio, t: number): Promise<string | null>;
      fotogramaLook(medio: Medio, t: number, look: string | null): Promise<string | null>;
      caras(lista: { medio: Medio; in: number; dur: number }[]): Promise<({ fotos: number; conCara: number; area: number; max: number } | null)[]>;
      /** Dónde está la cara mayor en el tramo (rectángulo, no quién es), unas 4 veces por segundo. */
      trayectoriaCara(medio: Medio, desde: number, dur: number): Promise<({ t: number; cx: number; cy: number; w: number; h: number } | null)[] | null>;
      /** Sigue un punto de un clip (electron/seguimiento.mjs). null = parado antes de tener nada. */
      seguirPunto(op: { clip: Clip; medio: Medio; fps: number; k0: number; x: number; y: number; radio: number; sentidos: ('delante' | 'atras')[]; desde?: number; hasta?: number }): Promise<{ puntos: PuntoSeguido[]; perdido: { delante?: Perdido; atras?: Perdido }; pega: '' | 'raya' | 'liso' } | null>;
      seguirParar(): Promise<void>;
      alProgresoSeguir(fn: (d: { hecho: number; total: number }) => void): () => void;
      alProgresoCaras(fn: (d: { hecho: number; total: number }) => void): () => void;
      frasesGuardadas(rutas: string[]): Promise<(string | null)[]>;
      proyectos(): Promise<{ ruta: string; nombre: string; formato: Formato; cliente: string | null; plantilla: string | null; modificado: number; duracion: number; brutos: number; secuencias?: number }[]>;
      alMini(fn: (d: { ruta: string; url: string }) => void): () => void;
      hayAutoguardado(): Promise<{ nombre: string; ruta: string | null; guardado: boolean } | null>;
      abrirEnFinder(ruta: string): Promise<string>;
    };
    film: {
      elegirMedios(): Promise<string[]>;
      analizar(ruta: string): Promise<Medio>;
      preparar(id: string, medio: Medio): Promise<boolean>;
      rutaDeArchivo(f: File): string;
      guardar(json: string, ruta?: string | null): Promise<string | null>;
      abrir(): Promise<{ ruta: string; json: string } | null>;
      autoguardar(d: { proyecto: string; ruta: string | null; guardado: boolean; secuencias: string[] | null; nuevas: Record<string, string> }): Promise<true | { faltan: string[] }>;
      recuperar(): Promise<string | null>;
      destinos(): Promise<Destino[]>;
      elegirCarpeta(): Promise<string | null>;
      exportar(p: Proyecto, op: OpcionesExportar): Promise<{ salida: string; biblioteca: string | null }>;
      nombreExportacion(carpeta: string, fecha: string, pieza: string, ext: string): Promise<string>;
      cancelarExportacion(): Promise<boolean>;
      mostrarEnFinder(ruta: string): Promise<void>;
      alProgresoMedio(fn: (d: { id: string } & EstadoMedio) => void): () => void;
      alProgresoExport(fn: (d: { pct: number; paso?: string }) => void): () => void;
      alMenu(fn: (id: string) => void): () => void;
      pantalla(p: 'inicio' | 'editor'): void;
      alTrozos(fn: (d: { activo: boolean; sinEspacio?: boolean; total: number; trozos: { a: number; b: number; listo: boolean; haciendo: boolean }[] }) => void): () => void;
      trozosEstado(): Promise<{ activo: boolean; sinEspacio?: boolean; total: number; trozos: { a: number; b: number; listo: boolean; haciendo: boolean }[] } | undefined>;
      trozosPausar(si: boolean): Promise<void>;
      trozosActivar(si: boolean): Promise<void>;
    };
  }
}

export type TipoGrafico =
  | 'cifra' | 'contador' | 'grafica' | 'comentario' | 'etiqueta' | 'titular' // los primeros (ya no salen en el catálogo)
  | 'emoji'
  | 'flash' | 'flashpersona' | 'destello' | 'muro' | 'orbita' | 'tarjeta' | 'sello' // efectos de un clic
  | 'glitch' | 'zoomgolpe' | 'temblor' | 'latido' | 'pelicula' // efectos de cámara y ambiente
  | 'subarriba' | 'numerogrande' | 'dia' | 'lugar' | 'puntos' | 'featuring' | 'episodio' | 'maquina' | 'oficina' | 'cabeza' | 'terminal' // rótulos de vlog documental
  | 'flashcorte' | 'siluetanegro' | 'siluetaparpadeo' | 'bandas' | 'velonegro' // efectos de vlog documental
  | 'pildora' // etiqueta con icono: un punto que se abre en píldora (hospital, escuelas…)
  | 'tarjetaflotante' // tarjeta casi negra con iconos que se llena línea a línea (estilo Mejuto)
  | 'marcador' // marcador de la semana: etiqueta, valor que sube en sus claves, objetivo y barra
  | 'llamada' // globo de llamada estilo notificación de iOS: llamando…, tiempo y estado final
  | 'diseno' // diseño hecho desde cero en el editor de diseño (grafico.lamina, shared/lamina.mjs)
  | 'lupa' | 'portatil' | 'movil' | 'casa' | 'llave' | 'bombilla' | 'reloj' | 'dinero' | 'ubicacion' | 'check' | 'subida' | 'corazon';
/** Motion graphic: tipo, sus datos (texto, valores…), tamaño y altura en pantalla. */
export interface Grafico {
  tipo: TipoGrafico;
  datos: Record<string, string>;
  escala?: number;
  y?: number;
  fuente?: string; // si no, la suya (serif o palo seco)
  color?: string; // color del texto
  acento?: string; // punto final de la gráfica, palabra destacada del titular, destellos
  fondo?: string; // tarjeta de la gráfica o del comentario
  lamina?: Lamina; // tipo «diseno»: su documento
}

// ── Diseños (shared/lamina.mjs) ───────────────────────────────────────
/** Un diseño: un árbol de nodos sobre un lienzo del tamaño del proyecto (1080 en el lado corto). */
export interface Lamina {
  v: 1;
  ancho: number;
  alto: number;
  nodos: Nodo[]; // de abajo arriba, como se pintan
}
export type TipoNodo = 'marco' | 'grupo' | 'rect' | 'elipse' | 'poligono' | 'estrella' | 'linea' | 'trazado' | 'texto' | 'imagen';
export interface Parada {
  p: number; // 0-1
  color: string; // #RRGGBB
  op?: number;
}
export interface Pintura {
  tipo: 'solido' | 'lineal' | 'radial' | 'angular' | 'imagen';
  color?: string;
  op?: number;
  oculta?: boolean;
  paradas?: Parada[];
  x1?: number; // degradados: de dónde a dónde, en partes de la caja
  y1?: number;
  x2?: number;
  y2?: number;
  medio?: string; // imagen: id del medio del proyecto
  razon?: number; // ancho / alto de la imagen
  ajuste?: 'llenar' | 'encajar' | 'estirar';
  zoom?: number; // llenar: ampliada (1 = lo justo) y hacia dónde
  fx?: number;
  fy?: number;
}
export interface EfectoNodo {
  tipo: 'sombra' | 'interior' | 'desenfoque';
  oculto?: boolean;
  color?: string;
  op?: number;
  x?: number;
  y?: number;
  radio: number; // px del desenfoque
  crece?: number;
}
export interface PasoNodo {
  tipo: TipoEntrada | 'dibuja';
  dur?: number;
  fuerza?: number;
  curva?: PasoEntrada['curva'];
  retraso?: number; // s desde que empieza el diseño (entrada) o antes de que acabe (salida)
}
export type Restriccion = 'ini' | 'fin' | 'ambos' | 'centro' | 'escala';
export interface AutoLayout {
  dir: 'h' | 'v';
  hueco: number;
  relleno: [number, number, number, number]; // arriba, derecha, abajo, izquierda
  eje: 'ini' | 'centro' | 'fin' | 'entre';
  cruz: 'ini' | 'centro' | 'fin';
  ancho: 'fijo' | 'contenido';
  alto: 'fijo' | 'contenido';
}
/** Lo que se anima de un elemento de un diseño: desplazamientos sobre el diseño, y el valor de lo demás (shared/claves-lamina.mjs). */
export type PropNodo = 'mx' | 'my' | 'escala' | 'escalaX' | 'escalaY' | 'giro' | 'opacidad' | 'ancho' | 'alto' | 'radio' | 'relleno' | 'borde' | 'grosor' | 'u0' | 'u1';
export interface ClaveNodo {
  t: number; // segundo del contenido del clip (el clip empieza en su `in`), como en los keyframes de los clips
  v: number | number[] | string;
  curva?: Curva;
}
export interface Nodo {
  id: string;
  tipo: TipoNodo;
  nombre?: string;
  x: number; // esquina de su caja sin girar, en el sistema de su padre
  y: number;
  ancho: number;
  alto: number;
  giro?: number; // grados, alrededor del centro
  espejoX?: boolean;
  espejoY?: boolean;
  opacidad?: number;
  fusion?: string;
  oculto?: boolean;
  bloqueado?: boolean;
  rellenos?: Pintura[]; // de abajo arriba
  bordes?: Pintura[];
  grosor?: number;
  lado?: 'dentro' | 'centro' | 'fuera';
  guion?: number;
  hueco?: number;
  remate?: 'plano' | 'redondo' | 'cuadrado';
  union?: 'pico' | 'redonda' | 'bisel';
  radio?: number | number[];
  efectos?: EfectoNodo[];
  fijaX?: Restriccion; // cómo se pega a su marco cuando cambia de tamaño
  fijaY?: Restriccion;
  llenaX?: boolean; // en un marco con auto layout: ocupa lo que quede
  llenaY?: boolean;
  fijaRazon?: boolean; // al cambiar un lado, el otro lo sigue
  suelto?: boolean; // en un marco con auto layout: no cuenta para la colocación
  anima?: { entra?: PasoNodo; sale?: PasoNodo };
  claves?: Partial<Record<PropNodo, ClaveNodo[]>>; // keyframes (shared/claves-lamina.mjs)
  ancla?: [number, number]; // punto alrededor del que crece y gira con los keyframes, en partes de la caja (sin poner, el centro)
  // marco y grupo
  hijos?: Nodo[];
  recorta?: boolean;
  auto?: AutoLayout;
  escalona?: { paso: number; inverso?: boolean; entra?: PasoNodo; sale?: PasoNodo };
  // figuras
  arco?: { ini: number; barre: number; hueco: number };
  lados?: number;
  puntas?: number;
  interior?: number;
  puntaIni?: string;
  puntaFin?: string;
  trazos?: { cerrado: boolean; puntos: PuntoPluma[] }[]; // en partes de la caja (0 … 1)
  // texto
  texto?: string;
  modo?: 'ancho' | 'alto' | 'fijo'; // ancho automático, alto automático o caja fija
  fuente?: string;
  archivoFuente?: string | null;
  peso?: number;
  cursiva?: boolean;
  tam?: number;
  interlineado?: number; // × el tamaño (sin poner, 1,2)
  espaciado?: number; // em
  alinear?: 'izq' | 'centro' | 'der' | 'justo';
  alinearV?: 'arriba' | 'medio' | 'abajo';
  letras?: 'normal' | 'mayusculas' | 'minusculas';
  subrayado?: boolean;
}
/** Un elemento guardado («Mis elementos»): copias independientes, con las imágenes que lleva. */
export interface ElementoGuardado {
  id: string;
  nombre: string;
  ancho: number;
  alto: number;
  nodos: Nodo[];
  medios: Record<string, Medio>;
  creado: number;
}

export type Entrada = 'desliza' | 'fundido' | 'pop' | 'sube' | 'baja' | 'zoom' | 'encoge' | 'golpe';
export type Salida = 'lados' | 'fundido' | 'sube' | 'baja' | 'encoge' | 'zoom' | 'corte';
/** Animación de un subtítulo: cada palabra entra cuando se dice; el bloque sale al final. */
export type AnimTexto = { entra?: Entrada; sale?: Salida; tEntra?: number; tSale?: number };

/** Vídeo con IA (Higgsfield). */
export type ModeloGen = { id: string; nombre: string; nota: string; resolucion: string; imagen: boolean; formatos: string[] };
export type Proveedor = 'byteplus' | 'higgsfield';
export type ModeloBytePlus = { id: string; nombre: string; nota: string; resolucion: string; precio: number };
export type EstadoGen = { instalado: boolean; sesion?: boolean; creditos?: number; plan?: string; error?: string; modelos: ModeloGen[]; byteplus: { clave: boolean; modelos: ModeloBytePlus[] } };
export type PedidoGen = { proveedor: Proveedor; modelo: string; prompt: string; duracion: number; formato: string; imagen?: string | null };

/** Almacenamiento (electron/almacenamiento.mjs). */
export type CategoriaAlmacen = { id: string; nombre: string; bytes: number; archivos: number; sobran: number; nSobran: number };
export type ArchivoAlmacen = { ruta: string; nombre: string; bytes: number; categoria: string; sub?: string; carpeta?: boolean };
export type ResumenAlmacen = { categorias: CategoriaAlmacen[]; libre: number; total: number; poco: boolean; sobran: ArchivoAlmacen[]; trozosSobran: ArchivoAlmacen[]; proyectos: number; drive: string | null };
export type EspacioDisco = { libre: number; total: number; poco: boolean };
declare global {
  interface Window {
    filmAlmacen: {
      revisar(): Promise<ResumenAlmacen>;
      espacio(): Promise<EspacioDisco>;
      elegirCarpeta(): Promise<string | null>;
      limpiar(tipo: 'medios' | 'trozos', rutas: string[], destino: string | null): Promise<{ hechos: number; bytes: number; errores: string[]; carpeta: string | null; resumen: ResumenAlmacen }>;
      alEspacio(fn: (d: EspacioDisco) => void): () => void;
    };
  }
}

/** Editor de diseño (electron/elementos.mjs). */
declare global {
  interface Window {
    filmDiseno: {
      abierto(si: boolean): void;
      fotoVentana(r: { x: number; y: number; width: number; height: number }): Promise<string | null>;
      elegirImagenes(): Promise<string[]>;
      elegirFuente(): Promise<string | null>;
      elementos(): Promise<ElementoGuardado[]>;
      guardarElemento(e: Omit<ElementoGuardado, 'id' | 'creado'>): Promise<ElementoGuardado>;
      renombrarElemento(id: string, nombre: string): Promise<boolean>;
      borrarElemento(id: string): Promise<boolean>;
    };
  }
}
