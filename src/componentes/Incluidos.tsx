// «Incluidos» (pestaña Medios): colores, degradados y texturas hechos por código, para arrastrar a la
// línea de tiempo; y sus ajustes en el Inspector. También el «Fondo del clip».
import { useMemo } from 'react';
import { cfgFondo, FONDO_DEFECTO } from '../../shared/fondo.mjs';
import { cfgIncluido, cssDegradado, GALERIA_INCLUIDOS, INCLUIDOS, pintarIncluido } from '../../shared/incluidos.mjs';
import { encuadreEn, FORMATOS } from '../../shared/modelo.mjs';
import { dentro, esquinasVisibles, matrizMedio, rectVisible } from '../../shared/transformar.mjs';
import { useEstado } from '../estado';
import { editarIncluido, incluidoEnCabezal, ponerFondo, verEntero, type DeGaleria } from '../incluidos';
import type { Clip, FondoClip, Incluido } from '../tipos';
import { FilaColor, Opciones } from './CamposGrafico';
import './incluidos.css';

const FORMAS = { lineal: 'En línea', radial: 'Desde el centro' };

const muestras = new Map<string, string>();
/** Fondo CSS con la muestra de un incluido. */
function muestra(d: Incluido): string {
  const c = cfgIncluido(d);
  if (c.tipo === 'ajuste') return 'repeating-linear-gradient(135deg, #5a4a86 0 8px, #524479 8px 16px)';
  if (c.tipo === 'color') return c.color;
  if (c.tipo === 'degradado') return cssDegradado(c);
  const k = JSON.stringify(c);
  if (!muestras.has(k)) {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 96;
    // (más grande de lo suyo: a este tamaño, la trama no se vería)
    cv.getContext('2d')!.putImageData(new ImageData(pintarIncluido({ ...c, tamano: c.tipo === 'papel' ? 4 : 1, intensidad: c.tipo === 'grano' ? 0.8 : c.intensidad }, 96, 96), 96, 96), 0, 0);
    muestras.set(k, `url("${cv.toDataURL()}") center / cover, linear-gradient(#5d6f86, #2c3542)`);
  }
  return muestras.get(k)!;
}

/** La galería: se arrastran como cualquier medio; doble clic, al cabezal. */
export function GaleriaIncluidos() {
  const fondos = useMemo(() => GALERIA_INCLUIDOS.map((g) => g.items.map((x) => muestra(x.d as Incluido))), []);
  return (
    <details className="incluidos" open>
      <summary title="Sin archivos: van dentro del proyecto y no se pierden al cambiar de Mac">Incluidos</summary>
      {GALERIA_INCLUIDOS.map((g, i) => (
        <div key={g.titulo}>
          <span className="etiqueta-mini">{g.titulo}</span>
          <div className="incluidos-rejilla">
            {g.items.map((x, j) => (
              <div
                key={x.nombre}
                className="incluido"
                draggable
                title={`${x.nombre}: arrástralo a la línea de tiempo (con ⌥ encima de un clip, lo reemplaza)\nDoble clic: ponerlo en el cabezal. Sus ajustes, en el Inspector`}
                onDragStart={(e) => {
                  e.dataTransfer.setData('x-incluido', JSON.stringify(x));
                  e.dataTransfer.effectAllowed = 'copy';
                  (window as any).__arrastrandoMedio = undefined;
                  (window as any).__arrastrandoDur = 5;
                }}
                onDragEnd={() => ((window as any).__arrastrandoDur = undefined)}
                onDoubleClick={() => incluidoEnCabezal(x as DeGaleria)}
              >
                <div style={{ background: fondos[i][j] }} />
                <span>{x.nombre}</span>
              </div>
            ))}
          </div>
        </div>
      ))}
    </details>
  );
}

function Desl({ n, valor, min, max, paso, fmt, fabrica, poner }: { n: string; valor: number; min: number; max: number; paso: number; fmt: (v: number) => string; fabrica: number; poner: (v: number) => void }) {
  return (
    <label className="campo" title="Doble clic: el de fábrica">
      <span>{n}</span>
      <input type="range" min={min} max={max} step={paso} value={valor} onChange={(e) => poner(Number(e.target.value))} onDoubleClick={() => poner(fabrica)} />
      <span className="valor">{fmt(valor)}</span>
    </label>
  );
}

/** Inspector: los ajustes de un color, un degradado o una textura. */
export function EditorIncluido({ clip }: { clip: Clip }) {
  const m = useEstado((e) => e.proyecto.medios[clip.medio]);
  if (!m?.incluido) return null;
  const c = cfgIncluido(m.incluido) as Required<Incluido>;
  const def = INCLUIDOS[c.tipo as keyof typeof INCLUIDOS] as { nombre: string; de: Record<string, any>; campos: any[] };
  const ed = (x: Partial<Incluido>) => editarIncluido(clip, x);
  return (
    <>
      <h4>{def.nombre}</h4>
      {def.campos.map((f) => {
        const v = (c as any)[f.k];
        if (f.t === 'color') return <FilaColor key={f.k} titulo={f.n} valor={v === def.de[f.k] ? undefined : v} defecto={def.de[f.k]} poner={(x) => ed({ [f.k]: x ?? def.de[f.k] })} />;
        if (f.t === 'forma') return <Opciones key={f.k} valor={v} opciones={['lineal', 'radial']} nombres={FORMAS} poner={(x) => ed({ forma: x as Incluido['forma'] })} />;
        if (f.t === 'casilla')
          return (
            <label key={f.k} className="casilla">
              <input type="checkbox" checked={v} onChange={(e) => ed({ [f.k]: e.target.checked })} /> {f.n}
            </label>
          );
        if (f.t === 'semilla')
          return (
            <button key={f.k} className="boton-sec mini" title="El mismo aspecto con otro dibujo" onClick={() => ed({ semilla: (v % 999) + 1 })}>
              {f.n}
            </button>
          );
        if (f.k === 'angulo' && c.forma === 'radial') return null;
        return <Desl key={f.k} n={f.n} valor={v} min={f.min} max={f.max} paso={f.paso} fmt={f.fmt} fabrica={def.de[f.k]} poner={(x) => ed({ [f.k]: x })} />;
      })}
    </>
  );
}

const TIPOS = { ninguno: 'Nada', desenfoque: 'Desenfocado', color: 'Color', degradado: 'Degradado' };
const pct = (v: number) => `${Math.round(v * 100)} %`;

/** Inspector: con qué se rellena lo que el clip deja libre del lienzo. */
export function EditorFondo({ clip }: { clip: Clip }) {
  const p = useEstado((e) => e.proyecto);
  const f = cfgFondo(clip);
  const D = FONDO_DEFECTO;
  const ed = (x: Partial<FondoClip>) => ponerFondo(clip, x);
  const animado = !!(clip.claves?.escala?.length || clip.claves?.x?.length || clip.claves?.y?.length || clip.claves?.giro?.length);
  const m = p.medios[clip.medio];
  const lleno = useMemo(() => {
    if (!f || animado || !m?.ancho) return false;
    const { w, h } = FORMATOS[p.formato];
    const c = encuadreEn(clip, 0);
    const q = esquinasVisibles(matrizMedio(m, c, w, h), rectVisible(c));
    return [[1, 1], [w - 1, 1], [w - 1, h - 1], [1, h - 1]].every((x) => dentro(q, x as [number, number]));
  }, [clip, m, p.formato, !!f, animado]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <h4 className="seccion-editor">Fondo del clip</h4>
      <Opciones valor={f?.tipo ?? 'ninguno'} opciones={['ninguno', 'desenfoque', 'color', 'degradado']} nombres={TIPOS} poner={(x) => (x === 'ninguno' ? ponerFondo(clip, null) : ed({ tipo: x as FondoClip['tipo'] }))} />
      {f && lleno && (
        <p className="ayuda">
          Ahora el clip llena el lienzo y tapa su fondo.{' '}
          <button className="boton-sec mini" title="Lo encoge hasta que cabe entero, centrado" onClick={() => verEntero(clip)}>
            Ver el clip entero
          </button>
        </p>
      )}
      {f && f.tipo !== 'desenfoque' && <FilaColor titulo={f.tipo === 'color' ? undefined : 'De'} valor={clip.fondo?.color} defecto={D.color} poner={(x) => ed({ color: x })} />}
      {f?.tipo === 'degradado' && (
        <>
          <FilaColor titulo="A" valor={clip.fondo?.color2} defecto={D.color2} poner={(x) => ed({ color2: x })} />
          <Opciones valor={f.forma} opciones={['lineal', 'radial']} nombres={FORMAS} poner={(x) => ed({ forma: x as FondoClip['forma'] })} />
          {f.forma === 'lineal' && <Desl n="Ángulo" valor={f.angulo} min={0} max={360} paso={1} fmt={(v) => `${Math.round(v)}°`} fabrica={D.angulo} poner={(x) => ed({ angulo: x })} />}
        </>
      )}
      {f?.tipo === 'desenfoque' && (
        <>
          <Desl n="Desenfoque" valor={f.desenfoque} min={0} max={120} paso={1} fmt={(v) => `${v} px`} fabrica={D.desenfoque} poner={(x) => ed({ desenfoque: x })} />
          <Desl n="Oscurece" valor={f.oscurece} min={0} max={0.9} paso={0.01} fmt={pct} fabrica={D.oscurece} poner={(x) => ed({ oscurece: x })} />
          <Desl n="Ampliado" valor={f.zoom} min={1} max={3} paso={0.01} fmt={pct} fabrica={D.zoom} poner={(x) => ed({ zoom: x })} />
        </>
      )}
      {!f && <p className="ayuda">Rellena lo que el clip deja libre del lienzo (encogido, girado, recortado o con un zoom hacia atrás). No se mueve con él.</p>}
    </>
  );
}

/** Lo que se suelta en la línea de tiempo desde la galería (null si no viene de ahí). */
export function soltarIncluido(e: React.DragEvent): DeGaleria | null {
  const x = e.dataTransfer.getData('x-incluido');
  return x ? JSON.parse(x) : null;
}
