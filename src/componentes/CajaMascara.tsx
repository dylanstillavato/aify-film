// Editar una máscara encima del visor: dibujarla arrastrando (rectángulo y elipse) o punto a punto (pluma), y
// después moverla, escalarla, girarla y tocar los puntos y los tiradores de la pluma. Mientras se edita, el
// ratón es suyo (ni la caja de transformar ni el mover reciben nada); Esc, Intro o un clic fuera salen. Un
// paso de deshacer por gesto. La cuenta es la de la exportación: shared/mascaras.mjs.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { contornoMascara, matrizMascara, plumaDePuntos, puntosSanos, puntoTramo, rectPluma, TIPOS_MASCARA, valoresMascara } from '../../shared/mascaras.mjs';
import { FORMATOS } from '../../shared/modelo.mjs';
import { anguloDesde, aplicar, dentro, encadenar, escalarConAsa, esquinasVisibles, IDENTIDAD, invertir } from '../../shared/transformar.mjs';
import { almacen, cambiarSinPaso, marcarPaso, reloj, useEstado } from '../estado';
import { clipEditado, curvaPunto, edicion, fueraMascara, nuevoPunto, ponerMascara, ponerValores, salirMascara, sinPunto, sitioDe } from '../mascaras';
import type { Clip, PuntoPluma } from '../tipos';
import { aceptarTransformar, CURSOR_GIRAR, cursorEscalar, transformar } from './CajaTransformar';

type XY = [number, number];
const redondo = (x: number, d = 6) => Math.round(x * 10 ** d) / 10 ** d;
const TODO = { u0: 0, u1: 1, v0: 0, v1: 1 };
/** Un punto de la pluma arrastrado con sus tiradores: el de llegada, al revés que el de salida. */
const alReves = (bx: number, by: number) => ({ ax: -bx, ay: -by, bx, by });

export function CajaMascara() {
  const raiz = useRef<HTMLDivElement>(null);
  const proyecto = useEstado((e) => e.proyecto);
  const seleccion = useEstado((e) => e.seleccion);
  const est = useSyncExternalStore(edicion.suscribir, edicion.get);
  const libre = useSyncExternalStore(transformar.suscribir, () => transformar.get().activa);
  // Solo con el vídeo parado: el tiempo del cabezal (o −1 reproduciendo).
  const t = useSyncExternalStore(reloj.suscribir, () => (reloj.get().reproduciendo ? -1 : reloj.get().t));
  const [pantalla, setPantalla] = useState(1);
  const [raton, setRaton] = useState<XY | null>(null);

  // Al elegir otra cosa, o si la máscara ya no está (⌘Z), se deja de editar.
  useEffect(() => {
    if (!est) return;
    const c = proyecto.clips.find((x) => x.id === est.clip);
    if (!c || !seleccion.includes(est.clip) || (est.id && !c.mascaras?.some((m) => m.id === est.id))) salirMascara();
  }, [est, proyecto, seleccion]);
  // Una sola caja a la vez: la de transformar se cierra al entrar aquí, y abrirla (⌘T) sale de aquí.
  const abierta = !!est;
  useEffect(() => void (abierta && aceptarTransformar()), [abierta]);
  useEffect(() => void (libre && salirMascara()), [libre]);
  useEffect(() => {
    const el = raiz.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (el.offsetWidth && r.width) setPantalla(r.width / el.offsetWidth);
  });

  const { w: W, h: H } = FORMATOS[proyecto.formato];
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      const x = edicion.get();
      const { pantalla: donde, exportando } = almacen.get();
      if (!x || donde !== 'editor' || exportando || reloj.get().reproduciendo) return;
      if ((e.target as HTMLElement)?.closest?.('input, select, textarea, [contenteditable="true"]')) return;
      const c = clipEditado(reloj.get().t);
      if (!c || e.metaKey || e.ctrlKey) return;
      const parar = () => {
        e.preventDefault();
        e.stopImmediatePropagation();
      };
      const borrar = e.key === 'Backspace' || e.key === 'Delete';
      if (e.key === 'Escape') {
        parar();
        salirMascara();
      } else if (e.key === 'Enter') {
        parar();
        if (x.dibujar !== 'pluma' || !cerrarPluma()) salirMascara();
      } else if (borrar && x.dibujar === 'pluma') {
        parar();
        edicion.set({ ...x, puntos: x.puntos!.slice(0, -1) });
      } else if (borrar && x.id) {
        parar();
        if (x.punto !== undefined) {
          sinPunto(x.clip, x.id, x.punto);
          edicion.set({ ...x, punto: undefined });
        } else fueraMascara(c, x.id);
      } else if (e.key.startsWith('Arrow') && x.id) {
        parar();
        const d = e.shiftKey ? 10 : 1;
        const [dx, dy] = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, -d], ArrowDown: [0, d] }[e.key] as XY;
        mover(c, x.id, dx, dy, true);
      }
    };
    window.addEventListener('keydown', tecla, true);
    return () => window.removeEventListener('keydown', tecla, true);
  }, []);

  /** Lleva el centro de la máscara `dx`, `dy` px del lienzo. */
  function mover(c: Clip, id: string, dx: number, dy: number, paso: boolean, v0?: Record<string, any>) {
    const p = almacen.get().proyecto;
    const { A, base } = sitioDe(p, c, reloj.get().t);
    const v = v0 ?? valoresMascara(c, c.mascaras!.find((m) => m.id === id)!, reloj.get().t - c.start);
    const [x, y] = aplicar(A, v.x * base.bw, v.y * base.bh);
    const q = aplicar(invertir(A)!, x + dx, y + dy);
    ponerValores(c.id, id, { x: redondo(q[0] / base.bw), y: redondo(q[1] / base.bh) }, paso);
  }
  /** Cierra la pluma que se está dibujando (con tres puntos o más). */
  function cerrarPluma() {
    const x = edicion.get();
    const c = clipEditado(reloj.get().t);
    if (!x?.puntos || x.puntos.length < 3 || !c) return false;
    ponerMascara(c.id, 'pluma', plumaDePuntos(x.puntos, sitioDe(almacen.get().proyecto, c, reloj.get().t).base), x.efecto);
    return true;
  }

  const clip = est && t >= 0 && !libre ? clipEditado(t) : undefined;
  if (!clip || !est) return null;
  const { A, base } = sitioDe(proyecto, clip, t);
  const Ai = invertir(A);
  if (!Ai) return null;
  const aPx = (ev: { clientX: number; clientY: number }): XY => {
    const r = raiz.current!.getBoundingClientRect();
    return [((ev.clientX - r.left) / r.width) * W, ((ev.clientY - r.top) / r.height) * H];
  };
  const aLocal = (P: XY) => aplicar(Ai, P[0], P[1]) as XY;
  // Un píxel de pantalla, en px del lienzo.
  const pxPantalla = () => W / (raiz.current?.getBoundingClientRect().width || W);
  const pct = (q: number[]) => ({ left: `${(q[0] / W) * 100}%`, top: `${(q[1] / H) * 100}%` });
  const linea = (pts: number[][]) => pts.map((q) => `${redondo(q[0], 2)},${redondo(q[1], 2)}`).join(' ');

  /** Sigue el ratón hasta soltarlo. `alMover` recibe el punto del lienzo; `alSoltar`, si se ha llegado a mover. */
  const seguir = (ev: React.PointerEvent, alMover: (P: XY, m: PointerEvent, primero: boolean) => void, alSoltar?: (movido: boolean) => void) => {
    ev.stopPropagation();
    ev.preventDefault();
    let movido = false;
    const mm = (m: PointerEvent) => {
      if (!movido && Math.hypot(m.clientX - ev.clientX, m.clientY - ev.clientY) < 3) return;
      const primero = !movido;
      movido = true;
      alMover(aPx(m), m, primero);
    };
    const fin = () => {
      window.removeEventListener('pointermove', mm);
      window.removeEventListener('pointerup', fin);
      window.removeEventListener('pointercancel', fin);
      alSoltar?.(movido);
    };
    window.addEventListener('pointermove', mm);
    window.addEventListener('pointerup', fin);
    window.addEventListener('pointercancel', fin);
  };

  const barra = (que: string, ayuda: string, botones?: React.ReactNode) => (
    <div className="barra-transformar" onPointerDown={(e) => e.stopPropagation()} style={{ transform: `scale(${1 / pantalla})` }}>
      <span title={ayuda}>{que}</span>
      {botones}
      <button title="Dejar de editarla (Intro o Esc)" onClick={salirMascara}>
        Listo
      </button>
    </div>
  );
  const asa = { ['--asa' as string]: `${9 / pantalla}px` };
  const grosor = { strokeWidth: 1.5 / pantalla };

  // ── Dibujar una nueva ─────────────────────────────────────────────
  if (est.dibujar && est.dibujar !== 'pluma') {
    const tipo = est.dibujar;
    const dibujar = (ev: React.PointerEvent) => {
      if (ev.button !== 0) return;
      const P0 = aPx(ev);
      // Recta en la pantalla aunque el clip esté girado.
      const [o, ex] = [aplicar(A, ...aLocal(P0)), aplicar(A, aLocal(P0)[0] + 1, aLocal(P0)[1])];
      const giro = redondo((-Math.atan2(ex[1] - o[1], ex[0] - o[0]) * 180) / Math.PI, 2) + 0;
      const caja = (P: XY, m?: PointerEvent) => {
        let [a, b] = [P0, P];
        let [w, h] = [Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])];
        if (m?.shiftKey) w = h = Math.max(w, h);
        b = [a[0] + w * Math.sign(b[0] - a[0] || 1), a[1] + h * Math.sign(b[1] - a[1] || 1)];
        if (m?.altKey) a = [2 * a[0] - b[0], 2 * a[1] - b[1]];
        const c = aLocal([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
        const largo = (q: XY) => Math.hypot(...(aLocal([(a[0] + b[0]) / 2 + q[0], (a[1] + b[1]) / 2 + q[1]]).map((x, i) => x - c[i]) as XY));
        return { x: redondo(c[0] / base.bw), y: redondo(c[1] / base.bh), ancho: Math.max(0.002, redondo(largo([Math.abs(b[0] - a[0]), 0]) / base.bw)), alto: Math.max(0.002, redondo(largo([0, Math.abs(b[1] - a[1])]) / base.bh)), giro };
      };
      let id = '';
      seguir(
        ev,
        (P, m, primero) => {
          if (primero) id = ponerMascara(clip.id, tipo, caja(P, m), est.efecto);
          else ponerValores(clip.id, id, caja(P, m));
        },
        // Un clic sin arrastrar: una de medio lienzo, ahí mismo.
        (movido) => {
          if (movido) return;
          const d = Math.min(W, H) / 4;
          const v = caja([P0[0] + d, P0[1] + d]);
          const c = aLocal(P0);
          ponerMascara(clip.id, tipo, { ...v, x: redondo(c[0] / base.bw), y: redondo(c[1] / base.bh), ancho: v.ancho * 2, alto: v.alto * 2 }, est.efecto);
        },
      );
    };
    return (
      <div ref={raiz} className="caja-transformar caja-mascara activa dibujar" onPointerDown={dibujar}>
        {barra(`Dibuja ${tipo === 'elipse' ? 'la elipse' : 'el rectángulo'}: arrastra`, '⇧ proporcional, ⌥ desde el centro. Un clic pone una en ese sitio.')}
      </div>
    );
  }

  if (est.dibujar) {
    const puntos = est.puntos ?? [];
    const enPantalla = puntos.map((q) => aplicar(A, q.x, q.y) as XY);
    const cerca = (P: XY) => puntos.length > 2 && Math.hypot(P[0] - enPantalla[0][0], P[1] - enPantalla[0][1]) < 9 * pxPantalla();
    const poner = (ev: React.PointerEvent) => {
      if (ev.button !== 0) return;
      const P = aPx(ev);
      const L = aLocal(P);
      if (cerca(P)) {
        // Sobre el primero: se cierra; arrastrando, con curva.
        return seguir(
          ev,
          (Q) => {
            const [x, y] = aLocal(Q);
            edicion.set({ ...est, puntos: puntos.map((q, i) => (i ? q : { ...q, ax: q.x - x, ay: q.y - y })) });
          },
          () => cerrarPluma(),
        );
      }
      const nuevo = { x: L[0], y: L[1], ax: 0, ay: 0, bx: 0, by: 0 };
      edicion.set({ ...est, puntos: [...puntos, nuevo] });
      seguir(ev, (Q) => {
        const [x, y] = aLocal(Q);
        edicion.set({ ...est, puntos: [...puntos, { ...nuevo, ...alReves(x - L[0], y - L[1]) }] });
      });
    };
    const guia: number[][] = [];
    puntos.forEach((q, i) => {
      if (i) for (let j = 0; j <= 20; j++) guia.push(aplicar(A, ...(puntoTramo(puntos[i - 1], q, j / 20) as XY)));
    });
    const ultimo = puntos[puntos.length - 1];
    const sig = raton && ultimo ? Array.from({ length: 21 }, (_, j) => aplicar(A, ...(puntoTramo(ultimo, { ...(cerca(raton) ? puntos[0] : { x: aLocal(raton)[0], y: aLocal(raton)[1], ax: 0, ay: 0 }) }, j / 20) as XY))) : [];
    return (
      <div ref={raiz} className="caja-transformar caja-mascara activa dibujar" style={asa} onPointerDown={poner} onPointerMove={(ev) => setRaton(aPx(ev))} onPointerLeave={() => setRaton(null)}>
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
          <polyline points={linea(guia)} className="trazo" style={grosor} />
          <polyline points={linea(sig)} className="trazo sigue" style={grosor} />
          {ultimo && <line className="tirador" style={grosor} {...coordenadas(aplicar(A, ultimo.x + ultimo.ax, ultimo.y + ultimo.ay), aplicar(A, ultimo.x + ultimo.bx, ultimo.y + ultimo.by))} />}
        </svg>
        {enPantalla.map((q, i) => (
          <div key={i} className={`punto${!i && raton && cerca(raton) ? ' cierra' : ''}`} style={{ ...pct(q), pointerEvents: 'none' }} />
        ))}
        {barra(
          puntos.length < 3 ? 'Pluma: clic por punto' : 'Clic en el primero: cerrar',
          'Clic: punto. Clic y arrastrar: punto con tiradores. ⌫ quita el último. Intro la cierra. Esc la deja.',
          puntos.length > 2 && (
            <button title="Une el último punto con el primero (Intro)" onClick={cerrarPluma}>
              Cerrar
            </button>
          ),
        )}
      </div>
    );
  }

  // ── Editar la que hay ─────────────────────────────────────────────
  const m = clip.mascaras?.find((x) => x.id === est.id);
  if (!m) return null;
  const local = Math.max(0, t - clip.start);
  const v = valoresMascara(clip, m, local) as Record<string, any>;
  const pluma = m.tipo === 'pluma';
  const Mm = matrizMascara(v, base);
  const G = encadenar(A, Mm);
  const rect = pluma ? rectPluma(v.forma) : TODO;
  const q = esquinasVisibles(G, rect) as XY[];
  const contorno = contornoMascara(m, { ...v, expansion: 0 }, A, base, W, H).puntos as XY[];
  const centro = aplicar(A, v.x * base.bw, v.y * base.bh) as XY;
  const enForma = (P: XY) => {
    const [x, y] = aplicar(invertir(Mm)!, ...aLocal(P));
    return [x, y] as XY;
  };

  /** Un gesto: un paso de deshacer al primer movimiento y luego cambios sin paso, siempre desde donde estaba. */
  const gesto = (ev: React.PointerEvent, cambio: (P: XY, e: PointerEvent) => Record<string, unknown> | null, alSoltar?: (movido: boolean) => void) => {
    if (ev.button !== 0) return;
    // (cada movimiento parte de cómo estaba)
    const antes = almacen.get().proyecto;
    seguir(
      ev,
      (P, e, primero) => {
        const nuevo = cambio(P, e);
        if (primero) marcarPaso();
        cambiarSinPaso(() => antes);
        if (nuevo) ponerValores(clip.id, m.id, nuevo);
      },
      alSoltar,
    );
  };
  const arrastrar = (ev: React.PointerEvent) => {
    const P0 = aPx(ev);
    gesto(ev, (P, e) => {
      let [dx, dy] = [P[0] - P0[0], P[1] - P0[1]];
      if (e.shiftKey) Math.abs(dx) > Math.abs(dy) ? (dy = 0) : (dx = 0);
      const l = aLocal([centro[0] + dx, centro[1] + dy]);
      return { x: redondo(l[0] / base.bw), y: redondo(l[1] / base.bh) };
    });
  };
  const escalar = (i: number, donde: number[]) => (ev: React.PointerEvent) => {
    const P0 = aPx(ev);
    // La caja, en px del contenido en reposo (ahí la máscara no se deforma).
    const pm = { bw: v.ancho * base.bw, bh: v.alto * base.bh, cx: v.x * base.bw, cy: v.y * base.bh, sx: 1, sy: 1, giro: v.giro, hom: IDENTIDAD };
    gesto(ev, (P, e) => {
      const r = escalarConAsa(Mm, pm, rect, i, aLocal([donde[0] + P[0] - P0[0], donde[1] + P[1] - P0[1]]), { proporcional: e.shiftKey, centro: e.altKey });
      return { ancho: Math.max(0.002, redondo(v.ancho * r.fx)), alto: Math.max(0.002, redondo(v.alto * r.fy)), x: redondo(v.x + r.dx / base.bw), y: redondo(v.y + r.dy / base.bh) };
    });
  };
  const girar = (ev: React.PointerEvent) => {
    if (dentro(q, aPx(ev))) return arrastrar(ev);
    const ang = (P: XY) => anguloDesde(v.x * base.bw, v.y * base.bh, aLocal(P));
    const a0 = ang(aPx(ev));
    gesto(ev, (P, e) => {
      let g = v.giro + ((((ang(P) - a0 + 180) % 360) + 360) % 360) - 180;
      if (e.shiftKey) g = Math.round(g / 15) * 15;
      return { giro: redondo(g, 2) };
    });
  };
  const forma = puntosSanos(v.forma) as unknown as PuntoPluma[];
  const conPunto = (i: number, x: Partial<PuntoPluma>) => ({ forma: forma.map((y, j) => (j === i ? (Object.fromEntries(Object.entries({ ...y, ...x }).map(([k, z]) => [k, redondo(z)])) as unknown as PuntoPluma) : y)) });
  const pulsarPunto = (i: number) => (ev: React.PointerEvent) => {
    if (ev.altKey) {
      ev.stopPropagation();
      sinPunto(clip.id, m.id, i);
      return edicion.set({ ...est, punto: undefined });
    }
    edicion.set({ ...est, punto: i });
    const [P0, d] = [aPx(ev), forma[i]];
    const s = aplicar(G, d.x + 0.5, d.y + 0.5);
    gesto(ev, (P) => {
      const [x, y] = enForma([s[0] + P[0] - P0[0], s[1] + P[1] - P0[1]]);
      return conPunto(i, { x: x - 0.5, y: y - 0.5 });
    });
  };
  /** Tirador de llegada ('a') o de salida ('b'): el otro se pone enfrente con su largo; con ⌥, cada uno por su lado. */
  const pulsarTirador = (i: number, lado: 'a' | 'b') => (ev: React.PointerEvent) => {
    const d = forma[i];
    gesto(ev, (P, e) => {
      const [x, y] = enForma(P).map((z) => z - 0.5);
      const n = [x - d.x, y - d.y];
      const otro = lado === 'a' ? [d.bx, d.by] : [d.ax, d.ay];
      const suyo = lado === 'a' ? { ax: n[0], ay: n[1] } : { bx: n[0], by: n[1] };
      // (en px: la caja puede ir más estirada en un eje)
      const [w, h] = [v.ancho * base.bw, v.alto * base.bh];
      const [L, l] = [Math.hypot(otro[0] * w, otro[1] * h), Math.hypot(n[0] * w, n[1] * h)];
      if (e.altKey || L < 1e-6 || l < 1e-6) return conPunto(i, suyo);
      const f = -L / l;
      return conPunto(i, { ...suyo, ...(lado === 'a' ? { bx: n[0] * f, by: n[1] * f } : { ax: n[0] * f, ay: n[1] * f }) });
    });
  };
  /** Clic en el contorno de la pluma: un punto más, y se puede arrastrar ya. */
  const enContorno = (ev: React.PointerEvent) => {
    if (ev.button !== 0) return;
    const P = aPx(ev);
    let mejor = { d: Infinity, i: 0, u: 0 };
    forma.forEach((a, i) => {
      for (let j = 0; j <= 40; j++) {
        const [x, y] = puntoTramo(a, forma[(i + 1) % forma.length], j / 40);
        const s = aplicar(G, x + 0.5, y + 0.5);
        const d = Math.hypot(s[0] - P[0], s[1] - P[1]);
        if (d < mejor.d) mejor = { d, i, u: j / 40 };
      }
    });
    ev.stopPropagation();
    nuevoPunto(clip.id, m.id, mejor.i, Math.min(0.98, Math.max(0.02, mejor.u)));
    edicion.set({ ...est, punto: mejor.i + 1 });
  };

  // Las asas de una pluma van un poco por fuera, para no tapar sus puntos.
  const aparta = (s: number[], de: number[]) => {
    if (!pluma) return s;
    const [dx, dy] = [s[0] - de[0], s[1] - de[1]];
    const l = Math.hypot(dx, dy) || 1;
    const px = (16 * W) / (raiz.current?.getBoundingClientRect().width || W);
    return [s[0] + (dx / l) * px, s[1] + (dy / l) * px];
  };
  const medio = [q.reduce((s, x) => s + x[0], 0) / 4, q.reduce((s, x) => s + x[1], 0) / 4];
  const reales = [...q, ...q.map((x, i) => [(x[0] + q[(i + 1) % 4][0]) / 2, (x[1] + q[(i + 1) % 4][1]) / 2])];
  const asas = reales.map((x) => aparta(x, medio));
  const n = clip.mascaras!.indexOf(m) + 1;
  return (
    <div
      ref={raiz}
      className="caja-transformar caja-mascara activa"
      style={asa}
      onPointerDown={(ev) => {
        if (ev.button !== 0) return;
        if (dentro(q, aPx(ev))) return arrastrar(ev);
        ev.stopPropagation();
        salirMascara();
      }}
    >
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
        <polygon points={linea(asas.slice(0, 4))} className="contenido" style={{ strokeWidth: 1 / pantalla }} />
        <polygon points={linea(contorno)} className="trazo lleno" style={grosor} />
        {pluma && <polygon points={linea(contorno)} className="zona-trazo" style={{ strokeWidth: 12 / pantalla }} onPointerDown={enContorno} />}
        {pluma &&
          forma.flatMap((d, i) =>
            (['a', 'b'] as const).filter((l) => (l === 'a' ? d.ax || d.ay : d.bx || d.by)).map((l) => <line key={`${i}${l}`} className="tirador" style={{ strokeWidth: 1 / pantalla }} {...coordenadas(aplicar(G, d.x + 0.5, d.y + 0.5), aplicar(G, d.x + d[`${l}x`] + 0.5, d.y + d[`${l}y`] + 0.5))} />),
          )}
      </svg>
      {asas.slice(0, 4).map((x, i) => (
        <div key={`g${i}`} className="zona-girar" title="Girar (⇧ de 15 en 15°)" style={{ ...pct(x), cursor: CURSOR_GIRAR }} onPointerDown={girar} />
      ))}
      {asas.map((x, i) => (
        <div
          key={i}
          className="asa"
          title={i < 4 ? 'Escalar (⇧ proporcional, ⌥ desde el centro)' : 'Escalar en un eje (⌥ desde el centro)'}
          style={{ ...pct(x), cursor: cursorEscalar((Math.atan2(x[1] - centro[1], x[0] - centro[0]) * 180) / Math.PI) }}
          onPointerDown={escalar(i, reales[i])}
        />
      ))}
      {pluma &&
        forma.flatMap((d, i) =>
          (['a', 'b'] as const).filter((l) => (l === 'a' ? d.ax || d.ay : d.bx || d.by)).map((l) => <div key={`${i}${l}`} className="punto tira" data-tirador={`${i}${l}`} title="Tirador (⌥: solo este lado)" style={pct(aplicar(G, d.x + d[`${l}x`] + 0.5, d.y + d[`${l}y`] + 0.5))} onPointerDown={pulsarTirador(i, l)} />),
        )}
      {pluma &&
        forma.map((d, i) => (
          <div
            key={i}
            className={`punto${est.punto === i ? ' elegido' : ''}`}
            data-punto={i}
            title="Arrastrar: moverlo · doble clic: esquina o curva · ⌥ + clic o ⌫: quitarlo"
            style={pct(aplicar(G, d.x + 0.5, d.y + 0.5))}
            onPointerDown={pulsarPunto(i)}
            onDoubleClick={(ev) => {
              ev.stopPropagation();
              curvaPunto(clip.id, m.id, i, local);
            }}
          />
        ))}
      {barra(
        `Máscara ${n} · ${TIPOS_MASCARA[m.tipo]}`,
        pluma ? 'Clic en el contorno: un punto más. Doble clic en un punto: esquina o curva. ⌥ + clic o ⌫: quitarlo.' : 'Arrastra dentro para moverla, las asas para escalarla y junto a una esquina para girarla.',
      )}
    </div>
  );
}

const coordenadas = (a: number[], b: number[]) => ({ x1: a[0], y1: a[1], x2: b[0], y2: b[1] });
