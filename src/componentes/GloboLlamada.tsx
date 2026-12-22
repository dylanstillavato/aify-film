// Globo de llamada: aviso del estilo de las notificaciones de iOS con un icono de teléfono, un
// texto («llamando…»), el tiempo de la llamada corriendo y, en su segundo, el estado final
// («demo agendada») con un check del color de acento. La matemática está en shared/llamada.mjs;
// aquí se pinta (igual en el visor y en la captura de la exportación) y se edita.
import type { Clip, Grafico } from '../tipos';
import { COLORES_LLAMADA, DATOS_LLAMADA, ENTRADAS_LLAMADA, estadoLlamada, numLlamada } from '../../shared/llamada.mjs';
import { reloj } from '../estado';
import { altoLienzo, localDeFotograma } from './Marcador';
import { CampoTexto, Casilla, Desl, FilaColor, Opciones, SelectorFuente, segundoAqui } from './CamposGrafico';
import { FORMAS_ICONO } from './TarjetaFlotante';

const SF = '-apple-system, "SF Pro Display", "SF Pro Text", system-ui, "Helvetica Neue", Helvetica, Arial, sans-serif';
const CHECK = 'M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z';

function rgba(hex: string, a: number) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex).trim());
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

type Props = { c: Clip; local: number; ancho: number; alto?: number; fps?: number };

export function GloboLlamada({ c, local: local0, ancho, alto: alto0, fps }: Props) {
  const g = c.grafico as Grafico;
  const d = g.datos;
  const alto = alto0 ?? altoLienzo(ancho);
  const local = localDeFotograma(c, local0, fps);
  const e = estadoLlamada(local, c.dur, d);
  if (e.a <= 0.001) return null;
  const k = (Math.min(ancho, alto) / 1080) * (g.escala ?? 1);
  const n = (key: string, def: number) => numLlamada(d, key, def);
  const fondo = g.fondo || COLORES_LLAMADA.fondo;
  const texto = g.color || COLORES_LLAMADA.texto;
  const acento = g.acento || COLORES_LLAMADA.acento;
  const fuente = g.fuente ? `"${g.fuente}", ${SF}` : SF;
  const tam = n('tamTexto', 30) * k;
  const w = n('ancho', 620) * k;
  const lado = tam * 2.3; // círculo del icono
  const sombra = Math.max(0, n('sombra', 1));
  const icono = FORMAS_ICONO[d.icono || 'telefono'] || FORMAS_ICONO.telefono;
  const titulo = String(d.titulo ?? '').trim();
  const llamando = String(d.texto ?? '');
  const final = String(d.final ?? '');
  const f = e.final;
  // Los puntos de «llamando…» laten (solo mientras llama).
  const anillo = f < 1 ? 0.5 + 0.5 * Math.sin(e.llamando * Math.PI * 2) : 0;
  return (
    <div className="efecto-lleno">
      <div
        style={{
          position: 'absolute',
          left: (n('x', 50) / 100) * ancho,
          top: (g.y ?? 0.06) * alto,
          width: w,
          transform: `translate(-50%, 0) translate(${e.dx * k}px, ${e.dy * k}px) scale(${e.escala})`,
          transformOrigin: '50% 0%',
          opacity: e.a,
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: tam * 0.6,
            boxSizing: 'border-box',
            padding: `${tam * 0.55}px ${tam * 0.75}px ${tam * 0.55}px ${tam * 0.55}px`,
            borderRadius: n('radio', 38) * k,
            background: rgba(fondo, Math.max(0, Math.min(1, n('opacidad', 0.94)))),
            boxShadow: sombra > 0 ? `0 ${10 * k * sombra}px ${30 * k * sombra}px rgba(0,0,0,${Math.min(0.8, 0.4 * sombra)}), inset 0 0 0 ${Math.max(1, k)}px rgba(255,255,255,0.07)` : `inset 0 0 0 ${Math.max(1, k)}px rgba(255,255,255,0.07)`,
            fontFamily: fuente,
            color: texto,
            lineHeight: 1.1,
          }}
        >
          <div style={{ position: 'relative', flex: 'none', width: lado, height: lado }}>
            <div style={{ position: 'absolute', inset: 0, borderRadius: '50%', background: acento, boxShadow: anillo > 0 ? `0 0 0 ${tam * 0.18 * anillo}px ${rgba(acento, 0.28 * (1 - f))}` : undefined }} />
            <svg width={lado * 0.5} height={lado * 0.5} viewBox="0 0 24 24" style={{ position: 'absolute', left: lado * 0.25, top: lado * 0.25, opacity: 1 - f }}>
              <path d={icono.d} fill="#fff" />
            </svg>
            <svg width={lado * 0.56} height={lado * 0.56} viewBox="0 0 24 24" style={{ position: 'absolute', left: lado * 0.22, top: lado * 0.22, transform: `scale(${e.check})`, opacity: f }}>
              <path d={CHECK} fill="#fff" />
            </svg>
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            {titulo && <div style={{ fontSize: tam * 0.92, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', marginBottom: tam * 0.18 }}>{titulo}</div>}
            <div style={{ position: 'relative', height: tam * 1.2, fontSize: tam, fontWeight: titulo ? 500 : 650 }}>
              <span style={{ position: 'absolute', left: 0, top: 0, whiteSpace: 'nowrap', opacity: (1 - f) * (titulo ? 0.7 : 0.92), transform: `translateY(${-f * tam * 0.5}px)` }}>{llamando}</span>
              {final && f > 0 && (
                <span style={{ position: 'absolute', left: 0, top: 0, whiteSpace: 'nowrap', opacity: f, transform: `translateY(${(1 - f) * tam * 0.5}px)`, color: texto }}>
                  {final}
                </span>
              )}
            </div>
          </div>
          {d.cronometro !== 'no' && (
            <div style={{ flex: 'none', fontSize: tam * 0.86, fontWeight: 600, fontVariantNumeric: 'tabular-nums', color: f > 0 ? acento : texto, opacity: f > 0 ? 1 : 0.6 }}>{e.crono}</div>
          )}
        </div>
      </div>
    </div>
  );
}

/** Miniatura del panel: llama, corre el tiempo y pasa a «demo agendada». */
export function MuestraLlamada({ t, lado }: { t: number; lado: number }) {
  const datos = { ...DATOS_LLAMADA, tLlamada: '0.3', tFinal: '1.9', cronoHasta: '04:12' };
  const c: Clip = { id: 'muestra-llamada', medio: '', pista: 'g', start: 0, in: 0, dur: 3.4, grafico: { tipo: 'llamada', datos, y: 0.1, escala: 1.5 } };
  return (
    <div className="muestra-efecto" style={{ width: '100%', aspectRatio: '1' }}>
      <div className="escena">
        <div className="escena-ventana" />
        <div className="escena-persona">
          <div className="cabeza" />
          <div className="cuerpo" />
        </div>
      </div>
      <GloboLlamada c={c} local={t} ancho={lado} alto={lado} fps={0} />
    </div>
  );
}

const NOMBRE_ENTRADA: Record<string, string> = { arriba: 'Arriba', izquierda: 'Izquierda', derecha: 'Derecha', fundido: 'Fundido' };

export function EditorLlamada({ c, editar }: { c: Clip; editar: (cambios: Partial<Grafico>) => void }) {
  const g = c.grafico!;
  const d = g.datos;
  const fab = DATOS_LLAMADA as Record<string, string>;
  const poner = (x: Record<string, string>) => editar({ datos: x });
  const aqui = () => String(segundoAqui(reloj.get().t, c.start, c.dur));
  return (
    <div className="editor-tarjeta">
      <h4 className="seccion-editor">Textos</h4>
      <CampoTexto etq="Quién" valor={d.titulo ?? ''} placeholder="(sin nombre)" poner={(v) => poner({ titulo: v })} />
      <CampoTexto etq="Mientras llama" valor={d.texto ?? ''} poner={(v) => poner({ texto: v })} />
      <CampoTexto etq="Al final" valor={d.final ?? ''} placeholder="(sin estado final)" poner={(v) => poner({ final: v })} />

      <h4 className="seccion-editor">Tiempos</h4>
      <p className="ayuda">Segundos desde el principio del clip. «Aquí» pone el del cabezal.</p>
      <div className="fila-tiempo">
        <span className="etiqueta-mini">Empieza a contar</span>
        <input type="number" step={0.04} min={0} value={d.tLlamada ?? ''} onChange={(e) => poner({ tLlamada: e.target.value })} />
        <button className="boton-sec mini" onClick={() => poner({ tLlamada: aqui() })}>
          Aquí
        </button>
      </div>
      <div className="fila-tiempo">
        <span className="etiqueta-mini">Pasa al final</span>
        <input type="number" step={0.04} min={0} value={d.tFinal ?? ''} placeholder="nunca" onChange={(e) => poner({ tFinal: e.target.value })} />
        <button className="boton-sec mini" onClick={() => poner({ tFinal: aqui() })}>
          Aquí
        </button>
      </div>
      <Casilla d={d} poner={poner} k="cronometro" etq="Tiempo de llamada" />
      {d.cronometro !== 'no' && (
        <>
          <CampoTexto etq="Empieza en" valor={d.cronoDesde ?? '0'} placeholder="00:00" poner={(v) => poner({ cronoDesde: v })} />
          <CampoTexto etq="Llega a" valor={d.cronoHasta ?? ''} placeholder="(a tiempo real)" poner={(v) => poner({ cronoHasta: v })} />
          <p className="ayuda">Con «Llega a» (p. ej. 12:40), el tiempo corre deprisa hasta esa duración justo cuando pasa al final.</p>
        </>
      )}

      <h4 className="seccion-editor">Letra y color</h4>
      <SelectorFuente valor={g.fuente} poner={(fuente) => editar({ fuente })} />
      <Desl d={d} fab={fab} poner={poner} etq="Texto" k="tamTexto" min={14} max={70} paso={1} fmt={(v) => `${v} px`} />
      <FilaColor titulo="Fondo" valor={g.fondo} defecto={COLORES_LLAMADA.fondo} poner={(fondo) => editar({ fondo })} />
      <FilaColor titulo="Texto" valor={g.color} defecto={COLORES_LLAMADA.texto} poner={(color) => editar({ color })} />
      <FilaColor titulo="Acento (icono y check)" valor={g.acento} defecto={COLORES_LLAMADA.acento} poner={(acento) => editar({ acento })} />

      <h4 className="seccion-editor">Forma</h4>
      <Desl d={d} fab={fab} poner={poner} etq="Ancho" k="ancho" min={300} max={1000} paso={5} fmt={(v) => `${v} px`} />
      <Desl d={d} fab={fab} poner={poner} etq="Esquinas" k="radio" min={0} max={80} paso={1} fmt={(v) => `${v} px`} />
      <Desl d={d} fab={fab} poner={poner} etq="Opacidad" k="opacidad" min={0.2} max={1} paso={0.01} fmt={(v) => `${Math.round(v * 100)} %`} />
      <Desl d={d} fab={fab} poner={poner} etq="Sombra" k="sombra" min={0} max={2} paso={0.05} fmt={(v) => `${Math.round(v * 100)} %`} />

      <h4 className="seccion-editor">Entrada y salida</h4>
      <span className="etiqueta-mini">Entra</span>
      <Opciones valor={d.entra || 'arriba'} opciones={ENTRADAS_LLAMADA} nombres={NOMBRE_ENTRADA} poner={(v) => poner({ entra: v })} />
      <Desl d={d} fab={fab} poner={poner} etq="Dura" k="durEntra" min={0.05} max={1.5} paso={0.01} fmt={(v) => `${v.toFixed(2)} s`} />
      <span className="etiqueta-mini">Sale</span>
      <Opciones valor={d.sale || 'arriba'} opciones={ENTRADAS_LLAMADA} nombres={NOMBRE_ENTRADA} poner={(v) => poner({ sale: v })} />
      <Desl d={d} fab={fab} poner={poner} etq="Dura" k="durSale" min={0.05} max={1.5} paso={0.01} fmt={(v) => `${v.toFixed(2)} s`} />

      <h4 className="seccion-editor">Sitio</h4>
      <Desl d={d} fab={fab} poner={poner} etq="Horizontal" k="x" min={5} max={95} paso={0.5} fmt={(v) => `${v} %`} ayuda="Centro del globo (% del ancho)" />
      <label className="campo">
        <span>Altura</span>
        <input type="range" min={0} max={0.95} step={0.005} value={g.y ?? 0.06} onChange={(e) => editar({ y: Number(e.target.value) })} onDoubleClick={() => editar({ y: 0.06 })} />
        <span className="valor">{Math.round((g.y ?? 0.06) * 100)}%</span>
      </label>
      <label className="campo">
        <span>Tamaño</span>
        <input type="range" min={0.3} max={2.5} step={0.05} value={g.escala ?? 1} onChange={(e) => editar({ escala: Number(e.target.value) })} onDoubleClick={() => editar({ escala: 1 })} />
        <span className="valor">{Math.round((g.escala ?? 1) * 100)}%</span>
      </label>
    </div>
  );
}
