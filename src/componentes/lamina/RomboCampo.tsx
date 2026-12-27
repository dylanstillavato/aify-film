// El rombo de un campo que se puede animar: vacío (sin keyframes), con borde amarillo (animado) o lleno (hay uno en el
// cabezal). Pulsarlo lo pone o lo quita; con keyframes, las flechas van al anterior y al siguiente.
import { useSyncExternalStore } from 'react';
import * as L from '../../../shared/lamina.mjs';
import * as P from '../../../shared/pose-lamina.mjs';
import { alternarRombo, irAVecina } from '../../clavesLamina';
import { ed } from '../../lamina';
import { iniL, relojL, tolL } from '../../lineaLamina';
import type { Nodo, PropNodo } from '../../tipos';

/** `ids`: los nodos (sin decirlos, los elegidos). */
export function RomboCampo({ props, ids }: { props: PropNodo[]; ids?: string[] }) {
  const l = useSyncExternalStore(ed.suscribir, () => ed.get().l);
  const sel = useSyncExternalStore(ed.suscribir, () => ed.get().sel);
  // En marcha no sigue al reloj: con el diseño moviéndose no se toca nada.
  const s = useSyncExternalStore(relojL.suscribir, () => (ed.get().reproduce ? -1 : relojL.get()));
  const suyos = ids ?? sel;
  const nodos = suyos.map((id) => L.buscar(l, id)).filter(Boolean) as Nodo[];
  const puede = nodos.some((n) => props.some((p) => L.puedeAnimar(n, p, P.colocadoPorAuto(l, n.id))));
  const animado = nodos.some((n) => props.some((p) => L.tieneClave(n, p)));
  if (!puede && !animado) return null;
  const T = iniL() + s;
  const suyas = nodos.flatMap((n) => props.filter((p) => L.tieneClave(n, p) || L.puedeAnimar(n, p, P.colocadoPorAuto(l, n.id))).map((p) => L.claveCerca(L.clavesDe(n, p), T, tolL()) >= 0));
  const aqui = suyas.some(Boolean);
  const nombre = L.PROPS_NODO[props[0]].nombre.toLowerCase();
  const vecina = (d: number) => animado && P.claveVecina(nodos, props, T, d, tolL()) !== null;
  return (
    <span className={`lm-rombo${animado ? ' animado' : ''}`} onPointerDown={(e) => e.stopPropagation()}>
      {animado && <button tabIndex={-1} className="ir" disabled={!vecina(-1)} title="Al keyframe anterior" onClick={() => irAVecina(-1, props)}>‹</button>}
      <button tabIndex={-1} data-rombo={props[0]} className={`rombo-boton${aqui && suyas.every(Boolean) ? ' en' : animado ? ' animado' : ''}`} title={aqui ? `Quitar el keyframe de ${nombre}` : `Poner un keyframe de ${nombre} en el cabezal`} onClick={() => alternarRombo(suyos, props)} />
      {animado && <button tabIndex={-1} className="ir" disabled={!vecina(1)} title="Al keyframe siguiente" onClick={() => irAVecina(1, props)}>›</button>}
    </span>
  );
}
