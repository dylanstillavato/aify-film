// Marcador de la semana: HUD pequeño en una esquina (etiqueta, valor, objetivo y barra) cuyo
// valor cambia en sus claves con una cuenta, un pulso suave y un destello del color de acento.
// La matemática está en shared/marcador.mjs; aquí se pinta (igual en el visor y en la captura de
// la exportación) y se edita en el Inspector.
import type { Clip, Grafico } from '../tipos';
import { FORMATOS } from '../../shared/modelo.mjs';
import { COLORES_MARCADOR, DATOS_MARCADOR, ENTRADAS_MARCADOR, ESQUINAS_MARCADOR, estadoMarcador, leerClavesMarcador, numMarcador, presenciaMarcador } from '../../shared/marcador.mjs';
import { CURVAS_CONTADOR, NOMBRE_CURVA } from '../../shared/contador.mjs';
import { proyectoPintado } from './Documental';
import { reloj } from '../estado';
import { CampoTexto, Casilla, Desl, FilaColor, Opciones, SelectorFuente, segundoAqui } from './CamposGrafico';

const SF = '-apple-system, "SF Pro Display", "SF Pro Text", system-ui, "Helvetica Neue", Helvetica, Arial, sans-serif';

function rgba(hex: string, a: number) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex).trim());
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/** Segundo local ajustado al principio de su fotograma (como la exportación); `fps` 0 = sin ajustar. */
export function localDeFotograma(c: Clip, local: number, fps?: number) {
  const f = fps === undefined ? proyectoPintado().fps || 25 : fps;
  if (!f) return local;
  return Math.floor((local + c.start) * f + 1e-4) / f - c.start;
}

/** Alto del lienzo para un ancho (el formato del proyecto que se pinta). */
export function altoLienzo(ancho: number) {
  const f = FORMATOS[proyectoPintado().formato] || { w: 16, h: 9 };
  return (ancho * f.h) / f.w;
}

type Props = { c: Clip; local: number; ancho: number; alto?: number; fps?: number };

export function Marcador({ c, local: local0, ancho, alto: alto0, fps }: Props) {
  const g = c.grafico as Grafico;
  const d = g.datos;
  if (d.visible === 'no') return null;
  const alto = alto0 ?? altoLienzo(ancho);
  const local = localDeFotograma(c, local0, fps);
  const pres = presenciaMarcador(local, c.dur, d);
  if (pres.a <= 0.001) return null;
  const e = estadoMarcador(local, d);
  const k = (Math.min(ancho, alto) / 1080) * (g.escala ?? 1);
  const n = (key: string, def: number) => numMarcador(d, key, def);
  const fondo = g.fondo || COLORES_MARCADOR.fondo;
  const texto = g.color || COLORES_MARCADOR.texto;
  const acento = g.acento || COLORES_MARCADOR.acento;
  const fuente = g.fuente ? `"${g.fuente}", ${SF}` : SF;
  const esquina = ESQUINAS_MARCADOR.includes(d.esquina) ? d.esquina : 'arriba-dcha';
  const mx = (n('margenX', 3.5) / 100) * ancho;
  const my = (n('margenY', 5) / 100) * alto;
  const w = n('ancho', 300) * k;
  const tv = n('tamValor', 54) * k;
  const te = n('tamEtiqueta', 19) * k;
  const pos: React.CSSProperties = { position: 'absolute', [esquina.startsWith('arriba') ? 'top' : 'bottom']: my, [esquina.endsWith('dcha') ? 'right' : 'left']: mx };
  const origen = `${esquina.endsWith('dcha') ? '100%' : '0%'} ${esquina.startsWith('arriba') ? '0%' : '100%'}`;
  const brillo = e.destello;
  return (
    <div className="efecto-lleno">
      <div
        style={{
          ...pos,
          width: w,
          boxSizing: 'border-box',
          padding: `${16 * k}px ${20 * k}px ${18 * k}px`,
          borderRadius: n('radio', 16) * k,
          background: rgba(fondo, Math.max(0, Math.min(1, n('opacidad', 0.9)))),
          boxShadow: `0 ${8 * k}px ${26 * k}px rgba(0,0,0,0.38), inset 0 0 0 ${Math.max(1, k)}px rgba(255,255,255,0.07)${brillo > 0.01 ? `, 0 0 ${34 * k * brillo}px ${12 * k * brillo}px ${rgba(acento, 0.55 * brillo)}` : ''}`,
          fontFamily: fuente,
          color: texto,
          opacity: pres.a,
          transform: `translateX(${pres.dx * k}px) scale(${pres.escala * (1 + e.pulso * 0.35)})`,
          transformOrigin: origen,
          lineHeight: 1,
        }}
      >
        {d.verEtiqueta !== 'no' && d.etiqueta && (
          <div style={{ fontSize: te, fontWeight: 650, letterSpacing: '0.12em', textTransform: 'uppercase', opacity: 0.62, marginBottom: 10 * k, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'clip' }}>{d.etiqueta}</div>
        )}
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 * k, whiteSpace: 'nowrap' }}>
          <span
            style={{
              display: 'inline-block',
              fontSize: tv,
              fontWeight: 800,
              letterSpacing: '-0.02em',
              fontVariantNumeric: 'tabular-nums',
              transform: `scale(${1 + e.pulso})`,
              transformOrigin: '0% 80%',
              color: brillo > 0.01 ? mezclar(texto, acento, brillo) : texto,
              textShadow: brillo > 0.01 ? `0 0 ${18 * k * brillo}px ${rgba(acento, 0.8 * brillo)}` : undefined,
            }}
          >
            {e.texto}
          </span>
          {d.verObjetivo !== 'no' && (
            <span style={{ fontSize: tv * 0.46, fontWeight: 650, opacity: 0.5, fontVariantNumeric: 'tabular-nums' }}>
              {d.separador ?? '/'}
              {e.textoObjetivo}
            </span>
          )}
        </div>
        {d.verBarra !== 'no' && (
          <div style={{ marginTop: 14 * k, height: 8 * k, borderRadius: 8 * k, background: 'rgba(255,255,255,0.12)', overflow: 'hidden' }}>
            <div style={{ width: `${e.progreso * 100}%`, height: '100%', borderRadius: 8 * k, background: acento, boxShadow: brillo > 0.01 ? `0 0 ${12 * k * brillo}px ${rgba(acento, brillo)}` : undefined, filter: brillo > 0.01 ? `brightness(${1 + 0.35 * brillo})` : undefined }} />
          </div>
        )}
      </div>
    </div>
  );
}

/** Mezcla dos colores #rrggbb (u = 0 → a, 1 → b). */
function mezclar(a: string, b: string, u: number) {
  const pa = /^#?([0-9a-f]{6})$/i.exec(a);
  const pb = /^#?([0-9a-f]{6})$/i.exec(b);
  if (!pa || !pb) return a;
  const x = parseInt(pa[1], 16);
  const y = parseInt(pb[1], 16);
  const c = (s: number) => Math.round(((x >> s) & 255) * (1 - u) + ((y >> s) & 255) * u);
  return `rgb(${c(16)},${c(8)},${c(0)})`;
}

/** Miniatura del panel: el marcador sube de 2 a 3 sobre la escena de ejemplo. */
export function MuestraMarcador({ t, lado }: { t: number; lado: number }) {
  const datos = { ...DATOS_MARCADOR, valor: '2', objetivo: '5', claves: JSON.stringify([{ t: 1, v: 3 }]), margenX: '6', margenY: '8' };
  const c: Clip = { id: 'muestra-marcador', medio: '', pista: 'g', start: 0, in: 0, dur: 3.2, grafico: { tipo: 'marcador', datos, escala: 2.3 } };
  return (
    <div className="muestra-efecto" style={{ width: '100%', aspectRatio: '1' }}>
      <div className="escena">
        <div className="escena-ventana" />
        <div className="escena-persona" style={{ transform: 'translateX(-18%)' }}>
          <div className="cabeza" />
          <div className="cuerpo" />
        </div>
      </div>
      <Marcador c={c} local={t} ancho={lado} alto={lado} fps={0} />
    </div>
  );
}

const NOMBRE_ESQUINA: Record<string, string> = { 'arriba-izq': '↖ Arriba izq.', 'arriba-dcha': '↗ Arriba dcha.', 'abajo-izq': '↙ Abajo izq.', 'abajo-dcha': '↘ Abajo dcha.' };
const NOMBRE_ENTRADA: Record<string, string> = { fundido: 'Fundido', desliza: 'Desliza', pop: 'Pop', ninguna: 'En seco' };

type Clave = { t: number; v: number };

export function EditorMarcador({ c, editar }: { c: Clip; editar: (cambios: Partial<Grafico>) => void }) {
  const g = c.grafico!;
  const d = g.datos;
  const fab = DATOS_MARCADOR as Record<string, string>;
  const poner = (x: Record<string, string>) => editar({ datos: x });
  const claves = leerClavesMarcador(d) as Clave[];
  const ponerClaves = (ks: Clave[]) => poner({ claves: JSON.stringify([...ks].sort((a, b) => a.t - b.t)) });
  const aqui = () => segundoAqui(reloj.get().t, c.start, c.dur);
  return (
    <div className="editor-tarjeta">
      <h4 className="seccion-editor">Marcador</h4>
      <Casilla d={d} poner={poner} k="visible" etq="Se ve" ayuda="Quítalo para dejar el clip sin que se vea" />
      <CampoTexto etq="Etiqueta" valor={d.etiqueta ?? ''} placeholder="(sin etiqueta)" poner={(v) => poner({ etiqueta: v })} />
      <label className="campo campo-texto">
        <span>Al empezar</span>
        <input type="number" step={1} value={d.valor ?? '0'} onChange={(e) => poner({ valor: e.target.value })} />
      </label>
      <label className="campo campo-texto">
        <span>Objetivo</span>
        <input type="number" step={1} value={d.objetivo ?? ''} onChange={(e) => poner({ objetivo: e.target.value })} />
      </label>
      <CampoTexto etq="Separador" valor={d.separador ?? '/'} poner={(v) => poner({ separador: v })} />

      <h4 className="seccion-editor">Cambios de valor</h4>
      <p className="ayuda">En cada segundo (desde el principio del clip) el marcador pasa al valor nuevo: cuenta, da un pulso y un destello. Pon el cabezal donde pasa y pulsa «Aquí».</p>
      {claves.map((kv, i) => (
        <div key={i} className="linea-tarjeta-fila" style={{ marginBottom: 5 }}>
          <span className="etiqueta-mini">a los</span>
          <input type="number" step={0.04} min={0} value={kv.t} title="Segundo del clip" onChange={(e) => ponerClaves(claves.map((x, j) => (j === i ? { ...x, t: Math.max(0, Number(e.target.value) || 0) } : x)))} />
          <span className="etiqueta-mini">s pasa a</span>
          <input type="number" step={1} value={kv.v} onChange={(e) => ponerClaves(claves.map((x, j) => (j === i ? { ...x, v: Number(e.target.value) || 0 } : x)))} />
          <button className="boton-sec mini" title="En el cabezal" onClick={() => ponerClaves(claves.map((x, j) => (j === i ? { ...x, t: aqui() } : x)))}>
            Aquí
          </button>
          <button className="boton-sec mini" title="Quitar" onClick={() => ponerClaves(claves.filter((_, j) => j !== i))}>
            ✕
          </button>
        </div>
      ))}
      <div className="fila-botones">
        <button className="boton-sec" onClick={() => ponerClaves([...claves, { t: aqui(), v: (claves.length ? claves[claves.length - 1].v : numMarcador(d, 'valor', 0)) + 1 }])}>
          + Sube uno en el cabezal
        </button>
      </div>
      <Desl d={d} fab={fab} poner={poner} etq="Cuenta" k="durCuenta" min={0.05} max={3} paso={0.05} fmt={(v) => `${v.toFixed(2)} s`} ayuda="Cuánto tarda en contar hasta el valor nuevo" />
      <span className="etiqueta-mini">Curva de la cuenta</span>
      <Opciones valor={d.curva || 'rapida'} opciones={CURVAS_CONTADOR} nombres={NOMBRE_CURVA} poner={(v) => poner({ curva: v })} />
      <Casilla d={d} poner={poner} k="pulso" etq="Pulso suave al cambiar" />
      <Casilla d={d} poner={poner} k="destello" etq="Destello de acento al subir" />

      <h4 className="seccion-editor">Qué se ve</h4>
      <Casilla d={d} poner={poner} k="verEtiqueta" etq="Etiqueta" />
      <Casilla d={d} poner={poner} k="verObjetivo" etq="Objetivo" />
      <Casilla d={d} poner={poner} k="verBarra" etq="Barra de progreso" />

      <h4 className="seccion-editor">Sitio y tamaño</h4>
      <Opciones valor={d.esquina || 'arriba-dcha'} opciones={ESQUINAS_MARCADOR} nombres={NOMBRE_ESQUINA} poner={(v) => poner({ esquina: v })} />
      <Desl d={d} fab={fab} poner={poner} etq="Margen lado" k="margenX" min={0} max={40} paso={0.5} fmt={(v) => `${v} %`} />
      <Desl d={d} fab={fab} poner={poner} etq="Margen alto" k="margenY" min={0} max={40} paso={0.5} fmt={(v) => `${v} %`} />
      <Desl d={d} fab={fab} poner={poner} etq="Ancho" k="ancho" min={160} max={700} paso={5} fmt={(v) => `${v} px`} ayuda="px con el vídeo a 1080" />
      <Desl d={d} fab={fab} poner={poner} etq="Valor" k="tamValor" min={20} max={140} paso={1} fmt={(v) => `${v} px`} />
      <Desl d={d} fab={fab} poner={poner} etq="Etiqueta" k="tamEtiqueta" min={10} max={50} paso={1} fmt={(v) => `${v} px`} />
      <label className="campo">
        <span>Tamaño</span>
        <input type="range" min={0.3} max={2.5} step={0.05} value={g.escala ?? 1} onChange={(e) => editar({ escala: Number(e.target.value) })} onDoubleClick={() => editar({ escala: 1 })} />
        <span className="valor">{Math.round((g.escala ?? 1) * 100)}%</span>
      </label>

      <h4 className="seccion-editor">Letra y color</h4>
      <SelectorFuente valor={g.fuente} poner={(fuente) => editar({ fuente })} />
      <FilaColor titulo="Fondo" valor={g.fondo} defecto={COLORES_MARCADOR.fondo} poner={(fondo) => editar({ fondo })} />
      <FilaColor titulo="Texto" valor={g.color} defecto={COLORES_MARCADOR.texto} poner={(color) => editar({ color })} />
      <FilaColor titulo="Acento (barra y destello)" valor={g.acento} defecto={COLORES_MARCADOR.acento} poner={(acento) => editar({ acento })} />
      <Desl d={d} fab={fab} poner={poner} etq="Esquinas" k="radio" min={0} max={60} paso={1} fmt={(v) => `${v} px`} />
      <Desl d={d} fab={fab} poner={poner} etq="Opacidad" k="opacidad" min={0.2} max={1} paso={0.01} fmt={(v) => `${Math.round(v * 100)} %`} />

      <h4 className="seccion-editor">Entrada y salida</h4>
      <span className="etiqueta-mini">Entra</span>
      <Opciones valor={d.entra || 'fundido'} opciones={ENTRADAS_MARCADOR} nombres={NOMBRE_ENTRADA} poner={(v) => poner({ entra: v })} />
      <Desl d={d} fab={fab} poner={poner} etq="Dura" k="durEntra" min={0.05} max={1.5} paso={0.01} fmt={(v) => `${v.toFixed(2)} s`} />
      <span className="etiqueta-mini">Sale</span>
      <Opciones valor={d.sale || 'fundido'} opciones={ENTRADAS_MARCADOR} nombres={NOMBRE_ENTRADA} poner={(v) => poner({ sale: v })} />
      <Desl d={d} fab={fab} poner={poner} etq="Dura" k="durSale" min={0.05} max={1.5} paso={0.01} fmt={(v) => `${v.toFixed(2)} s`} />
      <p className="ayuda">Estira el clip en la línea de tiempo para que se quede todo el tramo que quieras.</p>
    </div>
  );
}
