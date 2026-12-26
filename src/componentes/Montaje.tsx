// Piezas de la interfaz para montar (src/montaje.ts): el tirador de cada corte, los dos fotogramas
// mientras se arrastra, los marcadores de la regla y la marcha de J y L.
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { cortesDe, nombrarMarcador } from '../../shared/montaje.mjs';
import { cambiar, cambiarSinPaso, irA, marcarPaso, medios, reproducir, useEstado } from '../estado';
import { aFotograma, duracionProyecto } from '../../shared/modelo.mjs';
import { marcarRango } from '../../shared/exportacion.mjs';
import { alLlegarCubo, cubo, esCubo, hayLutVivo, LienzoLut } from '../lutVivo';
import { formatoMarcha, marcha } from '../marcha';
import { pidiendo } from '../secuencias';
import { pulsarCorte, vistaCorte, type LadoCorte } from '../montaje';
import type { Clip, Marcador, Pista, Proyecto } from '../tipos';
import type { VentanaLinea } from '../../shared/ventana-linea.mjs';
import './montaje.css';

/** Tirador de cada corte entre dos clips pegados: encima de los dos bordes, para moverlos a la vez. */
export function CortesPista({ pista, zoom, vista }: { pista: Pista; zoom: number; vista: VentanaLinea }) {
  const proyecto = useEstado((e) => e.proyecto);
  const cortes = useMemo(() => cortesDe(proyecto as Proyecto, pista.id) as { a: Clip; b: Clip; t: number }[], [proyecto.clips, proyecto.medios, pista.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const seleccion = useEstado((e) => e.herramienta === 'seleccion');
  if (!seleccion || pista.bloqueada || pista.tipo === 'texto') return null;
  return (
    <>
      {cortes
        // En clips muy estrechos el tirador se los comería enteros.
        .filter(({ a, b, t }) => t >= vista.a && t <= vista.b && Math.min(a.dur, b.dur) * zoom > 16)
        .map(({ a, b, t }) => (
          <div
            key={b.id}
            className="corte"
            data-corte={`${a.id}|${b.id}`}
            style={{ left: t * zoom - 4 }}
            title={'Arrastra: mueve el corte sin mover nada más\n⌘ + arrastrar: recorta ese lado y cierra el hueco (ripple)\n⌥: solo esta pista, sin su sonido o vídeo enlazado'}
            onPointerDown={(e) => pulsarCorte(e, a.id, b.id, zoom)}
          />
        ))}
    </>
  );
}

/** Un fotograma de un bruto (su proxy, girado como el clip y con su LUT). */
function Fotograma({ lado, titulo }: { lado: LadoCorte | null; titulo: string }) {
  const est = useSyncExternalStore(medios.suscribir, medios.get);
  const video = useRef<HTMLVideoElement>(null);
  const caja = useRef<HTMLDivElement>(null);
  const lut = useRef<LienzoLut | null>(null);
  const quiere = useRef(0);
  const m = useEstado((e) => (lado ? e.proyecto.medios[lado.clip.medio] : undefined));
  const clip = lado?.clip;
  const st = clip ? est[clip.medio] : undefined;
  const conLut = !!clip && m?.tipo === 'video' && esCubo(clip.look) && hayLutVivo();
  const url = clip && ((clip.look && !conLut && st?.lookUrl?.[clip.look]) || st?.urlProxy);
  const pintar = () => {
    const v = video.current;
    if (!v) return;
    // Mientras busca un fotograma no se le pide otro: al llegar, se va al último que hacía falta.
    if (Math.abs(v.currentTime - quiere.current) > 1e-3 && !v.seeking) v.currentTime = quiere.current;
    if (!conLut || v.readyState < 2) return;
    lut.current ??= new LienzoLut();
    const c = cubo(clip!.look!);
    if (!c || !lut.current.pintar(v, c)) return;
    if (!lut.current.canvas.isConnected) caja.current?.append(lut.current.canvas);
  };
  useEffect(() => {
    quiere.current = Math.max(0, lado?.fuente ?? 0) + 0.001; // 1 ms dentro del fotograma, como el visor
    pintar();
  });
  // Si el LUT llega después que el fotograma, se pinta entonces.
  useEffect(() => {
    const quitar = alLlegarCubo(() => pintar());
    return () => void quitar();
  });
  const rot = clip?.rot ?? 0;
  const tumbado = ((rot % 360) + 360) % 180 === 90;
  const [w, h] = tumbado ? [m?.alto, m?.ancho] : [m?.ancho, m?.alto];
  return (
    <div className="dos-lado">
      <div className="dos-marco">
        {m && m.tipo !== 'audio' && url ? (
          <div className="dos-foto" style={{ aspectRatio: `${w || 16} / ${h || 9}`, width: `min(100cqw, calc(100cqh * ${(w || 16) / (h || 9)}))` }}>
            <div ref={caja} className="dos-giro" style={{ width: tumbado ? `${((h || 9) / (w || 16)) * 100}%` : '100%', height: tumbado ? `${((w || 16) / (h || 9)) * 100}%` : '100%', transform: `translate(-50%, -50%) rotate(${rot}deg) scale(${clip?.espejoH ? -1 : 1}, ${clip?.espejoV ? -1 : 1})` }}>
              {m.tipo === 'imagen' ? <img src={url} alt="" /> : <video ref={video} src={url} muted preload="auto" onLoadedData={pintar} onSeeked={pintar} />}
            </div>
          </div>
        ) : (
          <span className="tenue mini">{m ? (m.tipo === 'audio' ? 'Audio' : 'Preparando la vista previa…') : 'Nada pegado aquí'}</span>
        )}
      </div>
      <div className="dos-pie">
        <b>{titulo}</b> <span className="dos-tc">{lado?.tc ?? ''}</span> <span className="tenue">{m?.nombre ?? ''}</span>
      </div>
    </div>
  );
}

/** Los dos fotogramas del corte mientras se arrastra (encima del visor) y, junto al ratón, cuánto va. */
export function DosFotogramas() {
  const v = useSyncExternalStore(vistaCorte.suscribir, vistaCorte.get);
  if (!v) return null;
  return (
    <>
      <div className="dos-fotogramas">
        <Fotograma lado={v.sale} titulo="Sale" />
        <Fotograma lado={v.entra} titulo="Entra" />
      </div>
      <div className="info-deslizar" style={{ left: v.x + 14, top: v.y - 46 }}>
        <div>{v.titulo}</div>
        <div className={v.tope ? 'tope' : 'tenue'}>{v.tope ? `${v.delta} · tope` : v.delta}</div>
      </div>
    </>
  );
}

/** «×2», «◀ ×1»: a qué marcha va con J y L. */
export function MarchaVisor() {
  const m = useSyncExternalStore(marcha.suscribir, marcha.get);
  return m === 1 ? null : <span className="marcha">{formatoMarcha(m)}</span>;
}

/** Marcadores en la regla: clic, ir a él; doble clic, ponerle nombre; clic derecho, quitarlo. */
/** Tramo marcado con I y O sobre la regla: lo que saldrá con «Solo el tramo marcado». Sus bordes se arrastran. */
export function RangoRegla({ zoom }: { zoom: number }) {
  const p = useEstado((e) => e.proyecto);
  const total = useMemo(() => duracionProyecto(p), [p.clips]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!p.rango) return null;
  const a = p.rango.a ?? 0;
  const b = p.rango.b ?? Math.max(total, a);
  const arrastrar = (e: React.PointerEvent, lado: 'a' | 'b') => {
    e.stopPropagation();
    if (e.button !== 0) return;
    const x0 = e.clientX;
    const de = lado === 'a' ? a : b;
    let paso = false;
    const mover = (ev: PointerEvent) => {
      if (!paso && Math.abs(ev.clientX - x0) < 2) return;
      if (!paso) marcarPaso();
      paso = true;
      const f = 1 / p.fps;
      const t = aFotograma(de + (ev.clientX - x0) / zoom, p.fps);
      cambiarSinPaso((q) => marcarRango(q, lado, lado === 'a' ? Math.max(0, Math.min(b - f, t)) : Math.max(a + f, t)) as Proyecto);
    };
    window.addEventListener('pointermove', mover);
    window.addEventListener('pointerup', () => window.removeEventListener('pointermove', mover), { once: true });
  };
  return (
    <div className="rango-regla" style={{ left: a * zoom, width: Math.max(2, (b - a) * zoom) }} title="Tramo marcado (I y O). Se exporta con «Solo el tramo marcado». ⌥X lo quita">
      <button className="rango-secuencia" title="Secuencia nueva con el tramo marcado: lo que hay dentro, con todas sus pistas, en el formato que elijas" onPointerDown={(e) => e.stopPropagation()} onClick={() => pidiendo.set({ origen: 'tramo' })}>
        Sacar
      </button>
      <div className="rango-borde rango-a" onPointerDown={(e) => arrastrar(e, 'a')} />
      <div className="rango-borde rango-b" onPointerDown={(e) => arrastrar(e, 'b')} />
    </div>
  );
}

export function MarcadoresRegla({ zoom }: { zoom: number }) {
  const ks = useEstado((e) => e.proyecto.marcadores);
  const [editando, setEditando] = useState<string | null>(null);
  if (!ks?.length) return null;
  const quitar = (id: string) => cambiar((p) => ({ ...p, marcadores: p.marcadores?.filter((k) => k.id !== id) }));
  return (
    <div className="marcadores">
      {ks.map((k: Marcador) => (
        <div
          key={k.id}
          className="marcador"
          style={{ left: k.t * zoom }}
          title={`${k.nombre ? `${k.nombre}\n` : ''}Clic: ir aquí · doble clic: ponerle nombre · clic derecho: quitarlo (también M encima) · ⇧M: el siguiente`}
          onPointerDown={(e) => {
            e.stopPropagation();
            if (e.button !== 0 || e.ctrlKey) return;
            reproducir(false);
            irA(k.t);
          }}
          onDoubleClick={() => setEditando(k.id)}
          onContextMenu={(e) => {
            e.preventDefault();
            quitar(k.id);
          }}
        >
          <span className="marcador-punta" />
          {editando === k.id ? (
            <input
              autoFocus
              defaultValue={k.nombre ?? ''}
              placeholder="Nombre"
              onPointerDown={(e) => e.stopPropagation()}
              onBlur={(e) => {
                const nombre = e.target.value;
                setEditando(null);
                if (nombre.trim() !== (k.nombre ?? '')) cambiar((p) => nombrarMarcador(p, k.id, nombre) as Proyecto);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') (e.target as HTMLInputElement).value = k.nombre ?? '';
                if (e.key === 'Enter' || e.key === 'Escape') (e.target as HTMLInputElement).blur();
              }}
            />
          ) : (
            k.nombre && <span className="marcador-nombre">{k.nombre}</span>
          )}
        </div>
      ))}
    </div>
  );
}
