import { useEffect, useRef, useState } from 'react';
import { colocarRuta, configSfx, configSfxDeFabrica, guardarConfigSfxPredeterminada, libreriaSfx, MOMENTOS_SFX, paronMusica, ponerConfigSfx, ponerParonMusica, sfxDelVideo, sonidosElegibles, type MomentoSfx } from '../acciones';
import './sonidos.css';
import { irA, useEstado } from '../estado';
import { almacen, reloj } from '../estado';
import { promptSfx, renderizar, TIPOS_SFX, type Receta, type TipoSfx } from '../sintesis';

type Grupo = { nombre: string; archivos: { nombre: string; ruta: string; url: string }[] };

export function PanelSonidos() {
  const [grupos, setGrupos] = useState<Grupo[] | null>(null);
  const [abierto, setAbierto] = useState<string | null>(null);
  const [filtro, setFiltro] = useState('');
  const [sonando, setSonando] = useState<string | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);

  const [generar, setGenerar] = useState(false);
  const [poniendo, setPoniendo] = useState(false);
  const [hechos, setHechos] = useState<{ t: number; que: string }[]>([]);
  const [avisoSfx, setAvisoSfx] = useState<string | null>(null);
  const cargar = (abrir?: string) =>
    window.film2.sonidos().then((g) => {
      setGrupos(g);
      setAbierto(abrir ?? g[0]?.nombre ?? null);
    });
  useEffect(() => {
    cargar();
    // Al volver a la app (por ejemplo, tras añadir archivos a la librería) la lista se pone al día.
    const alVolver = () => window.film2.sonidos().then(setGrupos);
    window.addEventListener('focus', alVolver);
    return () => {
      window.removeEventListener('focus', alVolver);
      audio.current?.pause();
    };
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
  const f = filtro.toLowerCase();

  return (
    <div className="panel-sonidos">
      <ConfigSfx />
      <TraerSonido
        alTraer={(a) => {
          cargar('SFX · Descargados');
          escuchar(a.url);
        }}
      />
      <button
        className="boton"
        disabled={poniendo}
        title="Pone a cada cosa que pasa en pantalla su sonido de tu librería: woosh en los b-roll, flash en las fotos, el suyo a cada emoji, clicks en los textos"
        onClick={async () => {
          setPoniendo(true);
          const r = await sfxDelVideo();
          setPoniendo(false);
          setHechos(r.ok ? r.puestos : []);
          setAvisoSfx(r.ok ? `${r.puestos.length} sonidos en su pista de audio (se rehace entera cada vez; ⌘Z para deshacer).${r.vaciados ? ` Los ${r.vaciados} de los textos se han quitado para no duplicar.` : ''}${r.parones ? ` ${r.parones} parones de música.` : ''}` : r.motivo);
        }}
      >
        {poniendo ? 'Poniendo sonidos…' : 'SFX del vídeo'}
      </button>
      {avisoSfx && <p className="ayuda">{avisoSfx}</p>}
      {hechos.length > 0 && (
        <div className="lista-sfx">
          {hechos.map((h, i) => (
            <button key={i} className="fila-sfx" onClick={() => irA(h.t)} title="Ir a este momento">
              <span className="tenue">{`${Math.floor(h.t / 60)}:${(h.t % 60).toFixed(1).padStart(4, '0')}`}</span> {h.que}
            </button>
          ))}
        </div>
      )}
      <button className="boton-sec" onClick={() => setGenerar(!generar)}>
        {generar ? 'Cerrar el generador' : 'Generar SFX de cero'}
      </button>
      {generar && (
        <GeneradorSfx
          alGuardar={(ruta) => {
            anadir(ruta, false);
            cargar('SFX · Generados');
          }}
        />
      )}
      {!grupos.length && <div className="vacio">No encuentro la librería de sonidos (resources/sold-out/_kit/sfx/libreria-camilo).</div>}
      <input className="buscar" placeholder="Buscar sonido" value={filtro} onChange={(e) => setFiltro(e.target.value)} />
      <p className="ayuda">Arrástralo a una pista de audio, o «+» para ponerlo en el cabezal (la música y los efectos, cada uno en su pista).</p>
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

/** Generador de SFX: tipo + tono, brillo, cola y duración (o descrito a tu Claude), escuchar y guardar. */
function GeneradorSfx({ alGuardar }: { alGuardar: (ruta: string) => void }) {
  const [rc, setRc] = useState<Receta>({ tipo: 'whoosh', dur: TIPOS_SFX.whoosh.dur, tono: 0.5, brillo: 0.5, cola: 0.15, semilla: 1 });
  const [nombre, setNombre] = useState('whoosh');
  const [desc, setDesc] = useState('');
  const [estado, setEstado] = useState<string | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const url = useRef<string | null>(null);

  const escuchar = async (r = rc) => {
    const datos = await renderizar(r);
    if (url.current) URL.revokeObjectURL(url.current);
    url.current = URL.createObjectURL(new Blob([datos], { type: 'audio/wav' }));
    audio.current?.pause();
    audio.current = new Audio(url.current);
    audio.current.volume = 0.8;
    audio.current.play();
  };
  const poner = (c: Partial<Receta>, oir = false) => {
    const r = { ...rc, ...c };
    setRc(r);
    if (oir) escuchar(r);
  };
  const deslizador = (k: 'tono' | 'brillo' | 'cola', n: string, izq: string, der: string) => (
    <label className="campo" title={`${izq} → ${der}`}>
      <span>{n}</span>
      <input type="range" min={0} max={1} step={0.01} value={rc[k]} onChange={(e) => poner({ [k]: Number(e.target.value) })} onPointerUp={() => escuchar()} />
      <span className="valor">{Math.round(rc[k] * 100)}</span>
    </label>
  );
  return (
    <div className="generador-sfx">
      <div className="segmentado anims">
        {(Object.keys(TIPOS_SFX) as TipoSfx[]).map((t) => (
          <button
            key={t}
            className={rc.tipo === t ? 'activo' : ''}
            title={TIPOS_SFX[t].ayuda}
            onClick={() => {
              setNombre(TIPOS_SFX[t].nombre.toLowerCase());
              poner({ tipo: t, dur: TIPOS_SFX[t].dur }, true);
            }}
          >
            {TIPOS_SFX[t].nombre}
          </button>
        ))}
      </div>
      <label className="campo">
        <span>Duración</span>
        <input type="range" min={0.04} max={4} step={0.01} value={rc.dur} onChange={(e) => poner({ dur: Number(e.target.value) })} onPointerUp={() => escuchar()} />
        <span className="valor">{rc.dur.toFixed(2)} s</span>
      </label>
      {deslizador('tono', 'Tono', 'grave', 'agudo')}
      {deslizador('brillo', 'Brillo', 'apagado', 'brillante')}
      {deslizador('cola', 'Eco', 'seco', 'mucho eco')}
      <div className="fila-botones">
        <button className="boton-sec" onClick={() => escuchar()}>
          ▶ Escuchar
        </button>
        <button className="boton-sec" title="Mismo tipo y ajustes, otra variación" onClick={() => poner({ semilla: rc.semilla + 1 }, true)}>
          Otra versión
        </button>
      </div>
      <div className="fila-botones">
        <input className="buscar" placeholder="O descríbelo…" value={desc} onChange={(e) => setDesc(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget.nextElementSibling as HTMLButtonElement)?.click()} />
        <button
          className="boton-sec"
          disabled={!desc.trim() || estado === 'pensando'}
          onClick={async () => {
            setEstado('pensando');
            try {
              const r = await window.film2.proponer(promptSfx(desc));
              if (!r || !(r.tipo in TIPOS_SFX)) throw new Error('No ha devuelto un tipo válido.');
              const lim = (x: unknown, a: number, b: number, d: number) => (Number.isFinite(Number(x)) ? Math.max(a, Math.min(b, Number(x))) : d);
              const nueva: Receta = { tipo: r.tipo, dur: lim(r.dur, 0.04, 4, TIPOS_SFX[r.tipo as TipoSfx].dur), tono: lim(r.tono, 0, 1, 0.5), brillo: lim(r.brillo, 0, 1, 0.5), cola: lim(r.cola, 0, 1, 0.15), semilla: rc.semilla + 1 };
              setRc(nueva);
              setNombre(String(r.nombre || desc).slice(0, 40));
              setEstado(null);
              escuchar(nueva);
            } catch (e) {
              setEstado(`No se pudo: ${(e as Error).message}`);
            }
          }}
        >
          {estado === 'pensando' ? 'Pensando…' : 'Con tu Claude'}
        </button>
      </div>
      <label className="campo campo-texto">
        <span>Nombre</span>
        <input value={nombre} onChange={(e) => setNombre(e.target.value)} />
      </label>
      <button
        className="boton"
        onClick={async () => {
          const datos = await renderizar(rc);
          const { ruta } = await window.film2.guardarSonido(nombre, datos);
          setEstado(`Guardado en SFX · Generados y puesto en el cabezal.`);
          alGuardar(ruta);
        }}
      >
        Guardar y poner en el cabezal
      </button>
      {estado && estado !== 'pensando' && <p className="ayuda">{estado}</p>}
    </div>
  );
}

type Archivo = { nombre: string; ruta: string; url: string };

/** Qué sonido lleva cada momento del vídeo (textos, claves, cortes, b-roll…), su volumen y escucharlo. */
function ConfigSfx() {
  useEstado((e) => e.proyecto.sfx); // se repinta al cambiar
  const cfg = configSfx();
  const [grupos, setGrupos] = useState<{ nombre: string; archivos: Archivo[] }[]>([]);
  const [auto, setAuto] = useState<Record<string, Archivo[]>>({});
  const [abierto, setAbierto] = useState<MomentoSfx | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  // Plegado por defecto: así la librería de sonidos se ve sin bajar.
  const [abiertoPanel, setAbiertoPanel] = useState(() => localStorage.getItem('film.sfx.panel') === 'abierto');
  const plegar = () => {
    localStorage.setItem('film.sfx.panel', abiertoPanel ? 'plegado' : 'abierto');
    setAbiertoPanel(!abiertoPanel);
  };
  const activos = MOMENTOS_SFX.filter((m) => cfg[m.id].on).length;
  const audio = useRef<HTMLAudioElement | null>(null);
  useEffect(() => {
    const alVolver = () => sonidosElegibles().then(setGrupos);
    window.addEventListener('focus', alVolver);
    return () => window.removeEventListener('focus', alVolver);
  }, []);
  useEffect(() => {
    sonidosElegibles().then(setGrupos);
    libreriaSfx().then((l) => setAuto(l as unknown as Record<string, Archivo[]>));
  }, []);
  const porRuta = new Map(grupos.flatMap((g) => g.archivos).map((a) => [a.ruta, a]));
  const escuchar = (lista: Archivo[], ajuste: number) => {
    const a = lista[Math.floor(Math.random() * lista.length)];
    if (!a) return;
    audio.current?.pause();
    audio.current = new Audio(a.url);
    audio.current.volume = Math.min(1, 0.6 * 10 ** (ajuste / 20));
    audio.current.play();
  };
  return (
    <div className="config-sfx">
      <button className="cabecera-config-sfx" onClick={plegar} aria-expanded={abiertoPanel}>
        <span>{abiertoPanel ? '▾' : '▸'} Qué suena en cada momento</span>
        <span className="ayuda">
          {activos} de {MOMENTOS_SFX.length} activados
        </span>
      </button>
      {abiertoPanel && (
        <>
      <p className="ayuda">El volumen se ajusta solo a tu voz; la barra sube o baja cada momento en dB.</p>
      {MOMENTOS_SFX.map((m) => {
        const c = cfg[m.id];
        const elegidos = c.sonidos.map((r) => porRuta.get(r)).filter(Boolean) as Archivo[];
        const lista = elegidos.length ? elegidos : auto[m.cat] || [];
        return (
          <div key={m.id} className={`momento-sfx${c.on ? '' : ' apagado'}`}>
            <div className="momento-fila">
              <label title={m.ayuda}>
                <input type="checkbox" checked={c.on} onChange={(e) => ponerConfigSfx(m.id, { on: e.target.checked })} /> {m.nombre}
              </label>
              <button className="boton-enlace" onClick={() => setAbierto(abierto === m.id ? null : m.id)} title="Elegir los sonidos">
                {m.id === 'graficos' && !elegidos.length ? 'Automático' : elegidos.length ? `${elegidos.length} elegido${elegidos.length > 1 ? 's' : ''}` : 'Automático'} ▾
              </button>
              <input type="range" min={-12} max={12} step={1} value={c.ajuste} title={`${c.ajuste > 0 ? '+' : ''}${c.ajuste} dB sobre el nivel automático (doble clic: 0)`} onDoubleClick={() => ponerConfigSfx(m.id, { ajuste: 0 })} onChange={(e) => ponerConfigSfx(m.id, { ajuste: Number(e.target.value) })} />
              <button className="escuchar" title="Escuchar uno" onClick={() => escuchar(lista, c.ajuste)}>
                ▶
              </button>
            </div>
            {abierto === m.id && (
              <div className="momento-sonidos">
                <p className="ayuda">{m.ayuda}. {elegidos.length ? 'Rota entre los que elijas.' : `Ahora: automático (${lista.length} de su carpeta, rotando).`}</p>
                <div className="chips">
                  {elegidos.map((a) => (
                    <span key={a.ruta} className="chip-sonido">
                      <button className="escuchar" onClick={() => escuchar([a], c.ajuste)}>
                        ▶
                      </button>
                      {a.nombre}
                      <button className="quitar" title="Quitar" onClick={() => ponerConfigSfx(m.id, { sonidos: c.sonidos.filter((r) => r !== a.ruta) })}>
                        ×
                      </button>
                    </span>
                  ))}
                </div>
                <select
                  value=""
                  onChange={(e) => {
                    if (e.target.value) ponerConfigSfx(m.id, { sonidos: [...new Set([...c.sonidos, e.target.value])] });
                    if (e.target.value) escuchar([porRuta.get(e.target.value)!], c.ajuste);
                  }}
                >
                  <option value="">+ Añadir un sonido…</option>
                  {grupos.map((g) => (
                    <optgroup key={g.nombre} label={g.nombre}>
                      {g.archivos.map((a) => (
                        <option key={a.ruta} value={a.ruta}>
                          {a.nombre}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
                <label className="cada-sfx">
                  Suena
                  <select value={c.cada} onChange={(e) => ponerConfigSfx(m.id, { cada: Number(e.target.value) })}>
                    <option value={1}>en todos</option>
                    <option value={2}>en 1 de cada 2</option>
                    <option value={3}>en 1 de cada 3</option>
                    <option value={4}>en 1 de cada 4</option>
                    <option value={6}>en 1 de cada 6</option>
                  </select>
                </label>
                {elegidos.length > 0 && (
                  <button className="boton-enlace" onClick={() => ponerConfigSfx(m.id, { sonidos: [] })}>
                    Volver a automático
                  </button>
                )}
              </div>
            )}
          </div>
        );
      })}
      <label className="paron-musica" title="Antes de cada palabra enorme o mega, y de las cifras de dinero, la música se calla 0,3 s y vuelve con el golpe (como mucho una vez cada 6 s). Corta la música en la línea de tiempo; ⌘Z lo deshace.">
        <input type="checkbox" checked={paronMusica()} onChange={(e) => ponerParonMusica(e.target.checked)} /> Parón de música antes de los golpes
      </label>
      <div className="fila-botones">
        <button
          className="boton-enlace"
          onClick={() => {
            guardarConfigSfxPredeterminada();
            setAviso('Guardado: los proyectos nuevos empiezan con esto.');
          }}
        >
          Usar siempre así
        </button>
        <button
          className="boton-enlace"
          onClick={() => {
            configSfxDeFabrica();
            setAviso('Vuelve a la configuración de fábrica.');
          }}
        >
          De fábrica
        </button>
      </div>
      {aviso && <p className="ayuda">{aviso}</p>}
        </>
      )}
    </div>
  );
}

/** Trae un sonido de un enlace (YouTube, Instagram, TikTok…): lo recorta y lo deja en «SFX · Descargados». */
function TraerSonido({ alTraer }: { alTraer: (a: { ruta: string; url: string; nombre: string }) => void }) {
  const [abierto, setAbierto] = useState(false);
  const [url, setUrl] = useState('');
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [nombre, setNombre] = useState('');
  const [trayendo, setTrayendo] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  // «1:05», «65» o «65,5» → segundos.
  const seg = (x: string) => {
    const t = x.trim().replace(',', '.');
    if (!t) return undefined;
    const p = t.split(':').map(Number);
    const v = p.length === 2 ? p[0] * 60 + p[1] : p[0];
    return Number.isFinite(v) ? v : undefined;
  };
  if (!abierto)
    return (
      <button className="boton-sec" onClick={() => setAbierto(true)} title="Pega un enlace de YouTube, Instagram o TikTok y te quedas con su sonido">
        Traer sonido de un enlace
      </button>
    );
  return (
    <div className="traer-sonido">
      <input className="buscar" placeholder="Enlace de YouTube, Instagram, TikTok…" value={url} onChange={(e) => setUrl(e.target.value)} autoFocus />
      <div className="fila-traer">
        <input placeholder="Desde (0:02)" value={desde} onChange={(e) => setDesde(e.target.value)} />
        <input placeholder="Hasta (0:04)" value={hasta} onChange={(e) => setHasta(e.target.value)} />
      </div>
      <input placeholder="Nombre (opcional)" value={nombre} onChange={(e) => setNombre(e.target.value)} />
      <p className="ayuda">Sin «desde» y «hasta», entero y sin el silencio de los extremos. Se nivela solo.</p>
      <div className="fila-botones">
        <button
          className="boton"
          disabled={trayendo || !url.trim()}
          onClick={async () => {
            setTrayendo(true);
            setAviso(null);
            try {
              const a = await window.film2.descargarSonido({ url: url.trim(), desde: seg(desde), hasta: seg(hasta), nombre: nombre.trim() || undefined });
              setAviso(`Listo: «${a.nombre}» en SFX · Descargados.`);
              setUrl('');
              setDesde('');
              setHasta('');
              setNombre('');
              alTraer(a);
            } catch (e: any) {
              setAviso(String(e?.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''));
            } finally {
              setTrayendo(false);
            }
          }}
        >
          {trayendo ? 'Trayendo…' : 'Traer'}
        </button>
        <button className="boton-enlace" onClick={() => setAbierto(false)}>
          Cerrar
        </button>
      </div>
      {aviso && <p className="ayuda">{aviso}</p>}
    </div>
  );
}
