import { banderasCapas, fotosDeTanda, pilaDeCapas, tandasDe } from '../../shared/capas.mjs';
import type { Tanda } from '../../shared/capas.mjs';
import { EFECTOS_SILUETA } from '../../shared/documental.mjs';
import { guias } from '../guias';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { duracionProyecto, fin, FORMATOS, timecode, ZONA_SEGURA_REEL } from '../../shared/modelo.mjs';
import { saltarEdicion } from '../acciones';
import { ajustar, almacen, medios, reloj, reproducir, useEstado, useReloj } from '../estado';
import { Motor } from '../motor';
import { marcha, pasoAtras } from '../marcha';
import { DosFotogramas, MarchaVisor } from './Montaje';
import { CapasNegativo, CapaTextos } from './CapaTextos';
import { CapaPersona, FlashPersona } from './CapaPersona';
import { MoverEnVisor } from './MoverEnVisor';
import { CajaMascara } from './CajaMascara';
import { CajaSeguir } from './SeguirPunto';
import { CajaTransformar } from './CajaTransformar';
import { VistaMedio } from './VistaMedio';
import { Icono } from './Iconos';
import { DefsColor } from './PanelColor';
import { CamaraVisor } from './Camara';
import { AvisoSecuencia } from './Secuencias';
import { esAjuste } from '../../shared/pila.mjs';
import { FiltroPila, fusionVista, opacidadVista } from '../pilaVisor';
import './visor.css';

export function Visor() {
  const proyecto = useEstado((e) => e.proyecto);
  const zonaSegura = useEstado((e) => e.zonaSegura);
  const capas = useRef(new Map<string, HTMLDivElement>());
  const caja = useRef<HTMLDivElement>(null);
  const lienzo = useRef<HTMLDivElement>(null);
  const { w, h } = FORMATOS[proyecto.formato];
  const total = duracionProyecto(proyecto);
  const [anchoLienzo, setAnchoLienzo] = useState(0);
  // Calidad de la vista previa: el lienzo se pinta más pequeño y se amplía (las capas de negativo,
  // persona y textos cuestan según los píxeles). No toca la exportación.
  const [calidad, setCalidad] = useState(() => Number(localStorage.getItem('film.vista.calidad')) || 1);

  // Bucle del reloj + motor
  useEffect(() => {
    const motor = new Motor((id) => capas.current.get(id) || null);
    let listo = true;
    let ultimo = performance.now();
    let raf = 0;
    const tick = (ahora: number) => {
      const dt = Math.min(0.25, (ahora - ultimo) / 1000);
      ultimo = ahora;
      const r = reloj.get();
      const p = almacen.get().proyecto;
      if (r.reproduciendo && marcha.get() < 0) pasoAtras(dt);
      else if (r.reproduciendo) {
        const tot = duracionProyecto(p);
        const tm = motor.tiempoMaestro;
        // Manda el sonido si está sonando y no has saltado a otro sitio; si no, el reloj.
        if (tm !== null && Math.abs(tm - r.t) < 0.5) {
          if (tm >= tot) reloj.set({ t: tot, reproduciendo: false });
          else reloj.set({ t: Math.max(r.t, tm), reproduciendo: true });
        } else if (listo) {
          const nt = r.t + dt * marcha.get();
          if (nt >= tot) reloj.set({ t: tot, reproduciendo: false });
          else reloj.set({ t: nt, reproduciendo: true });
        }
      }
      const r2 = reloj.get();
      // Nada arranca hasta que todas las pistas tienen su fotograma: así vídeo, voz y reloj salen juntos.
      // (hacia atrás no hay sonido: se va buscando cada fotograma, como parado)
      listo = motor.actualizar(p, medios.get(), r2.t, r2.reproduciendo && listo && marcha.get() > 0);
      // Para las pruebas sin ventana (AIFY_FILM_VISOR): si el visor ya enseña el instante pedido.
      (window as any).__visor = { listo: listo && motor.completo, t: r2.t, n: ((window as any).__visor?.n ?? 0) + 1 };
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      motor.destruir();
    };
  }, []);

  // Ajustar el lienzo al hueco disponible
  useEffect(() => {
    const el = caja.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      const esc = Math.min((r.width - 24) / w, (r.height - 24) / h) * calidad;
      if (lienzo.current) {
        lienzo.current.style.width = `${Math.floor(w * esc)}px`;
        lienzo.current.style.height = `${Math.floor(h * esc)}px`;
        lienzo.current.style.transform = calidad < 1 ? `scale(${1 / calidad})` : '';
      }
      setAnchoLienzo(Math.floor(w * esc));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [w, h, calidad]);

  const z = ZONA_SEGURA_REEL;

  // La pila de capas (shared/capas.mjs): el orden de las pistas es el de la pantalla. Cada pista de
  // vídeo ocupa un nivel y cada tanda de textos y gráficos, unos cuantos seguidos.
  const { nivel, tandas } = useMemo(() => {
    const b = banderasCapas(proyecto);
    const pila = pilaDeCapas(proyecto, { conPersona: b.subDetras && b.delante });
    const unica = tandasDe(pila).length === 1;
    const nivel = new Map<string, number>();
    const tandas: { tanda: Tanda; z: number; fotos: ReturnType<typeof fotosDeTanda> }[] = [];
    let n = 1;
    for (const x of pila) {
      if (x.tipo === 'video') nivel.set((x as { pista: string }).pista, n++);
      else {
        tandas.push({ tanda: x as Tanda, z: n, fotos: fotosDeTanda(proyecto, x, b, unica) });
        n += NIVELES_TANDA;
      }
    }
    return { nivel, tandas };
  }, [proyecto]);
  // Siempre en el mismo orden en el documento: al cambiar de sitio una pista solo cambia su nivel (mover
  // un <video> de sitio lo pararía).
  const pistasV = proyecto.pistas.filter((p) => p.tipo === 'video').sort((a, b) => (a.id < b.id ? -1 : 1));
  return (
    <div className="visor">
      <DefsColor />
      <div className="visor-caja" ref={caja}>
        <div className="lienzo" ref={lienzo}>
          <div className="pila-capas">
            {pistasV.map((p) => (
              <div
                key={p.id}
                className="capa"
                data-camara={p.id}
                style={{ zIndex: nivel.get(p.id) ?? 0 }}
                ref={(el) => {
                  if (el) capas.current.set(p.id, el);
                }}
              />
            ))}
            {pistasV.filter((p) => proyecto.clips.some((c) => c.pista === p.id && esAjuste(proyecto.medios[c.medio]))).map((p) => (
              <CapaAjuste key={`ajuste-${p.id}`} pista={p.id} z={nivel.get(p.id) ?? 0} />
            ))}
            {tandas.map(({ tanda, z, fotos }, i) => (
              <TandaVisor key={tanda.id} tanda={tanda} z={z} fotos={fotos} primera={i === 0} ancho={anchoLienzo} capas={capas} />
            ))}
          </div>
          <CamaraVisor lienzo={lienzo} />
          <MoverEnVisor />
          <CajaTransformar />
          <CajaMascara />
          <CajaSeguir />
          <GuiasCentro />
          {zonaSegura && proyecto.formato === '9:16' && (
            <div className="zona-segura" style={{ zIndex: 50 }}>
              <div style={{ top: 0, left: 0, right: 0, height: `${(z.arriba / h) * 100}%` }} />
              <div style={{ bottom: 0, left: 0, right: 0, height: `${(z.abajo / h) * 100}%` }} />
              <div style={{ top: `${(z.arriba / h) * 100}%`, bottom: `${(z.abajo / h) * 100}%`, right: 0, width: `${(z.derecha / w) * 100}%` }} />
            </div>
          )}
        </div>
        {/* Fuera del lienzo: con la vista «Baja» el lienzo va ampliado y la ampliaría con él. */}
        <VistaMedio />
        <DosFotogramas />
        <AvisoSecuencia />
        {!proyecto.clips.length && <div className="lienzo-vacio">Importa brutos y arrástralos a la línea de tiempo</div>}
      </div>
      <div className="visor-controles">
        <Transporte total={total} fps={proyecto.fps} />
        <span className="tc tenue">{timecode(total, proyecto.fps)}</span>
        <label className="calidad-vista" title="Resolución de la vista previa: más baja = más fluida en montajes con muchas capas. No cambia la exportación.">
          Vista
          <select
            value={calidad}
            onChange={(e) => {
              const q = Number(e.target.value);
              localStorage.setItem('film.vista.calidad', String(q));
              setCalidad(q);
            }}
          >
            <option value={1}>Completa</option>
            <option value={0.5}>Media</option>
            <option value={0.33}>Baja</option>
          </select>
        </label>
        {proyecto.formato === '9:16' && (
          <label className="interruptor" title="Zona segura de Instagram">
            <input type="checkbox" checked={zonaSegura} onChange={(e) => ajustar({ zonaSegura: e.target.checked })} /> Zona segura
          </label>
        )}
      </div>
    </div>
  );
}

/**
 * Las capas de ajuste de una pista: los efectos de la que hay bajo el cabezal, sobre todo lo que queda por
 * debajo de su nivel (backdrop-filter). Fuera de la capa de la pista para que la cámara no la mueva.
 */
function CapaAjuste({ pista, z }: { pista: string; z: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const filtro = new FiltroPila(`ajuste-${pista}`);
    const poner = () => {
      const el = ref.current;
      if (!el) return;
      const p = almacen.get().proyecto;
      const { t } = reloj.get();
      const oculta = p.pistas.find((x) => x.id === pista)?.oculta;
      const c = oculta ? undefined : p.clips.find((x) => x.pista === pista && t >= x.start && t < fin(x) && esAjuste(p.medios[x.medio]));
      const { w, h } = FORMATOS[p.formato];
      const f = c ? filtro.poner(p, c, t, el.clientWidth, w, h, true) : '';
      if (el.style.backdropFilter !== f) el.style.backdropFilter = f;
      const o = c ? opacidadVista(p, c, t) : '';
      if (el.style.opacity !== o) el.style.opacity = o;
    };
    const bajas = [almacen.suscribir(poner), reloj.suscribir(poner)];
    const ro = new ResizeObserver(poner);
    ro.observe(ref.current!);
    poner();
    return () => {
      bajas.forEach((f) => f());
      ro.disconnect();
      filtro.quitar();
    };
  }, [pista]);
  return <div ref={ref} data-ajuste={pista} style={{ position: 'absolute', inset: 0, zIndex: z, pointerEvents: 'none' }} />;
}

/** Niveles que ocupa una tanda: efectos de la escena, detrás, persona y delante. */
const NIVELES_TANDA = 4;
const suscribirTodo = (f: () => void) => {
  const [a, b] = [almacen.suscribir(f), reloj.suscribir(f)];
  return () => void (a(), b());
};

/**
 * Una tanda de textos y gráficos con lo que lleva alrededor, en el mismo orden en que la compone la
 * exportación (ponerTanda, electron/exportar.mjs): efectos de la escena, lo que va detrás de la persona,
 * la persona recortada y lo de delante; en cada paso, lo normal y luego lo que va en negativo.
 */
function TandaVisor({ tanda, z, fotos, primera, ancho, capas }: { tanda: Tanda; z: number; fotos: ReturnType<typeof fotosDeTanda>; primera: boolean; ancho: number; capas: React.MutableRefObject<Map<string, HTMLDivElement>> }) {
  const conEfecto = useEstado((e) => e.proyecto.clips.some((c) => (c.grafico?.tipo === 'flashpersona' || EFECTOS_SILUETA.includes(c.grafico?.tipo as string)) && tanda.pistas.includes(c.pista)));
  // Modo de fusión de su pista (va sola en la tanda), el del clip que hay en el cabezal.
  const fusion = useSyncExternalStore(suscribirTodo, () => (tanda.fusion ? fusionVista(almacen.get().proyecto, tanda.fusion, reloj.get().t) : '')) as React.CSSProperties['mixBlendMode'] | '';
  const paso = (f: typeof fotos.base, nivel: number) =>
    f && (
      <>
        <div style={{ position: 'absolute', inset: 0, zIndex: nivel, pointerEvents: 'none', mixBlendMode: fusion || undefined }}>
          <CapaTextos ancho={ancho} pistas={f.pistas} cromos={f.cromos} parte={fotos.negativo ? 'normal' : undefined} capa={f.capa ?? undefined} />
        </div>
        {fotos.negativo && <CapasNegativo ancho={ancho} pistas={f.pistas} lado={f.capa ?? undefined} z={nivel} />}
      </>
    );
  return (
    <>
      {paso(fotos.base, z + 1)}
      {fotos.persona && <CapaPersona capas={capas} tanda={tanda} z={z + 2} conFondo={primera} />}
      {conEfecto && <FlashPersona capas={capas} tanda={tanda} z={fotos.persona ? z + 2 : z} />}
      {paso(fotos.delante, z + 3)}
    </>
  );
}

/**
 * Tiempo y botones de reproducción. Es lo único del visor que necesita el reloj en cada fotograma:
 * antes el visor entero (con todas las capas de texto, persona y negativo) se repintaba 60 veces
 * por segundo al reproducir, y eso daba tirones en Macs normales.
 */
function Transporte({ total, fps }: { total: number; fps: number }) {
  const { t, reproduciendo } = useReloj();
  return (
    <>
      <span className="tc">{timecode(t, fps)}</span>
      <div className="transporte">
        <button title="Punto de edición anterior (↑)" onClick={() => saltarEdicion(-1)}>
          <Icono n="anterior" />
        </button>
        <button
          className="play"
          title="Reproducir / pausa (espacio)"
          onClick={() => {
            if (!reproduciendo && t >= total - 0.01) reloj.set({ t: 0, reproduciendo: true });
            else reproducir();
          }}
        >
          <Icono n={reproduciendo ? 'pausa' : 'play'} />
        </button>
        <button title="Punto de edición siguiente (↓)" onClick={() => saltarEdicion(1)}>
          <Icono n="siguiente" />
        </button>
        <MarchaVisor />
      </div>
    </>
  );
}

/** Línea vertical u horizontal del centro, mientras lo que arrastras está centrado. */
function GuiasCentro() {
  const g = useSyncExternalStore(guias.suscribir, guias.get);
  return (
    <>
      {g.x && <div className="guia-centro" style={{ left: '50%', top: 0, bottom: 0, width: 1 }} />}
      {g.y && <div className="guia-centro" style={{ top: '50%', left: 0, right: 0, height: 1 }} />}
    </>
  );
}
