import { useEffect, useMemo, useState } from 'react';
import { FORMATOS } from '../../shared/modelo.mjs';
import { abrir, cargarProyecto, nuevoProyecto } from '../acciones';
import { ajustar, cambiar } from '../estado';
import type { Formato } from '../tipos';

type Item = Awaited<ReturnType<typeof window.film2.proyectos>>[number];

const hace = (ms: number) => {
  const s = (Date.now() - ms) / 1000;
  if (s < 60) return 'ahora';
  if (s < 3600) return `hace ${Math.round(s / 60)} min`;
  if (s < 86400) return `hace ${Math.round(s / 3600)} h`;
  if (s < 86400 * 7) return `hace ${Math.round(s / 86400)} días`;
  return new Date(ms).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
};
const duracion = (s: number) => (s >= 60 ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}` : `${Math.round(s)} s`);
const linea = (c: string | null) => (c ? c.replace(/^sold-out\//, '').replace(/-/g, ' ') : 'Sin cliente');

export function Inicio({ ordenar }: { ordenar: () => void }) {
  const [lista, setLista] = useState<Item[] | null>(null);
  const [minis, setMinis] = useState<Record<string, string>>({});
  const [filtro, setFiltro] = useState('');
  const [cliente, setCliente] = useState('');
  const [nota, setNota] = useState('');
  const [seguir, setSeguir] = useState<{ nombre: string; ruta: string | null; guardado: boolean } | null>(null);

  useEffect(() => {
    const quitar = window.film2.alMini(({ ruta, url }) => setMinis((m) => ({ ...m, [ruta]: url })));
    window.film2.proyectos().then(setLista);
    window.film2.hayAutoguardado().then(setSeguir);
    return quitar;
  }, []);

  const nuevo = (f: Formato) => {
    nuevoProyecto();
    cambiar((p) => ({ ...p, formato: f, ...(nota.trim() ? { nota: nota.trim() } : {}) }));
    ajustar({ guardado: true, pantalla: 'editor' });
  };
  const abrirItem = async (ruta: string) => cargarProyecto(await window.film2.leerProyecto(ruta), ruta);
  const seguirAutoguardado = async () => {
    const json = await window.film.recuperar();
    if (!json) return;
    const d = JSON.parse(json);
    cargarProyecto(JSON.stringify(d.proyecto), d.ruta ?? null);
    if (!d.guardado) ajustar({ guardado: false });
  };

  const clientes = useMemo(() => [...new Set((lista || []).map((x) => x.cliente || ''))].sort(), [lista]);
  const visibles = (lista || []).filter((x) => (!cliente || (x.cliente || '') === cliente) && (!filtro || `${x.nombre} ${x.cliente || ''}`.toLowerCase().includes(filtro.toLowerCase())));

  return (
    <div className="inicio">
      <header className="inicio-barra">
        <div className="marca">
          <span className="arroba">@</span>Film
        </div>
      </header>
      <div className="inicio-cuerpo">
        <section className="inicio-acciones">
          <div className="accion accion-nuevo">
            <h2>Proyecto nuevo</h2>
            <textarea className="inicio-nota" rows={2} value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Qué quiero (opcional): duración, tono, público, qué cortar. Lo usa «Edita con IA»." />
            <div className="formatos-nuevo">
              {(Object.keys(FORMATOS) as Formato[]).map((f) => (
                <button key={f} onClick={() => nuevo(f)}>
                  <span className={`forma forma-${f.replace(':', '-')}`} aria-hidden="true" />
                  {f}
                  <span className="tenue mini">{f === '9:16' ? 'Reels y TikTok' : f === '16:9' ? 'YouTube' : 'Instagram'}</span>
                </button>
              ))}
            </div>
          </div>
          <button className="accion accion-ordenar" onClick={ordenar}>
            <h2>Ordenar vídeos</h2>
            <p className="tenue">Conecta un USB o elige una carpeta: tu Claude separa los brutos en vídeos y te deja un proyecto por cada uno.</p>
          </button>
          <button className="accion" onClick={() => abrir()}>
            <h2>Abrir…</h2>
            <p className="tenue">Un proyecto .aifyfilm de cualquier carpeta.</p>
          </button>
        </section>

        {seguir && !seguir.guardado && (
          <button className="seguir" onClick={seguirAutoguardado}>
            <b>Seguir donde lo dejaste</b>
            <span className="tenue">«{seguir.nombre}» tiene cambios sin guardar</span>
          </button>
        )}

        <section className="inicio-proyectos">
          <div className="inicio-titulo">
            <h2>Tus proyectos</h2>
            <select value={cliente} onChange={(e) => setCliente(e.target.value)} aria-label="Filtrar por cliente">
              <option value="">Todos los clientes</option>
              {clientes.map((c) => (
                <option key={c} value={c}>
                  {linea(c || null)}
                </option>
              ))}
            </select>
            <input className="buscar" placeholder="Buscar" value={filtro} onChange={(e) => setFiltro(e.target.value)} />
          </div>
          {!lista && <div className="tenue">Buscando tus proyectos…</div>}
          {lista && !lista.length && <div className="vacio">Aún no hay proyectos. Empieza uno nuevo u ordena los brutos de un USB.</div>}
          <div className="rejilla-proyectos">
            {visibles.map((x) => (
              <button key={x.ruta} className="tarjeta-proyecto" onClick={() => abrirItem(x.ruta)} title={x.ruta}>
                <div className="tarjeta-mini">
                  {minis[x.ruta] ? <img src={minis[x.ruta]} alt="" /> : <span className="tenue mini">{x.brutos ? '' : 'Vacío'}</span>}
                  <span className="etiqueta-formato">{x.secuencias ? `${x.secuencias} secuencias` : x.formato}</span>
                  {x.duracion > 0 && <span className="etiqueta-dur">{duracion(x.duracion)}</span>}
                </div>
                <div className="tarjeta-texto">
                  <b>{x.nombre}</b>
                  <span className="tenue mini">
                    {linea(x.cliente)} · {hace(x.modificado)}
                  </span>
                </div>
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
