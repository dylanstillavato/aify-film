// Por dónde pasa el elemento elegido con sus keyframes de sitio: la línea, un punto por fotograma (juntos, va despacio)
// y cada keyframe, que se arrastra. Y su punto de anclaje, alrededor del que gira y crece, que también se mueve.
import { useSyncExternalStore } from 'react';
import * as L from '../../../shared/lamina.mjs';
import * as P from '../../../shared/pose-lamina.mjs';
import { ed, enVivo, finGesto, paso } from '../../lamina';
import { ahoraL, alFotograma, fpsL, iniL, posada, relojL, tiempo, tolL } from '../../lineaLamina';
import type { Lamina, Nodo } from '../../tipos';

type XY = [number, number];
type Seguir = (ev: React.PointerEvent, alMover: (P: XY, m: PointerEvent, d: XY) => void, alSoltar?: (movido: boolean, m: PointerEvent) => void, umbral?: number) => void;

export function Trayectoria({ id, v, seguir, moviendo }: { id: string; v: { x: number; y: number; z: number }; seguir: Seguir; moviendo: boolean }) {
  const l = useSyncExternalStore(ed.suscribir, () => ed.get().l);
  const moverAncla = useSyncExternalStore(tiempo.suscribir, () => tiempo.get().ancla);
  const t = useSyncExternalStore(relojL.suscribir, relojL.get);
  const lp = posada(l);
  const n = L.buscar(l, id) as Nodo | null;
  if (!n || (!n.claves && !n.ancla && !moverAncla)) return null;
  // El punto de anclaje se ve si hace algo; solo se coge con Y (si no, taparía el centro, que es por donde se arrastra).
  const conAncla = moverAncla || !!n.ancla || ['giro', 'escala', 'escalaX', 'escalaY', 'ancho', 'alto'].some((p) => L.tieneClave(n, p));
  const S = ([x, y]: number[]): XY => [x * v.z + v.x, y * v.z + v.y];
  const tr = P.trayectoria(l, lp, id, fpsL());
  const T = iniL() + t;
  const [cx, cy] = S(P.centroGiro(lp, [id]));

  const arrastrarPunto = (ev: React.PointerEvent, tk: number) => {
    if (ev.button !== 0) return;
    ev.stopPropagation();
    const l0 = ed.get().l;
    const lp0 = posada(l0);
    let hecho = false;
    seguir(
      ev,
      (_P, m, [dx, dy]) => {
        if (!hecho) paso();
        hecho = true;
        if (m.shiftKey) Math.abs(dx) > Math.abs(dy) ? (dy = 0) : (dx = 0);
        enVivo(P.moverTrayectoria(l0, lp0, id, tk, dx, dy, 1e-4) as Lamina);
      },
      // Un clic sin arrastrar lleva el cabezal a ese keyframe.
      (movido) => (movido ? finGesto() : relojL.set(alFotograma(tk - iniL()))),
    );
  };
  const arrastrarAncla = (ev: React.PointerEvent) => {
    if (ev.button !== 0) return;
    ev.stopPropagation();
    const l0 = ed.get().l;
    const lp0 = posada(l0);
    let hecho = false;
    seguir(
      ev,
      (Q, m) => {
        if (!hecho) paso();
        hecho = true;
        enVivo(P.ponerAnclaEn(l0, lp0, id, Q, ahoraL(l0), m.metaKey ? 0 : 7 / v.z) as Lamina);
      },
      (movido) => movido && finGesto(),
    );
  };
  return (
    <>
      {tr && (
        <g className="lm-trayectoria">
          <polyline className="fuera" points={tr.linea.map((p) => S(p).map((x) => x.toFixed(1)).join(',')).join(' ')} />
          <polyline points={tr.linea.map((p) => S(p).map((x) => x.toFixed(1)).join(',')).join(' ')} />
          {tr.porFotograma && !moviendo && tr.linea.slice(1, -1).map((p, i) => <circle key={i} className="fotograma" cx={S(p)[0]} cy={S(p)[1]} r={1.3} />)}
          {tr.claves.map((k, i) => {
            const [x, y] = S(k.p);
            const aqui = Math.abs(k.t - T) < tolL();
            // El que cae justo donde está el elemento ahora, siendo de otro instante, no se coge: se arrastra el elemento.
            const tapa = !aqui && Math.hypot(x - cx, y - cy) < 7;
            return (
              <rect key={i} data-asa={tapa ? undefined : `trayecto${i}`} className={aqui ? 'aqui' : ''} x={x - 4} y={y - 4} width={8} height={8} onPointerDown={(ev) => arrastrarPunto(ev, k.t)}>
                <title>Keyframe de posición: arrástralo (⇧ en línea recta)</title>
              </rect>
            );
          })}
        </g>
      )}
      {!moviendo && conAncla && (
        <g data-asa={moverAncla ? 'ancla' : undefined} className={`lm-ancla${moverAncla ? ' activa' : ''}`} onPointerDown={arrastrarAncla}>
          <circle cx={cx} cy={cy} r={8} className="zona" />
          <path className="fuera" d={`M${cx - 7} ${cy}H${cx + 7}M${cx} ${cy - 7}V${cy + 7}`} />
          <circle className="fuera" cx={cx} cy={cy} r={3.5} />
          <path d={`M${cx - 7} ${cy}H${cx + 7}M${cx} ${cy - 7}V${cy + 7}`} />
          <circle cx={cx} cy={cy} r={3.5} />
          <title>Punto de anclaje: alrededor de él gira y crece. Arrástralo (se pega a las esquinas y al centro; con ⌘, no)</title>
        </g>
      )}
    </>
  );
}
