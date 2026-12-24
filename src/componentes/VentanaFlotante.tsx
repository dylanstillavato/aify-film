// Ventana flotante: el clip de vídeo o imagen dentro de una ventana de navegador. La imagen del
// clip la encoge el motor de la vista previa (src/motor.ts) y la exportación (perspective); aquí
// se pintan la barra (tres puntos y URL) y la sombra, en la capa de gráficos que la exportación
// fotografía, así que salen igual en las dos. También su editor (Inspector) y su miniatura.
import type { ReactElement } from 'react';
import type { Clip, Proyecto, Ventana } from '../tipos';
import { FORMATOS, fin } from '../../shared/modelo.mjs';
import { FONDOS_VENTANA, PUNTOS_VENTANA, TIPOS_ENTRADA_VENTANA, VENTANA_DEFECTO, cfgVentana, coloresPuntos, estadoVentana, k1080 } from '../../shared/ventana.mjs';
import { cambiar } from '../estado';
import { clipVideoAqui } from '../acciones';
import { FilaColor, Opciones } from './CamposGrafico';

const SF = '-apple-system, "SF Pro Text", system-ui, "Helvetica Neue", Helvetica, Arial, sans-serif';

/** Barra y sombra de una ventana (px de la vista previa: `kp` px por px del proyecto). */
function Cromo({ c, local, W, H, kp }: { c: Clip; local: number; W: number; H: number; kp: number }) {
  const v = cfgVentana(c);
  if (!v) return null;
  const e = estadoVentana(local, c.dur, v, W, H);
  if (e.cromo <= 0.001) return null;
  const K = k1080(W, H);
  const z = e.escala / e.geo.escala;
  const R = e.radio * kp;
  const C = e.contenido;
  const B = e.barra;
  const s = v.sombra;
  const caja = { x: C.x * kp, y: B.y * kp, w: C.w * kp, h: (C.h + B.h) * kp };
  const hb = B.h * kp;
  const puntos = coloresPuntos(v);
  const url = String(v.url ?? '').trim();
  return (
    <div style={{ position: 'absolute', inset: 0, opacity: e.cromo, pointerEvents: 'none' }}>
      {s > 0 && (
        // Solo se pinta fuera de la caja (box-shadow no entra en el recuadro): el contenido queda intacto.
        <div style={{ position: 'absolute', left: caja.x, top: caja.y, width: caja.w, height: caja.h, borderRadius: R, boxShadow: `0 ${26 * K * z * s * kp}px ${64 * K * z * s * kp}px rgba(0,0,0,${Math.min(0.85, 0.5 * s)}), 0 ${4 * K * z * kp}px ${12 * K * z * kp}px rgba(0,0,0,${Math.min(0.6, 0.25 * s)})` }} />
      )}
      {v.barra && hb > 0.5 && (
        <div
          style={{
            position: 'absolute',
            left: caja.x,
            top: caja.y,
            width: caja.w,
            height: hb + 0.5,
            borderRadius: `${R}px ${R}px 0 0`,
            background: v.colorBarra,
            boxShadow: `inset 0 ${-Math.max(0.5, kp * K)}px 0 rgba(255,255,255,0.06)`,
            display: 'flex',
            alignItems: 'center',
            overflow: 'hidden',
          }}
        >
          <div style={{ position: 'absolute', left: hb * 0.48, top: 0, height: hb, display: 'flex', alignItems: 'center', gap: hb * 0.17 }}>
            {puntos.map((col, i) => (
              <span key={i} style={{ width: hb * 0.24, height: hb * 0.24, borderRadius: '50%', background: col }} />
            ))}
          </div>
          <div
            style={{
              position: 'absolute',
              left: '50%',
              top: hb * 0.2,
              height: hb * 0.6,
              width: caja.w * 0.46,
              transform: 'translateX(-50%)',
              borderRadius: hb * 0.18,
              background: 'rgba(255,255,255,0.07)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: hb * 0.12,
              color: v.colorTexto,
              fontFamily: SF,
              fontSize: hb * 0.3,
              fontWeight: 500,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
            }}
          >
            <svg width={hb * 0.24} height={hb * 0.24} viewBox="0 0 24 24" style={{ flex: 'none', opacity: 0.8 }}>
              <path d="M18 8h-1V6c0-2.76-2.24-5-5-5S7 3.24 7 6v2H6c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V10c0-1.1-.9-2-2-2zM9 6c0-1.66 1.34-3 3-3s3 1.34 3 3v2H9V6z" fill={v.colorTexto} />
            </svg>
            {url && <span>{url}</span>}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Las barras y sombras de las ventanas que se ven en el segundo `t` (una por pista de vídeo, la
 * de más arriba encima). `ancho` = ancho del lienzo en px. `solo`: ids de las pistas que tocan (las
 * de la tanda, shared/capas.mjs); sin él, todas.
 */
export function CromosVentana({ p, t, ancho, solo }: { p: Proyecto; t: number; ancho: number; solo?: string[] }) {
  const { w: W, h: H } = FORMATOS[p.formato];
  const kp = ancho / W;
  const pistas = p.pistas.filter((x) => x.tipo === 'video' && !x.oculta && (!solo || solo.includes(x.id))).reverse(); // de abajo arriba
  const out: ReactElement[] = [];
  for (const pista of pistas) {
    const c = p.clips.find((x) => x.pista === pista.id && x.ventana && p.medios[x.medio] && t >= x.start - 1e-6 && t < fin(x) - 1e-6);
    if (!c) continue;
    const local = Math.floor(t * p.fps + 1e-4) / p.fps - c.start;
    out.push(<Cromo key={c.id} c={c} local={local} W={W} H={H} kp={kp} />);
  }
  return out.length ? <>{out}</> : null;
}

/** Pone la ventana flotante (lo de fábrica) en el clip elegido o en el de debajo del cabezal. */
export function ponerVentanaAqui(): boolean {
  const c = clipVideoAqui();
  if (!c) return false;
  cambiar((p) => ({ ...p, clips: p.clips.map((x) => (x.id === c.id ? { ...x, ventana: x.ventana || {} } : x)) }), { seleccion: [c.id] });
  return true;
}

/** Miniatura del panel: la escena entra en una ventana sobre grafito. */
export function MuestraVentana({ t, lado }: { t: number; lado: number }) {
  const v = cfgVentana({ ventana: { url: 'tu-web.com', tam: 0.78 } } as Clip)!;
  const e = estadoVentana(t, 3, v, lado, lado);
  const C = e.contenido;
  return (
    <div className="muestra-efecto" style={{ width: '100%', aspectRatio: '1', background: '#1C1C1F', position: 'relative', overflow: 'hidden' }}>
      <div
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          width: lado,
          height: lado,
          transformOrigin: '0 0',
          transform: `translate(${C.x}px, ${C.y}px) scale(${e.escala})`,
          clipPath: `inset(0 round 0 0 ${e.geo.radio / e.geo.escala}px ${e.geo.radio / e.geo.escala}px)`,
          opacity: e.a,
          overflow: 'hidden',
        }}
      >
        <div className="escena">
          <div className="escena-ventana" />
          <div className="escena-persona">
            <div className="cabeza" />
            <div className="cuerpo" />
          </div>
        </div>
      </div>
      <Cromo c={{ id: 'muestra-ventana', medio: '', pista: 'v', start: 0, in: 0, dur: 3, ventana: { url: 'tu-web.com', tam: 0.78 } }} local={t} W={lado} H={lado} kp={1} />
    </div>
  );
}

const NOMBRE_ENTRADA: Record<string, string> = { escala: 'Escala', desliza: 'Desliza', fundido: 'Fundido', lleno: 'Desde lleno', ninguno: 'En seco' };
const NOMBRE_DESDE: Record<string, string> = { abajo: 'Abajo', arriba: 'Arriba', izquierda: 'Izquierda', derecha: 'Derecha' };
const NOMBRE_FONDO: Record<string, string> = { grafito: 'Grafito', desenfoque: 'Desenfocado', color: 'Color', ninguno: 'Lo de debajo' };
const NOMBRE_PUNTOS: Record<string, string> = { gris: 'Grises', acento: 'Acento', mac: 'macOS' };

function Desl({ etq, valor, min, max, paso, fmt, poner, fabrica }: { etq: string; valor: number; min: number; max: number; paso: number; fmt: (v: number) => string; poner: (v: number) => void; fabrica: number }) {
  return (
    <label className="campo" title="Doble clic: el de fábrica">
      <span>{etq}</span>
      <input type="range" min={min} max={max} step={paso} value={valor} onChange={(e) => poner(Number(e.target.value))} onDoubleClick={() => poner(fabrica)} />
      <span className="valor">{fmt(valor)}</span>
    </label>
  );
}

/** Inspector de un clip de vídeo o imagen: su ventana flotante. */
export function EditorVentana({ clip }: { clip: Clip }) {
  const v = cfgVentana(clip);
  const editar = (cambios: Partial<Ventana> | null) =>
    cambiar((p) => ({ ...p, clips: p.clips.map((x) => (x.id === clip.id ? (cambios === null ? (({ ventana: _v, ...r }) => r)(x) : { ...x, ventana: { ...(x.ventana || {}), ...cambios } }) : x)) }));
  const D = VENTANA_DEFECTO;
  return (
    <>
      <h4 className="seccion-editor">Ventana flotante</h4>
      <label className="casilla" title="El clip encogido dentro de una ventana de navegador, sobre un fondo">
        <input type="checkbox" checked={!!v} onChange={(e) => editar(e.target.checked ? {} : null)} /> Dentro de una ventana
      </label>
      {v && (
        <>
          <label className="casilla">
            <input type="checkbox" checked={v.barra} onChange={(e) => editar({ barra: e.target.checked })} /> Barra con los tres puntos
          </label>
          {v.barra && (
            <>
              <label className="campo campo-texto">
                <span>URL</span>
                <input value={clip.ventana?.url ?? ''} placeholder="(sin URL)" onChange={(e) => editar({ url: e.target.value })} />
              </label>
              <span className="etiqueta-mini">Puntos</span>
              <Opciones valor={v.puntos} opciones={PUNTOS_VENTANA} nombres={NOMBRE_PUNTOS} poner={(x) => editar({ puntos: x as Ventana['puntos'] })} />
              <FilaColor titulo="Barra" valor={clip.ventana?.colorBarra} defecto={D.colorBarra} poner={(x) => editar({ colorBarra: x })} />
              <FilaColor titulo="URL" valor={clip.ventana?.colorTexto} defecto={D.colorTexto} poner={(x) => editar({ colorTexto: x })} />
              {v.puntos === 'acento' && <FilaColor titulo="Acento" valor={clip.ventana?.acento} defecto={D.acento} poner={(x) => editar({ acento: x })} />}
            </>
          )}
          <Desl etq="Tamaño" valor={v.tam} min={0.2} max={1} paso={0.01} fmt={(x) => `${Math.round(x * 100)} %`} poner={(x) => editar({ tam: x })} fabrica={D.tam} />
          <Desl etq="Horizontal" valor={v.x} min={-0.5} max={0.5} paso={0.005} fmt={(x) => `${Math.round(x * 100)}`} poner={(x) => editar({ x })} fabrica={0} />
          <Desl etq="Vertical" valor={v.y} min={-0.5} max={0.5} paso={0.005} fmt={(x) => `${Math.round(x * 100)}`} poner={(x) => editar({ y: x })} fabrica={0} />
          <Desl etq="Esquinas" valor={v.radio} min={0} max={80} paso={1} fmt={(x) => `${x} px`} poner={(x) => editar({ radio: x })} fabrica={D.radio} />
          <Desl etq="Sombra" valor={v.sombra} min={0} max={2} paso={0.05} fmt={(x) => `${Math.round(x * 100)} %`} poner={(x) => editar({ sombra: x })} fabrica={D.sombra} />

          <span className="etiqueta-mini">Fondo</span>
          <Opciones valor={v.fondo} opciones={FONDOS_VENTANA} nombres={NOMBRE_FONDO} poner={(x) => editar({ fondo: x as Ventana['fondo'] })} />
          {v.fondo === 'color' && <FilaColor valor={clip.ventana?.color} defecto={D.color} poner={(x) => editar({ color: x })} />}
          {v.fondo === 'desenfoque' && (
            <>
              <Desl etq="Desenfoque" valor={v.desenfoque} min={2} max={120} paso={1} fmt={(x) => `${x} px`} poner={(x) => editar({ desenfoque: x })} fabrica={D.desenfoque} />
              <Desl etq="Oscurece" valor={v.oscurece} min={0} max={0.9} paso={0.01} fmt={(x) => `${Math.round(x * 100)} %`} poner={(x) => editar({ oscurece: x })} fabrica={D.oscurece} />
            </>
          )}

          {(['entra', 'sale'] as const).map((lado) => (
            <div key={lado}>
              <span className="etiqueta-mini">{lado === 'entra' ? 'Entra' : 'Sale'}</span>
              <Opciones valor={v[lado].tipo} opciones={TIPOS_ENTRADA_VENTANA} nombres={NOMBRE_ENTRADA} poner={(x) => editar({ [lado]: { ...v[lado], tipo: x } })} />
              {v[lado].tipo === 'desliza' && <Opciones valor={v[lado].desde} opciones={['abajo', 'arriba', 'izquierda', 'derecha']} nombres={NOMBRE_DESDE} poner={(x) => editar({ [lado]: { ...v[lado], desde: x } })} />}
              {v[lado].tipo !== 'ninguno' && (
                <Desl etq="Dura" valor={v[lado].dur} min={0.08} max={2} paso={0.01} fmt={(x) => `${x.toFixed(2)} s`} poner={(x) => editar({ [lado]: { ...v[lado], dur: x } })} fabrica={D[lado].dur} />
              )}
            </div>
          ))}
          <p className="ayuda">Dentro va el clip tal cual se ve a pantalla completa (con su encuadre, color y desenfoques). «Desde lleno»: empieza a pantalla completa y se encoge hasta la ventana.</p>
        </>
      )}
    </>
  );
}
