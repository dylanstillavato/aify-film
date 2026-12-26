// Panel de la derecha del editor de diseño: lo de los nodos elegidos (o, sin nada elegido, lo del lienzo). Con varios
// a la vez se enseña lo que comparten y cada cambio se aplica a todos.
import { useState, useSyncExternalStore } from 'react';
import * as L from '../../../shared/lamina.mjs';
import { useEstado } from '../../estado';
import { ponerValor } from '../../clavesLamina';
import { iniL, relojL, tiempo } from '../../lineaLamina';
import { abierta, alinearSel, autoSel, cambiarDoc, cambiarSel, comoSeVe, distribuirSel, ed, editarPuntos, fondo, guardarElemento, medir, ponerDuracion, ponerSel } from '../../lamina';
import type { AutoLayout, EfectoNodo, Lamina, Nodo, PasoNodo, PropNodo } from '../../tipos';
import { RECOMENDADAS, useFuentesMac } from '../EditorBloque';
import { CampoColor, Pct, Pinturas } from './PinturasLamina';
import { CampoNum } from './CampoNum';
import { Ic, ICONO_NODO } from './IconosLamina';

/** El valor que comparten todos, o undefined si no es el mismo. */
function comun<T>(nodos: Nodo[], fn: (n: Nodo) => T): T | undefined {
  const v = fn(nodos[0]);
  return nodos.every((n) => {
    const w = fn(n);
    return w === v || (typeof w === 'number' && typeof v === 'number' && Math.abs(w - v) < 5e-3);
  })
    ? v
    : undefined;
}
const Segmento = <T extends string>({ valor, opciones, poner }: { valor: T | undefined; opciones: [T, string, string?][]; poner: (v: T) => void }) => (
  <div className="lm-segmento">
    {opciones.map(([v, titulo, icono]) => (
      <button key={v} className={valor === v ? 'activo' : ''} title={titulo} onClick={() => poner(v)}>
        {icono ? <Ic n={icono} t={15} /> : titulo}
      </button>
    ))}
  </div>
);

export function PropiedadesLamina() {
  const l = useSyncExternalStore(ed.suscribir, () => ed.get().l);
  const sel = useSyncExternalStore(ed.suscribir, () => ed.get().sel);
  // En el cabezal: con keyframes, los campos enseñan lo que se ve en ese instante (en marcha, lo del diseño).
  useSyncExternalStore(relojL.suscribir, () => (ed.get().reproduce || !sel.some((id) => L.buscar(l, id)?.claves) ? 0 : relojL.get()));
  useSyncExternalStore(tiempo.suscribir, () => tiempo.get().abierta);
  const nodos = (sel.map((id) => L.buscar(l, id) as Nodo).filter(Boolean) as Nodo[]).map(comoSeVe);
  if (!nodos.length) return <SinNada l={l} />;
  return <DeNodos key={sel.join()} l={l} nodos={nodos} />;
}

function DeNodos({ l, nodos }: { l: Lamina; nodos: Nodo[] }) {
  const uno = nodos.length === 1 ? nodos[0] : null;
  const I = L.indice(l);
  const padre = I.get(nodos[0].id)!.padre;
  const P = padre ? (L.buscar(l, padre) as Nodo) : null;
  const mismoPadre = nodos.every((n) => I.get(n.id)!.padre === padre);
  const enAuto = !!P?.auto && mismoPadre;
  const colocado = enAuto && nodos.every((n) => !n.suelto);
  const textos = nodos.every((n) => n.tipo === 'texto');
  // Lo que coloca un auto layout no se mueve a mano, pero sí con keyframes.
  const graba = useSyncExternalStore(tiempo.suscribir, () => tiempo.get().graba);
  const animaSitio = graba || nodos.every((n) => n.claves?.mx || n.claves?.my);
  const todos = (fn: (n: Nodo) => boolean) => nodos.every(fn);
  const titulo = uno ? L.NOMBRE_NODO[uno.tipo as keyof typeof L.NOMBRE_NODO] : `${nodos.length} elegidos`;
  return (
    <div className="lm-props">
      <section className="lm-seccion">
        <header>
          <Ic n={uno ? ICONO_NODO[uno.tipo] : 'grupo'} t={14} />
          <h5 className="grande">{titulo}</h5>
          {uno?.tipo === 'trazado' && (
            <button className="lm-boton" title="Mover sus puntos (doble clic en el lienzo)" onClick={() => editarPuntos(uno.id)}>
              Editar puntos
            </button>
          )}
          {uno && ['rect', 'elipse', 'poligono', 'estrella', 'linea'].includes(uno.tipo) && (
            <button className="lm-boton" title="Pasa la figura a un trazado con puntos (⌘E)" onClick={aTrazadoSel}>
              A trazado
            </button>
          )}
        </header>
        <div className="lm-alinear">
          {([['izq', 'Alinear a la izquierda (⌥A)'], ['centro', 'Centrar en horizontal (⌥H)'], ['der', 'Alinear a la derecha (⌥D)'], ['arriba', 'Alinear arriba (⌥W)'], ['medio', 'Centrar en vertical (⌥V)'], ['abajo', 'Alinear abajo (⌥S)']] as const).map(([c, t]) => (
            <button key={c} title={`${t}${uno ? (P ? ', en su marco' : ', en el lienzo') : ''}`} disabled={colocado && !!uno} onClick={() => alinearSel(c)}>
              <Ic n={c === 'abajo' ? 'base' : c} />
            </button>
          ))}
          <button title="El mismo hueco en horizontal" disabled={nodos.length < 3} onClick={() => distribuirSel('h')}>
            <Ic n="repartirH" />
          </button>
          <button title="El mismo hueco en vertical" disabled={nodos.length < 3} onClick={() => distribuirSel('v')}>
            <Ic n="repartirV" />
          </button>
        </div>
      </section>

      <section className="lm-seccion">
        <div className="lm-dos">
          <CampoNum etq="X" titulo="Sitio en horizontal" clave={['mx']} apagado={colocado && !animaSitio} valor={comun(nodos, (n) => L.cajaEnPadre(n)!.x)} poner={(fn) => cambiarSel((n) => L.ponerSitio(n, { x: fn(L.cajaEnPadre(n)!.x) } as any) as Nodo, 'x')} />
          <CampoNum etq="Y" titulo="Sitio en vertical" clave={['my']} apagado={colocado && !animaSitio} valor={comun(nodos, (n) => L.cajaEnPadre(n)!.y)} poner={(fn) => cambiarSel((n) => L.ponerSitio(n, { y: fn(L.cajaEnPadre(n)!.y) } as any) as Nodo, 'y')} />
          <CampoNum etq={todos((n) => n.tipo === 'linea') ? 'L' : 'An'} titulo="Ancho" clave={['ancho']} min={0} valor={comun(nodos, (n) => n.ancho)} poner={(fn) => cambiarSel((n) => tamano(n, fn(n.ancho), n.alto), 'w')} />
          <CampoNum etq="Al" titulo="Alto" clave={['alto']} min={0} apagado={todos((n) => n.tipo === 'linea')} valor={comun(nodos, (n) => n.alto)} poner={(fn) => cambiarSel((n) => tamano(n, n.ancho, fn(n.alto)), 'h')} />
          <CampoNum etq={<Ic n="giro" t={13} />} titulo="Giro" clave={['giro']} decimales={1} sufijo="°" valor={comun(nodos, (n) => n.giro ?? 0)} poner={(fn) => cambiarSel((n) => { const g = fn(n.giro ?? 0); if (graba || n.claves?.giro) return L.poner(n, { giro: g || undefined }) as Nodo; return L.poner(n, { giro: ((((g + 180) % 360) + 360) % 360) - 180 || undefined }) as Nodo; }, 'giro')} />
          <span className="lm-iconos">
            <button className={nodos.every((n) => n.fijaRazon) ? 'puesto' : ''} title="Mantener la proporción entre ancho y alto" onClick={() => ponerSel({ fijaRazon: nodos.every((n) => n.fijaRazon) ? undefined : true })}>
              <Ic n="candadoProp" />
            </button>
            <button title="Voltear en horizontal (⇧H)" onClick={() => cambiarDoc((d) => L.voltear(d, ed.get().sel, 'h') as Lamina)}>
              <Ic n="voltearH" />
            </button>
            <button title="Voltear en vertical (⇧V)" onClick={() => cambiarDoc((d) => L.voltear(d, ed.get().sel, 'v') as Lamina)}>
              <Ic n="voltearV" />
            </button>
          </span>
        </div>
        {enAuto && (
          <>
            {colocado && (
              <div className="lm-dos">
                <label className="lm-casilla" title="Ocupa el ancho que quede en su marco">
                  <input type="checkbox" checked={todos((n) => !!n.llenaX)} onChange={(ev) => llenar('llenaX', ev.target.checked)} /> Llenar ancho
                </label>
                <label className="lm-casilla" title="Ocupa el alto que quede en su marco">
                  <input type="checkbox" checked={todos((n) => !!n.llenaY)} onChange={(ev) => llenar('llenaY', ev.target.checked)} /> Llenar alto
                </label>
              </div>
            )}
            <label className="lm-casilla" title="Se queda donde lo pongas y los demás se colocan como si no estuviera">
              <input type="checkbox" checked={todos((n) => !!n.suelto)} onChange={(ev) => ponerSel({ suelto: ev.target.checked || undefined })} /> Fuera del auto layout
            </label>
          </>
        )}
        {P?.tipo === 'marco' && mismoPadre && !colocado && <Restricciones nodos={nodos} />}
      </section>

      {uno?.tipo === 'marco' && <Auto n={uno} />}
      {uno?.tipo === 'marco' && (
        <section className="lm-seccion">
          <label className="lm-casilla">
            <input type="checkbox" checked={!!uno.recorta} onChange={(ev) => ponerSel({ recorta: ev.target.checked || undefined })} /> Recortar lo que se sale
          </label>
        </section>
      )}

      <Figura nodos={nodos} />
      <Apariencia nodos={nodos} />
      {textos && <Letra nodos={nodos} />}
      {!nodos.some((n) => n.tipo === 'grupo') && (
        <>
          <Pinturas nodos={nodos} lista="rellenos" titulo="Relleno" nuevo={L.solido(textos ? '#FFFFFF' : '#D9D9D9') as any} cambiar={cambiarSel} />
          <Pinturas nodos={nodos} lista="bordes" titulo="Borde" nuevo={L.solido('#000000') as any} cambiar={(fn, que) => cambiarSel((n) => { const q = fn(n); return q.bordes?.length && q.grosor === undefined ? { ...q, grosor: q.tipo === 'texto' ? 4 : 2, lado: q.lado ?? (q.tipo === 'texto' ? 'fuera' : 'dentro') } : q; }, que)}>
            {nodos.some((n) => n.bordes?.length) && <Trazo nodos={nodos} />}
          </Pinturas>
        </>
      )}
      <Efectos nodos={nodos} />
      <Animacion nodos={nodos} />
      <EnElTiempo nodos={nodos} />
      {uno && (uno.tipo === 'marco' || uno.tipo === 'grupo') && <Escalonado n={uno} />}
      <section className="lm-seccion">
        <button className="lm-boton ancho" title="Una copia para volver a ponerla en cualquier diseño (pestaña Elementos)" onClick={() => void guardarElemento()}>
          <Ic n="guardar" t={14} /> Guardar en «Mis elementos»
        </button>
      </section>
    </div>
  );
}

/** Tamaño escrito a mano: la esquina de arriba a la izquierda no se mueve; un marco que se ajusta deja de hacerlo. */
function tamano(n: Nodo, w: number, h: number): Nodo {
  if (n.fijaRazon && n.ancho > 0 && n.alto > 0) {
    if (w !== n.ancho) h = (n.alto * w) / n.ancho;
    else w = (n.ancho * h) / n.alto;
  }
  const q = L.conTamano(n, w, h) as Nodo;
  if (!q.auto) return q;
  return { ...q, auto: { ...q.auto, ...(w !== n.ancho ? { ancho: 'fijo' as const } : {}), ...(h !== n.alto ? { alto: 'fijo' as const } : {}) } };
}
/** «Llenar» en un eje: su marco tiene que tener un tamaño fijo en ese eje si es el del reparto. */
function llenar(k: 'llenaX' | 'llenaY', si: boolean) {
  cambiarSel((n) => {
    const q = L.poner(n, { [k]: si || undefined }) as Nodo;
    // Un texto que deja de llenar vuelve a su ancho automático.
    return !si && q.tipo === 'texto' && !q.llenaX && !q.llenaY && k === 'llenaX' ? { ...q, modo: 'ancho' } : q;
  });
}
export function aTrazadoSel() {
  cambiarSel((n) => L.aTrazado(n) as Nodo);
}

function Restricciones({ nodos }: { nodos: Nodo[] }) {
  const op: [string, string][] = [['ini', ''], ['fin', ''], ['ambos', ''], ['centro', 'Centro'], ['escala', 'En proporción']];
  const nombres = { fijaX: ['Izquierda', 'Derecha', 'Izquierda y derecha'], fijaY: ['Arriba', 'Abajo', 'Arriba y abajo'] };
  return (
    <div className="lm-dos" title="Cómo se queda cuando su marco cambia de tamaño">
      {(['fijaX', 'fijaY'] as const).map((k) => (
        <select key={k} aria-label={k === 'fijaX' ? 'Se pega en horizontal' : 'Se pega en vertical'} value={comun(nodos, (n) => n[k] ?? 'ini') ?? ''} onChange={(ev) => ponerSel({ [k]: ev.target.value === 'ini' ? undefined : ev.target.value })}>
          {comun(nodos, (n) => n[k] ?? 'ini') === undefined && <option value="">Varios</option>}
          {op.map(([v, n], i) => (
            <option key={v} value={v}>
              {nombres[k][i] ?? n}
            </option>
          ))}
        </select>
      ))}
    </div>
  );
}

function Auto({ n }: { n: Nodo }) {
  const a = n.auto;
  const [lados, setLados] = useState(false);
  const poner = (c: Partial<AutoLayout>, que?: string) => ponerSel({ auto: { ...a!, ...c } }, que);
  if (!a)
    return (
      <section className="lm-seccion">
        <header>
          <h5>Auto layout</h5>
          <button className="lm-mini puesto" title="Coloca lo de dentro en fila (⇧A)" onClick={autoSel}>
            <Ic n="mas" t={14} />
          </button>
        </header>
      </section>
    );
  const [ar, de, ab, iz] = a.relleno;
  const h = a.dir === 'h';
  const ini = (eje: boolean) => (eje === h ? ['izq', 'centro', 'der'] : ['arriba', 'medio', 'base']);
  return (
    <section className="lm-seccion">
      <header>
        <h5>Auto layout</h5>
        <button className="lm-mini puesto" title="Quitarlo (todo se queda donde está)" onClick={() => ponerSel({ auto: undefined })}>
          <Ic n="menos" t={14} />
        </button>
      </header>
      <div className="lm-dos">
        <Segmento valor={a.dir} opciones={[['h', 'En fila', 'horizontal'], ['v', 'En columna', 'vertical']]} poner={(dir) => poner({ dir })} />
        <CampoNum etq="Hueco" titulo="Hueco entre cada uno" valor={a.hueco} poner={(fn) => poner({ hueco: fn(a.hueco) }, 'hueco')} apagado={a.eje === 'entre'} />
        <Segmento valor={a.eje} opciones={[['ini', 'Al principio', ini(true)[0]], ['centro', 'En el centro', ini(true)[1]], ['fin', 'Al final', ini(true)[2]], ['entre', 'Repartidos', h ? 'repartirH' : 'repartirV']]} poner={(eje) => poner({ eje })} />
        <Segmento valor={a.cruz} opciones={[['ini', h ? 'Arriba' : 'A la izquierda', ini(false)[0]], ['centro', 'En el centro', ini(false)[1]], ['fin', h ? 'Abajo' : 'A la derecha', ini(false)[2]]]} poner={(cruz) => poner({ cruz })} />
      </div>
      <div className="lm-dos">
        {lados ? (
          <>
            {([['Arriba', 0], ['Derecha', 1], ['Abajo', 2], ['Izquierda', 3]] as const).map(([t, i]) => (
              <CampoNum key={t} etq={t.slice(0, 3)} titulo={`Margen: ${t.toLowerCase()}`} min={0} valor={a.relleno[i]} poner={(fn) => poner({ relleno: a.relleno.map((x, j) => (j === i ? fn(x) : x)) as AutoLayout['relleno'] }, `relleno${i}`)} />
            ))}
          </>
        ) : (
          <>
            <CampoNum etq={<Ic n="horizontal" t={13} />} titulo="Margen a los lados" min={0} valor={iz === de ? iz : undefined} poner={(fn) => poner({ relleno: [ar, fn(de), ab, fn(iz)] }, 'rellenoX')} />
            <CampoNum etq={<Ic n="vertical" t={13} />} titulo="Margen arriba y abajo" min={0} valor={ar === ab ? ar : undefined} poner={(fn) => poner({ relleno: [fn(ar), de, fn(ab), iz] }, 'rellenoY')} />
          </>
        )}
      </div>
      <button className="lm-enlace" onClick={() => setLados(!lados)}>
        {lados ? 'Márgenes a pares' : 'Cada lado por separado'}
      </button>
      <div className="lm-dos">
        {(['ancho', 'alto'] as const).map((k) => (
          <label key={k} className="lm-casilla" title={`El ${k} del marco sigue a lo que lleva dentro`}>
            <input type="checkbox" checked={a[k] === 'contenido'} onChange={(ev) => poner({ [k]: ev.target.checked ? 'contenido' : 'fijo' })} /> Ajustar {k}
          </label>
        ))}
      </div>
    </section>
  );
}

/** Lo propio de cada figura: esquinas, lados, puntas, arco y puntas de flecha. */
function Figura({ nodos }: { nodos: Nodo[] }) {
  const [cuatro, setCuatro] = useState(false);
  const todos = (...t: Nodo['tipo'][]) => nodos.every((n) => t.includes(n.tipo));
  const cajas = todos('rect', 'imagen', 'marco');
  const conRadio = nodos.every((n) => L.conRadio(n));
  const radio = comun(nodos, (n) => (Array.isArray(n.radio) ? (n.radio.every((x) => x === (n.radio as number[])[0]) ? n.radio[0] : NaN) : n.radio ?? 0));
  const PUNTA: [string, string][] = [['ninguna', 'Sin punta'], ['flecha', 'Flecha'], ['triangulo', 'Triángulo'], ['circulo', 'Círculo'], ['barra', 'Barra']];
  if (!conRadio && !todos('elipse') && !(todos('linea', 'trazado') && nodos.every((n) => L.abierta(n)))) return null;
  return (
    <section className="lm-seccion">
      {conRadio && (
        <div className="lm-dos">
          <CampoNum etq={<Ic n="radio" t={13} />} titulo="Radio de las esquinas" clave={['radio']} min={0} valor={Number.isNaN(radio as number) ? undefined : radio} poner={(fn) => cambiarSel((n) => L.poner(n, { radio: fn(Array.isArray(n.radio) ? n.radio[0] : n.radio ?? 0) || undefined }) as Nodo, 'radio')} />
          {cajas ? (
            <button className={`lm-boton${cuatro ? ' activo' : ''}`} title="Cada esquina con el suyo" onClick={() => setCuatro(!cuatro)}>
              Cada esquina
            </button>
          ) : (
            <span />
          )}
          {todos('poligono') && <CampoNum etq="Lados" titulo="Lados del polígono" min={3} max={60} decimales={0} valor={comun(nodos, (n) => n.lados ?? 3)} poner={(fn) => cambiarSel((n) => ({ ...n, lados: Math.round(fn(n.lados ?? 3)) }), 'lados')} />}
          {todos('estrella') && (
            <>
              <CampoNum etq="Puntas" titulo="Puntas de la estrella" min={3} max={60} decimales={0} valor={comun(nodos, (n) => n.puntas ?? 5)} poner={(fn) => cambiarSel((n) => ({ ...n, puntas: Math.round(fn(n.puntas ?? 5)) }), 'puntas')} />
              <CampoNum etq="Fondo" titulo="Hasta dónde entran los huecos (100 % = sin puntas)" min={1} max={100} decimales={0} sufijo="%" valor={comun(nodos, (n) => (n.interior ?? 0.382) * 100)} poner={(fn) => cambiarSel((n) => ({ ...n, interior: L.red(fn((n.interior ?? 0.382) * 100) / 100, 4) }), 'interior')} />
            </>
          )}
        </div>
      )}
      {cajas && cuatro && (
        <div className="lm-dos">
          {['Arriba izquierda', 'Arriba derecha', 'Abajo izquierda', 'Abajo derecha'].map((t, k) => {
            const i = [0, 1, 3, 2][k];
            const de = (n: Nodo) => (Array.isArray(n.radio) ? n.radio : [n.radio ?? 0, n.radio ?? 0, n.radio ?? 0, n.radio ?? 0]);
            return <CampoNum key={t} etq={['↖', '↗', '↙', '↘'][k]} titulo={`Radio: ${t.toLowerCase()}`} min={0} valor={comun(nodos, (n) => de(n)[i])} poner={(fn) => cambiarSel((n) => ({ ...n, radio: de(n).map((x, j) => (j === i ? fn(x) : x)) }), `radio${i}`)} />;
          })}
        </div>
      )}
      {todos('elipse') && (
        <div className="lm-dos">
          <CampoNum etq="Arco" titulo="Cuánto de la elipse se dibuja" min={0} max={360} decimales={0} sufijo="°" valor={comun(nodos, (n) => n.arco?.barre ?? 360)} poner={(fn) => cambiarSel((n) => arco(n, { barre: fn(n.arco?.barre ?? 360) }), 'barre')} />
          <CampoNum etq="Desde" titulo="Dónde empieza el arco (0 = a la derecha)" decimales={0} sufijo="°" valor={comun(nodos, (n) => n.arco?.ini ?? 0)} poner={(fn) => cambiarSel((n) => arco(n, { ini: fn(n.arco?.ini ?? 0) }), 'ini')} />
          <CampoNum etq="Hueco" titulo="Anillo: cuánto hueco lleva dentro" min={0} max={99} decimales={0} sufijo="%" valor={comun(nodos, (n) => (n.arco?.hueco ?? 0) * 100)} poner={(fn) => cambiarSel((n) => arco(n, { hueco: L.red(fn((n.arco?.hueco ?? 0) * 100) / 100, 4) }), 'huecoArco')} />
        </div>
      )}
      {todos('linea', 'trazado') && nodos.every((n) => L.abierta(n)) && (
        <div className="lm-dos">
          {(['puntaIni', 'puntaFin'] as const).map((k) => (
            <select key={k} aria-label={k === 'puntaIni' ? 'Punta del principio' : 'Punta del final'} title={k === 'puntaIni' ? 'Punta del principio' : 'Punta del final'} value={comun(nodos, (n) => n[k] ?? 'ninguna') ?? ''} onChange={(ev) => ponerSel({ [k]: ev.target.value === 'ninguna' ? undefined : ev.target.value })}>
              {PUNTA.map(([v, t]) => (
                <option key={v} value={v}>
                  {t}
                </option>
              ))}
            </select>
          ))}
        </div>
      )}
    </section>
  );
}
function arco(n: Nodo, c: Partial<NonNullable<Nodo['arco']>>): Nodo {
  const a = { ini: 0, barre: 360, hueco: 0, ...n.arco, ...c };
  return L.poner(n, { arco: a.barre >= 360 && !a.hueco && !a.ini ? undefined : a }) as Nodo;
}

function Apariencia({ nodos }: { nodos: Nodo[] }) {
  const f = comun(nodos, (n) => n.fusion ?? 'normal');
  return (
    <section className="lm-seccion">
      <div className="lm-dos">
        <CampoNum etq={<Ic n="opacidad" t={13} />} titulo="Opacidad (teclas 1 a 9, 0 = 100 %)" clave={['opacidad']} min={0} max={100} decimales={0} sufijo="%" valor={comun(nodos, (n) => (n.opacidad ?? 1) * 100)} poner={(fn) => cambiarSel((n) => { const v = L.red(fn((n.opacidad ?? 1) * 100) / 100, 4); return L.poner(n, { opacidad: v >= 1 ? undefined : v }) as Nodo; }, 'opacidad')} />
        <select title="Cómo se mezcla con lo que tiene debajo dentro del diseño (con el vídeo no se mezcla)" value={f ?? ''} onChange={(ev) => ponerSel({ fusion: ev.target.value === 'normal' ? undefined : ev.target.value })}>
          {f === undefined && <option value="">Varios</option>}
          {L.FUSIONES_NODO.map(([id, n]) => (
            <option key={id} value={id}>
              {n}
            </option>
          ))}
        </select>
      </div>
    </section>
  );
}

function Trazo({ nodos }: { nodos: Nodo[] }) {
  const abiertos = nodos.some((n) => L.abierta(n));
  const textos = nodos.some((n) => n.tipo === 'texto');
  const conGuion = nodos.every((n) => !!n.guion);
  return (
    <>
      <div className="lm-dos">
        <CampoNum etq="Gros." titulo="Grosor" clave={['grosor']} min={0} valor={comun(nodos, (n) => n.grosor ?? 1)} poner={(fn) => cambiarSel((n) => ({ ...n, grosor: fn(n.grosor ?? 1) }), 'grosor')} />
        <select title={abiertos ? 'Una línea abierta lleva el borde en el centro' : 'Por dónde va el borde'} disabled={abiertos} value={comun(nodos, (n) => L.ladoBorde(n)) ?? ''} onChange={(ev) => ponerSel({ lado: ev.target.value as Nodo['lado'] })}>
          {!textos && <option value="dentro">Dentro</option>}
          <option value="centro">Centro</option>
          <option value="fuera">Fuera</option>
        </select>
      </div>
      {!textos && (
        <>
          <div className="lm-dos">
            <Segmento valor={comun(nodos, (n) => n.remate ?? 'plano')} opciones={[['plano', 'Extremos planos', 'rematePlano'], ['redondo', 'Extremos redondos', 'remateRedondo'], ['cuadrado', 'Extremos cuadrados', 'remateCuadrado']]} poner={(remate) => ponerSel({ remate })} />
            <Segmento valor={comun(nodos, (n) => n.union ?? 'pico')} opciones={[['pico', 'Esquinas en pico', 'unionPico'], ['redonda', 'Esquinas redondas', 'unionRedonda'], ['bisel', 'Esquinas en bisel', 'unionBisel']]} poner={(union) => ponerSel({ union })} />
          </div>
          <label className="lm-casilla">
            <input type="checkbox" checked={conGuion} onChange={(ev) => cambiarSel((n) => L.poner(n, ev.target.checked ? { guion: (n.grosor ?? 1) * 3, hueco: (n.grosor ?? 1) * 2 } : { guion: undefined, hueco: undefined }) as Nodo)} /> Discontinuo
          </label>
          {conGuion && (
            <div className="lm-dos">
              <CampoNum etq="Raya" titulo="Largo de cada raya" min={0.5} valor={comun(nodos, (n) => n.guion)} poner={(fn) => cambiarSel((n) => ({ ...n, guion: fn(n.guion ?? 1) }), 'guion')} />
              <CampoNum etq="Hueco" titulo="Hueco entre rayas" min={0} valor={comun(nodos, (n) => n.hueco ?? n.guion)} poner={(fn) => cambiarSel((n) => ({ ...n, hueco: fn(n.hueco ?? n.guion ?? 1) }), 'huecoRaya')} />
            </div>
          )}
        </>
      )}
    </>
  );
}

const PESOS = [[100, 'Muy fina'], [200, 'Extrafina'], [300, 'Fina'], [400, 'Normal'], [500, 'Media'], [600, 'Seminegrita'], [700, 'Negrita'], [800, 'Extranegrita'], [900, 'Black']] as const;
function Letra({ nodos }: { nodos: Nodo[] }) {
  const mac = useFuentesMac();
  const estilos = useEstado((e) => e.proyecto.estilos);
  const clips = useEstado((e) => e.proyecto.clips);
  const l = useSyncExternalStore(ed.suscribir, () => ed.get().l);
  // Las de archivo: las de la plantilla del proyecto y las que ya lleva el diseño.
  const deArchivo = new Map<string, string>();
  for (const e of [estilos.subtitulo, estilos.titulo, ...clips.map((c) => c.estilo)]) if (e?.archivoFuente && !e.archivoFuente.endsWith('.ttc') && (!e.archivoFuente.startsWith('/System/') || e.archivoFuente.endsWith('/SFNS.ttf'))) deArchivo.set(e.fuente, e.archivoFuente);
  for (const f of L.fuentesDeLamina(l) as { fuente: string; archivoFuente: string }[]) deArchivo.set(f.fuente, f.archivoFuente);
  const fuente = comun(nodos, (n) => n.fuente ?? L.FUENTE_DEF);
  const poner = (f: string, archivo?: string) => ponerSel({ fuente: f, archivoFuente: archivo });
  const elegirArchivo = async () => {
    const ruta = await window.filmDiseno.elegirFuente();
    if (!ruta) return;
    const nombre = ruta.split('/').pop()!.replace(/\.[^.]+$/, '').replace(/["'\\;:{}()<>]/g, '');
    poner(nombre, ruta);
  };
  return (
    <section className="lm-seccion">
      <header>
        <h5>Texto</h5>
      </header>
      <select
        title="Letra"
        value={fuente ?? ''}
        onChange={(ev) => {
          const v = ev.target.value;
          if (v === '\u0001') void elegirArchivo();
          else poner(v, deArchivo.get(v));
        }}
      >
        {fuente === undefined && <option value="">Varias</option>}
        {fuente !== undefined && !RECOMENDADAS.includes(fuente) && !mac.includes(fuente) && !deArchivo.has(fuente) && <option value={fuente}>{fuente}</option>}
        {deArchivo.size > 0 && (
          <optgroup label="De archivo">
            {[...deArchivo.keys()].map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </optgroup>
        )}
        <optgroup label="Recomendadas">
          {RECOMENDADAS.map((f) => (
            <option key={f} value={f} style={{ fontFamily: f }}>
              {f}
            </option>
          ))}
        </optgroup>
        {mac.length > 0 && (
          <optgroup label="Todas las del Mac">
            {mac.map((f) => (
              <option key={f} value={f} style={{ fontFamily: f }}>
                {f}
              </option>
            ))}
          </optgroup>
        )}
        <option value={'\u0001'}>Un archivo de letra…</option>
      </select>
      <div className="lm-dos">
        <select title="Grosor" value={comun(nodos, (n) => n.peso ?? 400) ?? ''} onChange={(ev) => ponerSel({ peso: Number(ev.target.value) })}>
          {comun(nodos, (n) => n.peso ?? 400) === undefined && <option value="">Varios</option>}
          {PESOS.map(([v, n]) => (
            <option key={v} value={v}>
              {n}
            </option>
          ))}
        </select>
        <CampoNum etq="Tam." titulo="Tamaño de la letra" min={1} max={2000} valor={comun(nodos, (n) => n.tam ?? 64)} poner={(fn) => cambiarSel((n) => ({ ...n, tam: fn(n.tam ?? 64) }), 'tam')} />
        <CampoNum etq="Línea" titulo="Interlineado (vacío: automático)" min={10} max={1000} decimales={0} sufijo="%" vacio="Auto" desde={120} valor={(() => { const v = comun(nodos, (n) => n.interlineado ?? -1); return v === undefined || v < 0 ? undefined : v * 100; })()} poner={(fn) => cambiarSel((n) => ({ ...n, interlineado: L.red(fn((n.interlineado ?? 1.2) * 100) / 100, 4) }), 'interlineado')} quitar={() => ponerSel({ interlineado: undefined })} />
        <CampoNum etq="Letras" titulo="Espacio entre letras" min={-50} max={300} decimales={1} sufijo="%" paso={0.5} valor={comun(nodos, (n) => (n.espaciado ?? 0) * 100)} poner={(fn) => cambiarSel((n) => L.poner(n, { espaciado: L.red(fn((n.espaciado ?? 0) * 100) / 100, 5) || undefined }) as Nodo, 'espaciado')} />
        <Segmento valor={comun(nodos, (n) => n.alinear ?? 'izq')} opciones={[['izq', 'A la izquierda', 'textoIzq'], ['centro', 'Centrado', 'textoCentro'], ['der', 'A la derecha', 'textoDer'], ['justo', 'Justificado', 'textoJusto']]} poner={(alinear) => ponerSel({ alinear })} />
        <Segmento valor={comun(nodos, (n) => n.alinearV ?? 'arriba')} opciones={[['arriba', 'Arriba', 'arriba'], ['medio', 'En medio', 'medio'], ['abajo', 'Abajo', 'base']]} poner={(alinearV) => ponerSel({ alinearV })} />
        <Segmento valor={comun(nodos, (n) => n.modo ?? 'ancho')} opciones={[['ancho', 'Ancho automático: una línea que crece', 'modoAncho'], ['alto', 'Alto automático: el ancho es fijo y crece hacia abajo', 'modoAlto'], ['fijo', 'Tamaño fijo', 'modoFijo']]} poner={(modo) => cambiarSel((n) => L.textoMedido({ ...n, modo }, medir) as Nodo)} />
        <Segmento valor={comun(nodos, (n) => n.letras ?? 'normal')} opciones={[['normal', 'Aa'], ['mayusculas', 'AA'], ['minusculas', 'aa']]} poner={(letras) => ponerSel({ letras: letras === 'normal' ? undefined : letras })} />
      </div>
      <div className="lm-dos">
        <label className="lm-casilla">
          <input type="checkbox" checked={nodos.every((n) => !!n.cursiva)} onChange={(ev) => ponerSel({ cursiva: ev.target.checked || undefined })} /> Cursiva
        </label>
        <label className="lm-casilla">
          <input type="checkbox" checked={nodos.every((n) => !!n.subrayado)} onChange={(ev) => ponerSel({ subrayado: ev.target.checked || undefined })} /> Subrayado
        </label>
      </div>
    </section>
  );
}

const EFECTO: Record<EfectoNodo['tipo'], { nombre: string; nuevo: EfectoNodo }> = {
  sombra: { nombre: 'Sombra', nuevo: { tipo: 'sombra', x: 0, y: 8, radio: 24, color: '#000000', op: 0.35 } },
  interior: { nombre: 'Sombra interior', nuevo: { tipo: 'interior', x: 0, y: 4, radio: 12, color: '#000000', op: 0.35 } },
  desenfoque: { nombre: 'Desenfoque', nuevo: { tipo: 'desenfoque', radio: 12 } },
};
function Efectos({ nodos }: { nodos: Nodo[] }) {
  const suyos = nodos.map((n) => n.efectos ?? []);
  const iguales = suyos.every((s) => s === suyos[0] || JSON.stringify(s) === JSON.stringify(suyos[0]));
  const es = iguales ? suyos[0] : [];
  const poner = (fn: (e: EfectoNodo[]) => EfectoNodo[], que?: string) => cambiarSel((n) => { const x = fn(n.efectos ?? []); return L.poner(n, { efectos: x.length ? x : undefined }) as Nodo; }, que);
  const una = (i: number, k: keyof EfectoNodo, que: string) => (fn: (v: number) => number) => poner((x) => x.map((e, j) => (j === i ? { ...e, [k]: fn((e[k] as number) ?? 0) } : e)), `${que}${i}`);
  return (
    <section className="lm-seccion">
      <header>
        <h5>Efectos</h5>
        <button className="lm-mini puesto" title="Añadir un efecto" onClick={() => poner((x) => (iguales ? [...x, EFECTO.sombra.nuevo] : [EFECTO.sombra.nuevo]))}>
          <Ic n="mas" t={14} />
        </button>
      </header>
      {!iguales && <p className="lm-ayuda">Son distintos. Pulsa + para poner el mismo en todos.</p>}
      {es.map((e, i) => (
        <div key={i} className={`lm-pintura${e.oculto ? ' oculta' : ''}`}>
          <div className="lm-fila">
            <select aria-label="Tipo de efecto" value={e.tipo} onChange={(ev) => poner((x) => x.map((y, j) => (j === i ? { ...EFECTO[ev.target.value as EfectoNodo['tipo']].nuevo, ...(y.tipo !== 'desenfoque' && ev.target.value !== 'desenfoque' ? { ...y, tipo: ev.target.value as EfectoNodo['tipo'] } : {}) } : y)))}>
              {Object.entries(EFECTO).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.nombre}
                </option>
              ))}
            </select>
            <button className="lm-mini puesto" title={e.oculto ? 'Enseñar' : 'Esconder'} onClick={() => poner((x) => x.map((y, j) => (j === i ? (L.poner(y, { oculto: y.oculto ? undefined : true }) as EfectoNodo) : y)))}>
              <Ic n={e.oculto ? 'ojoNo' : 'ojo'} t={13} />
            </button>
            <button className="lm-mini puesto" title="Quitar" onClick={() => poner((x) => x.filter((_, j) => j !== i))}>
              <Ic n="menos" t={13} />
            </button>
          </div>
          {e.tipo === 'desenfoque' ? (
            <CampoNum etq="Cantidad" titulo="Cuánto se desenfoca la capa" min={0} max={500} valor={e.radio} poner={una(i, 'radio', 'er')} />
          ) : (
            <>
              <div className="lm-dos">
                <CampoNum etq="X" titulo="Hacia el lado" valor={e.x ?? 0} poner={una(i, 'x', 'ex')} min={-2000} max={2000} />
                <CampoNum etq="Y" titulo="Hacia abajo" valor={e.y ?? 0} poner={una(i, 'y', 'ey')} min={-2000} max={2000} />
                <CampoNum etq="Suave" titulo="Desenfoque de la sombra" min={0} max={500} valor={e.radio} poner={una(i, 'radio', 'er')} />
                <CampoNum etq="Crece" titulo="Cuánto crece la sombra antes de desenfocarse" min={-200} max={200} valor={e.crece ?? 0} poner={una(i, 'crece', 'ec')} />
              </div>
              <div className="lm-fila">
                <CampoColor color={e.color ?? '#000000'} titulo="Color de la sombra" poner={(color) => poner((x) => x.map((y, j) => (j === i ? { ...y, color } : y)), `ecolor${i}`)} />
                <Pct v={e.op ?? 1} poner={(fn) => poner((x) => x.map((y, j) => (j === i ? { ...y, op: fn(y.op ?? 1) } : y)), `eop${i}`)} />
              </div>
            </>
          )}
        </div>
      ))}
    </section>
  );
}

// ── Animación ─────────────────────────────────────────────────────────
const TIPO_PASO: [string, string][] = [['', 'Ninguna'], ['fundido', 'Fundido'], ['sube', 'Sube'], ['baja', 'Baja'], ['desliza', 'Desliza'], ['pop', 'Pop'], ['encoge', 'Encoge'], ['desenfocado', 'Desenfocado'], ['dibuja', 'Se dibuja']];
const CURVA: [string, string][] = [['subtitulos', 'Rápida y frena'], ['frena', 'Frena mucho'], ['suave', 'Suave'], ['lineal', 'Constante']];
function Paso({ nombre, e, poner, dibuja, lado }: { nombre: string; e: PasoNodo | undefined; poner: (e: PasoNodo | undefined, que?: string) => void; dibuja: boolean; lado: 'entra' | 'sale' }) {
  const c = L.cfgPaso(e);
  return (
    <>
      <div className="lm-dos">
        <span className="lm-etq">{nombre}</span>
        <select aria-label={nombre} value={e?.tipo ?? ''} onChange={(ev) => poner(ev.target.value ? { ...(e ? { retraso: e.retraso, curva: e.curva } : {}), tipo: ev.target.value as PasoNodo['tipo'] } : undefined)}>
          {TIPO_PASO.filter(([t]) => t !== 'dibuja' || dibuja).map(([t, n]) => (
            <option key={t} value={t}>
              {n}
            </option>
          ))}
        </select>
      </div>
      {e && c && (
        <div className="lm-dos">
          <CampoNum etq={lado === 'entra' ? 'Espera' : 'Antes'} titulo={lado === 'entra' ? 'Segundos desde que empieza el diseño' : 'Segundos antes de que acabe el diseño'} min={0} max={600} paso={0.05} sufijo=" s" valor={c.retraso} poner={(fn) => poner({ ...e, retraso: fn(c.retraso) || undefined }, `${lado}r`)} />
          <CampoNum etq="Dura" titulo="Lo que tarda" min={0.05} max={20} paso={0.05} sufijo=" s" valor={c.dur} poner={(fn) => poner({ ...e, dur: fn(c.dur) }, `${lado}d`)} />
          <select title="Cómo va de rápido" value={c.curva} onChange={(ev) => poner({ ...e, curva: ev.target.value as PasoNodo['curva'] })}>
            {CURVA.map(([v, n]) => (
              <option key={v} value={v}>
                {n}
              </option>
            ))}
          </select>
          {!['fundido', 'dibuja'].includes(e.tipo) ? <CampoNum etq="Fuerza" titulo="Cuánto se mueve" min={0} max={200} decimales={0} sufijo="%" valor={c.fuerza * 100} poner={(fn) => poner({ ...e, fuerza: L.red(fn(c.fuerza * 100) / 100, 3) }, `${lado}f`)} /> : <span />}
        </div>
      )}
    </>
  );
}
function Animacion({ nodos }: { nodos: Nodo[] }) {
  const poner = (lado: 'entra' | 'sale') => (e: PasoNodo | undefined, que?: string) =>
    cambiarSel((n) => {
      const a = L.poner(n.anima ?? {}, { [lado]: e }) as NonNullable<Nodo['anima']>;
      return L.poner(n, { anima: a.entra || a.sale ? a : undefined }) as Nodo;
    }, que);
  const dibuja = nodos.every((n) => L.puedeDibujarse(n));
  const de = (lado: 'entra' | 'sale') => (nodos.every((n) => JSON.stringify(n.anima?.[lado]) === JSON.stringify(nodos[0].anima?.[lado])) ? nodos[0].anima?.[lado] : undefined);
  return (
    <section className="lm-seccion">
      <header>
        <h5>Animación</h5>
      </header>
      <Paso nombre="Entrada" lado="entra" e={de('entra')} dibuja={dibuja} poner={poner('entra')} />
      <Paso nombre="Salida" lado="sale" e={de('sale')} dibuja={dibuja} poner={poner('sale')} />
    </section>
  );
}
/** Lo que solo existe como keyframe: crecer, el punto de anclaje y cuánto del trazado se ve. */
function EnElTiempo({ nodos }: { nodos: Nodo[] }) {
  const ancla = useSyncExternalStore(tiempo.suscribir, () => tiempo.get().ancla);
  const T = iniL() + useSyncExternalStore(relojL.suscribir, () => (ed.get().reproduce ? 0 : relojL.get()));
  const pct = (prop: PropNodo, etq: string, titulo: string, max: number) => (
    <CampoNum etq={etq} titulo={titulo} clave={[prop]} min={0} max={max} decimales={1} sufijo="%" valor={comun(nodos, (n) => (L.valorNodo(n, prop, T) as number) * 100)} poner={(fn) => ponerValor(prop, (v) => L.red(fn(v * 100) / 100, 5))} />
  );
  const parte = (i: 0 | 1) => (fn: (v: number) => number) =>
    cambiarSel((n) => {
      const a = [...(n.ancla ?? [0.5, 0.5])] as [number, number];
      a[i] = L.red(fn(a[i] * 100) / 100, 4);
      return L.poner(n, { ancla: a[0] === 0.5 && a[1] === 0.5 ? undefined : a }) as Nodo;
    }, `ancla${i}`);
  return (
    <section className="lm-seccion">
      <header>
        <h5>Keyframes</h5>
        <button className={`lm-boton${ancla ? ' activo' : ''}`} title="Mover con el ratón el punto alrededor del que gira y crece (Y)" onClick={() => tiempo.set((t) => ({ ...t, ancla: !t.ancla }))}>
          Mover ancla
        </button>
      </header>
      <div className="lm-dos">
        {pct('escala', 'Escala', 'Escala: crece alrededor de su punto de anclaje sin cambiar el diseño', 10000)}
        <span />
        {pct('escalaX', 'Esc. X', 'Escala solo a lo ancho', 10000)}
        {pct('escalaY', 'Esc. Y', 'Escala solo a lo alto', 10000)}
        <CampoNum etq="Ancla X" titulo="Punto de anclaje, de izquierda (0) a derecha (100)" min={-1000} max={1000} decimales={1} valor={comun(nodos, (n) => (n.ancla?.[0] ?? 0.5) * 100)} poner={parte(0)} />
        <CampoNum etq="Ancla Y" titulo="Punto de anclaje, de arriba (0) a abajo (100)" min={-1000} max={1000} decimales={1} valor={comun(nodos, (n) => (n.ancla?.[1] ?? 0.5) * 100)} poner={parte(1)} />
        {nodos.every((n) => L.puedeAnimar(n, 'u0')) && (
          <>
            {pct('u0', 'Desde', 'Trazado: dónde empieza a verse el borde (0 = el principio)', 100)}
            {pct('u1', 'Hasta', 'Trazado: hasta dónde se ve el borde (100 = entero). De 0 a 100, se dibuja solo', 100)}
          </>
        )}
      </div>
    </section>
  );
}
function Escalonado({ n }: { n: Nodo }) {
  const s = n.escalona;
  const poner = (c: Partial<NonNullable<Nodo['escalona']>> | null, que?: string) => ponerSel({ escalona: c === null ? undefined : (L.poner({ paso: 0.12, ...s }, c) as Nodo['escalona']) }, que);
  return (
    <section className="lm-seccion">
      <header>
        <h5>Uno detrás de otro</h5>
        <button className="lm-mini puesto" title={s ? 'Quitarlo' : 'Lo de dentro entra (y sale) escalonado'} onClick={() => poner(s ? null : { entra: { tipo: 'sube', dur: 0.4 } })}>
          <Ic n={s ? 'menos' : 'mas'} t={14} />
        </button>
      </header>
      {s && (
        <>
          <div className="lm-dos">
            <CampoNum etq="Cada" titulo="Segundos entre uno y el siguiente" min={0} max={10} paso={0.02} sufijo=" s" valor={s.paso} poner={(fn) => poner({ paso: fn(s.paso) }, 'paso')} />
            <label className="lm-casilla">
              <input type="checkbox" checked={!!s.inverso} onChange={(ev) => poner({ inverso: ev.target.checked || undefined })} /> Al revés
            </label>
          </div>
          <Paso nombre="Entrada" lado="entra" e={s.entra} dibuja poner={(entra, que) => poner({ entra }, que && `h${que}`)} />
          <Paso nombre="Salida" lado="sale" e={s.sale} dibuja poner={(sale, que) => poner({ sale }, que && `h${que}`)} />
          <p className="lm-ayuda">Vale para los que no tengan una animación propia.</p>
        </>
      )}
    </section>
  );
}

/** Sin nada elegido: el lienzo, el fondo y lo que dura. */
function SinNada({ l }: { l: Lamina }) {
  const f = useSyncExternalStore(fondo.suscribir, fondo.get);
  const a = useSyncExternalStore(abierta.suscribir, abierta.get);
  const clip = useEstado((e) => e.proyecto.clips.find((c) => c.id === a?.clip));
  const vertical = useEstado((e) => e.proyecto.formato === '9:16');
  if (!clip || !a) return null;
  return (
    <div className="lm-props">
      <section className="lm-seccion">
        <header>
          <h5 className="grande">Lienzo</h5>
          <span className="lm-tenue">
            {l.ancho} × {l.alto}
          </span>
        </header>
        <CampoNum etq="Dura" titulo="Lo que dura el clip en la línea de tiempo" min={0.2} max={600} paso={0.1} sufijo=" s" valor={clip.dur} poner={(fn) => ponerDuracion(fn(clip.dur))} />
      </section>
      <section className="lm-seccion">
        <header>
          <h5>Fondo del vídeo</h5>
        </header>
        {a.foto ? (
          <>
            <label className="lm-casilla">
              <input type="checkbox" checked={f.visible} onChange={(ev) => fondo.set((x) => ({ ...x, visible: ev.target.checked }))} /> Ver el fotograma detrás
            </label>
            <label className="lm-desliza">
              <span>Opacidad</span>
              <input type="range" min={0.05} max={1} step={0.01} disabled={!f.visible} value={f.opacidad} onChange={(ev) => fondo.set((x) => ({ ...x, opacidad: Number(ev.target.value) }))} />
              <span>{Math.round(f.opacidad * 100)} %</span>
            </label>
          </>
        ) : (
          <p className="lm-ayuda">No hay vídeo en este punto del montaje.</p>
        )}
        {vertical && (
          <label className="lm-casilla">
            <input type="checkbox" checked={f.zona} onChange={(ev) => fondo.set((x) => ({ ...x, zona: ev.target.checked }))} /> Zona segura de Instagram
          </label>
        )}
        <p className="lm-ayuda">Solo es una guía: lo que se exporta es el dibujo, con lo demás transparente.</p>
      </section>
    </div>
  );
}
