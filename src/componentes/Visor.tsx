import { useSyncExternalStore } from 'react';
import { guias } from '../guias';
import { detrasEfectivo, hayDetrasAMano } from '../../shared/detras.mjs';
import { useEffect, useRef, useState } from 'react';
import { efectoPersona } from './Efectos';
import { duracionProyecto, FORMATOS, pistasVideoAbajoArriba, timecode, ZONA_SEGURA_REEL } from '../../shared/modelo.mjs';
import { saltarEdicion } from '../acciones';
import { ajustar, almacen, medios, reloj, reproducir, useEstado, useReloj } from '../estado';
import { Motor } from '../motor';
import { marcha, pasoAtras } from '../marcha';
import { DosFotogramas, MarchaVisor } from './Montaje';
import { CapasNegativo, CapaTextos } from './CapaTextos';
import { CapaPersona, FlashPersona } from './CapaPersona';
import { MoverEnVisor } from './MoverEnVisor';
import { CajaTransformar } from './CajaTransformar';
import { VistaMedio } from './VistaMedio';
import { Icono } from './Iconos';
import { DefsColor } from './PanelColor';
import { CamaraVisor } from './Camara';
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

  const pistasV = pistasVideoAbajoArriba(proyecto);
  const z = ZONA_SEGURA_REEL;

  // Detrás de la persona / negativo: del proyecto o de la plantilla de algún tramo.
  const subDetras = !!proyecto.estilos.subtitulo.detras || proyecto.clips.some((c) => c.estilo?.detras || efectoPersona(c.grafico)) || hayDetrasAMano(proyecto);
  const subNegativo = !!proyecto.estilos.subtitulo.negativo || proyecto.clips.some((c) => c.estilo?.negativo || (c.grafico?.tipo === 'emoji' && c.grafico.datos.unicolor === 'neg'));
  // Algún texto marcado «delante de la persona»: se pinta en otra capa por encima de la silueta.
  // Con algo marcado «detrás» a mano, lo demás (subtítulos de estilo normal, títulos…) va delante.
  const hayDelante = subDetras && (proyecto.clips.some((c) => c.delante || c.detras === false || !!c.grafico || c.diseno?.lineas.some((l) => l.delante)) || (hayDetrasAMano(proyecto) && proyecto.clips.some((c) => !!c.texto && !detrasEfectivo(proyecto, c))));
  return (
    <div className="visor">
      <DefsColor />
      <div className="visor-caja" ref={caja}>
        <div className="lienzo" ref={lienzo}>
          {pistasV.map((p, i) => (
            <div
              key={p.id}
              className="capa"
              data-camara=""
              style={{ zIndex: i + 1 }}
              ref={(el) => {
                if (el) capas.current.set(p.id, el);
              }}
            />
          ))}
          {subDetras || subNegativo ? (
            <>
              <div style={{ position: 'absolute', inset: 0, zIndex: 40, pointerEvents: 'none' }}>
                <CapaTextos ancho={anchoLienzo} solo="subtitulos" parte={subNegativo ? 'normal' : undefined} capa={hayDelante ? 'detras' : undefined} />
              </div>
              {subNegativo && <CapasNegativo ancho={anchoLienzo} lado={hayDelante ? 'detras' : undefined} />}
              {subDetras && <CapaPersona capas={capas} />}
              {hayDelante && (
                <>
                  <div style={{ position: 'absolute', inset: 0, zIndex: 42, pointerEvents: 'none' }}>
                    <CapaTextos ancho={anchoLienzo} solo="subtitulos" parte={subNegativo ? 'normal' : undefined} capa="delante" />
                  </div>
                  {subNegativo && <CapasNegativo ancho={anchoLienzo} lado="delante" z={42} />}
                </>
              )}
              <div style={{ position: 'absolute', inset: 0, zIndex: 42, pointerEvents: 'none' }}>
                <CapaTextos ancho={anchoLienzo} solo="titulos" />
              </div>
            </>
          ) : (
            <div style={{ position: 'absolute', inset: 0, zIndex: 40, pointerEvents: 'none' }}>
              <CapaTextos ancho={anchoLienzo} />
            </div>
          )}
          {proyecto.clips.some((c) => c.grafico?.tipo === 'flashpersona' || c.grafico?.tipo === 'siluetanegro' || c.grafico?.tipo === 'siluetaparpadeo') && <FlashPersona capas={capas} z={subDetras ? 41 : 39} />}
          <CamaraVisor lienzo={lienzo} />
          <MoverEnVisor />
          <CajaTransformar />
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
