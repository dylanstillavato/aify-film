// Desenfoque de un clip de vídeo o imagen: el clip entero y/o rectángulos con radio (para tapar
// datos de clientes en una pantalla), fijos o con keyframes. Lo pinta el motor de la vista previa
// (src/motor.ts) y la exportación (electron/exportar.mjs); aquí, su editor y su miniatura.
import type { Clip, Desenfoque, ZonaDesenfoque } from '../tipos';
import { fuenteEn, nuevoId } from '../../shared/modelo.mjs';
import { ZONA_DEFECTO, desenfoqueTodo, ponerClaveZona, quitarClaveZona, zonaEn, zonasDe } from '../../shared/desenfoque.mjs';
import { cambiar, reloj, useReloj } from '../estado';
import { clipVideoAqui } from '../acciones';

/** Segundo del bruto del clip en el cabezal (al fotograma), como lo ve la vista previa. */
function fuenteAqui(c: Clip, fps: number) {
  const t = reloj.get().t;
  const local = Math.max(0, Math.min(c.dur, Math.floor(t * fps + 1e-4) / fps - c.start));
  return fuenteEn(c, local);
}

/** Pone una zona desenfocada (en el centro) en el clip elegido o en el de debajo del cabezal. */
export function ponerDesenfoqueAqui(): boolean {
  const c = clipVideoAqui();
  if (!c) return false;
  const zona: ZonaDesenfoque = { id: nuevoId('z'), ...ZONA_DEFECTO };
  cambiar((p) => ({ ...p, clips: p.clips.map((x) => (x.id === c.id ? { ...x, desenfoque: { ...(x.desenfoque || {}), zonas: [...(x.desenfoque?.zonas || []), zona] } } : x)) }), { seleccion: [c.id] });
  return true;
}

/** Miniatura del panel: una zona con radio que tapa una «pantalla» y la sigue. */
export function MuestraDesenfoque({ t }: { t: number; lado: number }) {
  const u = (Math.sin(t * 1.6) + 1) / 2;
  return (
    <div className="muestra-efecto" style={{ width: '100%', aspectRatio: '1', position: 'relative', overflow: 'hidden' }}>
      <div className="escena">
        <div className="escena-ventana" />
        <div className="escena-persona">
          <div className="cabeza" />
          <div className="cuerpo" />
        </div>
      </div>
      <div style={{ position: 'absolute', left: '14%', top: `${20 + u * 8}%`, width: '58%', height: '9%', background: 'rgba(255,255,255,0.85)', borderRadius: 3 }} />
      <div style={{ position: 'absolute', left: '14%', top: `${33 + u * 8}%`, width: '40%', height: '7%', background: 'rgba(255,255,255,0.6)', borderRadius: 3 }} />
      <div style={{ position: 'absolute', left: '10%', top: `${16 + u * 8}%`, width: '66%', height: '28%', borderRadius: 10, backdropFilter: 'blur(7px)', WebkitBackdropFilter: 'blur(7px)', boxShadow: 'inset 0 0 0 1.5px rgba(255,122,26,0.9)' }} />
    </div>
  );
}

function Desl({ etq, valor, min, max, paso, fmt, poner, fabrica }: { etq: string; valor: number; min: number; max: number; paso: number; fmt: (v: number) => string; poner: (v: number) => void; fabrica: number }) {
  return (
    <label className="campo" title="Doble clic: el de fábrica">
      <span>{etq}</span>
      <input type="range" min={min} max={max} step={paso} value={valor} onChange={(e) => poner(Number(e.target.value))} onDoubleClick={() => poner(fabrica)} />
      <span className="valor">{fmt(valor)}</span>
    </label>
  );
}

const pc = (x: number) => `${Math.round(x * 1000) / 10} %`;

/** Inspector de un clip de vídeo o imagen: desenfoque entero y por zonas. */
export function EditorDesenfoque({ clip, fps }: { clip: Clip; fps: number }) {
  useReloj(); // el rectángulo de las zonas con keyframes cambia con el cabezal
  const zonas = zonasDe(clip) as (ZonaDesenfoque & { radio: number; fuerza: number })[];
  const todo = desenfoqueTodo(clip);
  const editar = (fn: (d: Desenfoque) => Desenfoque) =>
    cambiar((p) => ({
      ...p,
      clips: p.clips.map((x) => {
        if (x.id !== clip.id) return x;
        const d = fn({ ...(x.desenfoque || {}) });
        const vacio = !(Number(d.todo) > 0) && !d.zonas?.length;
        if (vacio) {
          const { desenfoque: _d, ...r } = x;
          return r;
        }
        return { ...x, desenfoque: d };
      }),
    }));
  const cambiarZona = (id: string, fn: (z: ZonaDesenfoque) => ZonaDesenfoque | null) =>
    editar((d) => ({ ...d, zonas: (d.zonas || []).map((z, i) => (String(z.id || `z${i}`) === id ? fn({ ...z, id }) : z)).filter(Boolean) as ZonaDesenfoque[] }));
  const fuente = fuenteAqui(clip, fps);
  const local = reloj.get().t - clip.start;
  const dentro = local >= -1e-6 && local < clip.dur;
  return (
    <>
      <h4 className="seccion-editor">Desenfoque</h4>
      <Desl etq="Todo el clip" valor={todo} min={0} max={80} paso={0.5} fmt={(x) => (x > 0 ? `${x} px` : 'no')} poner={(x) => editar((d) => ({ ...d, todo: x }))} fabrica={0} />
      {zonas.map((z, i) => {
        const animada = (z.claves?.length || 0) > 0;
        const r = zonaEn(z, fuente);
        const ponerRect = (cambios: Partial<{ x: number; y: number; w: number; h: number }>) =>
          cambiarZona(z.id, (zz) => (animada ? ponerClaveZona(zz, fuente, { ...r, ...cambios }) : { ...zz, ...cambios }));
        const aqui = z.claves?.some((k) => Math.abs(k.t - fuente) < 1e-3);
        return (
          <div key={z.id} className="bloque-zona">
            <span className="etiqueta-mini">
              Zona {i + 1}
              {animada ? ` · ${z.claves!.length} keyframe${z.claves!.length === 1 ? '' : 's'}` : ''}
            </span>
            <Desl etq="Izquierda" valor={r.x} min={-0.2} max={1} paso={0.002} fmt={pc} poner={(x) => ponerRect({ x })} fabrica={ZONA_DEFECTO.x} />
            <Desl etq="Arriba" valor={r.y} min={-0.2} max={1} paso={0.002} fmt={pc} poner={(y) => ponerRect({ y })} fabrica={ZONA_DEFECTO.y} />
            <Desl etq="Ancho" valor={r.w} min={0.01} max={1.2} paso={0.002} fmt={pc} poner={(w) => ponerRect({ w })} fabrica={ZONA_DEFECTO.w} />
            <Desl etq="Alto" valor={r.h} min={0.01} max={1.2} paso={0.002} fmt={pc} poner={(h) => ponerRect({ h })} fabrica={ZONA_DEFECTO.h} />
            <Desl etq="Esquinas" valor={z.radio} min={0} max={120} paso={1} fmt={(x) => `${x} px`} poner={(radio) => cambiarZona(z.id, (zz) => ({ ...zz, radio }))} fabrica={ZONA_DEFECTO.radio} />
            <Desl etq="Fuerza" valor={z.fuerza} min={2} max={80} paso={1} fmt={(x) => `${x} px`} poner={(fuerza) => cambiarZona(z.id, (zz) => ({ ...zz, fuerza }))} fabrica={ZONA_DEFECTO.fuerza} />
            <div className="fila-botones">
              <button
                className="boton-pequeno"
                disabled={!dentro}
                title="Keyframe de esta zona en el cabezal (la zona se mueve entre keyframes, pegada a la imagen del bruto)"
                onClick={() => cambiarZona(z.id, (zz) => (aqui ? quitarClaveZona(zz, fuente) : ponerClaveZona(zz, fuente, r)))}
              >
                {aqui ? 'Quitar keyframe' : 'Keyframe aquí'}
              </button>
              <button className="boton-pequeno" onClick={() => cambiarZona(z.id, () => null)}>
                Quitar zona
              </button>
            </div>
          </div>
        );
      })}
      <button
        className="boton-pequeno"
        onClick={() => editar((d) => ({ ...d, zonas: [...(d.zonas || []), { id: nuevoId('z'), ...ZONA_DEFECTO }] }))}
        title="Un rectángulo desenfocado (para tapar datos de clientes)"
      >
        + Zona desenfocada
      </button>
      <p className="ayuda">Las zonas van sobre la imagen del clip a pantalla completa. Con keyframes, se mueven pegadas al bruto aunque recortes el clip.</p>
    </>
  );
}
