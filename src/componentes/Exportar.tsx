import { Programar } from './Programar';
import { useEffect, useState } from 'react';
import { duracionProyecto, FORMATOS } from '../../shared/modelo.mjs';
import { nombrePista } from '../../shared/pistas.mjs';
import { conMezclaPista, pistasEnSolo } from '../../shared/mezcla.mjs';
import { rangoDe, segundosRestantes, textoRestante } from '../../shared/exportacion.mjs';
import { ajustar, almacen, cambiar, reloj, useEstado } from '../estado';
import { proyectoDe } from '../../shared/secuencias.mjs';
import { secuenciasDe } from '../secuencias';
import type { Destino, OpcionesExportar, Proyecto } from '../tipos';

type Que = NonNullable<OpcionesExportar['que']>;
const QUE: [Que, string, string][] = [
  ['video', 'Vídeo (MP4)', 'mp4'],
  ['audio', 'Solo el sonido (WAV)', 'wav'],
  ['foto', 'El fotograma del cabezal (PNG)', 'png'],
  ['srt', 'Los subtítulos (SRT)', 'srt'],
];

const hoy = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const slug = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'pieza';

export function Exportar({ cerrar }: { cerrar: () => void }) {
  const proyecto = useEstado((e) => e.proyecto);
  const [destinos, setDestinos] = useState<Destino[]>([]);
  const [destino, setDestino] = useState<Destino | null>(null);
  // Con varias secuencias, cuáles se exportan (en el orden de las pestañas) y con qué nombre cada una.
  const secuencias = secuenciasDe(proyecto);
  const varias = secuencias.length > 1;
  const [elegidas, setElegidas] = useState<string[]>([proyecto.secuencia ?? '']);
  const [nombres, setNombres] = useState<Record<string, string>>(() => Object.fromEntries(secuencias.map((s) => [s.id, `${slug(proyecto.nombre)}-${slug(s.nombre)}`])));
  const [pieza, setPieza] = useState(slug(proyecto.nombre));
  const [fecha, setFecha] = useState(hoy());
  const [limpia, setLimpia] = useState(true);
  const [rapido, setRapido] = useState(proyecto.formato === '16:9');
  const [que, setQue] = useState<Que>('video');
  // El fotograma del cabezal es siempre de la abierta.
  const cola = !varias
    ? [{ id: '', nombre: '', formato: proyecto.formato, pieza: slug(pieza), p: proyecto }]
    : secuencias.filter((s) => (que === 'foto' ? s.activa : elegidas.includes(s.id)) && !s.vacia).map((s) => ({ id: s.id, nombre: s.nombre, formato: s.formato, pieza: slug(nombres[s.id] ?? s.nombre), p: proyectoDe(proyecto, s.id) as Proyecto }));
  const iguales = new Set(cola.map((x) => x.pieza)).size < cola.length;
  const rango = cola.map((x) => rangoDe(x.p)).find(Boolean) ?? null;
  const [tramo, setTramo] = useState(!!rango);
  const [nombre, setNombre] = useState('');
  const [sustituir, setSustituir] = useState(false);
  const [desde, setDesde] = useState(0); // cuándo empezó, para decir cuánto falta
  const [pct, setPct] = useState<number | null>(null);
  const [paso, setPaso] = useState('');
  const [programar, setProgramar] = useState<string | null>(null);
  const [hechos, setHechos] = useState<{ salida: string; biblioteca: string | null }[]>([]);
  const [cual, setCual] = useState(0); // por cuál va de la cola
  const [error, setError] = useState<string | null>(null);
  const total = cola.reduce((x, { p }) => {
    const r = tramo ? rangoDe(p) : null;
    return x + (r ? r.b - r.a : duracionProyecto(p));
  }, 0);
  const ext = QUE.find((x) => x[0] === que)![2];
  const una = cola.length === 1 ? cola[0] : null;
  const base = `${fecha}_${una?.pieza ?? ''}`;
  // Si ya hay uno con ese nombre, se dice antes de empezar.
  useEffect(() => {
    if (!destino) return;
    let vivo = true;
    // (con varias en cola, basta con saber si alguna ya está: «repetido» lleva la primera)
    Promise.all(cola.map((x) => window.film.nombreExportacion(destino.carpeta, fecha, x.pieza, ext).then((n) => (cola.length === 1 || n !== `${fecha}_${x.pieza}.${ext}` ? n : ''), () => ''))).then((ns) => vivo && setNombre(ns.find(Boolean) ?? ''));
    return () => {
      vivo = false;
    };
  }, [destino, fecha, ext, hechos, cola.map((x) => x.pieza).join('|')]); // eslint-disable-line react-hooks/exhaustive-deps
  const repetido = !!nombre && nombre !== `${base}.${ext}`;

  useEffect(() => {
    window.film.destinos().then((d) => {
      setDestinos(d);
      const previo = d.find((x) => x.linea === proyecto.cliente);
      setDestino(previo || d[0] || null);
    });
    return window.film.alProgresoExport(({ pct, paso }) => {
      setPct(pct);
      if (paso) setPaso(paso);
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const empezar = async () => {
    if (!destino) return;
    setError(null);
    setHechos([]);
    ajustar({ exportando: true });
    try {
      for (const [i, x] of cola.entries()) {
        setCual(i);
        setPct(0);
        setPaso('');
        setDesde(Date.now());
        const r = await window.film.exportar(x.p, { carpeta: destino.carpeta, pieza: x.pieza, fecha, limpia, rapido: rapido && (cola.length === 1 || x.formato === '16:9'), linea: destino.linea, que, tramo: tramo && !!rango, t: reloj.get().t, sustituir: sustituir && repetido });
        setHechos((h) => [...h, r]);
      }
      // Recordar el destino para la próxima vez (sin paso de deshacer).
      ajustar({ proyecto: { ...almacen.get().proyecto, cliente: destino.linea } });
    } catch (e: any) {
      setError(String(e?.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''));
    } finally {
      setPct(null);
      ajustar({ exportando: false });
    }
  };

  const falta = pct === null ? '' : textoRestante(segundosRestantes(pct, (Date.now() - desde) / 1000));

  const otra = async () => {
    const c = await window.film.elegirCarpeta();
    if (c) {
      const d = { etiqueta: c.split('/').slice(-2).join('/'), linea: 'otros', carpeta: c };
      setDestinos((x) => [...x, d]);
      setDestino(d);
    }
  };

  return (
    <div className="modal-fondo" onPointerDown={(e) => e.target === e.currentTarget && pct === null && cerrar()}>
      <div className="modal">
        <h3>Exportar</h3>
        <div className="dato tenue">
          {una ? `${FORMATOS[una.formato].nombre} · ${FORMATOS[una.formato].w}×${FORMATOS[una.formato].h} · ${una.p.fps} fps` : `${cola.length} secuencias, una detrás de otra`} · {total.toFixed(1).replace('.', ',')} s
          {que === 'video' ? ' · H.264 16 Mbps bt709 · AAC 48 kHz' : que === 'audio' ? ' · WAV 24 bits 48 kHz' : ''}
        </div>
        <label className="campo campo-texto">
          <span>Sacar</span>
          <select value={que} onChange={(e) => setQue(e.target.value as Que)}>
            {QUE.map(([id, n]) => (
              <option key={id} value={id}>
                {n}
              </option>
            ))}
          </select>
        </label>
        {varias && que !== 'foto' ? (
          <div className="exportar-secuencias" role="group" aria-label="Secuencias que se exportan">
            {secuencias.map((s) => (
              <label key={s.id} title={s.vacia ? 'Está vacía' : undefined}>
                <input type="checkbox" disabled={s.vacia || pct !== null} checked={elegidas.includes(s.id) && !s.vacia} onChange={(e) => setElegidas((x) => (e.target.checked ? [...x, s.id] : x.filter((k) => k !== s.id)))} />
                <span className="sec-nombre">
                  {s.nombre} <span className="tenue mini">{s.formato} · {s.duracion.toFixed(1).replace('.', ',')} s{s.activa ? ' · abierta' : ''}</span>
                </span>
                <input aria-label={`Nombre del archivo de ${s.nombre}`} value={nombres[s.id] ?? ''} disabled={!elegidas.includes(s.id) || pct !== null} onChange={(e) => setNombres((x) => ({ ...x, [s.id]: e.target.value }))} />
              </label>
            ))}
          </div>
        ) : varias ? null : (
          <label className="campo campo-texto">
            <span>Pieza</span>
            <input value={pieza} onChange={(e) => setPieza(e.target.value)} />
          </label>
        )}
        <label className="campo campo-texto">
          <span>Publicación</span>
          <input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} />
        </label>
        <label className="campo campo-texto">
          <span>Destino</span>
          <select
            value={destino?.carpeta ?? ''}
            onChange={(e) => {
              if (e.target.value === '__otra') otra();
              else setDestino(destinos.find((d) => d.carpeta === e.target.value) || null);
            }}
          >
            {destinos.map((d) => (
              <option key={d.carpeta} value={d.carpeta}>
                {d.etiqueta}
              </option>
            ))}
            <option value="__otra">Otra carpeta…</option>
          </select>
        </label>
        <div className="dato tenue ruta">{destino ? `${destino.carpeta}/${una ? (sustituir && repetido ? `${base}.${ext}` : nombre || `${base}.${ext}`) : ''}` : ''}</div>
        {iguales && <div className="error">Hay dos con el mismo nombre de archivo: cambia uno.</div>}
        {repetido && (
          <label className="casilla">
            <input type="checkbox" checked={sustituir} onChange={(e) => setSustituir(e.target.checked)} />
            {una ? `Ya hay un «${base}.${ext}»: sustituirlo (si no, se guarda al lado con un número)` : 'Alguno de esos archivos ya está: sustituirlos (si no, se guardan al lado con un número)'}
          </label>
        )}
        {rango && que !== 'foto' && (
          <label className="casilla">
            <input type="checkbox" checked={tramo} onChange={(e) => setTramo(e.target.checked)} />
            {una ? `Solo el tramo marcado con I y O (${(rango.b - rango.a).toFixed(1).replace('.', ',')} s)` : 'Solo el tramo marcado con I y O, en las que lo tengan'}
          </label>
        )}
        {que === 'video' && (
          <>
        <label className="casilla">
          <input type="checkbox" checked={limpia} onChange={(e) => setLimpia(e.target.checked)} />
          Copia limpia (con color, sin textos, música ni efectos): a la Biblioteca si la hay, si no junto al final
        </label>
        <label className="casilla">
          <input type="checkbox" checked={rapido} onChange={(e) => setRapido(e.target.checked)} />
          Rápido con el codificador del Mac ({una ? 'para largos de YouTube; los reels mejor sin marcar' : 'solo en las de 16:9'})
        </label>
          </>
        )}
        <AvisoSolo sonido={que === 'video' || que === 'audio'} />
        {pct !== null && (
          <div className="progreso">
            <div style={{ width: `${pct * 100}%` }} />
            <span>{Math.round(pct * 100)}%</span>
          </div>
        )}
        {pct !== null && <p className="ayuda">{[cola.length > 1 && `${cual + 1} de ${cola.length}: ${cola[cual]?.nombre}`, paso, falta && `faltan ${falta}`].filter(Boolean).join(' · ')}</p>}
        {error && <pre className="error">{error}</pre>}
        {hechos.map((resultado) => (
          <div className="hecho" key={resultado.salida}>
            Listo: {resultado.salida.split('/').pop()}
            {resultado.biblioteca && <div className="tenue">{resultado.biblioteca}</div>}
            <button className="boton-sec" onClick={() => window.film.mostrarEnFinder(resultado.salida)}>
              Mostrar en Finder
            </button>
            {resultado.salida.endsWith('.mp4') && (
              <button className="boton" onClick={() => setProgramar(resultado.salida)}>
                Programar en Aify
              </button>
            )}
          </div>
        ))}
        <div className="modal-botones">
          {pct !== null ? (
            <button className="boton-sec" onClick={() => window.film.cancelarExportacion()}>
              Cancelar
            </button>
          ) : (
            <>
              <button className="boton-sec" onClick={cerrar}>
                Cerrar
              </button>
              <button className="boton" disabled={!destino || iguales || !cola.length || cola.some((x) => !x.p.clips.length)} onClick={empezar}>
                {cola.length > 1 ? `Exportar ${cola.length}` : 'Exportar'}
              </button>
            </>
          )}
        </div>
      </div>
    {programar && <Programar archivo={programar} cerrar={() => setProgramar(null)} />}
    </div>
  );
}

/** El solo del mezclador también vale para lo que se exporta (como en Premiere): si hay uno puesto, se dice. */
function AvisoSolo({ sonido }: { sonido: boolean }) {
  const proyecto = useEstado((e) => e.proyecto);
  const solas = pistasEnSolo(proyecto);
  if (!sonido || !solas.length) return null;
  const nombres = solas.map((t) => `«${nombrePista(proyecto, t)}»`).join(', ');
  return (
    <div className="aviso aviso-solo" role="alert">
      <span>
        {solas.length === 1 ? `La pista ${nombres} está` : `Las pistas ${nombres} están`} en solo: el vídeo saldrá sin el sonido de las demás.
      </span>
      <button className="boton-sec" onClick={() => cambiar((p) => solas.reduce((q, t) => conMezclaPista(q, t.id, { solo: false }) as typeof p, p))}>
        Quitar el solo
      </button>
    </div>
  );
}
