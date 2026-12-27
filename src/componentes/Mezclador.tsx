// Mezclador de audio por pistas, a la derecha de la línea de tiempo (como en Premiere). Cerrado queda un
// vúmetro del máster: pulsarlo lo abre. Los vúmetros se pintan todos en un lienzo encima de las tiras
// (src/vumetros.ts), sin pasar por React.
import { memo, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { aDb, deDb, GANANCIA_MAX, gananciaFader, MARCAS_FADER, MARCAS_VU, panPista, pistasEnSolo, posicionFader, posicionVu, textoDb, volumenMaster, volumenPista, VU_AMBAR, VU_ROJO } from '../../shared/mezcla.mjs';
import { nombrePista } from '../../shared/pistas.mjs';
import { cambiar, useEstado } from '../estado';
import { abrirMezclador, anchoMezclador, arrastreMezcla, mezclador, ponerConTecla, ponerMezcla } from '../mezclador';
import { sonoridadMaster } from '../mezclaPrevia';
import type { Pista, Proyecto } from '../tipos';
import { apagarPiloto, MASTER, mirarVus, vuDe } from '../vumetros';
import './mezclador.css';

const ANCHO_TIRA = 70;
const ANCHO_MASTER = 116;
const COLORES = ['#3fae78', '#e0a83c', '#ff5a52'];

export function Mezclador() {
  const { abierto } = useSyncExternalStore(mezclador.suscribir, mezclador.get);
  return (
    <>
      {abierto && <Mesa />}
      <VuPequeno abierto={abierto} />
    </>
  );
}

/** Una barra de vúmetro (`alto` px desde `y`) con su marca de pico. */
function barra(g: CanvasRenderingContext2D, x: number, y: number, ancho: number, alto: number, v: { db: number; marca: number }) {
  g.fillStyle = '#0b0c0e';
  g.fillRect(x, y, ancho, alto);
  const h = (db: number) => posicionVu(db) * alto;
  const tope = h(v.db);
  for (const [i, desde, hasta] of [[0, 0, h(VU_AMBAR)], [1, h(VU_AMBAR), h(VU_ROJO)], [2, h(VU_ROJO), alto]] as const) {
    if (tope <= desde) break;
    const b = Math.min(tope, hasta);
    g.fillStyle = COLORES[i];
    g.fillRect(x, y + alto - b, ancho, b - desde);
  }
  if (v.marca > -60) {
    g.fillStyle = v.marca > VU_ROJO ? COLORES[2] : v.marca > VU_AMBAR ? COLORES[1] : '#a9d9c1';
    g.fillRect(x, Math.min(y + alto - 1.5, y + alto - h(v.marca)), ancho, 1.5);
  }
}
/** El lienzo, a la resolución de la pantalla. */
function preparar(cv: HTMLCanvasElement, w: number, h: number) {
  const k = window.devicePixelRatio || 1;
  if (cv.width !== Math.round(w * k) || cv.height !== Math.round(h * k)) {
    cv.width = Math.round(w * k);
    cv.height = Math.round(h * k);
  }
  const g = cv.getContext('2d')!;
  g.setTransform(k, 0, 0, k, 0, 0);
  g.clearRect(0, 0, w, h);
  return g;
}

function VuPequeno({ abierto }: { abierto: boolean }) {
  const cv = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = cv.current!;
    let [w, h] = [0, 0];
    const pintar = () => {
      if (!w || !h) return;
      const g = preparar(el, w, h);
      const [l, r] = vuDe(MASTER);
      const ancho = (w - 2) / 2;
      [l, r].forEach((v, i) => {
        const x = i * (ancho + 2);
        g.fillStyle = v.satura ? COLORES[2] : '#26282d';
        g.fillRect(x, 0, ancho, 4);
        barra(g, x, 6, ancho, h - 6, v);
      });
    };
    const ro = new ResizeObserver(() => {
      [w, h] = [el.clientWidth, el.clientHeight];
      pintar();
    });
    ro.observe(el);
    const quitar = mirarVus(pintar);
    return () => {
      ro.disconnect();
      quitar();
    };
  }, []);
  return (
    <button className={`vu-pequeno${abierto ? ' abierto' : ''}`} title={abierto ? 'Cerrar el mezclador' : 'Nivel del máster. Clic para abrir el mezclador'} aria-label={abierto ? 'Cerrar el mezclador' : 'Abrir el mezclador'} aria-expanded={abierto} onClick={() => abrirMezclador()}>
      <canvas ref={cv} />
    </button>
  );
}

function Mesa() {
  const proyecto = useEstado((e) => e.proyecto);
  const { ancho } = useSyncExternalStore(mezclador.suscribir, mezclador.get);
  const pistas = proyecto.pistas.filter((t) => t.tipo === 'audio');
  const solos = pistasEnSolo(proyecto).length;
  const cuerpo = useRef<HTMLDivElement>(null);
  const tiras = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const cifras = useRef<HTMLSpanElement[]>([]);
  // Dónde va cada vúmetro, medido cuando cambia algo y no en cada fotograma.
  const sitio = useRef<{ w: number; h: number; tope: number; lista: { id: string; x: number; y: number; w: number; h: number; fija: boolean }[]; medir: () => void }>({ w: 0, h: 0, tope: 0, lista: [], medir: () => {} });

  useEffect(() => {
    const el = cuerpo.current!;
    const S = sitio.current;
    const pintar = () => {
      if (!S.w) return;
      const g = preparar(cv.current!, S.w, S.h);
      const dx = tiras.current?.scrollLeft ?? 0;
      for (const m of S.lista) {
        const x0 = m.fija ? m.x : m.x - dx;
        if (!m.fija && (x0 + m.w < 0 || x0 > S.tope)) continue;
        g.save();
        if (!m.fija) {
          g.beginPath();
          g.rect(0, 0, S.tope, S.h);
          g.clip();
        }
        const [l, r] = vuDe(m.id);
        const b = (m.w - 2) / 2;
        [l, r].forEach((v, i) => {
          const x = x0 + i * (b + 2);
          g.fillStyle = v.satura ? COLORES[2] : '#26282d';
          g.fillRect(x, m.y - 7, b, 5);
          barra(g, x, m.y, b, m.h, v);
        });
        g.restore();
      }
    };
    S.medir = () => {
      const c = el.getBoundingClientRect();
      const t = tiras.current!;
      const rt = t.getBoundingClientRect();
      S.w = c.width;
      S.h = c.height;
      S.tope = rt.right - c.left;
      S.lista = [...el.querySelectorAll<HTMLElement>('[data-vu]')].map((v) => {
        const b = v.getBoundingClientRect();
        const fija = !t.contains(v);
        return { id: v.dataset.vu!, x: b.left - c.left + (fija ? 0 : t.scrollLeft), y: b.top - c.top, w: b.width, h: b.height, fija };
      });
      pintar();
    };
    const ro = new ResizeObserver(S.medir);
    ro.observe(el);
    const t = tiras.current!;
    t.addEventListener('scroll', pintar, { passive: true });
    // Con un ratón de rueda, las tiras se recorren de lado.
    const rueda = (e: WheelEvent) => {
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY) || t.scrollWidth <= t.clientWidth) return;
      e.preventDefault();
      t.scrollLeft += e.deltaY;
    };
    t.addEventListener('wheel', rueda, { passive: false });
    const quitar = mirarVus((lufs) => {
      pintar();
      const s = sonoridadMaster();
      if (lufs && s) [s.momentanea, s.corta3].forEach((v, i) => cifras.current[i] && (cifras.current[i].textContent = textoDb(v)));
    }, true);
    return () => {
      ro.disconnect();
      t.removeEventListener('scroll', pintar);
      t.removeEventListener('wheel', rueda);
      quitar();
    };
  }, []);
  // Al añadir, quitar o mover pistas, los vúmetros cambian de sitio.
  const orden = pistas.map((t) => t.id).join('|');
  useEffect(() => sitio.current.medir(), [orden, ancho]);

  const propio = pistas.length * ANCHO_TIRA + ANCHO_MASTER + 2;
  const w = Math.max(ANCHO_TIRA * 2 + ANCHO_MASTER, Math.min(ancho || propio, propio, window.innerWidth * (ancho ? 0.75 : 0.45)));
  const estirar = (e: React.PointerEvent) => {
    e.preventDefault();
    const x0 = e.clientX;
    const mover = (ev: PointerEvent) => anchoMezclador(Math.max(ANCHO_TIRA * 2 + ANCHO_MASTER, Math.min(propio, w - (ev.clientX - x0))));
    window.addEventListener('pointermove', mover);
    window.addEventListener('pointerup', () => window.removeEventListener('pointermove', mover), { once: true });
  };
  return (
    <section className="mezclador" style={{ width: w }} aria-label="Mezclador">
      <div className="mezclador-borde" onPointerDown={estirar} onDoubleClick={() => anchoMezclador(0)} title="Arrastra para hacerlo más ancho o más estrecho" />
      <div className="mezclador-titulo">
        <b>Mezclador</b>
        {solos > 0 && (
          <button className="mini solos" title="El solo también vale para el vídeo que exportes" onClick={() => cambiar((p) => ({ ...p, pistas: p.pistas.map(({ solo, ...t }) => t) }) as Proyecto)}>
            Quitar {solos === 1 ? 'el solo' : `los ${solos} solos`}
          </button>
        )}
        <button className="cerrar" title="Cerrar el mezclador" aria-label="Cerrar" onClick={() => abrirMezclador(false)}>
          ×
        </button>
      </div>
      <div className="mezclador-cuerpo" ref={cuerpo}>
        <div className="mezclador-tiras" ref={tiras}>
          {pistas.map((t) => (
            <Tira key={t.id} pista={t} nombre={nombrePista(proyecto, t)} callada={!!t.muda || (solos > 0 && !t.solo)} />
          ))}
        </div>
        <div className="mz-tira mz-tira-master">
          <div className="mz-tira-nombre">Máster</div>
          <div className="lufs" title="Sonoridad de la mezcla (ITU-R BS.1770): momentánea, los últimos 0,4 s, y corta, los últimos 3 s">
            <span>M</span>
            <span ref={(e) => void (e && (cifras.current[0] = e))}>−∞</span>
            <span>C</span>
            <span ref={(e) => void (e && (cifras.current[1] = e))}>−∞</span>
            <span className="tenue">LUFS</span>
          </div>
          <Fader id={null} valor={volumenMaster(proyecto)} nombre="Máster" escala />
          {proyecto.sonoridad !== false && (
            <div className="mz-tira-nota" title="Al exportar, la mezcla entera se lleva a −14 LUFS (Instagram, TikTok y YouTube): el máster cambia lo que oyes aquí, no lo fuerte que sale el vídeo">
              Sale a −14 LUFS
            </div>
          )}
        </div>
        <canvas ref={cv} />
      </div>
    </section>
  );
}

const Tira = memo(function Tira({ pista, nombre, callada }: { pista: Pista; nombre: string; callada: boolean }) {
  return (
    <div className={`mz-tira${callada ? ' callada' : ''}`} data-tira={pista.id}>
      <div className="mz-tira-nombre" title={nombre}>
        {nombre}
      </div>
      <Panoramica pista={pista} nombre={nombre} />
      <div className="mz-tira-botones">
        <button className={pista.muda ? 'silencio' : ''} aria-pressed={!!pista.muda} title={pista.muda ? 'Activar sonido' : 'Silenciar pista'} onClick={() => ponerMezcla(pista.id, { muda: !pista.muda })}>
          M
        </button>
        <button className={pista.solo ? 'solo' : ''} aria-pressed={!!pista.solo} title="Solo: suenan nada más las pistas que lo tengan puesto (también en el vídeo que exportes)" onClick={() => ponerMezcla(pista.id, { solo: !pista.solo })}>
          S
        </button>
      </div>
      <Fader id={pista.id} valor={volumenPista(pista)} nombre={nombre} />
    </div>
  );
});

/** «C», «I 35», «D 20». */
const textoPan = (v: number) => (v === 0 ? 'C' : `${v < 0 ? 'I' : 'D'} ${Math.abs(v)}`);
function Panoramica({ pista, nombre }: { pista: Pista; nombre: string }) {
  const v = Math.round(panPista(pista));
  const limitar = (x: number) => {
    const r = Math.max(-100, Math.min(100, Math.round(x)));
    return Math.abs(r) < 4 ? 0 : r; // un poco de imán en el centro
  };
  return (
    <div
      className="pan"
      role="slider"
      tabIndex={0}
      aria-label={`Panorámica de ${nombre}`}
      aria-valuemin={-100}
      aria-valuemax={100}
      aria-valuenow={v}
      aria-valuetext={textoPan(v)}
      title="Panorámica: arrastra a un lado o al otro (⇧, más fino). Doble clic, al centro"
      onPointerDown={(e) => arrastreMezcla(pista.id, e, { pan: v }, (dx, _dy, ev) => ({ pan: limitar(v + dx * (ev.shiftKey ? 0.5 : 2)) }))}
      onDoubleClick={() => ponerMezcla(pista.id, { pan: 0 })}
      onKeyDown={(e) => {
        const d = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
        if (!d || e.metaKey) return;
        e.preventDefault();
        e.stopPropagation();
        ponerConTecla(pista.id, { pan: Math.max(-100, Math.min(100, v + d * (e.shiftKey ? 10 : 2))) });
      }}
    >
      <i style={{ left: `${50 + Math.min(0, v) / 2}%`, width: `${Math.abs(v) / 2}%` }} />
      {v !== 0 && <b style={{ left: `${50 + v / 2}%` }} />}
      <span style={{ textAlign: v ? (v < 0 ? 'right' : 'left') : 'center' }}>{textoPan(v)}</span>
    </div>
  );
}

function Fader({ id, valor, nombre, escala = false }: { id: string | null; valor: number; nombre: string; escala?: boolean }) {
  const carril = useRef<HTMLDivElement>(null);
  const db = aDb(valor);
  const pos = posicionFader(valor);
  return (
    <>
      <div className="fader">
        <div className="fader-marcas" aria-hidden>
          {MARCAS_FADER.map((m) => (
            <span key={m} className={m === 0 ? 'cero' : ''} style={{ bottom: `${posicionFader(deDb(m)) * 100}%` }}>
              {m > 0 ? `+${m}` : String(m).replace('-', '−')}
            </span>
          ))}
        </div>
        <div
          className="fader-carril"
          ref={carril}
          role="slider"
          tabIndex={0}
          aria-label={`Volumen de ${nombre}`}
          aria-orientation="vertical"
          aria-valuemin={-60}
          aria-valuemax={12}
          aria-valuenow={Math.max(-60, Math.round(db * 10) / 10)}
          aria-valuetext={`${textoDb(db)} dB`}
          title="Volumen: arrastra (⇧, más fino). Doble clic, 0 dB"
          onPointerDown={(e) => {
            const alto = carril.current!.clientHeight;
            arrastreMezcla(id, e, { volumen: valor }, (_dx, dy, ev) => ({ volumen: gananciaFader(pos - (dy / alto) * (ev.shiftKey ? 0.25 : 1), ev.shiftKey) }));
          }}
          onDoubleClick={() => ponerMezcla(id, { volumen: 1 })}
          onKeyDown={(e) => {
            const d = e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : 0;
            if (!d || e.metaKey) return;
            e.preventDefault();
            e.stopPropagation();
            const x = (db === -Infinity ? -60 : db) + d * (e.shiftKey ? 3 : 0.5);
            ponerConTecla(id, { volumen: x <= -60 ? 0 : Math.abs(x) < 0.01 ? 1 : Math.min(GANANCIA_MAX, deDb(x)) });
          }}
        >
          <i style={{ bottom: `${posicionFader(1) * 100}%` }} />
          <b style={{ bottom: `${pos * 100}%` }} />
        </div>
        <div className="fader-vu">
          <button className="piloto" title="Saturación: se enciende si el sonido pasa de 0 dBFS y se queda así. Clic para apagarlo" aria-label={`Apagar el piloto de saturación de ${nombre}`} onClick={() => apagarPiloto(id ?? MASTER)} />
          <div className="vu" data-vu={id ?? MASTER} />
        </div>
        {escala && (
          <div className="vu-marcas" aria-hidden>
            {MARCAS_VU.map((m) => (
              <span key={m} style={{ bottom: `${posicionVu(m) * 100}%` }}>
                {String(m).replace('-', '−')}
              </span>
            ))}
          </div>
        )}
      </div>
      <Cifra id={id} db={db} nombre={nombre} />
    </>
  );
}

/** El volumen en cifras: se pulsa y se escribe («-6», «+3,5», «-inf»). */
function Cifra({ id, db, nombre }: { id: string | null; db: number; nombre: string }) {
  const [editando, setEditando] = useState(false);
  const cancelado = useRef(false);
  if (!editando)
    return (
      <button className="mz-tira-cifra" title="Clic para escribir el volumen en dB" onClick={() => setEditando(true)}>
        {textoDb(db)}
      </button>
    );
  return (
    <input
      className="mz-tira-cifra"
      autoFocus
      aria-label={`Volumen de ${nombre} en dB`}
      defaultValue={textoDb(db)}
      onFocus={(e) => e.target.select()}
      onBlur={(e) => {
        const x = e.target.value.trim().replace('−', '-').replace(',', '.');
        const v = /^-?(∞|inf)/i.test(x) ? -Infinity : x === '' ? NaN : Number(x);
        if (!cancelado.current && !Number.isNaN(v) && textoDb(v) !== textoDb(db)) ponerMezcla(id, { volumen: v <= -60 ? 0 : Math.min(GANANCIA_MAX, deDb(v)) });
        setEditando(false);
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        cancelado.current = e.key === 'Escape';
        if (e.key === 'Enter' || e.key === 'Escape') (e.target as HTMLInputElement).blur();
      }}
    />
  );
}
