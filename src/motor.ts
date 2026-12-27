import { FORMATOS } from '../shared/modelo.mjs';
import { localDeFuente } from '../shared/modelo.mjs';
import { agotada } from '../shared/secuencias.mjs';
import { idSano } from '../shared/sanear.mjs';
// Motor de la vista previa.
//
// Cada pista tiene dos reproductores: el del clip activo y el del siguiente, ya cargado
// y parado en su primer fotograma, para que el corte sea limpio incluso en los jump cuts
// del mismo archivo. Mientras suena, manda el SONIDO de la voz: el reloj lee su tiempo y
// el resto (vídeos, música) le sigue; así el audio nunca se recoloca ni se corta aunque el
// Mac vaya cargado. Sin voz bajo el cabezal manda el reloj. Si el activo aún no puede
// reproducir al arrancar, el reloj espera.

import { colorNeutro, encuadreEn, esConstante, factorConstante, fin, fuenteEn, valorEn, velocidadEn } from '../shared/modelo.mjs';
import { cssMedio, matrizElementoMedio } from '../shared/transformar.mjs';
import { cfgVentana, estadoVentana, k1080 } from '../shared/ventana.mjs';
import { desenfoqueTodo, zonaEn, zonasDe } from '../shared/desenfoque.mjs';
import { anguloVineta, cromaticoPx, hayTrato, matrizTrato, paradasVineta } from '../shared/documental.mjs';
import { audioDe, despertarAudio } from './audioPrevia';
import { pistasQueSuenan, vocesQueBajanMusica } from '../shared/mezcla.mjs';
import { aplicarMezcla } from './mezclaPrevia';
import { LienzoLut, cubo, cuboRoto, esCubo } from './lutVivo';
import { fuentePieza, mezclaEn, negroEn, piezaEn, piezasPista } from '../shared/transiciones.mjs';
import { LienzoBorroso } from './borrosoVisor';
import { marcha } from './marcha';
import { porPista } from '../shared/ventana-linea.mjs';
import { crearGrupo, FondoVisor } from './fondoVisor';
import { crearMarco, movido, vestirMarco, type Movido } from './movimientoVisor';
import { conOpacidad, esAjuste, hayPila } from '../shared/pila.mjs';
import { FiltroPila, fusionVista, opacidadVista, opacoVista } from './pilaVisor';
import type { Clip, EstadoMedio, Medio, Proyecto } from './tipos';

interface Ranura {
  el: HTMLMediaElement;
  marco: HTMLElement | null; // entrada, salida y zoom de la escena (src/movimientoVisor.ts)
  fondo?: FondoVisor | null; // fondo del clip (src/fondoVisor.ts)
  borroso?: LienzoBorroso; // desenfoque de movimiento (src/borrosoVisor.ts)
  lut?: LienzoLut | null; // lienzo con el LUT en directo (vídeo con un look .cube)
  pila?: FiltroPila; // sus efectos, mientras dura un encadenado (cada lado lleva los suyos)
  clipId: string | null;
  src: string;
  objetivo: number | null;
}

const reversos = new Map<string, string | null>();
/** URL del medio dado la vuelta (null mientras se prepara o si falla). */
function urlReverso(m: Medio | undefined): string | undefined {
  if (!m) return undefined;
  const r = reversos.get(m.clave);
  if (r !== undefined) return r || undefined;
  reversos.set(m.clave, null);
  window.film2
    .reverso(m)
    .then((u) => reversos.set(m.clave, u))
    .catch(() => {});
  return undefined;
}

/**
 * Segundo del bruto para el vídeo. Parado, el del principio del fotograma del montaje y 1 ms más:
 * justo en el borde, el redondeo (29,52 − 29,32 = 0,19999…) dejaba en el visor el fotograma
 * anterior del bruto y no el que sale en la exportación.
 */
function fuenteQuieta(c: Clip, local: number, fps: number, reproduciendo: boolean) {
  if (reproduciendo) return fuentePieza(c, local, fps);
  const f = Math.floor(local * fps + 1e-4) / fps;
  return fuentePieza(c, f, fps) + 0.001;
}

class MotorPista {
  ranuras: Ranura[];
  /** Tiempo del montaje según el sonido de esta pista (si es la maestra y está sonando). */
  tiempoMaestro: number | null = null;
  img: HTMLImageElement | null = null;
  lutImg: LienzoLut | null = null;
  marcoImg: HTMLElement | null = null;
  fondoImg: FondoVisor | null = null;
  borrosoImg: LienzoBorroso | null = null;
  /** Envoltura de los medios de la pista: lleva el tratamiento del clip activo (filtro y viñeta). */
  envoltura: HTMLDivElement | null = null;
  vineta: HTMLDivElement | null = null;
  svg: SVGSVGElement | null = null;
  tratoClave = '';
  /** Fondo de la ventana flotante (color o el plano desenfocado), detrás de la envoltura. */
  fondoVentana: HTMLDivElement | null = null;
  lienzoFondo: HTMLCanvasElement | null = null;
  /** Zonas desenfocadas del clip activo (encima de los medios, dentro de la envoltura). */
  capaZonas: HTMLDivElement | null = null;
  /** Todo lo de la pista (ventana y medios): lleva la pila de efectos y la opacidad del clip activo. */
  caja: HTMLDivElement | null = null;
  pila: FiltroPila | null = null;
  efectosClave = '';
  constructor(
    public pistaId: string,
    public esVideo: boolean,
    capaPista: HTMLElement | null,
  ) {
    let capa = capaPista;
    if (esVideo && capaPista) {
      this.caja = document.createElement('div');
      this.caja.style.cssText = 'position:absolute;inset:0;pointer-events:none';
      capaPista.appendChild(this.caja);
      this.pila = new FiltroPila(`pila-${pistaId}`);
      this.envoltura = document.createElement('div');
      this.envoltura.className = 'capa-trato';
      this.envoltura.style.cssText = 'position:absolute;inset:0;overflow:hidden';
      this.caja.appendChild(this.envoltura);
      capa = this.envoltura;
    }
    const crear = () => {
      const grupo = esVideo && capa ? crearGrupo(capa) : null;
      const marco = grupo ? crearMarco(grupo) : null;
      const el = esVideo ? document.createElement('video') : document.createElement('audio');
      el.preload = 'auto';
      el.crossOrigin = 'anonymous';
      if (esVideo) {
        const v = el as HTMLVideoElement;
        v.muted = true;
        v.playsInline = true;
        v.className = 'capa-medio';
        v.style.opacity = '0';
        marco?.appendChild(v);
      }
      const r: Ranura = { el, marco, fondo: grupo ? new FondoVisor(grupo) : null, clipId: null, src: '', objetivo: null };
      if (marco) {
        const l = new LienzoLut();
        if (l.disponible) {
          l.canvas.className = 'capa-medio';
          l.canvas.style.opacity = '0';
          marco.appendChild(l.canvas);
          r.lut = l;
        }
      }
      el.addEventListener('seeked', () => {
        if (r.objetivo !== null && Math.abs(el.currentTime - r.objetivo) > 0.02) el.currentTime = r.objetivo;
        r.objetivo = null;
      });
      return r;
    };
    this.ranuras = [crear(), crear()];
    if (esVideo && capa) {
      this.img = document.createElement('img');
      this.img.className = 'capa-medio';
      this.img.style.opacity = '0';
      const grupo = crearGrupo(capa);
      this.fondoImg = new FondoVisor(grupo);
      this.marcoImg = crearMarco(grupo);
      this.marcoImg.appendChild(this.img);
      const l = new LienzoLut();
      if (l.disponible) {
        l.canvas.className = 'capa-medio';
        l.canvas.style.opacity = '0';
        this.marcoImg.appendChild(l.canvas);
        this.lutImg = l;
      }
      this.vineta = document.createElement('div');
      this.vineta.style.cssText = 'position:absolute;inset:0;pointer-events:none;display:none';
      this.vineta.dataset.vineta = '';
      capa.appendChild(this.vineta);
      this.capaZonas = document.createElement('div');
      this.capaZonas.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:3;display:none';
      capa.appendChild(this.capaZonas);
    }
    if (esVideo && capaPista && this.envoltura) {
      this.fondoVentana = document.createElement('div');
      this.fondoVentana.style.cssText = 'position:absolute;inset:0;pointer-events:none;display:none;overflow:hidden';
      this.lienzoFondo = document.createElement('canvas');
      this.lienzoFondo.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:none';
      this.fondoVentana.appendChild(this.lienzoFondo);
      this.caja!.insertBefore(this.fondoVentana, this.envoltura);
    }
  }

  /**
   * Ventana flotante y desenfoque del clip activo (shared/ventana.mjs, shared/desenfoque.mjs), en el
   * segundo de su fotograma (como la exportación): la envoltura se encoge a su sitio con las
   * esquinas recortadas y encima de su fondo; las zonas, con backdrop-filter sobre los medios.
   * `el` = lo que se ve del clip (vídeo, lienzo del LUT o imagen), para el fondo desenfocado.
   */
  private efectos(c: Clip | null, t: number, p: Proyecto, W: number, H: number, el: CanvasImageSource | null, m: Medio | undefined) {
    const env = this.envoltura;
    if (!env) return;
    const capa = env.parentElement as HTMLElement | null;
    const k = capa ? anchoDe(capa) / W : 0;
    const K = k1080(W, H);
    const local = c ? Math.floor(t * p.fps + 1e-4) / p.fps - c.start : 0;
    // Desenfoque: el clip entero y las zonas.
    const zonas = c ? zonasDe(c) : [];
    const todo = c ? desenfoqueTodo(c) : 0;
    const cz = this.capaZonas;
    if (cz) {
      if (!c || !k || (!zonas.length && !(todo > 0.05))) {
        if (cz.style.display !== 'none') cz.style.display = 'none';
      } else {
        cz.style.display = 'block';
        const fuente = fuenteEn(c, Math.max(0, local));
        const lista: { x: number; y: number; w: number; h: number; r: number; f: number }[] = [];
        if (todo > 0.05) lista.push({ x: 0, y: 0, w: W, h: H, r: 0, f: todo * K });
        for (const z of zonas) {
          const r = zonaEn(z, fuente);
          // Con keyframes, las esquinas crecen con la zona (desde su primer keyframe), como la exportación.
          const ks = Array.isArray(z.claves) && z.claves.length > 1 ? [...z.claves].sort((a, b) => a.t - b.t) : null;
          lista.push({ x: r.x * W, y: r.y * H, w: r.w * W, h: r.h * H, r: z.radio * K, f: z.fuerza * K, ...(ks ? { ex: r.w / Math.max(1e-6, ks[0].w), ey: r.h / Math.max(1e-6, ks[0].h) } : {}) } as any);
        }
        while (cz.children.length < lista.length) {
          const d = document.createElement('div');
          d.style.cssText = 'position:absolute;pointer-events:none';
          cz.appendChild(d);
        }
        [...cz.children].forEach((d0, i) => {
          const d = d0 as HTMLDivElement;
          const z = lista[i] as any;
          if (!z) {
            d.style.display = 'none';
            return;
          }
          d.style.display = 'block';
          d.style.left = `${z.x * k}px`;
          d.style.top = `${z.y * k}px`;
          d.style.width = `${z.w * k}px`;
          d.style.height = `${z.h * k}px`;
          d.style.borderRadius = z.ex ? `${z.r * z.ex * k}px / ${z.r * z.ey * k}px` : `${z.r * k}px`;
          const bf = `blur(${(z.f * k).toFixed(2)}px)`;
          if (d.style.backdropFilter !== bf) d.style.backdropFilter = bf;
        });
      }
    }
    // Ventana flotante.
    const v = c ? cfgVentana(c) : null;
    const fondo = this.fondoVentana;
    if (!v || !c || !k) {
      if (this.efectosClave) {
        env.style.transform = '';
        env.style.transformOrigin = '';
        env.style.clipPath = '';
        env.style.opacity = '';
        env.style.background = '';
        if (fondo) fondo.style.display = 'none';
        this.efectosClave = '';
      }
      return;
    }
    const e = estadoVentana(local, c.dur, v, W, H);
    const g = e.geo;
    const rl = (g.radio / g.escala) * k; // radio en px de la envoltura sin encoger
    const clave = `${e.contenido.x}|${e.contenido.y}|${e.escala}|${e.a}|${rl}|${v.barra}`;
    if (clave !== this.efectosClave) {
      this.efectosClave = clave;
      env.style.transformOrigin = '0 0';
      env.style.transform = `translate(${(e.contenido.x * k).toFixed(3)}px, ${(e.contenido.y * k).toFixed(3)}px) scale(${e.escala.toFixed(6)})`;
      env.style.clipPath = v.barra ? `inset(0 round 0 0 ${rl.toFixed(3)}px ${rl.toFixed(3)}px)` : `inset(0 round ${rl.toFixed(3)}px)`;
      env.style.opacity = e.a < 0.999 ? String(e.a) : '';
      env.style.background = '#000';
    }
    if (!fondo || !this.lienzoFondo) return;
    fondo.style.display = 'block';
    const lf = this.lienzoFondo;
    if (v.fondo === 'desenfoque') {
      fondo.style.background = '#000';
      lf.style.display = 'block';
      // A media resolución (el desenfoque no lo nota y cuesta la cuarta parte).
      const q = 0.5;
      const cw = Math.max(2, Math.round(W * k * q));
      const ch = Math.max(2, Math.round(H * k * q));
      if (lf.width !== cw || lf.height !== ch) {
        lf.width = cw;
        lf.height = ch;
      }
      const g2 = lf.getContext('2d');
      if (g2 && el && m?.ancho) {
        const enc = encuadreEn(c, Math.max(0, local));
        const { M, ew, eh } = matrizElementoMedio(m, enc, W, H, k * q);
        g2.setTransform(1, 0, 0, 1, 0, 0);
        g2.clearRect(0, 0, cw, ch);
        const filtros = [colorNeutro(c.color) ? '' : `url(#color-${c.id})`, `blur(${(v.desenfoque * K * k * q).toFixed(2)}px)`, v.oscurece > 0 ? `brightness(${(1 - v.oscurece).toFixed(3)})` : ''].filter(Boolean).join(' ');
        g2.filter = filtros;
        g2.setTransform(M[0], M[3], M[1], M[4], M[2], M[5]);
        try {
          g2.drawImage(el, 0, 0, ew, eh);
        } catch {
          /* el vídeo aún no tiene fotograma */
        }
        g2.setTransform(1, 0, 0, 1, 0, 0);
      }
      // El trato de la pista (B/N, rojo…) también en el fondo, como en la exportación.
      if (lf.style.filter !== env.style.filter) lf.style.filter = env.style.filter;
    } else {
      lf.style.display = 'none';
      fondo.style.background = v.fondo === 'ninguno' ? 'transparent' : v.fondo === 'color' ? v.color : '#1C1C1F';
    }
  }

  /**
   * Tratamiento del clip activo en la vista previa, después del encuadre (como la exportación):
   * B/N, rojo y oscuro en una feColorMatrix; aberración cromática con feConvolveMatrix (borde que
   * da la vuelta, como np.roll y rgbashift=edge=wrap) y la viñeta como degradado negro encima.
   */
  private tratar(c: Clip | null, W: number, local = 0) {
    const env = this.envoltura;
    if (!env) return;
    const t = c && hayTrato(c.trato) ? c.trato! : null;
    const k = anchoDe(env) / W;
    const angulo = t ? anguloVineta(t, (encuadreEn(c!, local) as Clip).escala ?? 1, (encuadreEn(c!, 0) as Clip).escala ?? 1) : 0;
    const clave = t ? `${c!.id}|${JSON.stringify(t)}|${k.toFixed(4)}|${angulo.toFixed(4)}` : '';
    if (clave === this.tratoClave) return;
    this.tratoClave = clave;
    if (!t) {
      env.style.filter = '';
      if (this.vineta) this.vineta.style.display = 'none';
      return;
    }
    const id = `trato-${idSano(this.pistaId)}`; // va dentro de innerHTML
    if (!this.svg) {
      this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      this.svg.setAttribute('width', '0');
      this.svg.setAttribute('height', '0');
      this.svg.style.position = 'absolute';
      env.parentElement?.appendChild(this.svg);
    }
    const m = matrizTrato(t);
    const partes: string[] = [];
    if (m) partes.push(`<feColorMatrix type="matrix" values="${m.map((f) => `${f[0]} ${f[1]} ${f[2]} 0 ${f[3]}`).join(' ')} 0 0 0 1 0" />`);
    if (t.cromatico) {
      // Rojo corrido +d y azul −d, y la media de 5 copias corridas de −2p a +2p (todo en px de pantalla).
      const { d, p } = cromaticoPx(t, W);
      const canal = (i: number, desp: number) => {
        const taps = [-2, -1, 0, 1, 2].map((j) => Math.round((desp + j * p) * k));
        const r = Math.max(...taps.map(Math.abs));
        const nucleo = Array.from({ length: 2 * r + 1 }, () => 0);
        // SVG: RESULT(x) = Σ SRC(x − targetX + J)·k[orden − 1 − J] → SRC(x − s) cae en J = r − s.
        for (const s of taps) nucleo[2 * r - (r - s)] += 0.2;
        const fila = [0, 0, 0, 0].map((_, j) => (j === i ? 1 : 0));
        const mat = [0, 1, 2].map((q) => (q === i ? fila.concat(0) : [0, 0, 0, 0, 0])).flat().concat([0, 0, 0, 1, 0]).join(' ');
        return `<feColorMatrix in="base" type="matrix" values="${mat}" result="c${i}" /><feConvolveMatrix in="c${i}" order="${2 * r + 1} 1" kernelMatrix="${nucleo.join(' ')}" targetX="${r}" targetY="0" edgeMode="wrap" preserveAlpha="true" result="o${i}" />`;
      };
      partes.push(`<feOffset dx="0" dy="0" result="base" />`);
      partes.push(canal(0, d), canal(1, 0), canal(2, -d));
      partes.push(`<feComposite in="o0" in2="o1" operator="arithmetic" k2="1" k3="1" result="rg" /><feComposite in="rg" in2="o2" operator="arithmetic" k2="1" k3="1" />`);
    }
    this.svg.innerHTML = partes.length ? `<filter id="${id}" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">${partes.join('')}</filter>` : '';
    env.style.filter = partes.length ? `url(#${id})` : '';
    if (this.vineta) {
      if (t.vineta) {
        const stops = paradasVineta(angulo).map(([u, a]) => `rgba(0,0,0,${a.toFixed(4)}) ${(u * 100).toFixed(2)}%`);
        this.vineta.style.background = `radial-gradient(circle farthest-corner at 50% 50%, ${stops.join(', ')})`;
        this.vineta.dataset.paradas = JSON.stringify(paradasVineta(angulo)); // para la capa de la persona
        this.vineta.style.display = 'block';
      } else this.vineta.style.display = 'none';
    }
  }

  /**
   * Pila de efectos, opacidad y modo de fusión (shared/pila.mjs), después de todo lo demás del clip. En un
   * encadenado cada lado lleva la suya, en el grupo de su reproductor.
   */
  private efectosPila(p: Proyecto, c: Clip | null, t: number, W: number, H: number, encadenado: boolean) {
    const caja = this.caja;
    if (!caja) return;
    const poner = (el: HTMLElement, k: 'filter' | 'opacity' | 'mixBlendMode', v: string) => el.style[k] !== v && (el.style[k] = v as any);
    const solo = c && !encadenado ? c : null;
    poner(caja, 'filter', solo ? this.pila!.poner(p, solo, t, anchoDe(caja), W, H, opacoVista(p, solo, p.medios[solo.medio])) : '');
    poner(caja, 'opacity', solo ? opacidadVista(p, solo, t) : '');
    poner(caja.parentElement!, 'mixBlendMode', c ? fusionVista(p, this.pistaId, t) : '');
    if (encadenado) return;
    for (const r of this.ranuras) if (r.pila) this.vestirGrupo(r, '', '', '');
  }
  private vestirGrupo(r: Ranura, filtro: string, opacidad: string, z: string) {
    const g = r.marco?.parentElement;
    if (!g || (!filtro && !r.pila)) return;
    if (!filtro) {
      r.pila?.quitar();
      r.pila = undefined;
    }
    g.style.filter = filtro;
    g.style.opacity = opacidad;
    g.style.zIndex = z;
  }

  /** ¿El look del clip se pone en directo (LUT .cube en WebGL) en vez de con su proxy con color? */
  private lutVivo(c: Clip | null) {
    return !!c?.look && esCubo(c.look) && !cuboRoto(c.look) && (this.esVideo ? !!this.ranuras[0].lut : !!this.lutImg);
  }

  /**
   * Enseña la ranura con su encuadre: el vídeo tal cual o, con un LUT en directo, su lienzo (el
   * vídeo sigue sonando y descodificando debajo, invisible). false si el LUT aún no ha llegado.
   */
  private mostrar(r: Ranura, c: Clip, opacidad: number, z: string, enc: Clip, m: Medio | undefined, W: number, H: number, brillo: number, mov: Movido | null, lado: { p: Proyecto; t: number } | null = null) {
    if (lado && r.marco && (hayPila(c) || conOpacidad(c))) {
      // En un encadenado, los efectos y la mezcla van en su grupo: primero los efectos y luego la mezcla.
      r.pila ??= new FiltroPila(`pila-${this.pistaId}-${this.ranuras.indexOf(r)}`);
      const f = r.pila.poner(lado.p, c, lado.t, anchoDe(r.marco), W, H, opacoVista(lado.p, c, m));
      this.vestirGrupo(r, f || 'none', String(+(opacidad * Number(opacidadVista(lado.p, c, lado.t) || 1)).toFixed(4)), z || '0');
      if (opacidad > 0) opacidad = 1;
    }
    const v = r.el as HTMLVideoElement;
    vestirMarco(r.marco, mov, r.marco ? anchoDe(r.marco) / W : 0, z);
    // Con fondo, la mezcla de un encadenado es de los dos a la vez (el clip y su fondo).
    const conFondo = (el: CanvasImageSource) => {
      if (!c.fondo) return r.fondo?.quitar();
      r.fondo?.pintar(c, m, el, W, H, { op: mov?.op, mezcla: opacidad, brillo, z });
      if (opacidad > 0) opacidad = 1;
    };
    if (this.lutVivo(c) && r.lut) {
      const cb = cubo(c.look!);
      const ok = !!cb && v.readyState >= 2 && r.lut.pintar(v, cb);
      v.style.opacity = '0';
      conFondo(r.lut.canvas);
      r.lut.canvas.style.opacity = ok ? String(opacidad) : '0';
      r.lut.canvas.style.zIndex = z;
      colocarMedio(r.lut.canvas, enc, m, W, H, brillo, c.radio ? encuadreEn(c, 0) : enc, mov?.M);
      return ok || opacidad === 0;
    }
    if (r.lut) r.lut.canvas.style.opacity = '0';
    conFondo(v);
    v.style.opacity = String(opacidad);
    v.style.zIndex = z;
    colocarMedio(v, enc, m, W, H, brillo, c.radio ? encuadreEn(c, 0) : enc, mov?.M);
    return true;
  }

  /** Desenfoque de movimiento del clip de la ranura (lo que se ve ya está colocado). */
  private desenfocar(r: Ranura, p: Proyecto, c: Clip, local: number, W: number, H: number) {
    if (!c.obturador || !r.marco) return void r.borroso?.quitar();
    (r.borroso ??= new LienzoBorroso(r.marco)).poner(p, c, p.medios[c.medio], this.lutVivo(c) && r.lut ? r.lut.canvas : (r.el as HTMLVideoElement), local, W, H);
  }

  private buscar(r: Ranura, t: number) {
    if (r.el.seeking) r.objetivo = t;
    else r.el.currentTime = t;
  }

  private cargar(r: Ranura, c: Clip, url: string, t: number) {
    if (r.src !== url) {
      r.el.src = url;
      r.src = url;
    }
    r.clipId = c.id;
    this.buscar(r, t);
  }

  private cachePiezas: { clips: Clip[] | null; lista: Clip[] } = { clips: null, lista: [] };
  /** Clips de la pista (en vídeo, con los fundidos resueltos), recalculados solo si cambian. */
  private piezas(p: Proyecto): Clip[] {
    if (this.cachePiezas.clips !== p.clips) {
      const propios = (porPista(p.clips).get(this.pistaId) ?? []).slice();
      this.cachePiezas = { clips: p.clips, lista: this.esVideo ? piezasPista(propios.filter((c) => !esAjuste(p.medios[c.medio])), p.medios, p.fps) : propios.sort((a, b) => a.start - b.start) };
    }
    return this.cachePiezas.lista;
  }

  /** Devuelve false si el activo no está listo para reproducir (el reloj espera). */
  actualizar(p: Proyecto, med: Record<string, EstadoMedio>, t: number, reproduciendo: boolean, oculta: boolean, muda: boolean, ganancia = 1, maestra = false): boolean {
    this.tiempoMaestro = null;
    const { w: W, h: H } = FORMATOS[p.formato];
    const clips = this.piezas(p);
    // Fundidos (shared/transiciones.mjs): en un encadenado se ven los dos lados a la vez, B encima
    // con la opacidad de la mezcla; con negro, el clip se oscurece (brightness, como fade de ffmpeg).
    const pieza = piezaEn(clips, t) as (Clip & { fundido?: { a: Clip; b: Clip } }) | null;
    let activo: Clip | null = pieza?.fundido ? pieza.fundido.a : pieza;
    if (activo && agotada(activo, p.medios[activo.medio], t)) activo = null; // la secuencia de dentro ya se ha acabado
    const extra: Clip | null = pieza?.fundido ? pieza.fundido.b : null;
    const mezcla = extra && pieza ? mezclaEn(pieza, t - pieza.start, p.fps) : 0;
    const brillo = activo && this.esVideo ? 1 - negroEn(activo, t - activo.start, p.fps) : 1;
    const proxima = clips.find((c) => c.start > t + 1e-4 && c.start - t < 4 && c !== pieza) as (Clip & { fundido?: { a: Clip; b: Clip } }) | undefined;
    const siguiente: Clip | null = extra || (proxima?.fundido ? proxima.fundido.b : proxima) || null;
    // Con color: el proxy con el look aplicado, en cuanto está listo.
    // Audio al revés: el mismo medio dado la vuelta (se prepara la primera vez que hace falta).
    const url = (c: Clip | null) =>
      c
        ? !this.esVideo && c.audio?.reverso
          ? urlReverso(p.medios[c.medio])
          : (!this.esVideo && p.medios[c.medio]?.vozLimpia && med[c.medio]?.urlVoz) || (c.look && !this.lutVivo(c) && med[c.medio]?.lookUrl?.[c.look]) || med[c.medio]?.urlProxy
        : undefined;
    const tipoActivo = activo ? p.medios[activo.medio]?.tipo : null;
    let listo = true;
    if (this.esVideo) this.tratar(oculta ? null : activo, W, activo ? Math.max(0, Math.min(activo.dur, t - activo.start)) : 0);

    // Imagen fija
    if (this.img) {
      if (activo && tipoActivo === 'imagen' && url(activo) && !oculta) {
        if (this.img.src !== url(activo)) this.img.src = url(activo)!;
        const enc = encuadreEn(activo, t - activo.start);
        const mov = movido(p, activo, p.medios[activo.medio], t - activo.start, W, H);
        vestirMarco(this.marcoImg, mov, this.marcoImg ? anchoDe(this.marcoImg) / W : 0);
        if (activo.fondo) this.fondoImg?.pintar(activo, p.medios[activo.medio], this.lutVivo(activo) && this.lutImg ? this.lutImg.canvas : this.img, W, H, { op: mov?.op, brillo });
        else this.fondoImg?.quitar();
        if (this.lutVivo(activo) && this.lutImg) {
          const cb = cubo(activo.look!);
          const ok = !!cb && this.img.complete && this.lutImg.pintar(this.img, cb);
          if (!ok) listo = false;
          this.img.style.opacity = '0';
          this.lutImg.canvas.style.opacity = ok ? '1' : '0';
          colocarMedio(this.lutImg.canvas, enc, p.medios[activo.medio], W, H, brillo, activo.radio ? encuadreEn(activo, 0) : enc, mov?.M);
        } else {
          this.img.style.opacity = '1';
          if (this.lutImg) this.lutImg.canvas.style.opacity = '0';
          colocarMedio(this.img, enc, p.medios[activo.medio], W, H, brillo, activo.radio ? encuadreEn(activo, 0) : enc, mov?.M);
        }
        if (activo.obturador && this.marcoImg) (this.borrosoImg ??= new LienzoBorroso(this.marcoImg)).poner(p, activo, p.medios[activo.medio], this.lutVivo(activo) && this.lutImg ? this.lutImg.canvas : this.img, t - activo.start, W, H);
        else this.borrosoImg?.quitar();
      } else {
        vestirMarco(this.marcoImg, null, 0);
        this.fondoImg?.quitar();
        this.borrosoImg?.quitar();
        this.img.style.opacity = '0';
        if (this.lutImg) this.lutImg.canvas.style.opacity = '0';
      }
    }

    const usaMedio = (c: Clip | null) => !!c && p.medios[c.medio]?.tipo !== 'imagen' && !!url(c);
    let rActivo: Ranura | null = null;
    // Al revés, el archivo dado la vuelta avanza hacia delante desde D − (in + dur).
    const real = activo;
    if (activo && !this.esVideo && activo.audio?.reverso) activo = { ...activo, in: Math.max(0, (p.medios[activo.medio]?.duracion ?? 0) - activo.in - activo.dur) };
    if (usaMedio(activo)) {
      // Con velocidad (constante o con claves), el bruto avanza a otro ritmo: el vídeo y su sonido
      // a la vez, el sonido sin cambiar el tono.
      const esperado = this.esVideo ? fuenteQuieta(activo!, t - activo!.start, p.fps, reproduciendo) : fuenteEn(activo!, t - activo!.start);
      const ritmo = (esConstante(real) ? factorConstante(real) : velocidadEn(real!, t - real!.start)) * Math.max(1, marcha.get()); // con L, ×2, ×4…
      rActivo = this.ranuras.find((r) => r.clipId === activo!.id) || this.ranuras.find((r) => r.clipId !== siguiente?.id) || this.ranuras[0];
      // También si cambia la URL del mismo clip (proxy rehecho tras limpiarlo, o el de color ya listo).
      if (rActivo.clipId !== activo!.id || rActivo.src !== url(activo)) this.cargar(rActivo, activo!, url(activo)!, esperado);
      const el = rActivo.el;
      if (el.readyState < 2 || el.seeking) listo = false;
      // Fotograma congelado: el vídeo se queda quieto en su fotograma aunque se esté reproduciendo.
      const quieto = !!real?.congelado;
      if (!quieto && Math.abs(el.playbackRate - ritmo) > 0.01) {
        el.preservesPitch = true; // la voz acelerada o lenta, sin cambiar de tono
        el.playbackRate = Math.min(16, Math.max(0.0625, ritmo));
      }
      if (reproduciendo && !quieto) {
        const desvio = Math.abs(el.currentTime - esperado);
        if (el.paused) {
          if (desvio > 0.05) this.buscar(rActivo, esperado);
          el.play().catch(() => {});
        } else if (maestra) {
          // La maestra no se recoloca (eso es lo que cortaba el sonido); solo si has saltado a otro sitio.
          if (desvio > 0.6) this.buscar(rActivo, esperado);
          else if (!el.seeking && el.readyState >= 2) this.tiempoMaestro = activo!.start + localDeFuente(activo!, el.currentTime);
        } else if (desvio > (this.esVideo ? 0.2 : 0.3)) this.buscar(rActivo, esperado);
      } else {
        if (!el.paused) el.pause();
        if (Math.abs(el.currentTime - esperado) > 1 / (2 * p.fps)) this.buscar(rActivo, esperado);
      }
      if (this.esVideo) {
        if (!this.mostrar(rActivo, activo!, oculta ? 0 : 1, extra ? '1' : '', encuadreEn(activo!, t - activo!.start), p.medios[activo!.medio], W, H, brillo, movido(p, activo!, p.medios[activo!.medio], t - activo!.start, W, H), extra ? { p, t } : null)) listo = false;
        this.desenfocar(rActivo, p, activo!, t - activo!.start, W, H);
      } else {
        el.muted = muda;
        // Fundidos de entrada y salida del clip.
        const local = t - activo!.start;
        const fe = activo!.fundidoEntra ? Math.min(1, Math.max(0, local / activo!.fundidoEntra)) : 1;
        const fs = activo!.fundidoSale ? Math.min(1, Math.max(0, (activo!.dur - local) / activo!.fundidoSale)) : 1;
        // Volumen con keyframes: el de este instante (en el segundo del bruto de verdad).
        const sReal = fuenteEn(real!, local);
        const vol = real!.claves?.volumen?.length ? valorEn(real!, 'volumen', sReal) : (real!.volumen ?? 1);
        const g = muda ? 0 : vol * ganancia * fe * fs;
        const grafo = audioDe(el, this.pistaId);
        if (grafo) grafo.aplicar(real, sReal, g, !!med[real!.medio]?.mono && rActivo.src !== med[real!.medio]?.urlVoz);
        else el.volume = Math.max(0, Math.min(1, g));
        if (reproduciendo) despertarAudio();
      }
    }
    // Lado B del encadenado: en la otra ranura, a su tiempo y encima con la mezcla.
    let rExtra: Ranura | null = null;
    if (extra && this.esVideo && usaMedio(extra)) {
      rExtra = this.ranuras.find((r) => r !== rActivo && r.clipId === extra.id) || this.ranuras.find((r) => r !== rActivo) || null;
      if (rExtra) {
        const local = t - extra.start;
        const esperadoB = fuenteQuieta(extra, local, p.fps, reproduciendo);
        // Sin tirador, el primer fotograma de B se queda quieto hasta que le toca.
        const quieto = !!(extra as any)._congela && local < (extra as any)._congela / p.fps;
        if (rExtra.clipId !== extra.id || rExtra.src !== url(extra)) this.cargar(rExtra, extra, url(extra)!, esperadoB);
        const el = rExtra.el;
        // B con su velocidad (constante o con claves), como el clip activo.
        const ritmoB = velocidadEn(extra, Math.max(0, local - ((extra as any)._congela || 0) / p.fps)) * Math.max(1, marcha.get());
        if (Math.abs(el.playbackRate - ritmoB) > 0.01) el.playbackRate = Math.min(16, Math.max(0.0625, ritmoB));
        const desvio = Math.abs(el.currentTime - esperadoB);
        if (reproduciendo && !quieto) {
          if (el.paused) {
            if (desvio > 0.05) this.buscar(rExtra, esperadoB);
            el.play().catch(() => {});
          } else if (desvio > 0.2) this.buscar(rExtra, esperadoB);
        } else {
          if (!el.paused) el.pause();
          if (desvio > 1 / (2 * p.fps)) this.buscar(rExtra, esperadoB);
        }
        this.mostrar(rExtra, extra, oculta ? 0 : mezcla, '2', encuadreEn(extra, local), p.medios[extra.medio], W, H, 1, movido(p, extra, p.medios[extra.medio], local, W, H), { p, t });
        this.desenfocar(rExtra, p, extra, local, W, H);
      }
    }
    if (this.esVideo) {
      const vis = oculta ? null : real;
      let el: CanvasImageSource | null = null;
      if (vis && tipoActivo === 'imagen') el = this.lutVivo(vis) && this.lutImg ? this.lutImg.canvas : this.img;
      else if (vis && rActivo) el = this.lutVivo(vis) && rActivo.lut ? rActivo.lut.canvas : (rActivo.el as HTMLVideoElement);
      this.efectos(vis, t, p, W, H, el, vis ? p.medios[vis.medio] : undefined);
      this.efectosPila(p, vis, t, W, H, !!extra);
    }
    for (const r of this.ranuras) {
      if (r === rActivo || r === rExtra) continue;
      vestirMarco(r.marco, null, 0);
      r.fondo?.quitar();
      r.borroso?.quitar();
      if (!r.el.paused) r.el.pause();
      if (this.esVideo) {
        (r.el as HTMLVideoElement).style.opacity = '0';
        if (r.lut) r.lut.canvas.style.opacity = '0';
      }
      if (usaMedio(siguiente) && r.clipId !== siguiente!.id && !this.ranuras.some((o) => o.clipId === siguiente!.id)) {
        this.cargar(r, siguiente!, url(siguiente)!, siguiente!.in);
      }
    }
    return listo;
  }

  destruir() {
    for (const r of this.ranuras) {
      r.el.pause();
      r.el.removeAttribute('src');
      r.el.load();
      r.el.remove();
    }
    this.img?.remove();
    for (const r of this.ranuras) r.lut?.canvas.remove();
    this.lutImg?.canvas.remove();
    for (const r of this.ranuras) r.marco?.parentElement?.remove();
    this.marcoImg?.parentElement?.remove();
    this.pila?.quitar();
    for (const r of this.ranuras) r.pila?.quitar();
    this.caja?.remove();
  }
}

/** Ancho en px de cada capa del visor (sin leer el diseño en cada fotograma). */
const anchos = new WeakMap<HTMLElement, number>();
const observador = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver((es) => es.forEach((e) => anchos.set(e.target as HTMLElement, (e.target as HTMLElement).clientWidth)));
function anchoDe(capa: HTMLElement) {
  let w = anchos.get(capa);
  if (w === undefined) {
    w = capa.clientWidth;
    anchos.set(capa, w);
    observador?.observe(capa);
  }
  return w;
}

/**
 * Coloca el medio en el lienzo: llena el lienzo (como la exportación), con su zoom, posición,
 * giro, volteos y la transformación libre (giro libre, estirado, perspectiva, recorte). El
 * elemento mide lo que el bruto entero a tamaño de cubrir el lienzo y una sola matrix3d lo
 * lleva a su sitio: la misma matriz que usa la exportación (shared/transformar.mjs). `post` = lo que
 * lo mueve ya colocado (entrada, salida, zoom de la escena).
 */
export function colocarMedio(el: HTMLElement, c: Clip, m: Medio | undefined, W: number, H: number, brillo = 1, ref: Clip = c, post: number[] | null = null) {
  const capa = el.parentElement;
  if (!capa || !m?.ancho || !m?.alto) return;
  const k = anchoDe(capa) / W;
  if (!k) return;
  const css = cssMedio(m, c, W, H, k, ref, post);
  el.style.inset = 'auto';
  el.style.left = '0px';
  el.style.top = '0px';
  el.style.width = `${css.ancho}px`;
  el.style.height = `${css.alto}px`;
  el.style.transformOrigin = '0 0';
  // Color manual: filtro SVG del clip (lo pinta <DefsColor/> en el visor).
  // Fundido con negro: después del color (como fade en la exportación).
  const filtro = [colorNeutro(c.color) ? '' : `url(#color-${c.id})`, brillo < 1 ? `brightness(${Math.max(0, brillo).toFixed(4)})` : ''].filter(Boolean).join(' ');
  if (el.style.filter !== filtro) el.style.filter = filtro;
  if (el.style.transform !== css.transform) el.style.transform = css.transform;
  if (el.style.clipPath !== css.clip) el.style.clipPath = css.clip;
}

export class Motor {
  /** Todas las pistas enseñan su fotograma (para las fotos del visor; listo solo mira la maestra). */
  completo = true;
  private pistas = new Map<string, MotorPista>();
  /** Tiempo que marca el sonido maestro en este fotograma (null = manda el reloj). */
  tiempoMaestro: number | null = null;
  constructor(private capas: (pistaId: string) => HTMLElement | null) {}

  actualizar(p: Proyecto, med: Record<string, EstadoMedio>, t: number, reproduciendo: boolean): boolean {
    const vivas = new Set(p.pistas.map((x) => x.id));
    for (const [id, mp] of this.pistas) {
      if (!vivas.has(id) || !p.pistas.find((x) => x.id === id && x.tipo !== 'texto')) {
        mp.destruir();
        this.pistas.delete(id);
      }
    }
    let listo = true;
    let completo = true;
    // Pista maestra: la primera de voz con un clip sonando bajo el cabezal (si no, la primera de audio).
    const clipsDe = porPista(p.clips);
    const activaEn = (id: string) => !!clipsDe.get(id)?.some((c) => c.medio && t >= c.start && t < fin(c));
    const audios = p.pistas.filter((x) => x.tipo === 'audio');
    const maestra = (audios.find((x) => x.papel === 'voz' && activaEn(x.id)) || audios.find((x) => activaEn(x.id)))?.id ?? null;
    this.tiempoMaestro = null;
    // Música por debajo de la voz (como el ducking de la exportación).
    const { suenan, bajan } = this.queSuena(p);
    const vozActiva = bajan.some((id) => !!clipsDe.get(id)?.some((c) => t >= c.start && t < fin(c)));
    aplicarMezcla(p);
    for (const pista of p.pistas) {
      if (pista.tipo === 'texto') continue;
      let mp = this.pistas.get(pista.id);
      if (!mp) {
        mp = new MotorPista(pista.id, pista.tipo === 'video', pista.tipo === 'video' ? this.capas(pista.id) : null);
        this.pistas.set(pista.id, mp);
      }
      const ganancia = pista.papel === 'musica' && vozActiva ? 0.32 : 1;
      // El vídeo que tarda en cargar no frena al sonido: solo cuenta para arrancar si no hay maestra.
      const ok = mp.actualizar(p, med, t, reproduciendo, !!pista.oculta, !suenan.has(pista.id), ganancia, pista.id === maestra);
      if (!ok && (!maestra || pista.id === maestra)) listo = false;
      if (!ok) completo = false;
      if (pista.id === maestra) this.tiempoMaestro = mp.tiempoMaestro;
    }
    this.completo = completo;
    return listo;
  }

  private sonando: { pistas: Proyecto['pistas'] | null; ducking?: boolean; suenan: Set<string>; bajan: string[] } = { pistas: null, suenan: new Set(), bajan: [] };
  /** Pistas que suenan (silencio y solo) y voces que bajan la música (shared/mezcla.mjs), sin rehacerlo en cada fotograma. */
  private queSuena(p: Proyecto) {
    if (this.sonando.pistas !== p.pistas || this.sonando.ducking !== p.ducking)
      this.sonando = { pistas: p.pistas, ducking: p.ducking, suenan: new Set(pistasQueSuenan(p).map((x) => x.id)), bajan: vocesQueBajanMusica(p).map((x) => x.id) };
    return this.sonando;
  }

  destruir() {
    for (const mp of this.pistas.values()) mp.destruir();
    this.pistas.clear();
  }
}
