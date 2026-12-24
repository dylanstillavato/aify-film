// Inspector › Efectos: la pila del clip (añadir, encender, ordenar arrastrando, duplicar, copiar, quitar y
// keyframes en cada ajuste), su modo de fusión y su opacidad. Lo que hace cada cosa, en src/pila.ts.
import { useRef, useState } from 'react';
import { EFECTOS_PILA, esAjuste, FUSIONES, fusionDe, hayDebajo, propFx } from '../../shared/pila.mjs';
import { borrosoDe, OBTURADOR_MAX, obturadorDe } from '../../shared/borroso.mjs';
import { claveEn, FORMATOS, fuenteEn, medioFotograma, valorEn } from '../../shared/modelo.mjs';
import { saltarClave } from '../acciones';
import { useEstado, useReloj } from '../estado';
import { alternarClaveAjuste, alternarOpacidad, cambiarAjuste, cambiarObturador, cambiarOpacidad, colorEfecto, conEfectos, copiaEfecto, copiarPila, cuantosCopiados, encenderEfecto, fueraEfecto, hayEfectosCopiados, ordenarEfecto, pegarPila, ponerEfecto, ponerFusion } from '../pila';
import type { Clip, EfectoPila, Fusion, PropClave } from '../tipos';
import { FilaColor } from './CamposGrafico';
import { Icono } from './Iconos';
import { EditorMascaras } from './Mascaras';
import './pila-efectos.css';

export interface Ficha {
  k: string;
  n: string;
  de: any;
  color?: boolean;
  fijo?: boolean;
  min: number;
  max: number;
  paso: number;
  fmt: (v: number) => string;
}
const TIPOS = EFECTOS_PILA as unknown as Record<string, { nombre: string; ajustes: Ficha[]; ayuda?: string }>;

/** Deslizador con el rombo de sus keyframes. */
export function Animable({ clip, prop, n, a, valor, poner, alternar }: { clip: Clip; prop: PropClave; n: string; a: Ficha; valor: number; poner: (v: number) => void; alternar?: () => void }) {
  const { t } = useReloj();
  const tol = medioFotograma(useEstado((e) => e.proyecto.fps));
  const enCabezal = !!claveEn(clip, prop, fuenteEn(clip, Math.min(clip.dur, Math.max(0, t - clip.start))), tol);
  return (
    <div className="fila-animable" data-ajuste-fx={prop}>
      <label className="campo" title="Doble clic: el de fábrica">
        <span>{n}</span>
        <input type="range" min={a.min} max={a.max} step={a.paso} value={valor} onChange={(e) => poner(Number(e.target.value))} onDoubleClick={() => poner(a.de)} />
        <span className="valor">{a.fmt(valor)}</span>
      </label>
      {alternar ? (
        <button className={`rombo-boton${enCabezal ? ' en' : clip.claves?.[prop]?.length ? ' animado' : ''}`} title={enCabezal ? 'Quitar este keyframe' : `Poner un keyframe de ${n.toLowerCase()} en el cabezal`} onClick={alternar} />
      ) : (
        <span className="sin-rombo" title="Este ajuste no lleva keyframes" />
      )}
    </div>
  );
}

export const useLocal = (clip: Clip) => {
  const { t } = useReloj();
  return Math.min(clip.dur, Math.max(0, t - clip.start));
};

function Tarjeta({ clip, e, i, arrastre, alArrastrar }: { clip: Clip; e: EfectoPila; i: number; arrastre: { id: string; a: number } | null; alArrastrar: (ev: React.PointerEvent, id: string) => void }) {
  const [plegado, setPlegado] = useState(false);
  const def = TIPOS[e.tipo];
  const local = useLocal(clip);
  if (!def) return null;
  const n = clip.pila!.length;
  const de = arrastre ? clip.pila!.findIndex((x) => x.id === arrastre.id) : -1;
  const linea = arrastre && arrastre.a !== de ? (arrastre.a === i ? (arrastre.a < de ? ' antes' : ' despues') : '') : '';
  return (
    <div className={`efecto-pila${e.apagado ? ' apagado' : ''}${arrastre?.id === e.id ? ' arrastrado' : ''}${linea}`} data-efecto-pila={e.id}>
      <div className="efecto-cab">
        <span className="efecto-asa" title={n > 1 ? 'Arrastra para cambiar el orden: se aplican de arriba abajo' : 'Se aplican de arriba abajo'} onPointerDown={(ev) => alArrastrar(ev, e.id)}>
          ⠿
        </span>
        <input type="checkbox" checked={!e.apagado} title={e.apagado ? 'Encender' : 'Apagar sin quitarlo'} onChange={() => encenderEfecto(clip, e.id)} />
        <button className="efecto-nombre" title={plegado ? 'Ver sus ajustes' : 'Plegar'} onClick={() => setPlegado(!plegado)}>
          {def.nombre}
          <span className="tenue">{plegado ? ' ▸' : ' ▾'}</span>
        </button>
        <button className="efecto-boton" title="Copiar este efecto, con sus keyframes, para pegarlo en otros clips" onClick={() => copiarPila(clip, e.id)}>
          <Icono n="copiar" t={13} />
        </button>
        <button className="efecto-boton" title="Duplicar: una copia justo debajo, con sus keyframes" onClick={() => copiaEfecto(clip, e.id)}>
          <Icono n="duplicar" t={13} />
        </button>
        <button className="efecto-boton" title="Quitar el efecto" onClick={() => fueraEfecto(clip, e.id)}>
          ×
        </button>
      </div>
      {!plegado && (
        <>
          {def.ajustes.map((a) => {
            if (a.color) return <FilaColor key={a.k} titulo={a.n} valor={e.v[a.k] === a.de ? undefined : String(e.v[a.k] ?? a.de)} defecto={a.de} poner={(x) => colorEfecto(clip, e.id, a.k, x ?? a.de)} />;
            const prop = propFx(e, a.k) as PropClave;
            const valor = Number(valorEn(clip, prop, fuenteEn(clip, local)));
            return <Animable key={a.k} clip={clip} prop={prop} n={a.n} a={a} valor={valor} poner={(v) => cambiarAjuste(clip, prop, v)} alternar={a.fijo ? undefined : () => alternarClaveAjuste(clip, prop)} />;
          })}
          {def.ayuda && <p className="ayuda">{def.ayuda}</p>}
          <EditorMascaras clip={clip} efecto={e.id} />
        </>
      )}
    </div>
  );
}

const OPACIDAD: Ficha = { k: 'opacidad', n: 'Opacidad', de: 1, min: 0, max: 1, paso: 0.01, fmt: (v) => `${Math.round(v * 100)} %` };

/** Modo de fusión y (en vídeo, fotos y capas de ajuste) opacidad: los textos ya la tienen en Movimiento. */
export function EditorFusion({ clip, texto = false }: { clip: Clip; texto?: boolean }) {
  const p = useEstado((e) => e.proyecto);
  const ajuste = esAjuste(p.medios[clip.medio]);
  const local = useLocal(clip);
  const modo = fusionDe(clip) as Fusion;
  const solo = modo !== 'normal' && !hayDebajo(p, clip.pista, clip.start + local);
  return (
    <div className="pila-efectos">
      <h4 className="seccion-editor">{ajuste ? 'Cuánto se nota' : texto ? 'Fusión' : 'Opacidad y fusión'}</h4>
      {!texto && <Animable clip={clip} prop="opacidad" n="Opacidad" a={OPACIDAD} valor={Number(valorEn(clip, 'opacidad', fuenteEn(clip, local)))} poner={(v) => cambiarOpacidad(clip, v)} alternar={() => alternarOpacidad(clip)} />}
      {!ajuste && (
        <label className="campo campo-texto">
          <span>Modo</span>
          <select value={modo} title="Cómo se mezcla con todo lo que tiene debajo en la línea de tiempo" onChange={(e) => ponerFusion(clip, e.target.value as Fusion)}>
            {FUSIONES.map((f) => (
              <option key={f.id} value={f.id}>
                {f.nombre}
              </option>
            ))}
          </select>
        </label>
      )}
      {solo && <p className="ayuda">Aquí no tiene nada debajo con lo que mezclarse: se ve en modo normal.</p>}
    </div>
  );
}

/** Desenfoque de movimiento: encender y cuánto tiempo está abierto el obturador. */
export function EditorObturador({ clip }: { clip: Clip }) {
  const p = useEstado((e) => e.proyecto);
  const m = p.medios[clip.medio];
  const v = clip.obturador ?? 0;
  const texto = !!(clip.texto || clip.grafico);
  const noVale = v > 0 && !obturadorDe(clip);
  const quieto = v > 0 && !noVale && !texto && !borrosoDe(p, clip, m, FORMATOS[p.formato].w, FORMATOS[p.formato].h);
  return (
    <div className="pila-efectos">
      <label className="casilla" title="Difumina el clip en la dirección en la que se mueve, como una cámara: con sus keyframes de posición, zoom y giro, y al entrar y salir">
        <input type="checkbox" checked={v > 0} onChange={(e) => cambiarObturador(clip, e.target.checked ? 180 : 0)} /> Desenfoque de movimiento
      </label>
      {v > 0 && (
        <div className="fila-animable" data-obturador>
          <label className="campo" title="Cuánto tiempo está abierto: 180° es medio fotograma, lo normal en cine. Doble clic: 180°">
            <span>Obturador</span>
            <input type="range" min={10} max={OBTURADOR_MAX} step={5} value={v} onChange={(e) => cambiarObturador(clip, Number(e.target.value))} onDoubleClick={() => cambiarObturador(clip, 180)} />
            <span className="valor">{Math.round(v)}°</span>
          </label>
          <span className="sin-rombo" />
        </div>
      )}
      {noVale && <p className="ayuda">Con perspectiva o con el fondo del clip no se puede: sale sin desenfocar.</p>}
      {quieto && <p className="ayuda">Este clip no se mueve: ponle keyframes de posición, zoom o giro, o una entrada.</p>}
    </div>
  );
}

export function EditorEfectos({ clip }: { clip: Clip }) {
  const caja = useRef<HTMLDivElement>(null);
  const [arrastre, setArrastre] = useState<{ id: string; a: number } | null>(null);
  const cuantos = useEstado((e) => conEfectos(e.proyecto, clip).length);
  const ajuste = useEstado((e) => esAjuste(e.proyecto.medios[clip.medio]));
  const pila = clip.pila || [];
  const animado = Object.keys(clip.claves || {}).some((k) => k.startsWith('fx.') && !k.startsWith('fx.mascara.'));

  const arrastrar = (ev: React.PointerEvent, id: string) => {
    if (ev.button !== 0) return;
    ev.preventDefault();
    const de = pila.findIndex((e) => e.id === id);
    let a = de;
    const mover = (m: PointerEvent) => {
      const cajas = [...caja.current!.querySelectorAll<HTMLElement>('[data-efecto-pila]')].map((el) => el.getBoundingClientRect());
      // Cuántos (sin contarlo a él) quedan por encima del ratón.
      a = cajas.filter((r, i) => i !== de && m.clientY > r.top + r.height / 2).length;
      setArrastre({ id, a });
    };
    const soltar = (m?: Event) => {
      window.removeEventListener('pointermove', mover);
      window.removeEventListener('pointerup', soltar);
      window.removeEventListener('pointercancel', soltar);
      setArrastre(null);
      if (m?.type === 'pointerup') ordenarEfecto(clip, id, a);
    };
    window.addEventListener('pointermove', mover);
    window.addEventListener('pointerup', soltar);
    window.addEventListener('pointercancel', soltar);
  };
  return (
    <div className="pila-efectos lista" ref={caja}>
      <h4 className="seccion-editor">Efectos</h4>
      <div className="fila-botones">
        <select className="anadir-efecto" value="" title={cuantos > 1 ? `Se pone en los ${cuantos} clips elegidos` : 'Se pone el último: se aplica después de los demás'} onChange={(e) => e.target.value && ponerEfecto(clip, e.target.value)}>
          <option value="">+ Añadir efecto{cuantos > 1 ? ` a ${cuantos} clips` : ''}</option>
          {Object.entries(TIPOS).map(([k, x]) => (ajuste && k === 'sombra' ? null : (
            <option key={k} value={k}>
              {x.nombre}
            </option>
          )))}
        </select>
        {pila.length > 1 && (
          <button className="boton-sec mini" title="Copiar todos sus efectos, con sus keyframes" onClick={() => copiarPila(clip)}>
            Copiar todos
          </button>
        )}
        {hayEfectosCopiados() && (
          <button className="boton-sec mini" title={`Pone detrás de los que ya hay ${cuantosCopiados() === 1 ? 'el efecto copiado' : `los ${cuantosCopiados()} efectos copiados`}`} onClick={() => pegarPila(clip)}>
            Pegar{cuantos > 1 ? ` en ${cuantos} clips` : ''}
          </button>
        )}
      </div>
      {pila.map((e, i) => (
        <Tarjeta key={e.id} clip={clip} e={e} i={i} arrastre={arrastre} alArrastrar={arrastrar} />
      ))}
      {animado && (
        <div className="fila-botones">
          <button className="boton-sec mini" title="Keyframe anterior" onClick={() => saltarClave(-1)}>
            ◀
          </button>
          <button className="boton-sec mini" title="Keyframe siguiente" onClick={() => saltarClave(1)}>
            ▶
          </button>
        </div>
      )}
      <p className="ayuda">
        {ajuste
          ? pila.length
            ? 'Se aplican a todo lo que tiene debajo en la línea de tiempo: vídeos, fotos, textos y gráficos. Lo de las pistas de encima no cambia.'
            : 'Una capa de ajuste no se ve: añade efectos y se aplican a todo lo que tiene debajo.'
          : pila.length
            ? 'Se aplican de arriba abajo, después del color, el encuadre y lo demás del clip: cambiar el orden cambia el resultado. Con ◆ se animan, y en la línea de tiempo se retocan con U.'
            : 'Desenfoque, resplandor, sombra, grano… Se pueden apilar, ordenar y animar.'}
      </p>
    </div>
  );
}
