import { useEffect, useState, useSyncExternalStore } from 'react';
// Editor de un subtítulo en bloque (pestaña Texto): cada parte con su tamaño, letra, color y
// cómo sale; luego el tiempo de cada palabra, la posición del bloque y las acciones. Cada
// cambio toca solo la parte que editas.
import { planAutomatico, tiemposDePalabras } from '../../shared/modelo.mjs';
import { borrarSubtitulos, editarLinea, unirCon } from '../acciones';
import { almacen, cambiar, palabrasSel, marcarPaso } from '../estado';
import { tiempoPalabra, anadirLinea } from '../acciones';
import type { AnimTexto, Clip, Diseno, EfectoTexto, Entrada, LineaDiseno, Salida } from '../tipos';
import { devolverPalabras } from '../../shared/palabras.mjs';
import { NumerosPalabra } from './CajaPalabra';
import { SelectorColor } from './SelectorColor';

const COLORES: { n: string; color: string; negativo: boolean; tono?: 'azul' | 'naranja'; liquido?: boolean; brillo?: boolean }[] = [
  { n: 'Negativo azul', color: '#1E78FF', negativo: true, tono: 'azul' },
  { n: 'Negativo naranja', color: '#FF6A00', negativo: true, tono: 'naranja' },
  { n: 'Naranja', color: '#FF7A1A', negativo: false },
  { n: 'Azul', color: '#2F5BE0', negativo: false },
  { n: 'Amarillo', color: '#FFE21A', negativo: false },
  { n: 'Blanco', color: '#FFFFFF', negativo: false },
  { n: 'Líquido', color: '#E8EEFF', negativo: false, liquido: true },
  { n: 'Dorado', color: '#FFD23F', negativo: false, brillo: true },
];
/** Las que mejor quedan en reels (finas, serif elegantes, manuscritas y de impacto). */
export const RECOMENDADAS = ['Helvetica Neue', 'Avenir Next', 'Futura', 'Gill Sans', 'Optima', 'DIN Condensed', 'Bodoni 72', 'Didot', 'Baskerville', 'Cochin', 'Hoefler Text', 'Snell Roundhand', 'Savoye LET', 'Zapfino', 'SignPainter', 'Impact', 'American Typewriter', 'Rockwell'];
/** Escrituras que no son latinas o de símbolos: no sirven para subtítulos. */
const NO_LATINAS = /MN$|Sangam|Gothic|PingFang|Hiragino|Songti|Heiti|STSong|Kohinoor|Noto|Wingdings|Webdings|Symbol|Dingbats|Braille|Emoji|Ornaments|Math|Bitmap|Devanagari|Gurmukhi|Gujarati|Tamil|Telugu|Kannada|Malayalam|Oriya|Sinhala|Myanmar|Khmer|Lao|Tibetan|Arabic|Hebrew|Naskh|Kufi|Thuluth|Mishafi|Farah|Farisi|Nadeem|Waseem|Baghdad|Beirut|Damascus|Al |Geeza|Raanana|Muna|Sana|Mshtakan|Kefa|Kailasa|Kokonor|Ayuthaya|Krungthep|Silom|Sathu|Thonburi|Sukhumvit|Plantagenet|Euphemia|InaiMathi|Mukta|Diwan|Corsiva|Peninim|Shree|ITF|Bangla|Galvji|Apple Myungjo|AppleMyungjo|Apple SD|Apple Symbols|Apple Braille|Apple Color|STIX/;
let fuentesMac: string[] | null = null;
/** Todas las familias instaladas en el Mac (una vez por sesión). */
export function useFuentesMac() {
  const [lista, setLista] = useState<string[]>(fuentesMac || []);
  useEffect(() => {
    if (fuentesMac) return;
    const q = (window as unknown as { queryLocalFonts?: () => Promise<{ family: string }[]> }).queryLocalFonts;
    q?.()
      .then((fs) => {
        fuentesMac = [...new Set(fs.map((f) => f.family.trim()))].filter((f) => !NO_LATINAS.test(f) && !RECOMENDADAS.includes(f)).sort((a, b) => a.localeCompare(b));
        setLista(fuentesMac);
      })
      .catch(() => {});
  }, []);
  return lista;
}
const PESOS = [
  [200, 'Fina'],
  [400, 'Normal'],
  [700, 'Negrita'],
  [900, 'Black'],
] as const;

/** Texto de una línea: se edita en local (para poder escribir espacios) y se guarda al escribir. */
function TextoLinea({ id, i, texto, mayus, alEnfocar }: { id: string; i: number; texto: string; mayus: boolean; alEnfocar?: () => void }) {
  const [local, setLocal] = useState<string | null>(null);
  return (
    <input
      className="texto-linea"
      value={local ?? texto}
      title="Texto de esta línea"
      onFocus={() => {
        setLocal(texto);
        alEnfocar?.();
      }}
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

export function EditorBloque({ c }: { c: Clip }) {
  const fuentesMac = useFuentesMac();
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
  return <EditorLineas c={c} d={d} palabras={palabras} fuentesMac={fuentesMac} />;
}

const TAMS = [
  ['pequeno', 'Pequeño'],
  ['mediano', 'Mediano'],
  ['grande', 'Grande'],
  ['enorme', 'Enorme'],
  ['mega', 'Mega'],
] as const;
const tamDe = (l: LineaDiseno) => l.tam ?? (l.tipo === 'pequena' ? 'pequeno' : l.tipo === 'grande' ? 'grande' : 'enorme');

function EditorLineas({ c, d, palabras, fuentesMac }: { c: Clip; d: Diseno; palabras: string[]; fuentesMac: string[] }) {
  // Una parte abierta cada vez (la primera al elegir el subtítulo); las demás, plegadas.
  const [abierta, setAbierta] = useState(0);
  useEffect(() => setAbierta(0), [c.id]);
  const conPersona = !!(c.estilo ?? almacen.get().proyecto.estilos.subtitulo).detras || !!c.detras;
  // Solo cambia esta parte de este subtítulo (nunca otros seleccionados).
  const lineaDe = (i: number, cambios: Partial<LineaDiseno>) =>
    cambiar((p) => ({
      ...p,
      clips: p.clips.map((x) => (x.id === c.id && x.diseno ? { ...x, diseno: { ...x.diseno, lineas: x.diseno.lineas.map((l, j) => (j === i ? { ...l, ...cambios } : l)) } } : x)),
    }));
  const disenoDe = (cambios: Partial<Diseno>) =>
    cambiar((p) => ({ ...p, clips: p.clips.map((x) => (x.id === c.id && x.diseno ? { ...x, diseno: { ...x.diseno, ...cambios } } : x)) }));
  let k = 0;
  return (
    <div className="editor-bloque">
      <h4 className="seccion-editor">Partes del texto</h4>
      {d.lineas.map((l, i) => {
        const texto = palabras.slice(k, k + l.n).join(' ');
        k += l.n;
        const abierto = abierta === i;
        const fuenteVista = l.fuente || (l.serif ? 'Bodoni 72' : '');
        return (
          <div key={i} className={'linea-bloque' + (abierto ? ' abierta' : '')}>
            <div className="linea-bloque-cab">
              <TextoLinea id={c.id} i={i} texto={texto} mayus={!!l.mayus} alEnfocar={() => setAbierta(i)} />
              <button className="plegar-linea" title={abierto ? 'Plegar' : 'Editar esta parte'} onClick={() => setAbierta(abierto ? -1 : i)}>
                {abierto ? '▴' : '▾'}
              </button>
              <button className="quitar-linea" title="Quitar esta parte del subtítulo" onClick={() => (d.lineas.length > 1 ? editarLinea(c.id, i, '') : borrarSubtitulos([c.id]))}>
                ×
              </button>
            </div>
            {!abierto && (
              <div className="resumen-linea" onClick={() => setAbierta(i)}>
                {TAMS.find(([v]) => v === tamDe(l))?.[1]} · {fuenteVista || 'fuente del estilo'}
                {l.negativo ? ` · negativo ${l.tono || ''}` : ''}
                {l.unaAUna ? ' · palabra a palabra' : ''}
                {l.delante ? ' · delante' : ''}
              </div>
            )}
            {abierto && (
              <>
                <div className="grupo-linea">
                  <span className="etiqueta">Tamaño</span>
                  <div className="segmentado tamanos">
                    {TAMS.map(([v, n]) => (
                      <button key={v} className={tamDe(l) === v ? 'activo' : ''} onClick={() => lineaDe(i, { tam: v })}>
                        {n}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grupo-linea">
                  <span className="etiqueta">Letra</span>
                  <select value={fuenteVista} onChange={(e) => lineaDe(i, { fuente: e.target.value || undefined, serif: undefined })}>
                    <option value="">La del estilo</option>
                    <optgroup label="Recomendadas">
                      {RECOMENDADAS.map((f) => (
                        <option key={f} value={f} style={{ fontFamily: f }}>
                          {f}
                        </option>
                      ))}
                    </optgroup>
                    {fuentesMac.length > 0 && (
                      <optgroup label="Todas las del Mac">
                        {fuentesMac.map((f) => (
                          <option key={f} value={f} style={{ fontFamily: f }}>
                            {f}
                          </option>
                        ))}
                      </optgroup>
                    )}
                    {fuenteVista && !RECOMENDADAS.includes(fuenteVista) && !fuentesMac.includes(fuenteVista) && <option value={fuenteVista}>{fuenteVista}</option>}
                  </select>
                  <div className="segmentado tamanos" title="Grosor de la letra">
                    {PESOS.map(([v, n]) => (
                      <button key={v} className={(l.peso ?? 0) === v ? 'activo' : ''} onClick={() => lineaDe(i, { peso: l.peso === v ? undefined : v })}>
                        {n}
                      </button>
                    ))}
                  </div>
                  <div className="fila-casillas">
                    <label>
                      <input type="checkbox" checked={l.cursiva ?? !!l.serif} onChange={(e) => lineaDe(i, { cursiva: e.target.checked })} /> Cursiva
                    </label>
                    <label>
                      <input type="checkbox" checked={!!l.mayus} onChange={(e) => lineaDe(i, { mayus: e.target.checked })} /> Mayúsculas
                    </label>
                  </div>
                </div>
                <div className="grupo-linea">
                  <span className="etiqueta">Color</span>
                  <div className="chips">
                    {COLORES.map((x) => (
                      <button
                        key={x.n}
                        className={`chip${(x.liquido ? !!l.liquido : x.tono ? l.negativo && l.tono === x.tono : !l.liquido && !l.tono && (l.color || '#FFFFFF').toLowerCase() === x.color.toLowerCase() && !!l.negativo === x.negativo) ? ' activo' : ''}`}
                        onClick={() => lineaDe(i, { color: x.color, negativo: x.negativo, tono: x.tono, color2: undefined, liquido: x.liquido || undefined, ...(x.brillo ? { brillo: true } : {}) })}
                      >
                        {x.n}
                      </button>
                    ))}
                    <SelectorColor value={l.color || '#ffffff'} title="Otro color" onChange={(hex) => lineaDe(i, { color: hex, tono: undefined, color2: undefined })} />
                  </div>
                  <div className="fila-casillas">
                    <label title="El texto enseña el vídeo invertido (con el tinte del color)">
                      <input type="checkbox" checked={!!l.negativo} onChange={(e) => lineaDe(i, { negativo: e.target.checked })} /> Negativo del vídeo
                    </label>
                  </div>
                </div>
                <div className="grupo-linea">
                  <span className="etiqueta">Sombra y resplandor</span>
                  {l.negativo ? (
                    <p className="ayuda">En negativo no lleva sombra ni resplandor.</p>
                  ) : (
                    <EditorEfecto
                      valor={l.efecto}
                      poner={(efecto) => lineaDe(i, { efecto })}
                      enTodo={() =>
                        cambiar((p) => ({ ...p, clips: p.clips.map((x) => (x.id === c.id && x.diseno ? { ...x, diseno: { ...x.diseno, lineas: x.diseno.lineas.map((ll) => ({ ...ll, efecto: l.efecto })) } } : x)) }))
                      }
                      enTodos={() => efectoEnTodos(c, l.efecto)}
                    />
                  )}
                </div>
                <div className="grupo-linea">
                  <span className="etiqueta">Cómo sale</span>
                  <div className="fila-casillas">
                    <label title="Toda la frase sale de una en una: cada palabra sustituye a la anterior">
                      <input
                        type="checkbox"
                        checked={!!l.unaAUna}
                        onChange={(e) =>
                          cambiar((p) => ({
                            ...p,
                            clips: p.clips.map((x) => (x.id === c.id && x.diseno ? { ...x, diseno: { ...x.diseno, lineas: x.diseno.lineas.map((ll) => ({ ...ll, unaAUna: e.target.checked || undefined })) } } : x)),
                          }))
                        }
                      />{' '}
                      Palabra a palabra (toda la frase)
                    </label>
                    {conPersona && (
                      <label title="Esta parte va por encima de la silueta en vez de detrás">
                        <input type="checkbox" checked={!!(l.delante ?? c.delante)} onChange={(e) => lineaDe(i, { delante: e.target.checked })} /> Delante de la persona
                      </label>
                    )}
                  </div>
                </div>
                <div className="fila-botones anadir-linea">
                  <button className="boton-sec" title="Parte nueva encima de esta, con su mismo estilo" onClick={() => { anadirLinea(c.id, i, -1); setAbierta(i); }}>
                    + Añadir arriba
                  </button>
                  <button className="boton-sec" title="Parte nueva debajo de esta, con su mismo estilo" onClick={() => { anadirLinea(c.id, i, 1); setAbierta(i + 1); }}>
                    + Añadir abajo
                  </button>
                </div>
              </>
            )}
          </div>
        );
      })}

      <h4 className="seccion-editor">Palabras</h4>
      <PalabrasTiempo c={c} />
      <NumerosPalabra c={c} />
      {c.desplazaPalabras && Object.keys(c.desplazaPalabras).length > 0 && (
        <button className="boton-sec" onClick={() => cambiar((p) => ({ ...p, clips: p.clips.map((x) => (x.id === c.id ? (devolverPalabras(x) as Clip) : x)) }))}>
          Recolocar las palabras
        </button>
      )}

      <EntradaSalida c={c} />

      <h4 className="seccion-editor">Posición del bloque</h4>
      <label className="campo">
        <span>Altura</span>
        <input type="range" min={0.03} max={0.8} step={0.01} value={d.y} onChange={(e) => disenoDe({ y: Number(e.target.value) })} />
        <span className="valor">{Math.round(d.y * 100)}%</span>
      </label>
      <div className="segmentado">
        {(['centro', 'izquierda'] as const).map((a) => (
          <button key={a} className={(d.alinear || 'centro') === a ? 'activo' : ''} onClick={() => disenoDe({ alinear: a })}>
            {a === 'centro' ? 'Centrado' : 'A la izquierda'}
          </button>
        ))}
      </div>
      <p className="ayuda">También puedes arrastrarlo en el visor.</p>

      <h4 className="seccion-editor">Subtítulo</h4>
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
    </div>
  );
}

/**
 * Mini línea de tiempo del subtítulo: una ficha por palabra. Borde izquierdo = cuándo entra,
 * borde derecho = cuándo se va, centro = mover las dos cosas; clic = seleccionarla para
 * moverla en el visor (⇧ o ⌘ suma más).
 */
function PalabrasTiempo({ c }: { c: Clip }) {
  const sel = useSyncExternalStore(palabrasSel.suscribir, palabrasSel.get);
  const ws = tiemposDePalabras(c) as { t: string; s: number }[];
  const fin = (i: number) => c.finPalabras?.[i] ?? c.dur;
  const pista = (ev: React.PointerEvent, i: number, modo: 'izq' | 'der' | 'mover') => {
    ev.preventDefault();
    ev.stopPropagation();
    const caja = (ev.currentTarget as HTMLElement).closest('.palabras-tiempo')!.getBoundingClientRect();
    const x0 = ev.clientX;
    const e0 = ws[i].s;
    const f0 = c.finPalabras?.[i] ?? null;
    let movido = false;
    const mover = (m: PointerEvent) => {
      const d = ((m.clientX - x0) / caja.width) * c.dur;
      if (!movido && Math.abs(m.clientX - x0) < 3) return;
      if (!movido) marcarPaso();
      movido = true;
      if (modo === 'izq') tiempoPalabra(c.id, i, Math.min(e0 + d, (f0 ?? c.dur) - 0.08), f0, false);
      else if (modo === 'der') tiempoPalabra(c.id, i, e0, Math.max(e0 + 0.08, (f0 ?? c.dur) + d), false);
      else {
        const dd = Math.max(-e0, Math.min(d, (f0 == null ? c.dur - 0.05 : c.dur - f0) ));
        tiempoPalabra(c.id, i, e0 + dd, f0 == null ? null : f0 + dd, false);
      }
    };
    const soltar = (u: PointerEvent) => {
      window.removeEventListener('pointermove', mover);
      window.removeEventListener('pointerup', soltar);
      if (!movido && modo === 'mover') {
        const suma = u.shiftKey || u.metaKey;
        const base = suma && sel.clip === c.id ? sel.idx : [];
        palabrasSel.set({ clip: c.id, idx: base.includes(i) ? base.filter((x) => x !== i) : [...base, i] });
      }
    };
    window.addEventListener('pointermove', mover);
    window.addEventListener('pointerup', soltar);
  };
  const elegidas = sel.clip === c.id ? sel.idx : [];
  return (
    <div className="bloque-palabras">
      <div className="campo-cabecera">
        <span className="tenue">Bordes: cuándo entra y sale. Clic: elegirla para moverla o cambiarle el tamaño y el giro (⌘T).</span>
        {elegidas.length > 0 && <span className="tenue">{elegidas.length} elegida{elegidas.length > 1 ? 's' : ''}: muévelas en el visor</span>}
      </div>
      <div className="palabras-tiempo" style={{ height: ws.length * 19 + 6 }}>
        {ws.map((w, i) => {
          const a = (w.s / c.dur) * 100;
          const b = (fin(i) / c.dur) * 100;
          return (
            <div
              key={i}
              className={'ficha-palabra' + (elegidas.includes(i) ? ' elegida' : '')}
              style={{ left: `${a}%`, width: `${Math.max(2, b - a)}%`, top: i * 19 + 3 }}
              title={`${w.t}: entra ${(c.start + w.s).toFixed(2)} s, sale ${(c.start + fin(i)).toFixed(2)} s`}
              onPointerDown={(ev) => pista(ev, i, 'mover')}
            >
              <i className="tirador izq" onPointerDown={(ev) => pista(ev, i, 'izq')} />
              <span>{w.t.replace(/\*/g, '')}</span>
              <i className="tirador der" onPointerDown={(ev) => pista(ev, i, 'der')} />
            </div>
          );
        })}
      </div>
      <div className="fila-botones">
        <button className="boton-sec" onClick={() => palabrasSel.set({ clip: c.id, idx: ws.map((_, i) => i) })}>Elegir todas</button>
        {elegidas.length > 0 && (
          <button className="boton-sec" onClick={() => palabrasSel.set({ clip: '', idx: [] })}>Quitar selección</button>
        )}
        {elegidas.length === 1 && ws[elegidas[0]] && (
          <label className="campo" title="Segundo desde el principio del subtítulo en que entra esta palabra">
            <span>Entra en</span>
            <input
              type="number"
              step={0.04}
              min={0}
              max={+(c.dur - 0.05).toFixed(2)}
              value={+ws[elegidas[0]].s.toFixed(2)}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (!Number.isFinite(v)) return;
                marcarPaso();
                tiempoPalabra(c.id, elegidas[0], Math.max(0, Math.min((c.finPalabras?.[elegidas[0]] ?? c.dur) - 0.08, v)), c.finPalabras?.[elegidas[0]] ?? null, false);
              }}
            />
            <span className="valor">s</span>
          </label>
        )}
        {c.finPalabras && (
          <button className="boton-sec" onClick={() => cambiar((p) => ({ ...p, clips: p.clips.map((x) => (x.id === c.id ? { ...x, finPalabras: undefined } : x)) }))}>
            Todas hasta el final
          </button>
        )}
      </div>
    </div>
  );
}

const ENTRADAS: [Entrada, string, string][] = [
  ['desliza', 'Desliza', 'De borrosa a nítida, deslizándose (la de siempre)'],
  ['fundido', 'Fundido', 'Aparece poco a poco, sin moverse'],
  ['pop', 'Pop', 'Crece con un pequeño rebote'],
  ['sube', 'Sube', 'Entra desde abajo'],
  ['baja', 'Baja', 'Entra desde arriba'],
  ['zoom', 'Desenfocado', 'Llega desde grande y borrosa'],
  ['encoge', 'Encoge', 'Llega grande y se encoge hasta su sitio'],
  ['golpe', 'Golpe', 'Aparece de golpe, sin animación'],
];
const SALIDAS: [Salida, string, string][] = [
  ['lados', 'A los lados', 'Cada línea sale hacia un lado con desenfoque (la de siempre)'],
  ['fundido', 'Fundido', 'Se desvanece sin moverse'],
  ['sube', 'Sube', 'Se va hacia arriba'],
  ['baja', 'Baja', 'Se va hacia abajo'],
  ['encoge', 'Encoge', 'Se hace pequeño hasta desaparecer'],
  ['zoom', 'Desenfocado', 'Crece y se difumina'],
  ['corte', 'Corte', 'Desaparece en seco'],
];

/** Cómo entra y cómo sale un subtítulo (y botón para ponérselo a todos). */
export function EntradaSalida({ c }: { c: Clip }) {
  const an = c.anim || {};
  const poner = (cambios: Partial<AnimTexto>) =>
    cambiar((p) => ({ ...p, clips: p.clips.map((x) => (x.id === c.id ? { ...x, anim: { ...x.anim, ...cambios } } : x)) }));
  const aTodos = () =>
    cambiar((p) => {
      const pista = p.pistas.find((t) => t.id === c.pista);
      return { ...p, clips: p.clips.map((x) => (x.pista === pista?.id && (x.texto || x.diseno) && !x.grafico ? { ...x, anim: c.anim ? { ...c.anim } : undefined } : x)) };
    });
  return (
    <>
      <h4 className="seccion-editor">Entrada y salida</h4>
      <span className="etiqueta-mini">Cómo entra (cada palabra, cuando se dice)</span>
      <div className="segmentado anims">
        {ENTRADAS.map(([k, n, t]) => (
          <button key={k} title={t} className={(an.entra ?? 'desliza') === k ? 'activo' : ''} onClick={() => poner({ entra: k })}>
            {n}
          </button>
        ))}
      </div>
      {(an.entra ?? 'desliza') !== 'golpe' && (
        <label className="campo">
          <span>Velocidad</span>
          <input type="range" min={0.04} max={0.8} step={0.01} value={an.tEntra ?? 0.1} onChange={(e) => poner({ tEntra: Number(e.target.value) })} />
          <span className="valor">{(an.tEntra ?? 0.1).toFixed(2)} s</span>
        </label>
      )}
      <span className="etiqueta-mini">Cómo sale (al final del subtítulo)</span>
      <div className="segmentado anims">
        {SALIDAS.map(([k, n, t]) => (
          <button key={k} title={t} className={(an.sale ?? 'lados') === k ? 'activo' : ''} onClick={() => poner({ sale: k })}>
            {n}
          </button>
        ))}
      </div>
      {(an.sale ?? 'lados') !== 'corte' && (
        <label className="campo">
          <span>Velocidad</span>
          <input type="range" min={0.04} max={0.8} step={0.01} value={an.tSale ?? 0.15} onChange={(e) => poner({ tSale: Number(e.target.value) })} />
          <span className="valor">{(an.tSale ?? 0.15).toFixed(2)} s</span>
        </label>
      )}
      <div className="fila-botones">
        <button className="boton-sec" title="Pone esta entrada y esta salida en todos los subtítulos de la pista" onClick={aTodos}>
          Poner en todos los subtítulos
        </button>
        {c.anim && (
          <button className="boton-enlace" onClick={() => cambiar((p) => ({ ...p, clips: p.clips.map((x) => (x.id === c.id ? { ...x, anim: undefined } : x)) }))}>
            La de siempre
          </button>
        )}
      </div>
    </>
  );
}

/** Pone la sombra/resplandor en todos los subtítulos de la pista (todas sus partes y las palabras sueltas). */
export function efectoEnTodos(c: Clip, efecto: EfectoTexto | undefined) {
  cambiar((p) => ({
    ...p,
    clips: p.clips.map((x) =>
      x.pista !== c.pista || x.grafico || !(x.texto || x.diseno)
        ? x
        : x.diseno
          ? { ...x, diseno: { ...x.diseno, lineas: x.diseno.lineas.map((ll) => ({ ...ll, efecto })) } }
          : { ...x, efecto },
    ),
  }));
}

const COLORES_EFECTO = ['#000000', '#FFFFFF', '#F2E14C', '#FF6A00', '#1E78FF', '#3DF0F5', '#E0284B', '#22C55E'];

/** Sombra o resplandor exterior: tipo, color y fuerza. */
export function EditorEfecto({ valor, poner, enTodo, enTodos }: { valor?: EfectoTexto; poner: (e: EfectoTexto | undefined) => void; enTodo?: () => void; enTodos?: () => void }) {
  const tipo = valor?.tipo;
  const defecto = tipo === 'sombra' ? '#000000' : '#FFFFFF';
  return (
    <>
      <div className="segmentado">
        {([undefined, 'ninguno', 'sombra', 'resplandor'] as const).map((t) => (
          <button key={t || 'siempre'} className={tipo === t ? 'activo' : ''} onClick={() => poner(t ? { tipo: t, color: valor?.color, fuerza: valor?.fuerza } : undefined)}>
            {t === 'ninguno' ? 'Nada' : t === 'sombra' ? 'Sombra' : t === 'resplandor' ? 'Resplandor' : 'La de siempre'}
          </button>
        ))}
      </div>
      {(tipo === 'sombra' || tipo === 'resplandor') && (
        <>
          <div className="chips">
            {COLORES_EFECTO.map((x) => (
              <button key={x} className={`chip-color${(valor?.color || defecto).toLowerCase() === x.toLowerCase() ? ' activo' : ''}`} style={{ background: x }} title={x} onClick={() => poner({ ...valor!, color: x })} />
            ))}
            <SelectorColor value={valor?.color || defecto} title="Otro color" onChange={(hex) => poner({ ...valor!, color: hex })} />
          </div>
          <label className="campo">
            <span>Fuerza</span>
            <input type="range" min={0} max={1} step={0.01} value={valor?.fuerza ?? 0.5} onChange={(e) => poner({ ...valor!, fuerza: Number(e.target.value) })} />
            <span className="valor">{Math.round((valor?.fuerza ?? 0.5) * 100)}</span>
          </label>
        </>
      )}
      {(enTodo || enTodos) && (
        <div className="fila-botones">
          {enTodo && (
            <button className="boton-enlace" onClick={enTodo}>
              En todo el bloque
            </button>
          )}
          {enTodos && (
            <button className="boton-enlace" onClick={enTodos}>
              En todos los subtítulos
            </button>
          )}
        </div>
      )}
    </>
  );
}
