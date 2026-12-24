// Monitor de origen (clic en Medios): se mira un bruto solo, girado como va en el montaje, se marca un
// tramo con I y O y se lleva a la línea de tiempo con Insertar (,), Sobrescribir (.) o arrastrándolo.
// No toca el montaje hasta entonces. Esc o «Volver al montaje» para salir.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { timecode } from '../../shared/modelo.mjs';
import { colocar } from '../acciones';
import { almacen, medios, reloj, useEstado, vistaMedio } from '../estado';
import { formatoMarcha, siguienteMarcha } from '../marcha';
import { acabarArrastreTramo, destino, empezarArrastreTramo, foco, marcasOrigen, monitor, pistasDestino, ponerDesdeMonitor, ponerMarca, quitarMarcas, tramoAbierto } from '../montaje';
import type { Medio, Pista } from '../tipos';

export function VistaMedio() {
  const id = useSyncExternalStore(vistaMedio.suscribir, vistaMedio.get);
  const m = useEstado((e) => (id ? e.proyecto.medios[id] : undefined));
  useEffect(() => {
    if (!id) return;
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && vistaMedio.set(null);
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [id]);
  return id && m ? <MonitorOrigen key={id} id={id} m={m} /> : null;
}

/** Nombre de la pista en los desplegables (si no tiene uno suyo, «Vídeo 1», «Audio 2»…). */
function nombreDe(p: { pistas: Pista[] }, t: Pista) {
  if (t.nombre) return t.nombre;
  const iguales = p.pistas.filter((x) => x.tipo === t.tipo);
  const i = iguales.indexOf(t);
  return t.tipo === 'audio' ? `Audio ${i + 1}` : `Vídeo ${iguales.length - i}`;
}

function MonitorOrigen({ id, m }: { id: string; m: Medio }) {
  const est = useSyncExternalStore(medios.suscribir, medios.get)[id];
  const marcas = useSyncExternalStore(marcasOrigen.suscribir, marcasOrigen.get)[id];
  const suyo = useSyncExternalStore(foco.suscribir, foco.get) === 'origen';
  useSyncExternalStore(destino.suscribir, destino.get);
  const pistas = useEstado((e) => e.proyecto.pistas);
  const el = useRef<HTMLVideoElement>(null);
  const [pos, setPos] = useState(0);
  const [anda, setAnda] = useState(0); // 0 parado; si no, la marcha
  const marchaRef = useRef(0);
  const quiere = useRef<number | null>(null); // fotograma pedido mientras busca otro
  const p = almacen.get().proyecto;
  const url = est?.urlProxy;
  const fps = m.fps > 0 ? m.fps : p.fps;
  const D = m.duracion || 1;
  const conTiempo = m.tipo !== 'imagen';

  const ir = (t: number) => {
    const v = el.current;
    const x = Math.max(0, Math.min(D - 0.5 / fps, t));
    setPos(x);
    if (!v) return;
    if (v.seeking) quiere.current = x;
    else v.currentTime = x;
  };
  const poner = (marcha: number) => {
    const v = el.current;
    marchaRef.current = marcha;
    setAnda(marcha);
    if (!v) return;
    if (marcha > 0) {
      if (v.ended || v.currentTime >= D - 1 / fps) v.currentTime = 0;
      v.playbackRate = marcha;
      v.play().catch(() => {});
    } else v.pause();
  };
  // El fotograma que se ve ahora (parado, el que se ha pedido aunque el vídeo esté aún buscándolo).
  const ahora = () => (marchaRef.current > 0 ? (el.current?.currentTime ?? 0) : (quiere.current ?? el.current?.currentTime ?? 0));

  // Lo que hacen las teclas (src/montaje.ts).
  useEffect(() => {
    monitor.actual = {
      t: ahora,
      ir: (t) => {
        if (marchaRef.current) poner(0);
        ir((Math.floor(t * fps + 0.01) + 0.05) / fps); // un poco dentro del fotograma
      },
      alternar: () => poner(marchaRef.current ? 0 : 1),
      parar: () => poner(0),
      lanzar: (dir) => poner(siguienteMarcha(marchaRef.current, marchaRef.current !== 0, dir)),
    };
    return () => {
      monitor.actual = null;
    };
  });
  // Posición mientras anda y, hacia atrás, el vídeo buscando cada fotograma (Chromium no reproduce al revés).
  useEffect(() => {
    if (!anda) return;
    let raf = 0;
    let antes = performance.now();
    let t = ahora();
    const paso = (x: number) => {
      const v = el.current;
      if (anda < 0) {
        t = Math.max(0, t + ((x - antes) / 1000) * anda);
        ir(t);
        if (t <= 0) return poner(0);
      } else if (v) setPos(v.currentTime);
      antes = x;
      raf = requestAnimationFrame(paso);
    };
    raf = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(raf);
  }, [anda]); // eslint-disable-line react-hooks/exhaustive-deps
  // El montaje se calla mientras se mira un bruto.
  useEffect(() => void (reloj.get().reproduciendo && reloj.set((r) => ({ ...r, reproduciendo: false }))), []);
  // Al abrirlo empieza a reproducirse, como siempre (un audio también); con marcas puestas, en la entrada.
  useEffect(() => {
    if (!url || !conTiempo) return;
    if (marcasOrigen.get()[id]?.entra) ir(marcasOrigen.get()[id].entra! + 0.05 / fps);
    else poner(1);
  }, [url]); // eslint-disable-line react-hooks/exhaustive-deps

  // Girado como el resto del montaje (la cámara en vertical se graba tumbada).
  const suyos = p.clips.filter((c) => c.medio === id);
  const vs = p.clips.filter((c) => p.medios[c.medio]?.tipo === 'video');
  const rot = m.tipo === 'imagen' ? 0 : (suyos[0]?.rot ?? vs[0]?.rot ?? 0);
  const lado = ((rot % 360) + 360) % 180 === 90;
  const { entra, sale } = tramoAbierto(id)!;
  const pct = (t: number) => `${(Math.min(D, Math.max(0, t)) / D) * 100}%`;
  const alElegir = (cual: 'video' | 'audio') => (e: React.ChangeEvent<HTMLSelectElement>) => {
    const valor = e.target.value || null;
    // Al cambiar la de vídeo, el sonido vuelve a ir donde toca (con el b-roll, a ningún sitio).
    destino.set((d) => (cual === 'video' ? { solo: d.solo, video: valor } : { ...d, [m.tipo === 'audio' ? 'solo' : 'audio']: valor }));
    e.target.blur(); // si no, el desplegable se queda con las teclas
  };
  const van = pistasDestino({ ...p, pistas }, m);
  const conSonido = m.tipo === 'audio' || (m.tipo === 'video' && m.audio);
  const arrastrarPos = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const r = e.currentTarget.getBoundingClientRect();
    poner(0);
    const mover = (ev: { clientX: number }) => ir(((ev.clientX - r.left) / r.width) * D);
    mover(e);
    window.addEventListener('pointermove', mover);
    window.addEventListener('pointerup', () => window.removeEventListener('pointermove', mover), { once: true });
  };
  return (
    <div className={`vista-medio${suyo ? ' con-foco' : ''}`} onPointerDown={() => foco.set('origen')}>
      <div className="vista-medio-marco">
        {!url ? (
          <div className="tenue">Preparando la vista previa…</div>
        ) : m.tipo === 'imagen' ? (
          <img src={url} alt="" />
        ) : (
          <video
            ref={el}
            key={url}
            src={url}
            title="Clic: pausa / sigue"
            onClick={() => poner(marchaRef.current ? 0 : 1)}
            onEnded={() => poner(0)}
            onSeeked={(e) => {
              if (quiere.current === null) return;
              e.currentTarget.currentTime = quiere.current;
              quiere.current = null;
            }}
            style={{
              position: 'absolute',
              left: '50%',
              top: '50%',
              ...(lado ? { width: 'var(--alto-marco)', height: 'var(--ancho-marco)' } : { width: '100%', height: '100%' }),
              transform: `translate(-50%, -50%) rotate(${rot}deg)`,
            }}
          />
        )}
        {url && m.tipo === 'audio' && <OndaOrigen picos={est?.picos} />}
      </div>
      <div className="vista-medio-barra">
        <b>
          {m.nombre}
          {conTiempo && <span className="origen-tc">{timecode(pos, Math.round(fps))}</span>}
          {anda !== 0 && anda !== 1 && <span className="marcha">{formatoMarcha(anda)}</span>}
        </b>
        {conTiempo && (
          <div className="origen-linea" onPointerDown={arrastrarPos} title="Arrastra para buscar. I marca la entrada y O la salida">
            <div className="origen-tramo" style={{ left: pct(entra), width: `${((sale - entra) / D) * 100}%` }} />
            {marcas?.entra !== undefined && <div className="origen-marca entra" style={{ left: pct(marcas.entra) }} />}
            {marcas?.sale !== undefined && <div className="origen-marca sale" style={{ left: pct(marcas.sale) }} />}
            <div className="origen-cabezal" style={{ left: pct(pos) }} />
          </div>
        )}
        {conTiempo && (
          <>
            <button className="boton-sec" title="Marca aquí la entrada del tramo (I)" onClick={() => ponerMarca(id, 'entra', ahora())}>
              Entrada
            </button>
            <button className="boton-sec" title="Marca aquí la salida del tramo, con este fotograma dentro (O)" onClick={() => ponerMarca(id, 'sale', ahora())}>
              Salida
            </button>
            <span className="origen-dur">{(sale - entra).toFixed(2).replace('.', ',')} s</span>
            {marcas && (
              <button className="boton-texto" title="Vuelve a usar el bruto entero" onClick={() => quitarMarcas(id)}>
                Quitar marcas
              </button>
            )}
          </>
        )}
        <span
          className="boton-sec origen-arrastre"
          draggable
          title="Arrástralo a la línea de tiempo. Si ahí hay algo, va a una pista libre; con ⌘, se inserta y lo de detrás se corre"
          onDragStart={empezarArrastreTramo}
          onDragEnd={acabarArrastreTramo}
        >
          ⠿ Arrastrar tramo
        </span>
      </div>
      <div className="vista-medio-barra">
        {m.tipo !== 'audio' && (
          <select value={van.video ?? ''} onChange={alElegir('video')} title="Pista de vídeo a la que va">
            {pistas.filter((t) => t.tipo === 'video').map((t) => (
              <option key={t.id} value={t.id}>{nombreDe({ pistas }, t)}</option>
            ))}
            {conSonido && <option value="">Sin vídeo</option>}
          </select>
        )}
        {conSonido && (
          <select value={van.audio ?? ''} onChange={alElegir('audio')} title="Pista de audio a la que va su sonido, enlazado con el vídeo">
            {pistas.filter((t) => t.tipo === 'audio').map((t) => (
              <option key={t.id} value={t.id}>{nombreDe({ pistas }, t)}</option>
            ))}
            {m.tipo !== 'audio' && <option value="">Sin sonido</option>}
          </select>
        )}
        <button className="boton" title="Lo pone en el cabezal y corre lo de detrás (,)" onClick={() => ponerDesdeMonitor('insertar')}>
          Insertar
        </button>
        <button className="boton-sec" title="Lo pone en el cabezal encima de lo que haya en esas pistas, sin mover nada (.)" onClick={() => ponerDesdeMonitor('sobrescribir')}>
          Sobrescribir
        </button>
        <button
          className="boton-sec"
          title="Lo pone en el cabezal sin pisar ni mover nada: si ahí ya hay algo, en una pista libre o nueva"
          onClick={() => {
            colocar(id, van.video ?? van.audio, reloj.get().t, conTiempo ? entra : 0, conTiempo ? sale - entra : undefined, true);
            vistaMedio.set(null);
          }}
        >
          Poner en pista libre
        </button>
        <button className="boton-sec" onClick={() => vistaMedio.set(null)}>Volver al montaje (Esc)</button>
      </div>
    </div>
  );
}

/** La onda entera de un audio. */
function OndaOrigen({ picos }: { picos?: number[] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv || !picos?.length) return;
    const g = cv.getContext('2d')!;
    g.clearRect(0, 0, cv.width, cv.height);
    g.fillStyle = 'rgba(190, 255, 210, 0.75)';
    const por = picos.length / cv.width;
    for (let x = 0; x < cv.width; x++) {
      let max = 0;
      for (let i = Math.floor(x * por); i < (x + 1) * por; i++) max = Math.max(max, picos[i] ?? 0);
      const h = (max / 255) * cv.height;
      g.fillRect(x, (cv.height - h) / 2, 1, h || 1);
    }
  }, [picos]);
  return <canvas ref={ref} className="origen-onda" width={1200} height={240} />;
}
