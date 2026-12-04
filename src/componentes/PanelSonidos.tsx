import { useEffect, useRef, useState } from 'react';
import { colocarRuta } from '../acciones';
import { almacen, reloj } from '../estado';

type Grupo = { nombre: string; archivos: { nombre: string; ruta: string; url: string }[] };

export function PanelSonidos() {
  const [grupos, setGrupos] = useState<Grupo[] | null>(null);
  const [abierto, setAbierto] = useState<string | null>(null);
  const [filtro, setFiltro] = useState('');
  const [sonando, setSonando] = useState<string | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    window.film2.sonidos().then((g) => {
      setGrupos(g);
      setAbierto(g[0]?.nombre ?? null);
    });
    return () => audio.current?.pause();
  }, []);

  const escuchar = (url: string) => {
    audio.current?.pause();
    if (sonando === url) return setSonando(null);
    audio.current = new Audio(url);
    audio.current.volume = 0.8;
    audio.current.onended = () => setSonando(null);
    audio.current.play();
    setSonando(url);
  };
  const anadir = (ruta: string, musica: boolean) => {
    const p = almacen.get().proyecto;
    const pista = p.pistas.find((t) => t.papel === (musica ? 'musica' : 'sfx'));
    colocarRuta(ruta, pista?.id ?? null, reloj.get().t);
  };

  if (!grupos) return <div className="vacio">Cargando…</div>;
  if (!grupos.length) return <div className="vacio">No encuentro la librería de sonidos (resources/sold-out/_kit/sfx/libreria-camilo).</div>;
  const f = filtro.toLowerCase();

  return (
    <div className="panel-sonidos">
      <input className="buscar" placeholder="Buscar sonido" value={filtro} onChange={(e) => setFiltro(e.target.value)} />
      <p className="ayuda">Arrástralo a A2/A3, o «+» para ponerlo en el cabezal (música en A2, efectos en A3).</p>
      {grupos.map((g) => {
        const lista = g.archivos.filter((a) => !f || a.nombre.toLowerCase().includes(f));
        if (!lista.length) return null;
        const abiertoG = f || abierto === g.nombre;
        const musica = g.nombre === 'Música';
        return (
          <div key={g.nombre} className="grupo-sonidos">
            <button className="grupo-titulo" onClick={() => setAbierto(abierto === g.nombre ? null : g.nombre)}>
              {abiertoG ? '▾' : '▸'} {g.nombre} <span className="tenue">{lista.length}</span>
            </button>
            {abiertoG &&
              lista.map((a) => (
                <div
                  key={a.ruta}
                  className="sonido"
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData('x-ruta', a.ruta);
                    e.dataTransfer.effectAllowed = 'copy';
                  }}
                >
                  <button className={`escuchar${sonando === a.url ? ' activo' : ''}`} onClick={() => escuchar(a.url)} title="Escuchar">
                    {sonando === a.url ? '■' : '▶'}
                  </button>
                  <span className="sonido-nombre" title={a.nombre}>
                    {a.nombre}
                  </span>
                  <button className="mas" onClick={() => anadir(a.ruta, musica)} title="Poner en el cabezal">
                    +
                  </button>
                </div>
              ))}
          </div>
        );
      })}
    </div>
  );
}
