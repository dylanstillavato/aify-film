// Filtros de ffmpeg que llegan de fuera. Un look .ffgraph es un trozo de grafo, y ffmpeg tiene filtros que
// escriben archivos (metadata=file, curves=plot…), leen otros (movie…) o abren puertos (zmq). Un look solo
// necesita tratar la imagen: aquí está lo que puede usar. También se comprueba así el grafo entero antes de
// lanzarlo, por si algo de un proyecto acabara metiendo un filtro.

/**
 * Los filtros de un grafo: [{ nombre, args }], con los argumentos ya sin las comillas ni las barras del
 * grafo (lo que de verdad le llega al filtro). Las mismas reglas que av_get_token de ffmpeg.
 */
export function filtrosDe(grafo) {
  const out = [];
  let txt = '';
  let i = 0;
  const cerrar = () => {
    const t = txt.trim();
    txt = '';
    if (!t) return;
    const igual = t.indexOf('=');
    const nombre = (igual < 0 ? t : t.slice(0, igual)).split('@')[0].trim();
    out.push({ nombre, args: igual < 0 ? '' : t.slice(igual + 1) });
  };
  while (i < grafo.length) {
    const x = grafo[i];
    if (x === '\\') {
      txt += grafo[i + 1] ?? '';
      i += 2;
    } else if (x === "'") {
      const j = grafo.indexOf("'", i + 1);
      txt += grafo.slice(i + 1, j < 0 ? undefined : j);
      i = j < 0 ? grafo.length : j + 1;
    } else if (x === ',' || x === ';') {
      cerrar();
      i++;
    } else if (x === '[') {
      // Una etiqueta ([in], [b]…): lo de antes acaba ahí.
      cerrar();
      const j = grafo.indexOf(']', i);
      i = j < 0 ? grafo.length : j + 1;
    } else {
      txt += x;
      i++;
    }
  }
  cerrar();
  return out;
}

/** Las opciones de un filtro: [{ clave (null si va por su sitio), valor }]. */
export function opcionesDe(args) {
  const out = [];
  let txt = '';
  const cerrar = () => {
    const m = /^\s*(\/?[A-Za-z0-9_]+)\s*=/.exec(txt);
    out.push(m ? { clave: m[1], valor: txt.slice(m[0].length) } : { clave: null, valor: txt });
    txt = '';
  };
  for (let i = 0; i < args.length; i++) {
    const x = args[i];
    if (x === '\\') txt += args[++i] ?? '';
    else if (x === "'") {
      const j = args.indexOf("'", i + 1);
      txt += args.slice(i + 1, j < 0 ? undefined : j);
      i = j < 0 ? args.length : j;
    } else if (x === ':') cerrar();
    else txt += x;
  }
  if (args) cerrar();
  return out;
}

const DE_LOOK = new Set(
  (
    'null copy format setsar setdar setpts settb fps setparams setrange split overlay blend tblend mix mergeplanes extractplanes alphaextract alphamerge premultiply unpremultiply maskedmerge ' +
    'scale crop pad hflip vflip transpose rotate lenscorrection perspective shear zoompan ' +
    'lut3d lut1d haldclut lut lutrgb lutyuv lut2 curves eq hue colorbalance colorchannelmixer colorlevels colortemperature colorcontrast colorcorrect colorize colorhold colorkey chromakey chromahold colorspace colormatrix grayworld greyedge ' +
    'huesaturation vibrance exposure monochrome negate normalize selectivecolor pseudocolor tonemap histeq limiter elbg deband gradfun ' +
    'unsharp cas smartblur gblur boxblur avgblur dblur varblur yaepblur sab bilateral convolution sobel prewitt edgedetect hqdn3d nlmeans atadenoise vaguedenoiser dctdnoiz owdenoise fftdnoiz removegrain median erosion dilation ' +
    'noise vignette rgbashift chromashift chromanr amplify lagfun tmix fade drawbox drawgrid geq color gradients nullsrc loop trim swapuv shuffleplanes pixelize w3fdif yadif bwdif'
  ).split(' '),
);
// Opciones que son un archivo (o que lo escriben) en filtros que sí valen.
const DE_ARCHIVO = new Set(['file', 'filename', 'f', 'psfile', 'plot', 'textfile', 'fontfile', 'stats_file', 'log_path', 'eval_file']);
const LUT = /^\/.*\.(cube|3dl|dat|m3d|csp)$/i;

/** Lanza un error si el look usa algo más que tratar la imagen. Devuelve la misma cadena. */
export function comprobarLook(cadena) {
  if (cadena.length > 64 * 1024) throw new Error('Este look es demasiado largo.');
  for (const { nombre, args } of filtrosDe(cadena)) {
    if (!DE_LOOK.has(nombre)) throw new Error(`Este look usa «${nombre.slice(0, 40)}», que no es un filtro de imagen: no se puede poner.`);
    const esLut = nombre === 'lut3d' || nombre === 'lut1d';
    const ops = opcionesDe(args);
    ops.forEach(({ clave, valor }, k) => {
      if (esLut && (clave === 'file' || (clave === null && k === 0))) {
        if (!LUT.test(valor.trim())) throw new Error('El LUT de este look tiene que ser un archivo .cube con su ruta entera.');
        return;
      }
      // («/opción=archivo» lee el valor de un archivo; en curves, lo que va por su sitio puede llegar a `plot`)
      if (clave !== null && (clave.startsWith('/') || DE_ARCHIVO.has(clave))) throw new Error(`Este look usa un archivo en «${nombre}»: no se puede poner.`);
      if (nombre === 'curves' && clave === null && k > 0) throw new Error('Este look usa «curves» sin decir el nombre de cada curva: no se puede poner.');
    });
  }
  return cadena;
}

// Filtros que @Film no usa nunca y que tocan archivos, la red o cargan código.
const PROHIBIDOS = new Set(
  ('movie amovie metadata ametadata zmq azmq ladspa lv2 frei0r frei0r_src drawtext subtitles vidstabdetect vidstabtransform deshake signature removelogo find_rect cover_rect ' +
    'psnr ssim ssim360 xpsnr identity msad vmafmotion libvmaf arnndn sofalizer firequalizer dnn_processing dnn_classify dnn_detect derain sr ocr qrencode qrencodesrc openclsrc program_opencl coreimage coreimagesrc graphmonitor agraphmonitor').split(' '),
);

/** Último repaso al grafo entero antes de dárselo a ffmpeg. Devuelve el mismo texto. */
export function comprobarGrafo(grafo) {
  for (const { nombre } of filtrosDe(grafo)) if (PROHIBIDOS.has(nombre)) throw new Error(`El montaje mete en ffmpeg un filtro que @Film no usa («${nombre}»). No se exporta.`);
  return grafo;
}

/**
 * Un texto (una ruta) como valor de una opción dentro de un grafo. ffmpeg lo lee dos veces, el grafo y luego el
 * filtro: con comillas solo se salvaba de la primera, y una carpeta con un apóstrofo o dos puntos no abría.
 */
export function valorGrafo(x) {
  const opcion = String(x).replace(/[\\':]/g, '\\$&');
  return opcion.replace(/[\\'[\],;]/g, '\\$&').replace(/^\s|\s$/g, '\\$&');
}
