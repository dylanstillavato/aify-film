import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  borrarSeleccion,
  copiarAjustes,
  copiarClips,
  cortarClips,
  pegarClips,
  hayClipsCopiados,
  cortarEnCabezal,
  congelarAqui,
  duracionCongelado,
  puedeCongelar,
  desenlazar,
  hayAjustesCopiados,
  pegarAjustes,
  restablecerEncuadre,
  rotarSeleccion,
  seleccionarMismoBruto,
  seleccionarTodo,
  deseleccionar,
  pegarIzquierda,
  silenciarSeleccion,
  voltearSeleccion,
  editarSeleccion,
  moverCapa,
  unirSubtitulos,
  unirClipsSeleccion,
  separarSeleccion,
  insertarJunto,
  detrasSeleccion,
  ponerDetrasSeleccion,
} from '../acciones';
import { almacen } from '../estado';
import { abrirReemplazar } from '../reemplazo';
import { abrirDentro, anidarSeleccion, pidiendo } from '../secuencias';
import { ponerFondo, verEntero } from '../incluidos';
import { conEfectos, copiarPila, fueraEfectos, hayEfectosCopiados, pegarPila } from '../pila';

type Item = { t: string; atajo?: string; fn: () => void; off?: boolean } | '-';

/** Menú del clic derecho (o control + clic) sobre los clips de la línea de tiempo. */
export function MenuClip({ x, y, pista, cerrar }: { x: number; y: number; pista: string; cerrar: () => void }) {
  const caja = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x, y });
  const e = almacen.get();
  const p = e.proyecto;
  const sel = p.clips.filter((c) => e.seleccion.includes(c.id));
  const hayVideo = sel.some((c) => p.pistas.find((t) => t.id === c.pista)?.tipo === 'video');
  const hayAudio = sel.some((c) => p.pistas.find((t) => t.id === c.pista)?.tipo === 'audio');
  const n = sel.length;
  const nTexto = sel.filter((c) => p.pistas.find((t) => t.id === c.pista)?.tipo === 'texto').length;
  const nMedia = sel.filter((c) => p.pistas.find((t) => t.id === c.pista)?.tipo !== 'texto' && p.medios[c.medio]).length;
  const suya = sel.find((c) => p.medios[c.medio]?.secuencia);
  const hayUnido = sel.some((c) => p.medios[c.medio]?.compuesto);
  // El sonido enlazado va con su vídeo: se cuentan los vídeos (o, si no hay, los audios).
  const nVideo = sel.filter((c) => p.pistas.find((t) => t.id === c.pista)?.tipo === 'video').length;
  const nReemplazar = nVideo || nMedia;
  const deVideo = sel.find((c) => p.pistas.find((t) => t.id === c.pista)?.tipo === 'video' && !p.medios[c.medio]?.incluido);

  useLayoutEffect(() => {
    const r = caja.current!.getBoundingClientRect();
    setPos({ x: Math.min(x, window.innerWidth - r.width - 8), y: Math.max(8, Math.min(y, window.innerHeight - r.height - 8)) });
  }, [x, y]);
  useEffect(() => {
    const fuera = (ev: Event) => !caja.current?.contains(ev.target as Node) && cerrar();
    const tecla = (ev: KeyboardEvent) => ev.key === 'Escape' && cerrar();
    window.addEventListener('pointerdown', fuera, true);
    window.addEventListener('keydown', tecla);
    window.addEventListener('blur', cerrar);
    return () => {
      window.removeEventListener('pointerdown', fuera, true);
      window.removeEventListener('keydown', tecla);
      window.removeEventListener('blur', cerrar);
    };
  }, [cerrar]);

  const items: Item[] = [
    ...(hayVideo
      ? ([
          { t: 'Rotar a la izquierda', atajo: '⌥⌘←', fn: () => rotarSeleccion(-90) },
          { t: 'Rotar a la derecha', atajo: '⌥⌘→', fn: () => rotarSeleccion(90) },
          { t: 'Voltear en horizontal', fn: () => voltearSeleccion('H') },
          { t: 'Voltear en vertical', fn: () => voltearSeleccion('V') },
          { t: 'Llenar el lienzo (zoom 100 %)', fn: () => editarSeleccion({ escala: 1, x: 0, y: 0 }) },
          ...(deVideo ? [{ t: 'Ver entero (sin llenar el lienzo)', fn: () => verEntero(deVideo) }, deVideo.fondo ? { t: 'Quitar el fondo del clip', fn: () => ponerFondo(deVideo, null) } : { t: 'Rellenar el fondo con el clip desenfocado', fn: () => ponerFondo(deVideo, { tipo: 'desenfoque' }) }] : []),
          { t: 'Restablecer encuadre y giro', fn: restablecerEncuadre },
          '-',
        ] as Item[])
      : []),
    ...(nVideo || nTexto
      ? ([
          { t: 'Traer adelante (capa de arriba)', fn: () => moverCapa(-1) },
          { t: 'Enviar atrás (capa de abajo)', fn: () => moverCapa(1) },
          '-',
        ] as Item[])
      : []),
    ...(nTexto < 2 && nMedia >= 2 ? ([{ t: `Unir ${nMedia} clips`, atajo: '⌘J', fn: unirClipsSeleccion }, '-'] as Item[]) : []),
    ...(suya ? ([{ t: `Abrir «${p.medios[suya.medio].nombre}»`, atajo: 'doble clic', fn: () => abrirDentro(suya.id) }] as Item[]) : []),
    ...(n ? ([{ t: 'Meter en una secuencia', fn: anidarSeleccion }, { t: 'Secuencia nueva con la selección…', fn: () => pidiendo.set({ origen: 'seleccion' }) }] as Item[]) : []),
    ...(p.rango ? ([{ t: 'Secuencia nueva con el tramo marcado…', atajo: 'I y O', fn: () => pidiendo.set({ origen: 'tramo' }) }] as Item[]) : []),
    '-',
    ...(hayUnido ? ([{ t: 'Separar el clip unido', fn: separarSeleccion }, '-'] as Item[]) : []),
    ...(nTexto >= 2 ? ([{ t: `Unir ${nTexto} subtítulos en uno`, atajo: '⌘J', fn: unirSubtitulos }, '-'] as Item[]) : []),
    ...(nTexto === 1 && n === 1
      ? ([
          { t: 'Añadir subtítulo antes', fn: () => insertarJunto(sel[0].id, -1) },
          { t: 'Añadir subtítulo después', fn: () => insertarJunto(sel[0].id, 1) },
          '-',
        ] as Item[])
      : []),
    ...(nMedia >= 1 ? ([{ t: nReemplazar > 1 ? `Reemplazar ${nReemplazar} clips…` : 'Reemplazar…', atajo: '⌥ + soltar', fn: () => abrirReemplazar() }, '-'] as Item[]) : []),
    ...(nTexto > 0 ? ([{ t: detrasSeleccion() ? 'Delante de la persona' : 'Detrás de la persona', atajo: '⇧⌘D', fn: () => ponerDetrasSeleccion() }, '-'] as Item[]) : []),
    { t: 'Copiar', atajo: '⌘C', fn: () => void copiarClips(), off: n === 0 },
    { t: 'Cortar', atajo: '⌘X', fn: cortarClips, off: n === 0 },
    { t: 'Pegar en el cabezal', atajo: '⌘V', fn: pegarClips, off: !hayClipsCopiados() },
    '-',
    ...(conEfectos(p).length
      ? ([
          { t: 'Copiar efectos', fn: () => copiarPila(conEfectos(p).find((c) => c.pila?.length)!), off: !conEfectos(p).some((c) => c.pila?.length) },
          { t: conEfectos(p).length > 1 ? `Pegar efectos en ${conEfectos(p).length} clips` : 'Pegar efectos', fn: () => void pegarPila(), off: !hayEfectosCopiados() },
          { t: 'Quitar los efectos', fn: fueraEfectos, off: !conEfectos(p).some((c) => c.pila?.length) },
          '-',
        ] as Item[])
      : []),
    { t: 'Copiar ajustes', atajo: '⌥⌘C', fn: copiarAjustes, off: n !== 1 },
    { t: n > 1 ? `Pegar ajustes en ${n} clips` : 'Pegar ajustes', atajo: '⌥⌘V', fn: pegarAjustes, off: !hayAjustesCopiados() },
    '-',
    ...(hayAudio ? ([{ t: 'Silenciar / devolver el sonido', fn: silenciarSeleccion }] as Item[]) : []),
    { t: 'Desenlazar vídeo y audio', fn: desenlazar, off: !sel.some((c) => c.enlace) },
    { t: 'Cortar en el cabezal', atajo: '⌘B', fn: cortarEnCabezal },
    ...(nMedia >= 1 ? ([{ t: `Congelar aquí (${String(duracionCongelado()).replace('.', ',')} s)`, atajo: '⇧F', fn: () => void congelarAqui(), off: !puedeCongelar() }] as Item[]) : []),
    '-',
    { t: 'Seleccionar todo lo de esta pista', fn: () => seleccionarTodo(pista) },
    { t: 'Seleccionar los clips del mismo bruto', fn: seleccionarMismoBruto },
    { t: 'Seleccionar todo', atajo: '⌘A', fn: () => seleccionarTodo() },
    { t: 'Deseleccionar', atajo: 'Esc', fn: deseleccionar, off: n === 0 },
    '-',
    { t: n > 1 ? `Borrar ${n} clips` : 'Borrar', atajo: '⌫', fn: () => borrarSeleccion(false) },
    { t: 'Pegar a la izquierda (cerrar el hueco)', atajo: 'G', fn: () => void pegarIzquierda() },
    { t: 'Borrar y cerrar el hueco', atajo: '⇧⌫', fn: () => borrarSeleccion(true) },
  ];

  return (
    <div className="menu-clip" ref={caja} style={{ left: pos.x, top: pos.y }} role="menu" onContextMenu={(ev) => ev.preventDefault()}>
      {n > 1 && <div className="menu-cabecera">{n} clips seleccionados</div>}
      {items.map((it, i) =>
        it === '-' ? (
          <div key={i} className="menu-sep" />
        ) : (
          <button
            key={i}
            role="menuitem"
            disabled={it.off}
            onClick={() => {
              it.fn();
              cerrar();
            }}
          >
            <span>{it.t}</span>
            {it.atajo && <span className="tenue">{it.atajo}</span>}
          </button>
        ),
      )}
    </div>
  );
}
