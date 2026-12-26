// Campo de número del editor de diseño: se arrastra por su etiqueta (⇧ de diez en diez, ⌥ fino), se escribe un
// número o una cuenta («100/2», «+10»), y con varias cosas elegidas la cuenta se hace con el número de cada una.
import { useEffect, useRef, useState } from 'react';
import { cuenta, red } from '../../../shared/lamina.mjs';
import type { PropNodo } from '../../tipos';
import { RomboCampo } from './RomboCampo';

export interface PropsNum {
  etq: React.ReactNode;
  titulo: string;
  /** Lo que hay (undefined = distinto en cada uno). */
  valor: number | undefined;
  /** Recibe cómo cambia el número: se aplica a cada nodo. */
  poner: (fn: (v: number) => number) => void;
  paso?: number;
  min?: number;
  max?: number;
  decimales?: number;
  sufijo?: string;
  /** Texto cuando no hay número (p. ej. «Auto»), y el valor desde el que se parte al arrastrar. */
  vacio?: string;
  desde?: number;
  /** Con el campo vacío: se quita el valor. */
  quitar?: () => void;
  apagado?: boolean;
  /** Se puede animar: lleva su rombo. */
  clave?: PropNodo[];
}
export function CampoNum({ etq, titulo, valor, poner, paso = 1, min = -1e5, max = 1e5, decimales = 2, sufijo = '', vacio, desde, quitar, apagado, clave }: PropsNum) {
  const [texto, setTexto] = useState<string | null>(null);
  const ref = useRef<HTMLInputElement>(null);
  const dejado = useRef(false); // Esc: se sale sin aplicar lo escrito
  const lim = (v: number) => Math.min(max, Math.max(min, v));
  const escrito = valor === undefined ? '' : `${String(red(valor, decimales)).replace('.', ',')}${sufijo}`;
  // Al cambiar por fuera (deshacer, un arrastre), el campo lo sigue aunque tenga el cursor.
  useEffect(() => setTexto(null), [valor]);
  const aplicar = (t: string) => {
    if (!t.trim() && quitar) quitar();
    else if (cuenta(t, 1) !== null && t !== escrito) poner((v) => lim(red(cuenta(t, v) ?? v, 4)));
    setTexto(null);
  };
  const arrastrar = (ev: React.PointerEvent) => {
    if (ev.button !== 0 || apagado) return;
    ev.preventDefault();
    let x = ev.clientX;
    let suma = 0;
    let dado = 0;
    const mm = (m: PointerEvent) => {
      suma += (m.clientX - x) * (m.shiftKey ? 10 : m.altKey ? 0.1 : 1) * paso;
      x = m.clientX;
      const q = red(Math.round(suma / (m.altKey ? paso / 10 : paso)) * (m.altKey ? paso / 10 : paso), 4);
      const d = q - dado;
      if (!d) return;
      dado = q;
      poner((v) => lim(red((Number.isFinite(v) ? v : desde ?? 0) + d, 4)));
    };
    const fin = () => {
      window.removeEventListener('pointermove', mm);
      window.removeEventListener('pointerup', fin);
      document.body.classList.remove('lm-arrastra-num');
    };
    document.body.classList.add('lm-arrastra-num');
    window.addEventListener('pointermove', mm);
    window.addEventListener('pointerup', fin);
  };
  return (
    <label className={`lm-num${apagado ? ' apagado' : ''}`} title={titulo} onClick={(ev) => ev.target !== ref.current && ev.preventDefault()}>
      <span onPointerDown={arrastrar}>
        {etq}
      </span>
      <input
        ref={ref}
        aria-label={titulo}
        disabled={apagado}
        value={texto ?? escrito}
        placeholder={valor === undefined ? vacio ?? 'Varios' : undefined}
        spellCheck={false}
        onFocus={(ev) => ev.target.select()}
        onChange={(ev) => setTexto(ev.target.value)}
        onBlur={() => {
          if (texto !== null && !dejado.current) aplicar(texto);
          dejado.current = false;
        }}
        onKeyDown={(ev) => {
          if (ev.key === 'Enter') {
            if (texto !== null) aplicar(texto);
            requestAnimationFrame(() => ref.current?.select());
          } else if (ev.key === 'Escape') {
            dejado.current = true;
            setTexto(null);
            ref.current?.blur();
          } else if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') {
            ev.preventDefault();
            const d = (ev.key === 'ArrowUp' ? 1 : -1) * paso * (ev.shiftKey ? 10 : ev.altKey ? 0.1 : 1);
            setTexto(null);
            poner((v) => lim(red((Number.isFinite(v) ? v : desde ?? 0) + d, 4)));
          }
        }}
      />
      {clave && <RomboCampo props={clave} />}
    </label>
  );
}
