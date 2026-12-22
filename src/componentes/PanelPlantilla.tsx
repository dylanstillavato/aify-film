import { useEffect, useState } from 'react';
import { aplicarPlantilla, borrarPlantilla, crearPlantilla, editarEstilo, guardarEnPlantilla } from '../acciones';
import { cambiar, useEstado } from '../estado';
import type { EstiloTexto, Plantilla } from '../tipos';
import { GaleriaSubtitulos } from './GaleriaSubtitulos';
import { RECOMENDADAS, useFuentesMac } from './EditorBloque';
import { SelectorColor } from './SelectorColor';

let cache: { global: string[]; plantillas: Plantilla[] } | null = null;
export async function cargarPlantillas() {
  if (!cache) cache = await window.film2.plantillas();
  return cache;
}

/** La «Sistema» de CapCut: la letra del propio dispositivo, en Mac y iPhone SF Pro (variable, todos los pesos). */
export const SISTEMA = { fuente: 'Sistema', archivoFuente: '/System/Library/Fonts/SFNS.ttf' };

/** Editor de un estilo de texto. Sin `editar`, cambia el de la pista (`rol`) del proyecto. */
export function EditorEstilo({ rol, e, editar }: { rol: 'subtitulo' | 'titulo'; e: EstiloTexto; editar?: (c: Partial<EstiloTexto>) => void }) {
  const ed = editar || ((c: Partial<EstiloTexto>) => editarEstilo(rol, c));
  const fuentesMac = useFuentesMac();
  const caso = e.mayusculas ? 'mayus' : e.minusculas ? 'minus' : 'normal';
  return (
    <div className="editor-estilo">
      <label className="campo campo-texto">
        <span>Fuente</span>
        <select value={e.fuente} style={{ fontFamily: `"${e.fuente}"` }} onChange={(x) => ed(x.target.value === SISTEMA.fuente ? SISTEMA : { fuente: x.target.value, archivoFuente: null })}>
          {e.fuente !== SISTEMA.fuente && !RECOMENDADAS.includes(e.fuente) && !fuentesMac.includes(e.fuente) && <option value={e.fuente}>{e.fuente}</option>}
          <option value={SISTEMA.fuente}>Sistema (la de CapCut)</option>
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
      </label>
      <div className="segmentado" title="Mayúsculas o minúsculas">
        <button className={caso === 'normal' ? 'activo' : ''} onClick={() => ed({ mayusculas: false, minusculas: false })}>Normal</button>
        <button className={caso === 'mayus' ? 'activo' : ''} onClick={() => ed({ mayusculas: true, minusculas: false })}>MAYÚSCULAS</button>
        <button className={caso === 'minus' ? 'activo' : ''} onClick={() => ed({ mayusculas: false, minusculas: true })}>minúsculas</button>
      </div>
      <label className="campo">
        <span>Tamaño</span>
        <input type="range" min={14} max={240} step={1} value={e.tamano} onChange={(x) => ed({ tamano: Number(x.target.value) })} />
        <span className="valor">{Math.round(e.tamano)}</span>
      </label>
      <label className="campo">
        <span>Altura</span>
        <input type="range" min={0.05} max={0.95} step={0.01} value={e.posicionY} onChange={(x) => ed({ posicionY: Number(x.target.value) })} />
        <span className="valor">{Math.round(e.posicionY * 100)}%</span>
      </label>
      <div className="fila-colores">
        <label>
          Color <SelectorColor value={e.color} onChange={(hex) => ed({ color: hex })} />
        </label>
        <label>
          Destacado <SelectorColor value={e.colorDestacado || e.color} onChange={(hex) => ed({ colorDestacado: hex })} />
        </label>
      </div>
      <div className="fila-casillas">
        <label>
          <input type="checkbox" checked={e.negrita !== false} onChange={(x) => ed({ negrita: x.target.checked })} /> Negrita
        </label>
        <label>
          <input type="checkbox" checked={!!e.caja} onChange={(x) => ed({ caja: x.target.checked ? { color: '#000000', opacidad: 0.55 } : null })} /> Caja
        </label>
        <label>
          <input type="checkbox" checked={!!e.caja?.franja} onChange={(x) => ed({ caja: x.target.checked ? { color: '#000000', opacidad: 0.5, franja: true } : null })} /> Franja (Snapchat)
        </label>
        <label>
          <input type="checkbox" checked={!!e.cursiva} onChange={(x) => ed({ cursiva: x.target.checked })} /> Cursiva
        </label>
        <label>
          <input type="checkbox" checked={!!e.contorno} onChange={(x) => ed({ contorno: x.target.checked ? { color: '#000000', grosor: 4 } : null })} /> Contorno
        </label>
        <label>
          <input type="checkbox" checked={e.sombra} onChange={(x) => ed({ sombra: x.target.checked })} /> Sombra
        </label>
        <label>
          <input type="checkbox" checked={e.brillo} onChange={(x) => ed({ brillo: x.target.checked })} /> Brillo
        </label>
      </div>
      {e.caja && (
        <>
          <div className="fila-colores">
            <label>
              Color de la caja <SelectorColor value={e.caja.color} onChange={(hex) => ed({ caja: { ...e.caja!, color: hex } })} />
            </label>
          </div>
          <label className="campo" title="Doble clic: 55 %">
            <span>Opacidad de la caja</span>
            <input type="range" min={0} max={1} step={0.01} value={e.caja.opacidad} onChange={(x) => ed({ caja: { ...e.caja!, opacidad: Number(x.target.value) } })} onDoubleClick={() => ed({ caja: { ...e.caja!, opacidad: 0.55 } })} />
            <span className="valor">{Math.round(e.caja.opacidad * 100)}%</span>
          </label>
        </>
      )}
      {e.contorno && (
        <>
          <label className="campo">
            <span>Trazo</span>
            <input type="range" min={0.5} max={16} step={0.5} value={e.contorno.grosor} onChange={(x) => ed({ contorno: { ...e.contorno!, grosor: Number(x.target.value) } })} />
            <span className="valor">{e.contorno.grosor}</span>
          </label>
          <div className="fila-colores">
            <label>
              Color del trazo <SelectorColor value={e.contorno.color} onChange={(hex) => ed({ contorno: { ...e.contorno!, color: hex } })} />
            </label>
          </div>
        </>
      )}
      <label className="campo">
        <span>Letras</span>
        <input type="range" min={-0.08} max={0.2} step={0.005} value={e.espaciado ?? 0} onChange={(x) => ed({ espaciado: Number(x.target.value) })} />
        <span className="valor">{Math.round((e.espaciado ?? 0) * 100)}</span>
      </label>
      <label className="campo">
        <span>Destacadas</span>
        <input type="range" min={1} max={2.5} step={0.05} value={e.escalaDestacado ?? 1.12} onChange={(x) => ed({ escalaDestacado: Number(x.target.value) })} />
        <span className="valor">{Math.round((e.escalaDestacado ?? 1.12) * 100)}%</span>
      </label>
      {rol === 'subtitulo' && (
        <label className="fila-casillas">
          <input type="checkbox" checked={!!e.sinBroll} onChange={(x) => ed({ sinBroll: x.target.checked })} /> Sin subtítulos sobre el B-roll
        </label>
      )}
      <label className="campo campo-texto">
        <span>Animación</span>
        <select value={e.animacion || 'ninguna'} onChange={(x) => ed({ animacion: x.target.value as EstiloTexto['animacion'] })}>
          <option value="ninguna">Sin animación</option>
          <option value="pop">Pop al entrar</option>
          <option value="karaoke">Karaoke (lo que falta, apagado)</option>
          <option value="pop-karaoke">Pop + karaoke</option>
        </select>
      </label>
    </div>
  );
}

export function PanelPlantilla() {
  const proyecto = useEstado((e) => e.proyecto);
  const [datos, setDatos] = useState(cache);
  useEffect(() => {
    cargarPlantillas().then(setDatos);
  }, []);
  const actual = datos?.plantillas.find((p) => p.id === proyecto.plantilla);
  const recargar = () => {
    cache = null;
    cargarPlantillas().then(setDatos);
  };
  const [nueva, setNueva] = useState('');
  const [aviso, setAviso] = useState<string | null>(null);
  const [borrando, setBorrando] = useState<string | null>(null);

  return (
    <div className="panel-plantilla">
      {/* Con algo seleccionado, primero la plantilla de ese tramo (antes estaba en el panel Clip). */}
      {actual && <GuardarEnPlantilla id={actual.id} nombre={actual.nombre} alGuardar={recargar} />}
      <div className="guardar-plantilla">
        <label className="campo campo-texto">
          <span>Nueva</span>
          <input type="text" placeholder="Nombre de la plantilla" value={nueva} onChange={(e) => setNueva(e.target.value)} />
        </label>
        <button
          className="boton-sec"
          disabled={!nueva.trim()}
          title="Guarda el estilo de este montaje (subtítulos, gancho, color, sonidos, música) como plantilla nueva"
          onClick={async () => {
            try {
              await crearPlantilla(nueva.trim());
              setAviso(`Plantilla «${nueva.trim()}» guardada y puesta en este montaje.`);
              setNueva('');
              recargar();
            } catch (e: any) {
              setAviso(`No se pudo guardar: ${e?.message || e}`);
            }
          }}
        >
          Guardar como plantilla nueva
        </button>
        {aviso && <div className="aviso">{aviso}</div>}
      </div>
      <p className="ayuda">Una plantilla solo pone el texto: el estilo de los subtítulos y títulos, en todo el vídeo. No toca la música, los sonidos ni el color.</p>
      <div className="lista-plantillas">
        {datos?.plantillas.filter((pl) => pl.tipo !== 'estilo').map((pl) => (
          <div key={pl.id} className="fila-plantilla" style={{ display: 'flex', alignItems: 'stretch', gap: 4 }}>
          <button className={`plantilla${pl.id === proyecto.plantilla ? ' activa' : ''}`} style={{ flex: 1 }} onClick={async () => {
            setAviso(null);
            const r: any = await aplicarPlantilla(pl, datos.global);
            if (r && r.ok === false && r.motivo) setAviso(r.motivo);
          }}>
            <span className="muestra" style={{ color: pl.subtitulos.color, background: pl.subtitulos.caja?.color || '#222', fontFamily: pl.subtitulos.fuente }}>
              Aa
            </span>
            <span>
              <b>{pl.nombre}</b>
              <br />
              <span className="tenue mini">
                {pl.formato} · {pl.subtitulos.modo === 'palabra' ? 'palabra a palabra' : pl.subtitulos.modo === 'frase' ? 'por frase' : `de ${pl.subtitulos.palabras} en ${pl.subtitulos.palabras}`}
                {pl.look ? ' · con color' : ''}
              </span>
            </span>
          </button>
          <button
            className="boton-sec mini"
            title={borrando === pl.id ? 'Pulsa otra vez para borrarla (queda una copia del archivo en userData/copias)' : 'Borrar esta plantilla'}
            onClick={async () => {
              if (borrando !== pl.id) return setBorrando(pl.id);
              setBorrando(null);
              try {
                await borrarPlantilla(pl.id);
                setAviso(`Plantilla «${pl.nombre}» borrada.`);
                recargar();
              } catch (e: any) {
                setAviso(`No se pudo borrar: ${e?.message || e}`);
              }
            }}
          >
            {borrando === pl.id ? '¿Borrar?' : '×'}
          </button>
          </div>
        ))}
      </div>
      {proyecto.plantilla && (
        <button className="boton-sec" onClick={() => cambiar((p) => ({ ...p, plantilla: null, reglasIA: datos?.global || [] }))}>
          Quitar plantilla (deja los estilos)
        </button>
      )}

      <h4>Subtítulos (T1)</h4>
      <EditorEstilo rol="subtitulo" e={proyecto.estilos.subtitulo} />
      <h4>Títulos (T2)</h4>
      <EditorEstilo rol="titulo" e={proyecto.estilos.titulo} />

      <h4>Música</h4>
      <label className="interruptor">
        <input type="checkbox" checked={proyecto.ducking !== false} onChange={(e) => cambiar((p) => ({ ...p, ducking: e.target.checked }))} />
        Bajar la música cuando se habla (A2 bajo A1)
      </label>
      {actual?.sfx && <p className="ayuda">{actual.sfx}</p>}

      {!!proyecto.reglasIA?.length && (
        <>
          <h4>Reglas para la IA</h4>
          <ul className="notas">
            {proyecto.reglasIA.map((r, i) => (
              <li key={i}>{r}</li>
            ))}
          </ul>
        </>
      )}

      <GaleriaSubtitulos />
    </div>
  );
}

/** Guarda el estilo de este montaje en su plantilla, para los próximos vídeos. */
function GuardarEnPlantilla({ id, nombre, alGuardar }: { id: string; nombre: string; alGuardar: () => void }) {
  const [aviso, setAviso] = useState<string | null>(null);
  return (
    <div className="guardar-plantilla">
      <button
        className="boton-sec"
        title="Subtítulos, gancho, look, sonidos de cada momento, ducking y música de este montaje pasan a la plantilla"
        onClick={async () => {
          try {
            await guardarEnPlantilla(id);
            alGuardar();
            setAviso(`Guardado en «${nombre}». Los próximos vídeos con esta plantilla saldrán así.`);
          } catch (e: any) {
            setAviso(`No se pudo guardar: ${e?.message || e}`);
          }
        }}
      >
        Guardar este estilo en «{nombre}»
      </button>
      {aviso && <div className="aviso">{aviso}</div>}
    </div>
  );
}
