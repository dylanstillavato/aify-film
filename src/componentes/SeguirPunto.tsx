// Seguir un punto: en el visor, el cuadro con el que se elige (y por dónde ha ido) y, en el inspector, los
// botones para seguirlo y pegarlo a un texto, un gráfico, una foto o una máscara. Lo que hace, en src/seguir.ts.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { FORMATOS, puntoGirado } from '../../shared/modelo.mjs';
import { aplicar, invertir, matrizGiro } from '../../shared/transformar.mjs';
import { irA, reloj, useEstado } from '../estado';
import { edicion, sitioDe } from '../mascaras';
import { cuadroClip, destinosDe, elegirPunto, eligiendo, olvidarPunto, pegarSeguimiento, ponerPunto, puntoEn, seguimiento, seguimientoDe, seguir, sePuedeSeguir, siguiendo } from '../seguir';
import type { Clip, PuntoSeguido } from '../tipos';
import { aceptarTransformar } from './CajaTransformar';
import './mascaras.css';

const useSeguimiento = () => useSyncExternalStore(seguimiento.suscribir, seguimiento.get);
const useEligiendo = () => useSyncExternalStore(eligiendo.suscribir, eligiendo.get);
const useSiguiendo = () => useSyncExternalStore(siguiendo.suscribir, siguiendo.get);

/** El cuadro encima del visor. */
export function CajaSeguir() {
  const raiz = useRef<HTMLDivElement>(null);
  const p = useEstado((e) => e.proyecto);
  const seleccion = useEstado((e) => e.seleccion);
  const abierto = useEligiendo();
  const guardado = useSeguimiento();
  const ocupado = useSiguiendo();
  const t = useSyncExternalStore(reloj.suscribir, () => (reloj.get().reproduciendo ? -1 : reloj.get().t));
  const conMascara = useSyncExternalStore(edicion.suscribir, () => !!edicion.get());
  const [pantalla, setPantalla] = useState(1);
  const c = p.clips.find((x) => x.id === guardado?.clip);
  const s = seguimientoDe(p, c, guardado);
  const suyo = !!c && seleccion.includes(c.id);
  useEffect(() => void (abierto && (!s || !suyo || conMascara) && eligiendo.set(false)), [abierto, s, suyo, conMascara]);
  useEffect(() => void (abierto && aceptarTransformar()), [abierto]);
  useEffect(() => {
    const el = raiz.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (el.offsetWidth && r.width) setPantalla(r.width / el.offsetWidth);
  });
  useEffect(() => {
    if (!abierto) return;
    const tecla = (e: KeyboardEvent) => {
      if ((e.key !== 'Escape' && e.key !== 'Enter') || (e.target as HTMLElement)?.closest?.('input, select, textarea')) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      eligiendo.set(false);
    };
    window.addEventListener('keydown', tecla, true);
    return () => window.removeEventListener('keydown', tecla, true);
  }, [abierto]);
  if (!abierto || !s || !c || !suyo || t < c.start - 1e-4 || t >= c.start + c.dur - 1e-4) return null;

  const { w: W, h: H } = FORMATOS[p.formato];
  const m = p.medios[c.medio];
  const { A, base } = sitioDe(p, c, t);
  const [Ai, Gi] = [invertir(A), invertir(matrizGiro(c))];
  if (!Ai || !Gi) return null;
  const lado = Math.min(m.ancho, m.alto);
  const enLienzo = (x: number, y: number) => {
    const [u, v] = puntoGirado(c, x, y);
    return aplicar(A, (u - 0.5) * base.bw, (v - 0.5) * base.bh);
  };
  const aBruto = (ev: { clientX: number; clientY: number }) => {
    const r = raiz.current!.getBoundingClientRect();
    const [x, y] = aplicar(Ai, ((ev.clientX - r.left) / r.width) * W, ((ev.clientY - r.top) / r.height) * H);
    return aplicar(Gi, x / base.bw + 0.5, y / base.bh + 0.5).map((z) => Math.min(1, Math.max(0, z)));
  };
  const k = cuadroClip(p, c, t);
  const q = puntoEn(s, k);
  const cuadro = (z: PuntoSeguido) => {
    const R = s.radio * lado * z.s;
    const [co, si] = [Math.cos(z.g) * R, Math.sin(z.g) * R];
    return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => enLienzo(z.x + (a * co - b * si) / m.ancho, z.y + (a * si + b * co) / m.alto));
  };
  const linea = (pts: number[][]) => pts.map((x) => `${x[0].toFixed(1)},${x[1].toFixed(1)}`).join(' ');
  const pct = (x: number[]) => ({ left: `${(x[0] / W) * 100}%`, top: `${(x[1] / H) * 100}%` });
  const arrastrar = (ev: React.PointerEvent, mover: (e: { clientX: number; clientY: number }) => void) => {
    if (ev.button !== 0 || ocupado) return;
    ev.stopPropagation();
    ev.preventDefault();
    const soltar = () => {
      window.removeEventListener('pointermove', mover);
      window.removeEventListener('pointerup', soltar);
    };
    window.addEventListener('pointermove', mover);
    window.addEventListener('pointerup', soltar);
  };
  const poner = (ev: React.PointerEvent) => {
    if (ev.button !== 0 || ocupado) return;
    const mover = (e: { clientX: number; clientY: number }) => {
      const [x, y] = aBruto(e);
      ponerPunto(c, { x, y });
    };
    mover(ev);
    arrastrar(ev, mover);
  };
  const crecer = (ev: React.PointerEvent) =>
    arrastrar(ev, (e) => {
      const [x, y] = aBruto(e);
      const d = Math.max(Math.abs((x - q!.x) * m.ancho), Math.abs((y - q!.y) * m.alto)) / lado;
      ponerPunto(c, { x: q!.x, y: q!.y, radio: Math.min(0.4, Math.max(0.012, d)) });
    });
  const caja = q && cuadro(q);
  return (
    <div ref={raiz} className="caja-transformar caja-mascara activa dibujar" style={{ ['--asa' as string]: `${9 / pantalla}px` }} data-seguir onPointerDown={poner}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
        {s.puntos.length > 1 && <polyline points={linea(s.puntos.map((z) => enLienzo(z.x, z.y)))} className="trazo sigue" style={{ strokeWidth: 1.5 / pantalla }} />}
        {caja && <polygon points={linea(caja)} className="trazo lleno" style={{ strokeWidth: 1.5 / pantalla }} />}
      </svg>
      {q && <div className="mira" style={{ ...pct(enLienzo(q.x, q.y)), transform: `translate(-50%, -50%) scale(${1 / pantalla})` }} />}
      {caja && !ocupado && <div className="asa" title="Tamaño de la zona que se compara" style={{ ...pct(caja[2]), cursor: 'nwse-resize' }} onPointerDown={crecer} />}
      <div className="barra-transformar" onPointerDown={(e) => e.stopPropagation()} style={{ transform: `scale(${1 / pantalla})` }}>
        <span title="Mejor una esquina o algo con dibujo y contraste. El cuadro es la zona que se compara de un fotograma a otro.">{q ? 'Clic en lo que hay que seguir' : 'Aquí no está seguido'}</span>
        <button title="Dejar el visor como estaba (Esc)" onClick={() => eligiendo.set(false)}>
          Listo
        </button>
      </div>
    </div>
  );
}

/** Inspector › Seguir un punto. */
export function EditorSeguir({ clip }: { clip: Clip }) {
  const p = useEstado((e) => e.proyecto);
  const s = seguimientoDe(p, clip, useSeguimiento());
  const abierto = useEligiendo();
  const ocupado = useSiguiendo();
  const [destino, setDestino] = useState('');
  const [op, setOp] = useState({ escala: false, giro: false, centrar: false });
  if (!sePuedeSeguir(p, clip)) return null;
  const destinos = destinosDe(p, clip);
  const elegido = destinos.some((d) => d.id === destino) ? destino : destinos[0]?.id ?? '';
  const hay = !!s && s.puntos.length > 1;
  const casilla = (k: keyof typeof op, n: string, ayuda: string) => (
    <label className="casilla" title={ayuda}>
      <input type="checkbox" checked={op[k]} onChange={(e) => setOp({ ...op, [k]: e.target.checked })} /> {n}
    </label>
  );
  return (
    <div className="pila-efectos seguir-punto">
      <h4 className="seccion-editor">Seguir un punto</h4>
      <div className="fila-botones">
        <button className={`boton-sec mini${abierto && s ? ' activo' : ''}`} title="Elige en el visor qué hay que seguir, en el fotograma del cabezal" disabled={!!ocupado} onClick={() => elegirPunto(clip)}>
          {s ? 'Mover el punto' : 'Elegir el punto'}
        </button>
        {s && !ocupado && (
          <button className="boton-sec mini" title="Olvida el punto y su recorrido (lo ya pegado se queda)" onClick={olvidarPunto}>
            Quitar
          </button>
        )}
      </div>
      {s && (
        <div className="fila-botones">
          {ocupado ? (
            <button className="boton-sec mini" onClick={() => void window.film2.seguirParar()}>
              Parar · {Math.round((100 * ocupado.hecho) / Math.max(1, ocupado.total))} %
            </button>
          ) : (
            <>
              <button className="boton-sec mini" title="Desde el cabezal hasta el principio del clip" onClick={() => seguir(clip, ['atras'])}>
                ◀ Atrás
              </button>
              <button className="boton-sec mini" title="Desde el cabezal, en los dos sentidos: el clip entero" onClick={() => seguir(clip, ['delante', 'atras'])}>
                ◀ Todo ▶
              </button>
              <button className="boton-sec mini" title="Desde el cabezal hasta el final del clip" onClick={() => seguir(clip, ['delante'])}>
                Delante ▶
              </button>
            </>
          )}
        </div>
      )}
      {s?.aviso && <p className={`ayuda${s.perdido.delante || s.perdido.atras || !hay ? ' aviso' : ''}`}>{s.aviso}</p>}
      {hay && !ocupado && (
        <>
          {(s.perdido.delante || s.perdido.atras) && (
            <div className="fila-botones">
              {(['atras', 'delante'] as const).map((d) => {
                const x = s.perdido[d];
                return (
                  x && (
                    <button key={d} className="boton-sec mini" title="Lleva el cabezal al primer fotograma en el que ya no se sabe dónde está" onClick={() => irA(clip.start + x.k / p.fps)}>
                      Ir a donde lo pierde{s.perdido.delante && s.perdido.atras ? (d === 'atras' ? ' ◀' : ' ▶') : ''}
                    </button>
                  )
                );
              })}
            </div>
          )}
          <label className="campo campo-texto">
            <span>Pegar a</span>
            <select value={elegido} disabled={!destinos.length} onChange={(e) => setDestino(e.target.value)}>
              {!destinos.length && <option value="">Nada a la vez que este clip</option>}
              {destinos.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.nombre}
                </option>
              ))}
            </select>
          </label>
          <div className="fila-seguir">
            {casilla('escala', 'Escala', 'Crece y encoge con lo seguido')}
            {casilla('giro', 'Giro', 'Gira con lo seguido')}
            {casilla('centrar', 'Encima del punto', 'Su centro va al punto. Sin marcar, se queda donde está en el fotograma del cabezal y se mueve con él.')}
          </div>
          <div className="fila-botones">
            <button className="boton mini" disabled={!elegido} title="Le pone keyframes de posición (y de lo marcado) en los fotogramas seguidos" onClick={() => pegarSeguimiento(clip, elegido, op)}>
              Pegar el recorrido
            </button>
          </div>
        </>
      )}
      {!s && <p className="ayuda">Elige algo del vídeo y @Film lo sigue; luego pégale un texto, un logo, una foto o una máscara.</p>}
    </div>
  );
}
