// Las secuencias del proyecto (src/secuencias.ts): pestañas encima de la línea de tiempo, la ventana para crear
// una, sus tarjetas en Medios y los avisos del visor. Con una sola, solo se ve el botón «+ Secuencia».
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { FORMATOS } from '../../shared/modelo.mjs';
import { FPS, idMedioDe, nombreLibreDe } from '../../shared/secuencias.mjs';
import { almacen, medios, reloj, useEstado, useMedios } from '../estado';
import { abrirSecuencia, borrando, borrar, cerradas, cerrarPestana, crearSecuencia, ordenar, origenes, pidiendo, preparandose, renombrar, secuenciasDe, usos, type Origen, type Resumen } from '../secuencias';
import type { Formato } from '../tipos';
import { Icono } from './Iconos';
import './secuencias.css';

const largo = (s: number) => {
  const m = Math.floor(s / 60);
  return `${m}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
};
const useLista = () => {
  const secuencias = useEstado((e) => e.proyecto.secuencias);
  const p = useEstado((e) => e.proyecto);
  // (la lista cambia con cada edición por la duración de la abierta: es barata, las demás no se recorren)
  return useMemo(() => secuenciasDe(p), [secuencias, p.secuencia, p.clips, p.formato, p.fps]); // eslint-disable-line react-hooks/exhaustive-deps
};
const useCerradas = () => useSyncExternalStore(cerradas.suscribir, cerradas.get);
/** «Reel» para lo vertical y «Secuencia» para lo demás. */
const base = (f: Formato) => (f === '9:16' ? 'Reel' : 'Secuencia');
const OTROS: Record<Formato, Formato> = { '16:9': '9:16', '4:3': '9:16', '9:16': '16:9' };

export function BotonSecuencia() {
  const n = useEstado((e) => e.proyecto.secuencias?.length ?? 1);
  if (n > 1) return null;
  return (
    <button className="boton-texto" title="Otra línea de tiempo en este proyecto, con los mismos brutos: un reel en 9:16 sacado del largo, otra versión…" onClick={() => pidiendo.set({})}>
      + Secuencia
    </button>
  );
}

export function PestanasSecuencias() {
  const lista = useLista();
  const fuera = useCerradas();
  const [menu, setMenu] = useState<{ x: number; y: number; id: string } | null>(null);
  const [editando, setEditando] = useState<string | null>(null);
  const [mueve, setMueve] = useState<{ id: string; hueco: number } | null>(null);
  const [verCerradas, setVerCerradas] = useState<{ x: number; y: number } | null>(null);
  const barra = useRef<HTMLDivElement>(null);
  const activa = lista.find((s) => s.activa)?.id;
  // La abierta, siempre a la vista.
  useEffect(() => void barra.current?.querySelector('.activa')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }), [activa]);
  if (lista.length < 2) return <VentanasSecuencias />;
  const vistas = lista.filter((s) => s.activa || !fuera.includes(s.id));
  const cerradasAqui = lista.filter((s) => !vistas.includes(s));

  const pulsar = (e: React.PointerEvent, s: Resumen) => {
    if (e.button !== 0 || e.ctrlKey || (e.target as HTMLElement).closest('button, input')) return;
    const x0 = e.clientX;
    let hueco: number | null = null;
    abrirSecuencia(s.id);
    const mover = (ev: PointerEvent) => {
      if (hueco === null && Math.abs(ev.clientX - x0) < 6) return;
      const ps = [...barra.current!.querySelectorAll<HTMLElement>('[data-secuencia]')];
      const n = ps.filter((el) => ev.clientX > el.getBoundingClientRect().left + el.offsetWidth / 2).length;
      // El hueco se cuenta en la lista entera (las cerradas siguen en su sitio).
      hueco = n < ps.length ? lista.findIndex((x) => x.id === ps[n].dataset.secuencia) : lista.length;
      setMueve({ id: s.id, hueco });
    };
    const soltar = () => {
      window.removeEventListener('pointermove', mover);
      setMueve(null);
      if (hueco !== null) ordenar(s.id, hueco);
    };
    window.addEventListener('pointermove', mover);
    window.addEventListener('pointerup', soltar, { once: true });
  };

  return (
    <div className="secuencias" ref={barra} role="tablist" aria-label="Secuencias">
      {vistas.map((s) => (
        <div
          key={s.id}
          role="tab"
          aria-selected={s.activa}
          data-secuencia={s.id}
          className={`secuencia${s.activa ? ' activa' : ''}${mueve?.id === s.id ? ' moviendo' : ''}${mueve && lista[mueve.hueco]?.id === s.id ? ' hueco' : ''}`}
          title={`${s.nombre}\n${s.formato} · ${s.fps} fps · ${largo(s.duracion)}\nDoble clic: cambiarle el nombre · arrastra: cambiarla de sitio · clic derecho: duplicar, borrar…`}
          onPointerDown={(e) => pulsar(e, s)}
          onDoubleClick={() => setEditando(s.id)}
          onContextMenu={(e) => {
            e.preventDefault();
            setMenu({ x: e.clientX, y: e.clientY, id: s.id });
          }}
        >
          <span className={`sec-formato f${s.formato.replace(':', 'x')}`} aria-hidden="true" />
          {editando === s.id ? (
            <input
              autoFocus
              defaultValue={s.nombre}
              onFocus={(e) => e.target.select()}
              onPointerDown={(e) => e.stopPropagation()}
              onDoubleClick={(e) => e.stopPropagation()}
              onBlur={(e) => {
                const n = e.target.value;
                setEditando(null);
                if (n.trim() && n.trim() !== s.nombre) renombrar(s.id, n);
              }}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === 'Escape') (e.target as HTMLInputElement).value = s.nombre;
                if (e.key === 'Enter' || e.key === 'Escape') (e.target as HTMLInputElement).blur();
              }}
            />
          ) : (
            <span className="sec-nombre">{s.nombre}</span>
          )}
          <span className="tenue mini">{s.formato}</span>
          {vistas.length > 1 && (
            <button className="sec-cerrar" title="Cerrar la pestaña (no borra la secuencia)" onClick={() => cerrarPestana(s.id)}>
              ×
            </button>
          )}
        </div>
      ))}
      <button className="sec-mas" title="Secuencia nueva: vacía, con lo elegido, con el tramo marcado (I y O) o copiada de esta" onClick={() => pidiendo.set({})}>
        <Icono n="mas" t={13} />
      </button>
      {cerradasAqui.length > 0 && (
        <button
          className="sec-cerradas"
          title="Secuencias con la pestaña cerrada"
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            setVerCerradas({ x: r.left, y: r.bottom + 4 });
          }}
        >
          {cerradasAqui.length} {cerradasAqui.length === 1 ? 'cerrada' : 'cerradas'}
        </button>
      )}
      {verCerradas && <Menu {...verCerradas} cerrar={() => setVerCerradas(null)} items={cerradasAqui.map((s) => ({ t: s.nombre, nota: s.formato, fn: () => abrirSecuencia(s.id) }))} />}
      {menu && <MenuSecuencia {...menu} cerrar={() => setMenu(null)} alRenombrar={() => setEditando(menu.id)} />}
      <VentanasSecuencias />
    </div>
  );
}

type Item = { t: string; nota?: string; fn: () => void; off?: boolean } | '-';
/** Un menú como el de los clips (mismo aspecto), que se cierra al pulsar fuera o con Esc. */
function Menu({ x, y, items, cerrar }: { x: number; y: number; items: Item[]; cerrar: () => void }) {
  const caja = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x, y });
  useLayoutEffect(() => {
    const r = caja.current!.getBoundingClientRect();
    setPos({ x: Math.min(x, window.innerWidth - r.width - 8), y: Math.max(8, Math.min(y, window.innerHeight - r.height - 8)) });
  }, [x, y]);
  useEffect(() => {
    const fuera = (e: Event) => !caja.current?.contains(e.target as Node) && cerrar();
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      cerrar();
    };
    window.addEventListener('pointerdown', fuera, true);
    window.addEventListener('keydown', tecla, true);
    return () => {
      window.removeEventListener('pointerdown', fuera, true);
      window.removeEventListener('keydown', tecla, true);
    };
  }, [cerrar]);
  return (
    <div className="menu-clip" ref={caja} style={{ left: pos.x, top: pos.y }} role="menu" onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()} onContextMenu={(e) => e.preventDefault()}>
      {items.map((it, i) =>
        it === '-' ? (
          <div key={i} className="menu-sep" />
        ) : (
          <button
            key={i}
            role="menuitem"
            disabled={it.off}
            onClick={() => {
              cerrar();
              it.fn();
            }}
          >
            <span>{it.t}</span>
            {it.nota && <span className="tenue">{it.nota}</span>}
          </button>
        ),
      )}
    </div>
  );
}

function MenuSecuencia({ x, y, id, cerrar, alRenombrar }: { x: number; y: number; id: string; cerrar: () => void; alRenombrar: () => void }) {
  const p = almacen.get().proyecto;
  const s = secuenciasDe(p).find((k) => k.id === id);
  if (!s) return null;
  const copia = (formato: Formato) =>
    void crearSecuencia({ origen: 'copia', de: id, formato, fps: s.fps, nombre: nombreLibreDe(p, formato === s.formato ? `${s.nombre} copia` : `${s.nombre} ${formato.replace(':', 'x')}`) });
  return (
    <Menu
      {...{ x, y, cerrar }}
      items={[
        { t: 'Cambiar el nombre', nota: 'doble clic', fn: alRenombrar },
        '-',
        { t: 'Duplicar', fn: () => copia(s.formato) },
        ...(Object.keys(FORMATOS) as Formato[]).filter((f) => f !== s.formato).map((f) => ({ t: `Duplicar en ${f}`, fn: () => copia(f), off: s.vacia })),
        '-',
        { t: 'Cerrar la pestaña', fn: () => cerrarPestana(id) },
        { t: 'Borrar la secuencia', fn: () => borrar(id) },
      ]}
    />
  );
}

const NOMBRE_ORIGEN: Record<Origen, string> = { vacia: 'Vacía', seleccion: 'Con lo que tengo elegido', tramo: 'Con el tramo marcado (I y O)', copia: 'Copiada de la abierta' };

function VentanasSecuencias() {
  const pedido = useSyncExternalStore(pidiendo.suscribir, pidiendo.get);
  const fuera = useSyncExternalStore(borrando.suscribir, borrando.get);
  return (
    <>
      {pedido && <NuevaSecuencia inicial={pedido} />}
      {fuera && <ConfirmarBorrar id={fuera} />}
    </>
  );
}

function NuevaSecuencia({ inicial }: { inicial: Partial<{ origen: Origen; nombre: string; formato: Formato; fps: number }> }) {
  const { proyecto: p, seleccion } = almacen.get();
  const hay = useMemo(() => origenes(p, seleccion), [p, seleccion]);
  const [origen, setOrigen] = useState<Origen>(inicial.origen && hay[inicial.origen] !== undefined ? inicial.origen : 'vacia');
  const [formato, setFormato] = useState<Formato>(inicial.formato ?? OTROS[p.formato]);
  const [fps, setFps] = useState(inicial.fps ?? p.fps);
  const [nombre, setNombre] = useState<string | null>(null); // null = el que toque
  const [ocupada, setOcupada] = useState(false);
  const suNombre = nombre ?? nombreLibreDe(p, base(formato));
  const cerrar = () => !ocupada && pidiendo.set(null);
  const crear = async () => {
    if (ocupada) return;
    setOcupada(true);
    try {
      await crearSecuencia({ origen, formato, fps, nombre: suNombre.trim() || nombreLibreDe(p, base(formato)) });
    } finally {
      pidiendo.set(null);
    }
  };
  return (
    <div className="modal-fondo" onPointerDown={(e) => e.target === e.currentTarget && cerrar()}>
      <form
        className="modal nueva-secuencia"
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Escape') cerrar();
        }}
        onSubmit={(e) => {
          e.preventDefault();
          void crear();
        }}
      >
        <h3>Secuencia nueva</h3>
        <div className="sec-origenes">
          {(Object.keys(NOMBRE_ORIGEN) as Origen[]).map((o) => (
            <label key={o} className={hay[o] === undefined ? 'no' : ''} title={hay[o] === undefined ? (o === 'tramo' ? 'Marca antes un tramo con I y O' : o === 'seleccion' ? 'Elige antes los clips' : 'No hay nada montado') : undefined}>
              <input type="radio" name="origen" checked={origen === o} disabled={hay[o] === undefined} onChange={() => setOrigen(o)} />
              <span>{NOMBRE_ORIGEN[o]}</span>
              {!!hay[o] && <span className="tenue mini">{hay[o]!.toFixed(1).replace('.', ',')} s</span>}
            </label>
          ))}
        </div>
        <label className="campo campo-texto">
          <span>Nombre</span>
          <input autoFocus value={suNombre} onFocus={(e) => e.target.select()} onChange={(e) => setNombre(e.target.value)} />
        </label>
        <label className="campo campo-texto">
          <span>Formato</span>
          <select value={formato} onChange={(e) => setFormato(e.target.value as Formato)}>
            {(Object.keys(FORMATOS) as Formato[]).map((f) => (
              <option key={f} value={f}>
                {FORMATOS[f].nombre}
              </option>
            ))}
          </select>
        </label>
        <label className="campo campo-texto">
          <span>Fotogramas</span>
          <select value={fps} onChange={(e) => setFps(Number(e.target.value))}>
            {[...new Set([...FPS, p.fps])].sort((a, b) => a - b).map((f) => (
              <option key={f} value={f}>
                {f} por segundo
              </option>
            ))}
          </select>
        </label>
        {origen !== 'vacia' && formato !== p.formato && <p className="ayuda">Los vídeos llenan el lienzo nuevo y los textos se quedan dentro de la zona segura. La de ahora no cambia.</p>}
        <div className="modal-botones">
          <button type="button" className="boton-sec" onClick={cerrar}>
            Cancelar
          </button>
          <button className="boton" disabled={ocupada}>
            {ocupada ? 'Creando…' : 'Crear'}
          </button>
        </div>
      </form>
    </div>
  );
}

function ConfirmarBorrar({ id }: { id: string }) {
  const nombre = almacen.get().proyecto.secuencias?.find((s) => s.id === id)?.nombre ?? '';
  const donde = usos(id);
  const cerrar = () => borrando.set(null);
  return (
    <div className="modal-fondo" onPointerDown={(e) => e.target === e.currentTarget && cerrar()} onKeyDown={(e) => e.key === 'Escape' && cerrar()}>
      <div className="modal">
        <h3>¿Borrar «{nombre}»?</h3>
        <p className="ayuda">
          Está puesta en {donde.map((u) => `«${u.nombre}» (${u.clips} ${u.clips === 1 ? 'vez' : 'veces'})`).join(', ')}. Si la borras, esos clips también se quitan. ⌘Z lo devuelve todo.
        </p>
        <div className="modal-botones">
          <button className="boton-sec" autoFocus onClick={cerrar}>
            Cancelar
          </button>
          <button className="boton" onClick={() => borrar(id, true)}>
            Borrar
          </button>
        </div>
      </div>
    </div>
  );
}

/** Las secuencias en Medios: se arrastran a la línea de tiempo como un clip más. */
export function SecuenciasEnMedios() {
  const lista = useLista();
  const est = useMedios();
  if (lista.length < 2) return null;
  return (
    <div className="medios-secuencias">
      {lista.map((s) => {
        const tira = est[idMedioDe(s.id)]?.tira;
        const no = s.activa || s.vacia;
        return (
          <div
            key={s.id}
            className={`medio medio-secuencia${s.activa ? ' activa' : ''}`}
            data-secuencia-medio={s.id}
            draggable={!no}
            onDragStart={(e) => {
              e.dataTransfer.setData('x-medio', idMedioDe(s.id));
              e.dataTransfer.effectAllowed = 'copy';
              (window as any).__arrastrandoDur = s.duracion;
            }}
            onDragEnd={() => ((window as any).__arrastrandoDur = undefined)}
            onDoubleClick={() => abrirSecuencia(s.id)}
            title={s.activa ? 'Es la que tienes abierta' : s.vacia ? 'Está vacía. Doble clic: abrirla' : 'Arrástrala a la línea de tiempo para ponerla dentro de la abierta · Doble clic: abrirla'}
          >
            <div className="miniatura mini-secuencia" style={tira ? { backgroundImage: `url("${tira.url}")`, backgroundSize: `${tira.n * 100}% 100%` } : undefined}>
              {!tira && <span className={`sec-formato grande f${s.formato.replace(':', 'x')}`} />}
            </div>
            <div className="medio-info">
              <div className="medio-nombre">{s.nombre}</div>
              <div className="medio-meta">
                Secuencia · {s.formato} · {largo(s.duracion)}
                {s.activa ? ' · abierta' : ''}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

const verTodo = (f: () => void) => {
  const bajas = [almacen.suscribir(f), reloj.suscribir(f), medios.suscribir(f)];
  return () => bajas.forEach((x) => x());
};
/** En el visor, mientras se prepara la vista previa de la secuencia que hay en el cabezal. */
export function AvisoSecuencia() {
  // (texto y no objeto: así solo se repinta cuando cambia lo que dice)
  const texto = useSyncExternalStore(verTodo, () => {
    const p = almacen.get().proyecto;
    const x = p.secuencias?.length ? preparandose(p, reloj.get().t) : null;
    if (!x) return '';
    if ('error' in x) return `«${x.nombre}»: ${x.error}`;
    return `${x.vieja ? 'Actualizando' : 'Preparando'} «${x.nombre}»… ${Math.round((x.pct ?? 0) * 100)} %${x.vieja ? ' (se ve como estaba antes)' : ''}`;
  });
  return texto ? <div className="aviso-secuencia" role="status">{texto}</div> : null;
}
