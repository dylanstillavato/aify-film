// Selector de color con el espectro: cuadro de saturación × brillo, barra de tono, campo hex,
// cuentagotas (coge un color de cualquier sitio de la pantalla, también del visor) y los últimos
// colores usados. Sustituye al <input type="color"> del sistema. Cambia en vivo mientras arrastras.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

type HSV = { h: number; s: number; v: number };

const limpiar = (x: number) => Math.max(0, Math.min(1, x));
export function hexAHsv(hex: string): HSV {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  let r = 1, g = 1, b = 1;
  if (m) {
    const t = m[1].length === 3 ? m[1].split('').map((c) => c + c).join('') : m[1];
    r = parseInt(t.slice(0, 2), 16) / 255;
    g = parseInt(t.slice(2, 4), 16) / 255;
    b = parseInt(t.slice(4, 6), 16) / 255;
  }
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0;
  if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: ((h * 60) + 360) % 360, s: mx ? d / mx : 0, v: mx };
}
export function hsvAHex({ h, s, v }: HSV): string {
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
  };
  return '#' + [f(5), f(3), f(1)].map((x) => Math.round(x * 255).toString(16).padStart(2, '0')).join('').toUpperCase();
}

const CLAVE_RECIENTES = 'film:colores-recientes';
const recientes = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(CLAVE_RECIENTES) || '[]');
  } catch {
    return [];
  }
};
const guardarReciente = (c: string) => {
  const l = [c.toUpperCase(), ...recientes().filter((x) => x.toUpperCase() !== c.toUpperCase())].slice(0, 12);
  localStorage.setItem(CLAVE_RECIENTES, JSON.stringify(l));
};

/** Botón con la muestra del color; al pulsarlo abre el selector con el espectro. */
export function SelectorColor({ value, onChange, title }: { value: string; onChange: (hex: string) => void; title?: string }) {
  const [abierto, setAbierto] = useState(false);
  const boton = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button ref={boton} type="button" className="muestra-color" title={title || 'Otro color'} style={{ background: value }} onClick={() => setAbierto((x) => !x)} />
      {abierto && boton.current && <Panel ancla={boton.current} valor={value} onChange={onChange} cerrar={() => setAbierto(false)} />}
    </>
  );
}

function Panel({ ancla, valor, onChange, cerrar }: { ancla: HTMLElement; valor: string; onChange: (hex: string) => void; cerrar: () => void }) {
  const [hsv, setHsv] = useState<HSV>(() => hexAHsv(valor));
  const [texto, setTexto] = useState(valor.toUpperCase());
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const raiz = useRef<HTMLDivElement>(null);
  const ultimo = useRef(valor.toUpperCase());

  // Si el color cambia desde fuera (deshacer, otro clip), el panel lo sigue.
  useEffect(() => {
    if (valor.toUpperCase() !== ultimo.current) {
      ultimo.current = valor.toUpperCase();
      setHsv(hexAHsv(valor));
      setTexto(valor.toUpperCase());
    }
  }, [valor]);

  useLayoutEffect(() => {
    const r = ancla.getBoundingClientRect();
    const w = 236, h = 330;
    let x = r.left, y = r.bottom + 6;
    if (x + w > window.innerWidth - 8) x = window.innerWidth - w - 8;
    if (y + h > window.innerHeight - 8) y = Math.max(8, r.top - h - 6);
    setPos({ x, y });
  }, [ancla]);

  useEffect(() => {
    const fuera = (e: PointerEvent) => {
      if (raiz.current?.contains(e.target as Node) || ancla.contains(e.target as Node)) return;
      fin();
    };
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && (e.stopPropagation(), fin());
    window.addEventListener('pointerdown', fuera, true);
    window.addEventListener('keydown', tecla, true);
    return () => {
      window.removeEventListener('pointerdown', fuera, true);
      window.removeEventListener('keydown', tecla, true);
    };
  });

  const fin = () => {
    guardarReciente(ultimo.current);
    cerrar();
  };
  const poner = (n: HSV) => {
    setHsv(n);
    const hex = hsvAHex(n);
    setTexto(hex);
    ultimo.current = hex;
    onChange(hex);
  };
  const ponerHex = (hex: string) => {
    const h = hex.startsWith('#') ? hex : '#' + hex;
    if (!/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(h)) return;
    const n = hexAHsv(h);
    setHsv(n);
    const full = hsvAHex(n);
    ultimo.current = full;
    onChange(full);
  };

  const arrastrar = (e: React.PointerEvent<HTMLDivElement>, fn: (fx: number, fy: number) => void) => {
    const el = e.currentTarget;
    const r = el.getBoundingClientRect();
    const mover = (ev: PointerEvent | React.PointerEvent) => fn(limpiar((ev.clientX - r.left) / r.width), limpiar((ev.clientY - r.top) / r.height));
    el.setPointerCapture(e.pointerId);
    mover(e);
    const m = (ev: PointerEvent) => mover(ev);
    const s = () => {
      el.removeEventListener('pointermove', m);
      el.removeEventListener('pointerup', s);
    };
    el.addEventListener('pointermove', m);
    el.addEventListener('pointerup', s);
  };

  const cuentagotas = async () => {
    const ED = (window as any).EyeDropper;
    if (!ED) return;
    try {
      const r = await new ED().open();
      if (r?.sRGBHex) {
        setTexto(r.sRGBHex.toUpperCase());
        ponerHex(r.sRGBHex);
      }
    } catch {}
  };

  const puro = hsvAHex({ h: hsv.h, s: 1, v: 1 });
  return createPortal(
    <div ref={raiz} className="selector-color" style={{ left: pos.x, top: pos.y }} onPointerDown={(e) => e.stopPropagation()}>
      <div className="sc-espectro" style={{ background: puro }} onPointerDown={(e) => arrastrar(e, (fx, fy) => poner({ h: hsv.h, s: fx, v: 1 - fy }))}>
        <div className="sc-blanco" />
        <div className="sc-negro" />
        <div className="sc-punto" style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%`, background: hsvAHex(hsv) }} />
      </div>
      <div className="sc-tono" onPointerDown={(e) => arrastrar(e, (fx) => poner({ ...hsv, h: Math.min(359.9, fx * 360) }))}>
        <div className="sc-tirador" style={{ left: `${(hsv.h / 360) * 100}%`, background: puro }} />
      </div>
      <div className="sc-fila">
        <div className="sc-muestra" style={{ background: hsvAHex(hsv) }} />
        <input
          className="sc-hex"
          value={texto}
          spellCheck={false}
          onChange={(e) => {
            setTexto(e.target.value.toUpperCase());
            ponerHex(e.target.value.trim());
          }}
          onKeyDown={(e) => e.key === 'Enter' && fin()}
        />
        {'EyeDropper' in window && (
          <button type="button" className="sc-gotero" title="Cuentagotas: coge un color de la pantalla (también del vídeo)" onClick={cuentagotas}>
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="m2 22 1-1h3l9-9" />
              <path d="M3 21v-3l9-9" />
              <path d="m15 6 3.4-3.4a2.1 2.1 0 1 1 3 3L18 9l.4.4a2.1 2.1 0 1 1-3 3l-3.8-3.8a2.1 2.1 0 1 1 3-3l.4.4Z" />
            </svg>
          </button>
        )}
      </div>
      {recientes().length > 0 && (
        <div className="sc-recientes">
          {recientes().map((c) => (
            <button key={c} type="button" title={c} style={{ background: c }} onClick={() => (setTexto(c), ponerHex(c))} />
          ))}
        </div>
      )}
    </div>,
    document.body,
  );
}
