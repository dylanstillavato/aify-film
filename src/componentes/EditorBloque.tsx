import { useState, useSyncExternalStore } from 'react';
// Inspector de un subtítulo en bloque: por línea, tipo, color (negativo azul / naranja o el
// que quieras), fuente y mayúsculas; del bloque, altura y alineación. Con varios bloques
// seleccionados, el cambio se aplica a todos (a la línea del mismo tipo).
import { planAutomatico, tiemposDePalabras } from '../../shared/modelo.mjs';
import { borrarSubtitulos, editarLinea, unirCon } from '../acciones';
import { almacen, cambiar, moverPalabras } from '../estado';
import type { Clip, Diseno, LineaDiseno } from '../tipos';

const COLORES: { n: string; color: string; negativo: boolean; tono?: 'azul' | 'naranja' }[] = [
  { n: 'Negativo azul', color: '#1E78FF', negativo: true, tono: 'azul' },
  { n: 'Negativo naranja', color: '#FF6A00', negativo: true, tono: 'naranja' },
  { n: 'Naranja', color: '#FF7A1A', negativo: false },
  { n: 'Azul', color: '#2F5BE0', negativo: false },
  { n: 'Amarillo', color: '#FFE21A', negativo: false },
  { n: 'Blanco', color: '#FFFFFF', negativo: false },
];
const FUENTES = ['Helvetica Neue', 'Bodoni 72', 'Didot', 'Futura', 'Avenir Next', 'Gill Sans', 'Georgia', 'Times New Roman', 'Impact', 'American Typewriter'];

/** Texto de una línea: se edita en local (para poder escribir espacios) y se guarda al escribir. */
function TextoLinea({ id, i, texto, mayus }: { id: string; i: number; texto: string; mayus: boolean }) {
  const [local, setLocal] = useState<string | null>(null);
  return (
    <input
      className="texto-linea"
      value={local ?? texto}
      title="Texto de esta línea"
      onFocus={() => setLocal(texto)}
      onBlur={() => setLocal(null)}
      onChange={(e) => {
        setLocal(e.target.value);
        if (e.target.value.trim()) editarLinea(id, i, e.target.value);
      }}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      style={{ textTransform: mayus ? 'uppercase' : undefined }}
    />
  );
}

/** Cambia el diseño de este clip y, si hay más bloques seleccionados, el de esos también. */
function cambiarDisenos(id: string, fn: (d: Diseno, propio: boolean) => Diseno) {
  const sel = new Set(almacen.get().seleccion);
  cambiar((p) => ({
    ...p,
    clips: p.clips.map((c) => (c.diseno && (c.id === id || sel.has(c.id)) ? { ...c, diseno: fn(c.diseno, c.id === id) } : c)),
  }));
}

export function EditorBloque({ c }: { c: Clip }) {
  const modoPalabras = useSyncExternalStore(moverPalabras.suscribir, moverPalabras.get);
  const d = c.diseno;
  const palabras = (tiemposDePalabras(c) as { t: string }[]).map((x) => x.t);
  if (!d) {
    return (
      <button
        className="boton-sec"
        onClick={() => {
          const ws = palabras.map((t, i) => ({ t, s: (c.tiempos?.[i] ?? 0) + c.start, e: (c.tiempos?.[i] ?? 0) + c.start + 0.2 }));
          const plan = planAutomatico(ws, 0, { negativo: !!almacen.get().proyecto.estilos.subtitulo.negativo, variado: true }) as { tipo: string; diseno?: Diseno }[];
          const b = plan.find((x) => x.tipo === 'bloque');
          const lineas: LineaDiseno[] = b?.diseno && plan.length === 1 ? b.diseno.lineas : [{ n: palabras.length, tipo: 'clave', color: '#1E78FF', negativo: true, tono: 'azul' }];
          cambiar((p) => ({ ...p, clips: p.clips.map((x) => (x.id === c.id ? { ...x, diseno: { y: 0.14, alinear: 'centro', lineas } } : x)) }));
        }}
      >
        Convertir en bloque grande
      </button>
    );
  }
  let k = 0;
  const lineaDe = (i: number, cambios: Partial<LineaDiseno>) =>
    cambiarDisenos(c.id, (dd, propio) => ({
      ...dd,
      lineas: dd.lineas.map((l, j) => (propio ? j === i : l.tipo === d.lineas[i].tipo) ? { ...l, ...cambios } : l),
    }));
  return (
    <div className="editor-bloque">
      {d.lineas.map((l, i) => {
        const texto = palabras.slice(k, k + l.n).join(' ');
        k += l.n;
        return (
          <div key={i} className="linea-bloque">
            <div className="linea-bloque-cab">
              <TextoLinea id={c.id} i={i} texto={texto} mayus={!!l.mayus} />
              <button className="quitar-linea" title="Quitar esta parte del subtítulo" onClick={() => (d.lineas.length > 1 ? editarLinea(c.id, i, '') : borrarSubtitulos([c.id]))}>
                ×
              </button>
              <select value={l.tipo} onChange={(e) => lineaDe(i, { tipo: e.target.value as LineaDiseno['tipo'] })}>
                <option value="pequena">Pequeña</option>
                <option value="grande">Grande</option>
                <option value="clave">Clave</option>
              </select>
            </div>
            {(
              <>
                <div className="chips">
                  {COLORES.map((x) => (
                    <button
                      key={x.n}
                      className={`chip${(x.tono ? l.negativo && l.tono === x.tono : !l.tono && (l.color || '#FFFFFF').toLowerCase() === x.color.toLowerCase() && !!l.negativo === x.negativo) ? ' activo' : ''}`}
                      onClick={() => lineaDe(i, { color: x.color, negativo: x.negativo, tono: x.tono, color2: undefined })}
                    >
                      {x.n}
                    </button>
                  ))}
                  <input type="color" value={l.color || '#ffffff'} title="Otro color" onChange={(e) => lineaDe(i, { color: e.target.value, tono: undefined, color2: undefined })} />
                </div>
                <div className="fila-casillas">
                  <label>
                    <input type="checkbox" checked={!!l.negativo} onChange={(e) => lineaDe(i, { negativo: e.target.checked })} /> Negativo del vídeo
                  </label>
                  <label>
                    <input type="checkbox" checked={!!l.mayus} onChange={(e) => lineaDe(i, { mayus: e.target.checked })} /> Mayúsculas
                  </label>
                  <label>
                    <input type="checkbox" checked={!!l.serif} onChange={(e) => lineaDe(i, { serif: e.target.checked, fuente: undefined })} /> Serif
                  </label>
                  <label>
                    <input type="checkbox" checked={l.cursiva ?? !!l.serif} onChange={(e) => lineaDe(i, { cursiva: e.target.checked })} /> Cursiva
                  </label>
                </div>
                <div className="segmentado tamanos">
                  {(
                    [
                      ['pequeno', 'Pequeño'],
                      ['mediano', 'Mediano'],
                      ['grande', 'Grande'],
                      ['enorme', 'Enorme'],
                    ] as const
                  ).map(([k, n]) => {
                    const actual = l.tam ?? (l.tipo === 'pequena' ? 'pequeno' : l.tipo === 'grande' ? 'grande' : 'enorme');
                    return (
                      <button key={k} className={actual === k ? 'activo' : ''} onClick={() => lineaDe(i, { tam: k })}>
                        {n}
                      </button>
                    );
                  })}
                </div>
                <label className="campo campo-texto">
                  <span>Fuente</span>
                  <select value={l.fuente || ''} onChange={(e) => lineaDe(i, { fuente: e.target.value || undefined })}>
                    <option value="">La del estilo</option>
                    {FUENTES.map((f) => (
                      <option key={f} value={f} style={{ fontFamily: f }}>
                        {f}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            )}
          </div>
        );
      })}
      <div className="segmentado">
        <button className={!modoPalabras ? 'activo' : ''} onClick={() => moverPalabras.set(false)} title="Al arrastrar en el visor se mueve el bloque entero">
          Mover el bloque
        </button>
        <button className={modoPalabras ? 'activo' : ''} onClick={() => moverPalabras.set(true)} title="Al arrastrar en el visor se mueve cada palabra por separado">
          Palabra a palabra
        </button>
      </div>
      {c.desplazaPalabras && Object.keys(c.desplazaPalabras).length > 0 && (
        <button className="boton-sec" onClick={() => cambiar((p) => ({ ...p, clips: p.clips.map((x) => (x.id === c.id ? { ...x, desplazaPalabras: undefined } : x)) }))}>
          Recolocar las palabras
        </button>
      )}
      <label className="campo">
        <span>Altura</span>
        <input type="range" min={0.03} max={0.8} step={0.01} value={d.y} onChange={(e) => cambiarDisenos(c.id, (dd) => ({ ...dd, y: Number(e.target.value) }))} />
        <span className="valor">{Math.round(d.y * 100)}%</span>
      </label>
      <div className="segmentado">
        {(['centro', 'izquierda'] as const).map((a) => (
          <button key={a} className={(d.alinear || 'centro') === a ? 'activo' : ''} onClick={() => cambiarDisenos(c.id, (dd) => ({ ...dd, alinear: a }))}>
            {a === 'centro' ? 'Centrado' : 'A la izquierda'}
          </button>
        ))}
      </div>
      <div className="fila-botones">
        <button className="boton-sec" title="Junta este subtítulo con el anterior en un solo bloque" onClick={() => unirCon(c.id, -1)}>
          Unir con el anterior
        </button>
        <button className="boton-sec" title="Junta este subtítulo con el siguiente en un solo bloque" onClick={() => unirCon(c.id, 1)}>
          Unir con el siguiente
        </button>
      </div>
      <button className="boton-sec" onClick={() => cambiar((p) => ({ ...p, clips: p.clips.map((x) => (x.id === c.id ? { ...x, diseno: undefined } : x)) }))}>
        Dejar como palabra suelta
      </button>
      <p className="ayuda">Arrastra el texto en el visor para moverlo. Con varios bloques seleccionados, el color y la fuente se cambian en todos.</p>
    </div>
  );
}
