// Galería de estilos de subtítulos: cada tarjeta es un fotograma del clip (el del medio) con
// ese estilo ya aplicado a lo que se dice en él. Al pulsarla se generan en ese clip.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { fin, fuenteEn, palabrasDelMontaje, planAutomatico } from '../../shared/modelo.mjs';
import { subtitulosConEstilo } from '../acciones';
import { textos, useEstado, useIa } from '../estado';
import { colocarMedio } from '../motor';
import type { Clip, Plantilla, Proyecto } from '../tipos';
import { CapasNegativo, CapaTextos } from './CapaTextos';
import { pintarPersona, silueta } from './CapaPersona';
import { cargarPlantillas } from './PanelPlantilla';

const ANCHO = 132;

function Tarjeta({ pl, clip, frase, url, alPulsar, activa }: { pl: Plantilla; clip: Clip; frase: { t: string; s: number }[]; url: string | null; alPulsar: () => void; activa: boolean }) {
  const proyecto = useEstado((e) => e.proyecto);
  const img = useRef<HTMLImageElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const [, repintar] = useState(0);
  const { modo, palabras, notas: _n, ...sub } = pl.subtitulos;
  const alto = (ANCHO * 16) / 9;
  const ini = frase[0]?.s ?? 0;
  // Proyecto de muestra: solo este estilo y un subtítulo con lo que se dice en el clip.
  const muestra = useMemo(() => {
    const ws = frase.map((w) => ({ ...w, e: w.s + 0.3 }));
    let c: Clip;
    if (sub.bloques) {
      const plan = planAutomatico(ws, 0, { negativo: !!sub.negativo, variado: !!sub.variado, soloClaves: !!sub.soloClaves, color: sub.colorDestacado }) as { tipo: string; desde: number; hasta: number; diseno?: any }[];
      const b = plan.find((x) => x.tipo === 'bloque');
      const gr = b ? frase.slice(b.desde, b.hasta + 1) : frase.slice(0, 1);
      c = { id: 'm', medio: '', pista: 't1', start: 0, in: 0, dur: 10, texto: gr.map((w) => w.t).join(' '), tiempos: gr.map(() => 0), diseno: b?.diseno };
    } else {
      const n = modo === 'palabra' ? 1 : Math.min(palabras || 3, 5);
      const gr = frase.slice(0, n);
      c = { id: 'm', medio: '', pista: 't1', start: 0, in: 0, dur: 10, texto: gr.map((w) => w.t).join(' '), tiempos: gr.map(() => 0) };
    }
    return { ...proyecto, pistas: [{ id: 't1', tipo: 'texto', nombre: '', papel: 'subtitulo' }], clips: [c], estilos: { ...proyecto.estilos, subtitulo: sub } } as Proyecto;
  }, [pl, frase.map((w) => w.t).join(' '), ini]); // eslint-disable-line react-hooks/exhaustive-deps

  useLayoutEffect(() => {
    if (img.current) colocarMedio(img.current, clip, 9 / 16);
  }, [clip, url]);
  // La persona por delante, si el estilo va detrás y ya está su silueta.
  useEffect(() => {
    const quitar = setInterval(() => repintar((x) => x + 1), 1500);
    return () => clearInterval(quitar);
  }, []);
  useEffect(() => {
    const g = cv.current?.getContext('2d');
    const im = img.current;
    if (!g || !cv.current) return;
    g.clearRect(0, 0, cv.current.width, cv.current.height);
    if (!sub.detras || !im || !im.complete || !im.naturalWidth) return;
    const s = silueta(proyecto, clip);
    if (!s) return;
    const tf = fuenteEn(clip, clip.dur / 2);
    pintarPersona(g, cv.current.width, cv.current.height, clip, im, im.naturalWidth, im.naturalHeight, s, tf);
  });
  return (
    <button className={`tarjeta-estilo${activa ? ' activa' : ''}`} onClick={alPulsar} title={`Poner «${pl.nombre}» en este clip`}>
      <div className="tarjeta-estilo-lienzo" style={{ width: ANCHO, height: alto }}>
        {url ? <img ref={img} src={url} className="capa-medio" alt="" crossOrigin="anonymous" onLoad={() => repintar((x) => x + 1)} /> : <div className="tenue mini">…</div>}
        <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
          <CapaTextos ancho={ANCHO} proyectoFijo={muestra} tFijo={5} solo="subtitulos" parte={sub.negativo ? 'normal' : undefined} />
        </div>
        {sub.negativo && <CapasNegativo ancho={ANCHO} proyectoFijo={muestra} tFijo={5} />}
        <canvas ref={cv} width={ANCHO * 2} height={alto * 2} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} />
      </div>
      <span className="tarjeta-estilo-nombre">{pl.nombre}</span>
    </button>
  );
}

/** Estilos de subtítulos sobre el clip seleccionado (o el primero de V1). */
export function GaleriaSubtitulos({ todo = false }: { todo?: boolean }) {
  const proyecto = useEstado((e) => e.proyecto);
  const seleccion = useEstado((e) => e.seleccion);
  const { pensando, error } = useIa();
  const [lista, setLista] = useState<Plantilla[]>([]);
  const [url, setUrl] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  useEffect(() => {
    cargarPlantillas().then((x) => setLista(x.plantillas));
  }, []);
  // Un subtítulo elegido: el vídeo que hay debajo de él (para la muestra).
  const subSel = proyecto.clips.find((c) => seleccion.includes(c.id) && !c.medio && !c.grafico && (c.texto || c.diseno));
  const bajoSub = subSel
    ? proyecto.clips
        .filter((c) => proyecto.medios[c.medio]?.tipo === 'video' && c.start <= subSel.start + 0.01 && fin(c) > subSel.start)
        .sort((a, b) => proyecto.pistas.findIndex((t) => t.id === a.pista) - proyecto.pistas.findIndex((t) => t.id === b.pista))[0]
    : undefined;
  const clip =
    bajoSub ||
    proyecto.clips.find((c) => seleccion.includes(c.id) && proyecto.medios[c.medio]?.tipo === 'video') ||
    proyecto.clips.filter((c) => c.pista === 'v1' && proyecto.medios[c.medio]?.tipo === 'video').sort((a, b) => a.start - b.start)[0];
  const medio = clip ? proyecto.medios[clip.medio] : null;
  const mitad = clip ? fuenteEn(clip, clip.dur / 2) : 0;
  useEffect(() => {
    setUrl(null);
    if (medio) window.film2.fotograma(medio, Math.round(mitad * 10) / 10).then(setUrl);
  }, [medio?.clave, mitad]); // eslint-disable-line react-hooks/exhaustive-deps
  // Lo que se dice en ese clip (para que la muestra lleve sus palabras).
  const frase = useMemo(() => {
    if (!clip) return [];
    const ws = (palabrasDelMontaje(proyecto, textos.get()) as { s: number; t: string }[]).filter((w) => w.s >= clip.start && w.s < fin(clip) && /[\p{L}\p{N}]/u.test(w.t) && !/^\[/.test(w.t));
    return ws.length ? ws.slice(0, 8) : [{ t: 'Tu', s: 0 }, { t: 'texto', s: 0 }, { t: 'aquí', s: 0 }];
  }, [clip?.id, proyecto]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!clip || !lista.length) return null;
  const actual = (!todo && subSel?.estilo) || proyecto.estilos.subtitulo;
  return (
    <div className="galeria-subtitulos">
      <h4>
        {!todo && seleccion.length ? 'Plantilla de este tramo' : 'Subtítulos para todo el vídeo'}
        {pensando && <span className="tenue mini"> · tu Claude lo está proponiendo…</span>}
      </h4>
      <div className="galeria-rejilla">
        {lista.map((pl) => (
          <Tarjeta
            key={pl.id}
            pl={pl}
            clip={clip}
            frase={frase}
            url={url}
            activa={!!actual.bloques === !!pl.subtitulos.bloques && actual.fuente === pl.subtitulos.fuente && actual.tamano === pl.subtitulos.tamano}
            alPulsar={async () => {
              setAviso(null);
              const r: any = await subtitulosConEstilo(pl, todo || !seleccion.length);
              if (r && r.ok === false && r.motivo) setAviso(r.motivo);
              else if (r?.clips) setAviso(`Tu Claude ha propuesto ${r.deLaIA} de ${r.clips} clips; el resto, automático.`);
            }}
          />
        ))}
      </div>
      {(aviso || error) && <p className="ayuda">{aviso || error}</p>}
    </div>
  );
}
