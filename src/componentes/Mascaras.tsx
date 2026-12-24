// Inspector › Máscaras: las que recortan el clip y, dentro de cada efecto, las que dicen dónde actúa. Lo que
// hace cada cosa, en src/mascaras.ts; en el visor se dibujan y se mueven con CajaMascara.tsx.
import { useState, useSyncExternalStore } from 'react';
import { ajustesDe, mascarasDe, modoMascara, MODOS_MASCARA, propMascara, reposoDe, TIPOS_MASCARA, valoresMascara } from '../../shared/mascaras.mjs';
import { claveEn, fuenteEn, FORMATOS, medioFotograma } from '../../shared/modelo.mjs';
import { useEstado } from '../estado';
import { ajustesMascara, dibujarMascara, edicion, editarMascara, fueraMascara, otraMascara, type TipoMascara } from '../mascaras';
import { alternarClaveAjuste, cambiarAjuste } from '../pila';
import type { Clip, Mascara, PropClave } from '../tipos';
import { Numero } from './CajaTransformar';
import { Icono } from './Iconos';
import { Animable, useLocal, type Ficha } from './PilaEfectos';
import './mascaras.css';

const DIBUJOS: Record<TipoMascara, React.ReactNode> = {
  rect: <rect x="1.5" y="2.5" width="11" height="9" />,
  elipse: <ellipse cx="7" cy="7" rx="5.5" ry="4.5" />,
  pluma: <path d="M2 11C2 5 5 2 7 2s4 3 5 9z" />,
};
const Dibujo = ({ tipo }: { tipo: TipoMascara }) => (
  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
    {DIBUJOS[tipo]}
  </svg>
);

const DESLIZADORES = ['suave', 'expansion', 'opacidad', 'radio'];
/** Los que se escriben con un número: `u` = cuánto vale 1 (en px o en grados). */
const NUMEROS = ['x', 'y', 'ancho', 'alto', 'giro'];
const CORTOS: Record<string, string> = { x: 'X', y: 'Y' };

function Tarjeta({ clip, m, primera }: { clip: Clip; m: Mascara; primera: boolean }) {
  const [plegado, setPlegado] = useState(false);
  const p = useEstado((e) => e.proyecto);
  const est = useSyncExternalStore(edicion.suscribir, edicion.get);
  const local = useLocal(clip);
  const v = valoresMascara(clip, m, local) as Record<string, number>;
  const { w: W, h: H } = FORMATOS[p.formato];
  const { bw, bh } = reposoDe(p, clip, W, H);
  const editando = est?.clip === clip.id && est.id === m.id;
  const enCabezal = (prop: PropClave) => !!claveEn(clip, prop, fuenteEn(clip, local), medioFotograma(p.fps));
  const rombo = (k: string, n: string) => {
    const prop = propMascara(m, k) as PropClave;
    const en = enCabezal(prop);
    return <button className={`rombo-boton${en ? ' en' : clip.claves?.[prop]?.length ? ' animado' : ''}`} data-rombo={k} title={en ? 'Quitar este keyframe' : `Poner un keyframe de ${n.toLowerCase()} en el cabezal`} onClick={() => alternarClaveAjuste(clip, prop)} />;
  };
  const fichas = ajustesDe(m) as (Ficha & { forma?: boolean })[];
  const invertirTitulo = m.efecto ? 'El efecto actúa fuera de la máscara y no dentro' : 'Se ve lo de fuera y no lo de dentro';
  return (
    <div className={`efecto-pila mascara${m.apagada ? ' apagado' : ''}${editando ? ' editando' : ''}`} data-mascara={m.id}>
      <div className="efecto-cab">
        <input type="checkbox" checked={!m.apagada} title={m.apagada ? 'Encender' : 'Apagar sin quitarla'} onChange={() => ajustesMascara(clip, m.id, { apagada: !m.apagada })} />
        <Dibujo tipo={m.tipo} />
        <button className="efecto-nombre" title={plegado ? 'Ver sus ajustes' : 'Plegar'} onClick={() => setPlegado(!plegado)}>
          {TIPOS_MASCARA[m.tipo]} {m.id.slice(1)}
          <span className="tenue">{plegado ? ' ▸' : ' ▾'}</span>
        </button>
        <button className={`boton-sec mini${editando ? ' activo' : ''}`} title="Moverla, escalarla y girarla en el visor" onClick={() => editarMascara(clip, m.id)}>
          {editando ? 'Listo' : 'Editar'}
        </button>
        <button className="efecto-boton" title="Duplicar, con sus keyframes" onClick={() => otraMascara(clip, m.id)}>
          <Icono n="duplicar" t={13} />
        </button>
        <button className="efecto-boton" title="Quitar la máscara" onClick={() => fueraMascara(clip, m.id)}>
          ×
        </button>
      </div>
      {!plegado && (
        <>
          <div className="fila-modo">
            <select value={modoMascara(m)} title={primera ? 'Es la primera: si resta, se ve todo menos lo de dentro' : 'Cómo se junta con las de encima'} onChange={(e) => ajustesMascara(clip, m.id, { modo: e.target.value as Mascara['modo'] })}>
              {MODOS_MASCARA.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.nombre}
                </option>
              ))}
            </select>
            <label title={invertirTitulo}>
              <input type="checkbox" checked={!!m.invertir} onChange={() => ajustesMascara(clip, m.id, { invertir: !m.invertir })} /> Invertir
            </label>
          </div>
          {fichas.filter((a) => DESLIZADORES.includes(a.k)).map((a) => {
            const prop = propMascara(m, a.k) as PropClave;
            return <Animable key={a.k} clip={clip} prop={prop} n={a.n} a={a} valor={v[a.k]} poner={(x) => cambiarAjuste(clip, prop, x)} alternar={() => alternarClaveAjuste(clip, prop)} />;
          })}
          <div className="campos-mascara">
            {fichas.filter((a) => NUMEROS.includes(a.k)).map((a) => {
              const prop = propMascara(m, a.k) as PropClave;
              const u = a.k === 'x' || a.k === 'ancho' ? bw : a.k === 'giro' ? 1 : bh;
              return (
                <div className="fila-animable" key={a.k}>
                  <Numero etiqueta={CORTOS[a.k] ?? a.n} titulo={a.n} valor={v[a.k] * u} dec={a.k === 'giro' ? 1 : 0} sufijo={a.k === 'giro' ? '°' : 'px'} min={a.min * u} max={a.max * u} onAplicar={(x) => cambiarAjuste(clip, prop, x / u)} />
                  {rombo(a.k, a.n)}
                </div>
              );
            })}
            {m.tipo === 'pluma' && (
              <div className="fila-animable">
                <label title="Los puntos de la pluma y sus tiradores">Forma</label>
                {rombo('forma', 'la forma')}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

/** Los botones de crear y las tarjetas de las que hay: las del clip o, con `efecto`, las de ese efecto. */
export function EditorMascaras({ clip, efecto, ajuste = false }: { clip: Clip; efecto?: string; ajuste?: boolean }) {
  const est = useSyncExternalStore(edicion.suscribir, edicion.get);
  const lista = mascarasDe(clip).filter((m: Mascara) => (m.efecto || undefined) === efecto) as Mascara[];
  const fila = (
    <div className="fila-mascaras" data-mascaras-de={efecto ?? 'clip'}>
      <span>{efecto ? (lista.length ? 'Solo dentro de' : 'Solo en una zona') : 'Nueva'}</span>
      {(Object.keys(TIPOS_MASCARA) as TipoMascara[]).map((tipo) => (
        <button key={tipo} className={`boton-sec mini${est?.clip === clip.id && est.dibujar === tipo && est.efecto === efecto ? ' activo' : ''}`} title={`${TIPOS_MASCARA[tipo]}: ${tipo === 'pluma' ? 'dibújala punto a punto en el visor' : 'arrastra en el visor para dibujarla'}`} onClick={() => dibujarMascara(clip, tipo, efecto)}>
          <Dibujo tipo={tipo} />
          {!efecto && TIPOS_MASCARA[tipo]}
        </button>
      ))}
    </div>
  );
  if (efecto)
    return (
      <>
        {fila}
        {lista.map((m, i) => (
          <Tarjeta key={m.id} clip={clip} m={m} primera={!i} />
        ))}
      </>
    );
  return (
    <div className="pila-efectos">
      <h4 className="seccion-editor">Máscaras</h4>
      {fila}
      {lista.map((m, i) => (
        <Tarjeta key={m.id} clip={clip} m={m} primera={!i} />
      ))}
      {!lista.length && <p className="ayuda">{ajuste ? 'Limita dónde actúa la capa de ajuste.' : 'Recorta el clip por una forma: lo de fuera deja ver lo de debajo. Va pegada a él, también si se mueve o hace zoom.'}</p>}
    </div>
  );
}
