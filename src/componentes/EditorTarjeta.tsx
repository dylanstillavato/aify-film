// Editor de la tarjeta flotante (Inspector → Gráfico): título y logo, líneas con su icono y su
// segundo, palabra a palabra, letra, colores, forma, giro, entrada y salida. Todo va en los
// datos del gráfico (texto), así que deshacer, copiar y guardar funcionan como con el resto.
import { importar } from '../acciones';
import { almacen, reloj, useEstado } from '../estado';
import type { Clip, Grafico } from '../tipos';
import { COLORES_TARJETA, DATOS_TARJETA, ENTRADAS_TARJETA, ICONOS_TARJETA, SALIDAS_TARJETA, conLineas, leerLineas, mediosTarjeta, numTarjeta, palabras } from '../../shared/tarjeta.mjs';
import { RECOMENDADAS, useFuentesMac } from './EditorBloque';
import { SelectorColor } from './SelectorColor';
import { FORMAS_ICONO, IconoTarjeta } from './TarjetaFlotante';
import { CURVAS_CONTADOR, NOMBRE_CURVA } from '../../shared/contador.mjs';
import './tarjeta.css';

type Linea = { texto: string; icono: string; t: number; tiempos?: number[] };
type Props = { c: Clip; editar: (cambios: Partial<Grafico>) => void };

const NOMBRE_ENTRADA: Record<string, string> = { izquierda: 'Izquierda', abajo: 'Abajo', pop: 'Píldora', fundido: 'Fundido', desenfocado: 'Desenfocado' };
const COLORES = ['#141416', '#FFFFFF', '#E8473C', '#FF7A1A', '#F2E14C', '#1E78FF', '#22C55E', '#E8336E'];
const r2 = (x: number) => Math.round(x * 100) / 100;

function FilaColor({ valor, defecto, poner }: { valor?: string; defecto: string; poner: (c: string | undefined) => void }) {
  return (
    <div className="chips">
      {COLORES.map((c) => (
        <button key={c} className={`chip-color${(valor || defecto).toLowerCase() === c.toLowerCase() ? ' activo' : ''}`} style={{ background: c }} title={c} onClick={() => poner(c)} />
      ))}
      <SelectorColor value={valor || defecto} title="Otro color" onChange={(hex) => poner(hex)} />
      {valor && (
        <button className="boton-enlace" onClick={() => poner(undefined)}>
          El de fábrica
        </button>
      )}
    </div>
  );
}

/** Segundo del cabezal dentro del clip (para «Aquí»). */
const aqui = (c: Clip) => r2(Math.max(0, Math.min(c.dur, reloj.get().t - c.start)));

type Poner = (x: Record<string, string>) => void;

/** Deslizador de un dato numérico de la tarjeta (doble clic: el de fábrica). Fuera del editor para que no se rehaga al arrastrar. */
function Desl({ d, poner, etq, k, min, max, paso, fmt, ayuda }: { d: Record<string, string>; poner: Poner; etq: string; k: string; min: number; max: number; paso: number; fmt: (v: number) => string; ayuda?: string }) {
  const def = numTarjeta(DATOS_TARJETA, k, 0);
  const v = numTarjeta(d, k, def);
  return (
    <label className="campo" title={`${ayuda ? ayuda + '. ' : ''}Doble clic: el de fábrica`}>
      <span>{etq}</span>
      <input type="range" min={min} max={max} step={paso} value={v} onChange={(e) => poner({ [k]: e.target.value })} onDoubleClick={() => poner({ [k]: String(def) })} />
      <span className="valor">{fmt(v)}</span>
    </label>
  );
}

function Casilla({ d, poner, k, etq, ayuda }: { d: Record<string, string>; poner: Poner; k: string; etq: string; ayuda: string }) {
  return (
    <label className="casilla" title={ayuda}>
      <input type="checkbox" checked={d[k] !== 'no'} onChange={(e) => poner({ [k]: e.target.checked ? 'si' : 'no' })} /> {etq}
    </label>
  );
}

export function EditorTarjeta({ c, editar }: Props) {
  const g = c.grafico!;
  const d = g.datos;
  const medios = useEstado((e) => e.proyecto.medios);
  const fuentesMac = useFuentesMac();
  const imagenes = Object.entries(medios).filter(([, m]) => m.tipo === 'imagen' && !m.incluido);
  const lineas = leerLineas(d) as Linea[];
  const ponerDatos = (x: Record<string, string>) => editar({ datos: x });
  const ponerLineas = (ls: Linea[]) => editar({ datos: conLineas(d, ls) });
  const cambiarLinea = (i: number, x: Partial<Linea>) => ponerLineas(lineas.map((l, j) => (j === i ? { ...l, ...x } : l)));
  const n = (k: string, def: number) => numTarjeta(d, k, def);


  const importarImagen = async () => {
    const ids = await importar(await window.film.elegirMedios());
    return ids.find((id) => almacen.get().proyecto.medios[id]?.tipo === 'imagen') || '';
  };
  const ponerLogo = (logo: string) => editar({ datos: { ...d, logo, ...mediosTarjeta({ ...d, logo }) } });

  return (
    <div className="editor-tarjeta">
      <h4 className="seccion-editor">Título</h4>
      <label className="campo campo-texto">
        <span>Título</span>
        <input value={d.titulo ?? ''} placeholder="(sin título)" onChange={(e) => ponerDatos({ titulo: e.target.value })} />
      </label>
      <label className="campo campo-texto">
        <span>Logo</span>
        <select
          value={d.logo || ''}
          onChange={async (e) => {
            const v = e.target.value;
            if (v === '__importar') {
              const id = await importarImagen();
              if (id) ponerLogo(id);
            } else ponerLogo(v);
          }}
        >
          <option value="">Sin logo</option>
          {imagenes.map(([id, m]) => (
            <option key={id} value={id}>
              {m.nombre}
            </option>
          ))}
          <option value="__importar">Importar una imagen…</option>
        </select>
      </label>
      <div className="fila-tiempo">
        <span className="etiqueta-mini">Entra en</span>
        <input
          type="number"
          step={0.04}
          min={0}
          value={d.tTitulo ?? ''}
          placeholder={String(r2(n('durEntra', 0.3) * 0.8))}
          onChange={(e) => ponerDatos({ tTitulo: e.target.value, tiemposTitulo: '' })}
        />
        <span className="etiqueta-mini">s</span>
        <button className="boton-sec mini" title="El título entra donde está el cabezal" onClick={() => ponerDatos({ tTitulo: String(aqui(c)), tiemposTitulo: '' })}>
          Aquí
        </button>
        {d.tiemposTitulo && <span className="etiqueta-mini" title={d.tiemposTitulo}>· con sus tiempos</span>}
      </div>

      <h4 className="seccion-editor">Líneas</h4>
      <p className="ayuda">Cada línea entra en su segundo (desde el principio del clip). Pon el cabezal donde lo dice y pulsa «Aquí».</p>
      {lineas.map((l, i) => {
        const nPal = palabras(l.texto).length;
        return (
          <div key={i} className="linea-tarjeta">
            <div className="linea-tarjeta-fila">
              <span className="icono-muestra" style={{ background: g.fondo || COLORES_TARJETA.fondo }}>
                <IconoTarjeta icono={l.icono} color={g.acento || COLORES_TARJETA.acento} lado={18} />
              </span>
              <input className="linea-tarjeta-texto" value={l.texto} onChange={(e) => cambiarLinea(i, { texto: e.target.value, tiempos: undefined })} />
            </div>
            <div className="linea-tarjeta-fila">
              <select
                value={l.icono}
                title="Icono"
                onChange={async (e) => {
                  const v = e.target.value;
                  if (v === '__importar') {
                    const id = await importarImagen();
                    if (id) cambiarLinea(i, { icono: `m:${id}` });
                  } else cambiarLinea(i, { icono: v });
                }}
              >
                <option value="">Sin icono</option>
                <optgroup label="Iconos">
                  {ICONOS_TARJETA.map((k) => (
                    <option key={k} value={k}>
                      {FORMAS_ICONO[k]?.nombre ?? k}
                    </option>
                  ))}
                </optgroup>
                {imagenes.length > 0 && (
                  <optgroup label="Imágenes del proyecto">
                    {imagenes.map(([id, m]) => (
                      <option key={id} value={`m:${id}`}>
                        {m.nombre}
                      </option>
                    ))}
                  </optgroup>
                )}
                <option value="__importar">Importar una imagen…</option>
              </select>
              <input type="number" step={0.04} min={0} value={l.t} title="Segundo en que entra (desde el principio del clip)" onChange={(e) => cambiarLinea(i, { t: Number(e.target.value) || 0, tiempos: undefined })} />
              <button className="boton-sec mini" title="Esta línea entra donde está el cabezal" onClick={() => cambiarLinea(i, { t: aqui(c), tiempos: undefined })}>
                Aquí
              </button>
              <button className="boton-sec mini" title="Subir" disabled={!i} onClick={() => ponerLineas(lineas.map((x, j) => (j === i - 1 ? lineas[i] : j === i ? lineas[i - 1] : x)))}>
                ↑
              </button>
              <button className="boton-sec mini" title="Bajar" disabled={i === lineas.length - 1} onClick={() => ponerLineas(lineas.map((x, j) => (j === i + 1 ? lineas[i] : j === i ? lineas[i + 1] : x)))}>
                ↓
              </button>
              <button className="boton-sec mini" title="Quitar esta línea" onClick={() => ponerLineas(lineas.filter((_, j) => j !== i))}>
                ✕
              </button>
            </div>
            {l.tiempos && (
              <div className="linea-tarjeta-fila etiqueta-mini">
                {nPal} palabras con sus tiempos ({l.tiempos.map((x) => x.toFixed(2)).join(' · ')} s)
                <button className="boton-enlace" onClick={() => cambiarLinea(i, { tiempos: undefined })}>
                  Al ritmo
                </button>
              </div>
            )}
          </div>
        );
      })}
      <div className="fila-botones">
        <button className="boton-sec" onClick={() => ponerLineas([...lineas, { texto: 'Nueva línea', icono: 'check', t: aqui(c) }])}>
          + Añadir línea en el cabezal
        </button>
      </div>
      <Casilla d={d} poner={ponerDatos} k="palabra" etq="Palabra a palabra" ayuda="Cada palabra entra desenfocada y se asienta; si no, la línea entera de golpe" />
      {d.palabra !== 'no' && <Desl d={d} poner={ponerDatos} etq="Ritmo" k="ritmo" min={0.04} max={0.6} paso={0.01} fmt={(v) => `${v.toFixed(2)} s`} ayuda="Segundos entre palabra y palabra (si no llevan sus tiempos)" />}
      <Casilla d={d} poner={ponerDatos} k="crece" etq="Crece con cada línea" ayuda="La tarjeta se alarga al llegar cada línea; si no, guarda el sitio de todas desde el principio" />

      <h4 className="seccion-editor">Cifras que cuentan</h4>
      <label className="casilla" title="Las cifras de las líneas (30, 1.250, 12,5…) cuentan desde «Desde» cuando entra su palabra">
        <input type="checkbox" checked={d.cuenta === 'si'} onChange={(e) => ponerDatos({ cuenta: e.target.checked ? 'si' : 'no' })} /> Las cifras cuentan
      </label>
      {d.cuenta === 'si' && (
        <>
          <label className="campo" title="Desde qué número empieza a contar cada cifra">
            <span>Desde</span>
            <input type="number" step={1} value={d.cuentaDesde ?? '0'} onChange={(e) => ponerDatos({ cuentaDesde: e.target.value })} />
          </label>
          <Desl d={d} poner={ponerDatos} etq="Dura" k="cuentaDur" min={0.1} max={4} paso={0.05} fmt={(v) => `${v.toFixed(2)} s`} ayuda="Cuánto tarda en llegar a la cifra" />
          <span className="etiqueta-mini">Curva</span>
          <div className="segmentado">
            {CURVAS_CONTADOR.map((x) => (
              <button key={x} className={(d.cuentaCurva || 'suave') === x ? 'activo' : ''} onClick={() => ponerDatos({ cuentaCurva: x })}>
                {NOMBRE_CURVA[x as keyof typeof NOMBRE_CURVA]}
              </button>
            ))}
          </div>
        </>
      )}

      <h4 className="seccion-editor">Letra y color</h4>
      <select value={g.fuente || ''} onChange={(e) => editar({ fuente: e.target.value || undefined })}>
        <option value="">SF Pro (la suya)</option>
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
      </select>
      <Desl d={d} poner={ponerDatos} etq="Texto" k="tam" min={16} max={90} paso={1} fmt={(v) => `${v} px`} ayuda="Tamaño de las líneas (px con el vídeo a 1080)" />
      <Desl d={d} poner={ponerDatos} etq="Título" k="tamTitulo" min={16} max={110} paso={1} fmt={(v) => `${v} px`} />
      <span className="etiqueta-mini">Tarjeta</span>
      <FilaColor valor={g.fondo} defecto={COLORES_TARJETA.fondo} poner={(fondo) => editar({ fondo })} />
      <span className="etiqueta-mini">Texto</span>
      <FilaColor valor={g.color} defecto={COLORES_TARJETA.texto} poner={(color) => editar({ color })} />
      <span className="etiqueta-mini">Iconos (acento)</span>
      <FilaColor valor={g.acento} defecto={COLORES_TARJETA.acento} poner={(acento) => editar({ acento })} />

      <h4 className="seccion-editor">Forma</h4>
      <Desl d={d} poner={ponerDatos} etq="Esquinas" k="radio" min={0} max={90} paso={1} fmt={(v) => `${v} px`} />
      <Desl d={d} poner={ponerDatos} etq="Margen" k="relleno" min={8} max={70} paso={1} fmt={(v) => `${v} px`} ayuda="Margen interior (a los lados va proporcional)" />
      <Desl d={d} poner={ponerDatos} etq="Opacidad" k="opacidad" min={0.2} max={1} paso={0.01} fmt={(v) => `${Math.round(v * 100)} %`} />
      <Desl d={d} poner={ponerDatos} etq="Sombra" k="sombra" min={0} max={2} paso={0.05} fmt={(v) => `${Math.round(v * 100)} %`} />
      <Desl d={d} poner={ponerDatos} etq="Giro Y" k="giroY" min={-30} max={30} paso={0.5} fmt={(v) => `${v}°`} ayuda="Positivo: el lado derecho se aleja" />
      <Desl d={d} poner={ponerDatos} etq="Giro X" k="giroX" min={-30} max={30} paso={0.5} fmt={(v) => `${v}°`} ayuda="Positivo: el borde de arriba se aleja" />
      <Desl d={d} poner={ponerDatos} etq="Inclinar" k="giroZ" min={-20} max={20} paso={0.5} fmt={(v) => `${v}°`} />
      <Desl d={d} poner={ponerDatos} etq="Perspectiva" k="perspectiva" min={300} max={3000} paso={10} fmt={(v) => `${v}`} ayuda="Cuanto menos, más se nota el giro" />
      <Casilla d={d} poner={ponerDatos} k="flota" etq="Flota mientras está" ayuda="Deriva lenta arriba y abajo y un poco de giro" />

      <h4 className="seccion-editor">Entrada y salida</h4>
      <span className="etiqueta-mini">Entra</span>
      <div className="segmentado">
        {ENTRADAS_TARJETA.map((x) => (
          <button key={x} className={(d.entra || 'izquierda') === x ? 'activo' : ''} onClick={() => ponerDatos({ entra: x })}>
            {NOMBRE_ENTRADA[x]}
          </button>
        ))}
      </div>
      <Desl d={d} poner={ponerDatos} etq="Dura" k="durEntra" min={0.08} max={1.5} paso={0.01} fmt={(v) => `${v.toFixed(2)} s`} />
      <span className="etiqueta-mini">Sale</span>
      <div className="segmentado">
        {SALIDAS_TARJETA.map((x) => (
          <button key={x} className={(d.sale || 'izquierda') === x ? 'activo' : ''} onClick={() => ponerDatos({ sale: x })}>
            {NOMBRE_ENTRADA[x]}
          </button>
        ))}
      </div>
      <Desl d={d} poner={ponerDatos} etq="Dura" k="durSale" min={0.08} max={1.5} paso={0.01} fmt={(v) => `${v.toFixed(2)} s`} />

      <h4 className="seccion-editor">Sitio</h4>
      <Desl d={d} poner={ponerDatos} etq="Izquierda" k="x" min={0} max={90} paso={0.5} fmt={(v) => `${v} %`} ayuda="Borde izquierdo de la tarjeta (% del ancho)" />
      <p className="ayuda">Altura y tamaño, abajo. Para moverla, girarla o escalarla en el visor: selecciónala y pulsa ⌘T.</p>
    </div>
  );
}
