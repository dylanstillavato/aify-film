// Las capas del diseño en árbol, lo de arriba primero: elegir, renombrar con doble clic, esconder, bloquear y
// arrastrar para cambiar de sitio o meter dentro de un marco o un grupo.
import { memo, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import * as L from '../../../shared/lamina.mjs';
import { cambiarDoc, ed, elegir, encajar, encima } from '../../lamina';
import type { Lamina, Nodo } from '../../tipos';
import { Ic, ICONO_NODO } from './IconosLamina';

interface Fila {
  n: Nodo;
  hondo: number;
  padre: string | null;
  /** Escondida o bloqueada por uno de fuera. */
  oculta: boolean;
  bloqueada: boolean;
}
const plegados = new Set<string>();
function filas(l: Lamina): Fila[] {
  const out: Fila[] = [];
  const andar = (nodos: Nodo[], hondo: number, padre: string | null, oculta: boolean, bloqueada: boolean) => {
    for (let i = nodos.length - 1; i >= 0; i--) {
      const n = nodos[i];
      out.push({ n, hondo, padre, oculta: oculta || !!n.oculto, bloqueada: bloqueada || !!n.bloqueado });
      if (n.hijos && !plegados.has(n.id)) andar(n.hijos, hondo + 1, n.id, oculta || !!n.oculto, bloqueada || !!n.bloqueado);
    }
  };
  andar(l.nodos, 0, null, false, false);
  return out;
}

type Destino = { fila: number; donde: 'antes' | 'dentro' | 'despues' };
export function CapasLamina() {
  const l = useSyncExternalStore(ed.suscribir, () => ed.get().l);
  const sel = useSyncExternalStore(ed.suscribir, () => ed.get().sel);
  const [pliegues, setPliegues] = useState(0);
  const [renombra, setRenombra] = useState<string | null>(null);
  const [destino, setDestino] = useState<Destino | null>(null);
  const lista = useRef<HTMLDivElement>(null);
  const fs = useMemo(() => filas(l), [l, pliegues]); // eslint-disable-line react-hooks/exhaustive-deps
  const elegidas = useMemo(() => new Set(sel), [sel]);
  const ref = useRef({ fs, sel });
  ref.current = { fs, sel };

  // Lo que se elige en el lienzo se ve aquí: se abren sus padres y se lleva a la vista.
  useEffect(() => {
    if (!sel.length) return;
    const x = L.indice(ed.get().l).get(sel[0]);
    const cerrados = x?.ruta.slice(0, -1).filter((id: string) => plegados.has(id)) ?? [];
    if (cerrados.length) {
      cerrados.forEach((id: string) => plegados.delete(id));
      setPliegues((k) => k + 1);
    }
    requestAnimationFrame(() => lista.current?.querySelector(`[data-capa="${CSS.escape(sel[0])}"]`)?.scrollIntoView({ block: 'nearest' }));
  }, [sel]);

  const plegar = (id: string) => {
    if (plegados.has(id)) plegados.delete(id);
    else plegados.add(id);
    setPliegues((k) => k + 1);
  };
  const pulsar = (ev: React.PointerEvent, i: number) => {
    if (ev.button !== 0 || (ev.target as HTMLElement).closest('button, input')) return;
    const { fs: F, sel: s } = ref.current;
    const id = F[i].n.id;
    if (ev.shiftKey && s.length) {
      // De la primera elegida hasta aquí.
      const a = F.findIndex((f) => f.n.id === s[0]);
      if (a >= 0) return elegir([s[0], ...F.slice(Math.min(a, i), Math.max(a, i) + 1).map((f) => f.n.id).filter((x) => x !== s[0])]);
    }
    if (ev.metaKey) return elegir(s.includes(id) ? s.filter((x) => x !== id) : [...s, id]);
    const estaba = s.includes(id);
    if (!estaba) elegir([id]);
    const y0 = ev.clientY;
    let movido = false;
    let d: Destino | null = null;
    const mover = (m: PointerEvent) => {
      if (!movido && Math.abs(m.clientY - y0) < 4) return;
      movido = true;
      const caja = lista.current!;
      const b = caja.getBoundingClientRect();
      if (m.clientY < b.top + 24) caja.scrollTop -= 8;
      if (m.clientY > b.bottom - 24) caja.scrollTop += 8;
      const y = m.clientY - b.top + caja.scrollTop;
      const FF = ref.current.fs;
      const k = Math.max(0, Math.min(FF.length - 1, Math.floor(y / ALTO)));
      const parte = y / ALTO - k;
      const f = FF[k];
      const suyos = ed.get().sel;
      const ruta = L.indice(ed.get().l).get(f.n.id)!.ruta as string[];
      const cabe = f.n.hijos && !ruta.some((x) => suyos.includes(x));
      d = { fila: k, donde: cabe && parte > 0.25 && (parte < 0.75 || (!plegados.has(f.n.id) && f.n.hijos!.length > 0)) ? 'dentro' : parte < 0.5 ? 'antes' : 'despues' };
      if (d.donde !== 'dentro' && ruta.slice(0, -1).some((x) => suyos.includes(x))) d = null;
      setDestino(d);
    };
    const fin = () => {
      window.removeEventListener('pointermove', mover);
      window.removeEventListener('pointerup', fin);
      setDestino(null);
      if (!movido) {
        if (estaba && s.length > 1) elegir([id]);
        return;
      }
      if (!d) return;
      const f = ref.current.fs[d.fila];
      const suyos = ed.get().sel;
      // (en la lista, lo de arriba es lo último del array: «antes» = encima)
      if (d.donde === 'dentro') cambiarDoc((q) => L.llevar(q, suyos, f.n.id) as Lamina);
      else {
        const hs = (L.hermanos(ed.get().l, f.padre) as Nodo[]).filter((h) => !suyos.includes(h.id));
        const j = hs.findIndex((h) => h.id === f.n.id);
        if (j < 0) return;
        const donde = d.donde;
        cambiarDoc((q) => L.llevar(q, suyos, f.padre, donde === 'antes' ? j + 1 : j) as Lamina);
      }
    };
    window.addEventListener('pointermove', mover);
    window.addEventListener('pointerup', fin);
  };

  if (!l.nodos.length) return <p className="lm-vacio">Dibuja con las herramientas de abajo, o empieza por una plantilla en «Elementos».</p>;
  return (
    <div className="lm-capas" ref={lista} onPointerLeave={() => encima.set(null)}>
      {fs.map((f, i) => (
        <FilaCapa
          key={f.n.id}
          f={f}
          i={i}
          elegida={elegidas.has(f.n.id)}
          plegada={plegados.has(f.n.id)}
          renombra={renombra === f.n.id}
          marca={destino?.fila === i ? destino.donde : ''}
          pulsar={pulsar}
          plegar={plegar}
          renombrar={setRenombra}
        />
      ))}
    </div>
  );
}
const ALTO = 28;

const FilaCapa = memo(function FilaCapa({ f, i, elegida, plegada, renombra, marca, pulsar, plegar, renombrar }: { f: Fila; i: number; elegida: boolean; plegada: boolean; renombra: boolean; marca: string; pulsar: (ev: React.PointerEvent, i: number) => void; plegar: (id: string) => void; renombrar: (id: string | null) => void }) {
  const { n } = f;
  const poner = (cambios: Partial<Nodo>) => cambiarDoc((l) => L.cambiarProps(l, [n.id], cambios) as Lamina);
  return (
    <div
      data-capa={n.id}
      className={`lm-capa${elegida ? ' elegida' : ''}${f.oculta ? ' oculta' : ''}${marca ? ` m-${marca}` : ''}`}
      style={{ height: ALTO, paddingLeft: 6 + f.hondo * 14 }}
      onPointerDown={(ev) => pulsar(ev, i)}
      onPointerEnter={() => encima.set(n.id)}
    >
      {n.hijos ? (
        <button className="lm-plegar" title={plegada ? 'Abrir' : 'Plegar'} onClick={() => plegar(n.id)}>
          <Ic n={plegada ? 'derecha' : 'abajo'} t={12} />
        </button>
      ) : (
        <span className="lm-plegar" />
      )}
      <span className="lm-tipo" onDoubleClick={() => encajar('seleccion')}>
        <Ic n={n.auto ? 'auto' : n.tipo === 'linea' && n.puntaFin ? 'flecha' : ICONO_NODO[n.tipo]} t={14} />
      </span>
      {renombra ? (
        <input
          autoFocus
          defaultValue={L.nombreNodo(n)}
          onFocus={(ev) => ev.target.select()}
          onBlur={(ev) => {
            const x = ev.target.value.trim();
            if (x !== L.nombreNodo(n)) poner({ nombre: x.slice(0, 200) || undefined });
            renombrar(null);
          }}
          onKeyDown={(ev) => {
            if (ev.key === 'Enter') ev.currentTarget.blur();
            if (ev.key === 'Escape') {
              ev.currentTarget.value = L.nombreNodo(n);
              ev.currentTarget.blur();
            }
          }}
        />
      ) : (
        <span className="lm-nombre" onDoubleClick={() => renombrar(n.id)}>
          {L.nombreNodo(n)}
        </span>
      )}
      <button className={`lm-mini${n.bloqueado ? ' puesto' : ''}`} title={n.bloqueado ? 'Desbloquear' : 'Bloquear (⇧⌘L)'} onClick={() => poner({ bloqueado: n.bloqueado ? undefined : true })}>
        <Ic n={n.bloqueado ? 'candado' : 'abierto'} t={13} />
      </button>
      <button className={`lm-mini${n.oculto ? ' puesto' : ''}`} title={n.oculto ? 'Enseñar' : 'Esconder (⇧⌘H)'} onClick={() => poner({ oculto: n.oculto ? undefined : true })}>
        <Ic n={n.oculto ? 'ojoNo' : 'ojo'} t={13} />
      </button>
    </div>
  );
});
