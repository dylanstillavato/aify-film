import { useEffect, useMemo, useState } from 'react';
import { conPlantilla, montarEnOrden, normalizarProyecto, nuevoId, proyectoVacio } from '../../shared/modelo.mjs';
import { cargarProyecto, guardar } from '../acciones';
import { almacen } from '../estado';
import type { Medio, Plantilla, Proyecto } from '../tipos';
import { cargarPlantillas } from './PanelPlantilla';

type Bruto = { ruta: string; tam: number; mtime: number };
type Ficha = Bruto & { clave: string; nombre: string; duracion: number; ancho: number; alto: number; creado: string; camara: string; texto: string | null; hojaUrl: string | null };
type Video = { id: string; titulo: string; tipo: string; cliente: string | null; resumen: string; clips: string[] };
type Hecho = { titulo: string; dir: string; proyecto: string; clips: number };

const TIPOS = ['reel', 'vlog', 'historia', 'youtube', 'broll', 'otro'];
const gb = (b: number) => (b > 1e9 ? `${(b / 1e9).toFixed(1)} GB` : `${Math.round(b / 1e6)} MB`);
const limpiarError = (e: any) => String(e?.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
const horaCorta = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(+d) ? '' : d.toLocaleString('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
};

export function Ordenar({ origen, cerrar }: { origen: { ruta: string; nombre: string; volumen: boolean } | null; cerrar: () => void }) {
  const [carpeta, setCarpeta] = useState(origen?.ruta || '');
  const [dias, setDias] = useState<number | null>(origen?.volumen ? 7 : null);
  const [nuevos, setNuevos] = useState(true);
  const [frases, setFrases] = useState(true);
  const [busqueda, setBusqueda] = useState<{ brutos: Bruto[]; yaOrdenados: number } | null>(null);
  const [paso, setPaso] = useState<'origen' | 'trabajando' | 'propuesta' | 'hecho'>('origen');
  const [progreso, setProgreso] = useState<{ fase: string; hecho?: number; total?: number; bytes?: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fichas, setFichas] = useState<Record<string, Ficha>>({});
  const [videos, setVideos] = useState<Video[]>([]);
  const [descartes, setDescartes] = useState<{ clip: string; motivo: string }[]>([]);
  const [plantillas, setPlantillas] = useState<{ global: string[]; plantillas: Plantilla[] } | null>(null);
  const [hechos, setHechos] = useState<Hecho[]>([]);

  useEffect(() => {
    cargarPlantillas().then(setPlantillas);
    return window.film2.alProgresoOrden(setProgreso);
  }, []);

  // Buscar en cuanto hay carpeta o cambian los filtros
  useEffect(() => {
    if (!carpeta) return;
    setBusqueda(null);
    window.film2.ordenarBuscar(carpeta, { dias, nuevos }).then(setBusqueda, (e) => setError(limpiarError(e)));
  }, [carpeta, dias, nuevos]);

  const elegir = async () => {
    const c = await window.film2.ordenarElegir();
    if (c) setCarpeta(c);
  };

  const ordenar = async () => {
    if (!busqueda?.brutos.length) return;
    setError(null);
    setPaso('trabajando');
    try {
      const fs = (await window.film2.ordenarAnalizar(busqueda.brutos, { frases })) as Ficha[];
      const r = await window.film2.ordenarAgrupar(fs);
      const porClave = Object.fromEntries(fs.map((f) => [f.clave, f]));
      // Claude habla de c1, c2…: se pasan a la clave de cada ficha.
      const deId = (c: string) => r.ids[c];
      setFichas(porClave);
      setVideos(r.videos.map((v: any) => ({ id: nuevoId('v'), titulo: v.titulo, tipo: TIPOS.includes(v.tipo) ? v.tipo : 'otro', cliente: v.cliente || null, resumen: v.resumen || '', clips: v.clips.map(deId) })));
      setDescartes(r.descartes.map((d: any) => ({ clip: deId(d.clip), motivo: d.motivo })));
      setPaso('propuesta');
    } catch (e) {
      const m = limpiarError(e);
      setError(m === 'cancelado' ? null : m);
      setPaso('origen');
    }
    setProgreso(null);
  };

  const mover = (clave: string, destino: string) => {
    let nuevosVideos = videos.map((v) => ({ ...v, clips: v.clips.filter((c) => c !== clave) }));
    let nuevosDescartes = descartes.filter((d) => d.clip !== clave);
    if (destino === '__descartar') nuevosDescartes = [...nuevosDescartes, { clip: clave, motivo: 'Lo has quitado tú' }];
    else if (destino === '__nuevo') nuevosVideos = [...nuevosVideos, { id: nuevoId('v'), titulo: 'vídeo nuevo', tipo: 'reel', cliente: null, resumen: '', clips: [clave] }];
    else nuevosVideos = nuevosVideos.map((v) => (v.id === destino ? { ...v, clips: [...v.clips, clave].sort((a, b) => (fichas[a]?.mtime ?? 0) - (fichas[b]?.mtime ?? 0)) } : v));
    setVideos(nuevosVideos.filter((v) => v.clips.length));
    setDescartes(nuevosDescartes);
  };
  const editar = (id: string, c: Partial<Video>) => setVideos((vs) => vs.map((v) => (v.id === id ? { ...v, ...c } : v)));

  const crear = async () => {
    setError(null);
    setPaso('trabajando');
    try {
      const pl = (id: string | null) => plantillas?.plantillas.find((p) => p.id === id);
      const salida = await window.film2.ordenarCopiar(
        videos.map((v) => ({ titulo: v.titulo, tipo: v.tipo, linea: pl(v.cliente)?.destinoLinea ?? null, brutos: v.clips.map((c) => ({ ruta: fichas[c].ruta, tam: fichas[c].tam })) })),
      );
      const listos: Hecho[] = [];
      for (const [i, v] of videos.entries()) {
        setProgreso({ fase: `Montando «${v.titulo}»`, hecho: i, total: videos.length });
        const medios: [string, Medio][] = [];
        for (const r of salida[i].rutas) medios.push([nuevoId('m'), (await window.film.analizar(r)) as Medio]);
        let p = normalizarProyecto(proyectoVacio(v.titulo)) as Proyecto;
        const plantilla = pl(v.cliente);
        if (plantilla) p = conPlantilla(p, plantilla, plantillas!.global) as Proyecto;
        if (v.tipo === 'vlog' || v.tipo === 'youtube') p = { ...p, formato: '16:9' };
        p = montarEnOrden(p, medios) as Proyecto;
        await window.film.guardar(JSON.stringify(p), salida[i].proyecto);
        listos.push({ titulo: v.titulo, dir: salida[i].dir, proyecto: salida[i].proyecto, clips: v.clips.length });
      }
      setHechos(listos);
      setPaso('hecho');
    } catch (e) {
      const m = limpiarError(e);
      setError(m === 'cancelado' ? 'Cancelado: lo ya copiado se queda en su carpeta.' : m);
      setPaso('propuesta');
    }
    setProgreso(null);
  };

  const abrir = async (h: Hecho) => {
    const e = almacen.get();
    if (!e.guardado && e.proyecto.clips.length && !(await guardar())) return;
    cargarProyecto(await window.film2.leerProyecto(h.proyecto), h.proyecto);
    cerrar();
  };

  const totalBytes = useMemo(() => busqueda?.brutos.reduce((a, b) => a + b.tam, 0) ?? 0, [busqueda]);
  const pct = progreso?.total ? Math.min(1, (progreso.hecho ?? 0) / progreso.total) : null;

  const Miniatura = ({ clave }: { clave: string }) => {
    const f = fichas[clave];
    if (!f) return null;
    return (
      <div className="bruto" title={`${f.nombre}\n${f.texto || ''}`}>
        {f.hojaUrl ? <img src={f.hojaUrl} alt="" /> : <div className="bruto-vacio" />}
        <div className="bruto-pie">
          <span>
            {horaCorta(f.creado)} · {f.duracion.toFixed(0)} s
          </span>
          <select value="" onChange={(e) => e.target.value && mover(clave, e.target.value)} aria-label="Mover a otro vídeo">
            <option value="">Mover…</option>
            {videos
              .filter((v) => !v.clips.includes(clave))
              .map((v) => (
                <option key={v.id} value={v.id}>
                  a «{v.titulo}»
                </option>
              ))}
            <option value="__nuevo">a un vídeo nuevo</option>
            {!descartes.some((d) => d.clip === clave) && <option value="__descartar">Descartar</option>}
          </select>
        </div>
      </div>
    );
  };

  return (
    <div className="modal-fondo">
      <div className="modal modal-ancho">
        <h3>Ordenar vídeos</h3>

        {paso === 'origen' && (
          <>
            <p className="tenue">Tu Claude mira cada bruto (imagen, hora, cámara y lo que se dice) y propone qué vídeos hay. Tú lo revisas, y cada vídeo se convierte en un proyecto con sus brutos copiados y montados en orden. Del origen no se borra nada.</p>
            <div className="fila-botones">
              <div className="dato ruta" style={{ flex: 1 }}>
                {carpeta || 'Ninguna carpeta elegida'}
              </div>
              <button className="boton-sec" onClick={elegir}>
                Elegir carpeta…
              </button>
            </div>
            <div className="fila-casillas">
              <label>
                Grabado en
                <select value={dias ?? ''} onChange={(e) => setDias(e.target.value ? Number(e.target.value) : null)}>
                  <option value="1">el último día</option>
                  <option value="3">los últimos 3 días</option>
                  <option value="7">la última semana</option>
                  <option value="30">el último mes</option>
                  <option value="">cualquier fecha</option>
                </select>
              </label>
              <label>
                <input type="checkbox" checked={nuevos} onChange={(e) => setNuevos(e.target.checked)} /> Saltar lo ya ordenado
              </label>
              <label>
                <input type="checkbox" checked={frases} onChange={(e) => setFrases(e.target.checked)} /> Escuchar las primeras frases (más preciso, más lento)
              </label>
            </div>
            {carpeta && (
              <div className="dato">
                {!busqueda
                  ? 'Buscando vídeos…'
                  : busqueda.brutos.length
                    ? `${busqueda.brutos.length} brutos · ${gb(totalBytes)}${busqueda.yaOrdenados ? ` · ${busqueda.yaOrdenados} ya ordenados antes` : ''}`
                    : `No hay brutos nuevos${busqueda.yaOrdenados ? ` (${busqueda.yaOrdenados} ya ordenados)` : ''}${dias ? '; prueba con más días' : ''}.`}
              </div>
            )}
            {busqueda && busqueda.brutos.length > 120 && <div className="aviso">Son muchos: tardará. Puedes acotar por fecha.</div>}
          </>
        )}

        {paso === 'trabajando' && (
          <div className="trabajando">
            <div className="dato">{progreso?.fase || 'Empezando'}…</div>
            {progreso?.total ? (
              <div className="progreso">
                <div style={{ width: `${(pct ?? 0) * 100}%` }} />
                <span>{progreso.bytes ? `${gb(progreso.hecho ?? 0)} de ${gb(progreso.total)}` : `${progreso.hecho} de ${progreso.total}`}</span>
              </div>
            ) : (
              <div className="esqueleto" style={{ height: 8 }} />
            )}
          </div>
        )}

        {paso === 'propuesta' && (
          <div className="propuesta-orden">
            <p className="tenue">
              {videos.length} vídeos{descartes.length ? ` y ${descartes.length} brutos descartados` : ''}. Cambia títulos, cliente o tipo, y mueve brutos de un vídeo a otro antes de crear los proyectos.
            </p>
            {videos.map((v) => (
              <section key={v.id} className="video-orden">
                <div className="video-cabecera">
                  <input className="video-titulo" value={v.titulo} onChange={(e) => editar(v.id, { titulo: e.target.value })} aria-label="Título del vídeo" />
                  <select value={v.cliente ?? ''} onChange={(e) => editar(v.id, { cliente: e.target.value || null })} aria-label="Cliente">
                    <option value="">Sin cliente</option>
                    {plantillas?.plantillas.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nombre}
                      </option>
                    ))}
                  </select>
                  <select value={v.tipo} onChange={(e) => editar(v.id, { tipo: e.target.value })} aria-label="Tipo">
                    {TIPOS.map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </select>
                  <span className="tenue mini">{v.clips.length} brutos · {Math.round(v.clips.reduce((a, c) => a + (fichas[c]?.duracion ?? 0), 0))} s</span>
                </div>
                {v.resumen && <div className="tenue mini">{v.resumen}</div>}
                <div className="brutos">
                  {v.clips.map((c) => (
                    <Miniatura key={c} clave={c} />
                  ))}
                </div>
              </section>
            ))}
            {!!descartes.length && (
              <section className="video-orden descartes">
                <div className="video-cabecera">
                  <b>Descartados</b>
                  <span className="tenue mini">No se copian. Muévelos a un vídeo si te sirven.</span>
                </div>
                <div className="brutos">
                  {descartes.map((d) => (
                    <div key={d.clip}>
                      <Miniatura clave={d.clip} />
                      <div className="tenue mini motivo">{d.motivo}</div>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}

        {paso === 'hecho' && (
          <div className="hecho-orden">
            <p>Listo: {hechos.length} proyectos con sus brutos copiados y montados en orden.</p>
            {hechos.map((h) => (
              <div key={h.proyecto} className="fila-hecho">
                <div style={{ flex: 1, minWidth: 0 }}>
                  <b>{h.titulo}</b>
                  <div className="tenue mini ruta">{h.dir}</div>
                </div>
                <button className="boton-sec" onClick={() => window.film2.abrirEnFinder(h.dir)}>
                  Carpeta
                </button>
                <button className="boton" onClick={() => abrir(h)}>
                  Abrir
                </button>
              </div>
            ))}
          </div>
        )}

        {error && <div className="aviso">{error}</div>}

        <div className="modal-botones">
          {paso === 'trabajando' ? (
            <button className="boton-sec" onClick={() => window.film2.ordenarCancelar()}>
              Cancelar
            </button>
          ) : (
            <>
              <button className="boton-sec" onClick={cerrar}>
                {paso === 'hecho' ? 'Cerrar' : 'Cancelar'}
              </button>
              {paso === 'origen' && (
                <button className="boton" disabled={!busqueda?.brutos.length} onClick={ordenar}>
                  Ordenar con IA
                </button>
              )}
              {paso === 'propuesta' && (
                <button className="boton" disabled={!videos.length} onClick={crear}>
                  Crear {videos.length} proyectos
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
