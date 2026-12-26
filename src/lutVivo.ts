// LUT .cube en directo en la vista previa: el fotograma del proxy pasa por el mismo LUT 3D que la
// exportación (lut3d de ffmpeg, interpolación tetraédrica) en un shader de WebGL2. Así no hace
// falta un proxy aparte por cada look (cientos de MB por bruto) y el color sale al momento.
// Los looks .ffgraph (grafos de ffmpeg) siguen con su proxy con color.

import { leerCubo } from '../shared/cubo.mjs';

export interface Cubo {
  n: number;
  datos: Float32Array; // RGB, el rojo varía más rápido (orden del archivo .cube)
  min: number[];
  max: number[];
}

const cubos = new Map<string, Cubo | null | 'cargando'>();
const avisos = new Set<() => void>();
export const esCubo = (look?: string | null) => !!look && look.toLowerCase().endsWith('.cube');
let webgl2: boolean | null = null;
/** ¿Se puede poner el LUT en directo? (WebGL2 con texturas 3D). */
export function hayLutVivo() {
  if (webgl2 === null) webgl2 = typeof document !== 'undefined' && !!document.createElement('canvas').getContext('webgl2');
  return webgl2;
}
/** Un look .cube no necesita proxy con color: se pone en directo. */
export const lookEnDirecto = (look?: string | null) => esCubo(look) && hayLutVivo();

/** El cubo del look, o null si aún no ha llegado (lo pide y avisa al llegar). */
export function cubo(look: string): Cubo | null {
  const c = cubos.get(look);
  if (c && c !== 'cargando') return c;
  if (c === undefined) {
    cubos.set(look, 'cargando');
    window.film2
      .cuboLook(look)
      .then((txt) => cubos.set(look, txt ? leerCubo(txt) : null))
      .catch(() => cubos.set(look, null))
      .finally(() => avisos.forEach((f) => f()));
  }
  return null;
}
/** true si el look es un .cube que no se ha podido leer (entonces se usa el proxy con color). */
export const cuboRoto = (look: string) => cubos.get(look) === null;
export const cubosPendientes = () => [...cubos.values()].filter((c) => c === 'cargando').length;
if (typeof window !== 'undefined') (window as any).__cubosPendientes = cubosPendientes;

const VERT = `#version 300 es
in vec2 p;
void main() { gl_Position = vec4(p, 0.0, 1.0); }`;

// Tetraédrica como interp_tetrahedral de vf_lut3d.c (mismos seis casos y pesos).
const FRAG = `#version 300 es
precision highp float;
precision highp sampler3D;
uniform sampler2D vid;
uniform sampler3D lut;
uniform int n1;
uniform vec3 escala;
uniform vec3 minimo;
uniform float alto;
out vec4 color;
vec3 L(int r, int g, int b) { return texelFetch(lut, ivec3(r, g, b), 0).rgb; }
void main() {
  vec4 c = texelFetch(vid, ivec2(int(gl_FragCoord.x), int(alto - 1.0 - gl_FragCoord.y)), 0);
  vec3 s = clamp((c.rgb - minimo) * escala, 0.0, float(n1));
  ivec3 a = ivec3(floor(s));
  ivec3 b = min(a + 1, ivec3(n1));
  vec3 d = s - vec3(a);
  vec3 c000 = L(a.x, a.y, a.z);
  vec3 c111 = L(b.x, b.y, b.z);
  vec3 o;
  if (d.r > d.g) {
    if (d.g > d.b) {
      o = (1.0 - d.r) * c000 + (d.r - d.g) * L(b.x, a.y, a.z) + (d.g - d.b) * L(b.x, b.y, a.z) + d.b * c111;
    } else if (d.r > d.b) {
      o = (1.0 - d.r) * c000 + (d.r - d.b) * L(b.x, a.y, a.z) + (d.b - d.g) * L(b.x, a.y, b.z) + d.g * c111;
    } else {
      o = (1.0 - d.b) * c000 + (d.b - d.r) * L(a.x, a.y, b.z) + (d.r - d.g) * L(b.x, a.y, b.z) + d.g * c111;
    }
  } else {
    if (d.b > d.g) {
      o = (1.0 - d.b) * c000 + (d.b - d.g) * L(a.x, a.y, b.z) + (d.g - d.r) * L(a.x, b.y, b.z) + d.r * c111;
    } else if (d.b > d.r) {
      o = (1.0 - d.g) * c000 + (d.g - d.b) * L(a.x, b.y, a.z) + (d.b - d.r) * L(a.x, b.y, b.z) + d.r * c111;
    } else {
      o = (1.0 - d.g) * c000 + (d.g - d.r) * L(a.x, b.y, a.z) + (d.r - d.b) * L(b.x, b.y, a.z) + d.b * c111;
    }
  }
  color = vec4(clamp(o, 0.0, 1.0), c.a);
}`;

/** Un lienzo que pinta un <video> (o <img>) a través de un LUT. */
export class LienzoLut {
  canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext | null;
  private prog: WebGLProgram | null = null;
  private texVid: WebGLTexture | null = null;
  private texLut: WebGLTexture | null = null;
  private lutDe: Cubo | null = null;
  /** Lo último pintado y desde cuándo es lo mismo: parado, el mismo fotograma no se vuelve a subir a la gráfica. */
  private ultimo = { que: '', desde: 0 };
  private u: Record<string, WebGLUniformLocation | null> = {};

  constructor() {
    this.canvas = document.createElement('canvas');
    this.gl = this.canvas.getContext('webgl2', { premultipliedAlpha: false, preserveDrawingBuffer: true, antialias: false });
    const gl = this.gl;
    if (!gl) return;
    const sh = (tipo: number, src: string) => {
      const s = gl.createShader(tipo)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return s;
    };
    const p = gl.createProgram()!;
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VERT));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      this.gl = null;
      return;
    }
    this.prog = p;
    gl.useProgram(p);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(p, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    for (const k of ['vid', 'lut', 'n1', 'escala', 'minimo', 'alto']) this.u[k] = gl.getUniformLocation(p, k);
    this.texVid = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texVid);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    this.texLut = gl.createTexture();
    gl.uniform1i(this.u.vid, 0);
    gl.uniform1i(this.u.lut, 1);
  }

  get disponible() {
    return !!this.gl;
  }

  /** Pinta el fotograma actual de `fuente` con el LUT `c`. false si no ha podido. */
  pintar(fuente: HTMLVideoElement | HTMLImageElement, c: Cubo): boolean {
    (this.canvas as any).__fuente = fuente;
    const gl = this.gl;
    if (!gl || !this.prog) return false;
    const w = fuente instanceof HTMLVideoElement ? fuente.videoWidth : fuente.naturalWidth;
    const h = fuente instanceof HTMLVideoElement ? fuente.videoHeight : fuente.naturalHeight;
    if (!w || !h) return false;
    if (!(fuente instanceof HTMLVideoElement) || (fuente.paused && !fuente.seeking)) {
      const que = `${fuente.src}|${w}x${h}|${fuente instanceof HTMLVideoElement ? fuente.currentTime : ''}`;
      const ahora = performance.now();
      if (que !== this.ultimo.que || this.lutDe !== c) this.ultimo = { que, desde: ahora };
      // Medio segundo de margen: tras una búsqueda, el fotograma bueno puede llegar un poco después que su tiempo.
      else if (ahora - this.ultimo.desde > 500) return true;
    } else this.ultimo.que = '';
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    gl.viewport(0, 0, w, h);
    if (this.lutDe !== c) {
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_3D, this.texLut);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST]]) gl.texParameteri(gl.TEXTURE_3D, k, v);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGB32F, c.n, c.n, c.n, 0, gl.RGB, gl.FLOAT, c.datos);
      gl.uniform1i(this.u.n1, c.n - 1);
      gl.uniform3f(this.u.escala, (c.n - 1) / (c.max[0] - c.min[0]), (c.n - 1) / (c.max[1] - c.min[1]), (c.n - 1) / (c.max[2] - c.min[2]));
      gl.uniform3f(this.u.minimo, c.min[0], c.min[1], c.min[2]);
      this.lutDe = c;
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texVid);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    try {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, fuente);
    } catch {
      return false;
    }
    gl.uniform1f(this.u.alto, h);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return true;
  }
}

/** Avisa cuando llega algún cubo (para volver a pintar). */
export function alLlegarCubo(f: () => void) {
  avisos.add(f);
  return () => avisos.delete(f);
}

/**
 * Lo que se ve de una pista: el lienzo con el LUT (si lo hay) o el vídeo tal cual, con su tamaño y
 * el segundo del proxy. Para recortar a la persona encima con el mismo color que el fondo.
 */
export function fuenteVisible(capa: Element | null | undefined): { el: CanvasImageSource; vw: number; vh: number; t: number } | null {
  if (!capa) return null;
  for (const x of capa.querySelectorAll('canvas.capa-medio') as NodeListOf<HTMLCanvasElement>) {
    const f = (x as any).__fuente;
    if (x.style.opacity === '1' && f instanceof HTMLVideoElement && f.readyState >= 2 && x.width) return { el: x, vw: x.width, vh: x.height, t: f.currentTime };
  }
  for (const v of capa.querySelectorAll('video') as NodeListOf<HTMLVideoElement>) {
    if (v.style.opacity === '1' && v.readyState >= 2) return { el: v, vw: v.videoWidth, vh: v.videoHeight, t: v.currentTime };
  }
  return null;
}
