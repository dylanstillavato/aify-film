// «Seguir la cara» en Gráficos → Efectos (grupo Encuadre). No es un clip de gráficos: pone
// keyframes de posición en los clips de vídeo (como siempre, acciones.seguirCara) sobre los
// clips de vídeo seleccionados o, si no hay ninguno, en los de la pista de vídeo principal.
// Solo mira dónde hay una cara, no quién es.
import { useEffect, useState } from 'react';
import { quitarSeguimientoCara, seguirCara, seguirCaraEnTodos } from '../acciones';
import { useEstado } from '../estado';

/** Miniatura: la cara se mueve por el plano y el encuadre la sigue con zoom. */
function MuestraSeguir({ activa }: { activa: boolean }) {
  const [t, setT] = useState(0.9);
  useEffect(() => {
    if (!activa) {
      setT(0.9);
      return;
    }
    let vivo = true;
    const t0 = performance.now();
    let ultimo = 0;
    const paso = (ahora: number) => {
      if (!vivo) return;
      requestAnimationFrame(paso);
      if (ahora - ultimo < 33) return;
      ultimo = ahora;
      setT((ahora - t0) / 1000);
    };
    requestAnimationFrame(paso);
    return () => {
      vivo = false;
    };
  }, [activa]);
  // La persona va de un lado a otro; la cámara (zoom 160 %) la sigue con un poco de retraso.
  const px = 0.16 * Math.sin(t * 1.6);
  const cx = 0.16 * Math.sin(t * 1.6 - 0.35);
  const z = 1.6;
  const tx = Math.max(-(z - 1) / 2, Math.min((z - 1) / 2, -cx * z));
  return (
    <div className="muestra-efecto" style={{ width: '100%', aspectRatio: '1' }}>
      <div className="escena" style={{ transform: `translate(${(tx * 100).toFixed(2)}%, 18%) scale(${z})` }}>
        <div className="escena-ventana" />
        <div className="escena-persona" style={{ transform: `translateX(${(px * 100).toFixed(2)}%)` }}>
          <div className="cabeza" />
          <div className="cuerpo" />
        </div>
      </div>
      <div className="marco-cara" />
    </div>
  );
}

export function SeguirCaraEfecto() {
  const seleccion = useEstado((e) => e.seleccion);
  const proyecto = useEstado((e) => e.proyecto);
  const videos = proyecto.clips.filter((c) => seleccion.includes(c.id) && proyecto.medios[c.medio]?.tipo === 'video');
  const conCara = videos.filter((c) => c.seguirCara);
  const algunoSigue = proyecto.clips.some((c) => c.seguirCara);
  const [zoom, setZoom] = useState(conCara[0]?.seguirCara?.zoom ?? 1.6);
  const [suavidad, setSuavidad] = useState(conCara[0]?.seguirCara?.suavidad ?? 0.6);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [encima, setEncima] = useState(false);
  const primero = conCara[0]?.id;
  useEffect(() => {
    const c = proyecto.clips.find((x) => x.id === primero);
    if (c?.seguirCara) {
      setZoom(c.seguirCara.zoom);
      setSuavidad(c.seguirCara.suavidad);
    }
    // Solo al cambiar de clip elegido (no al moverse el proyecto).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [primero]);
  const destino = videos.length ? `${videos.length === 1 ? 'el clip elegido' : `los ${videos.length} clips elegidos`}` : 'la pista de vídeo principal';
  const seguir = async () => {
    setOcupado('Buscando la cara…');
    setAviso(null);
    try {
      const r = await seguirCara(videos.length ? videos.map((c) => c.id) : null, { zoom, suavidad }, (hecho, total) => setOcupado(`Buscando la cara… ${hecho}/${total}`));
      setAviso(r.ok ? (r.n === r.total ? `Hecho en ${r.n === 1 ? '1 clip' : `${r.n} clips`}. ⌘Z para deshacer.` : `Hecho en ${r.n} de ${r.total} clips: en el resto no sale nadie a cámara.`) : r.motivo || null);
    } finally {
      setOcupado(null);
    }
  };
  const enTodos = async () => {
    setOcupado('Cambiando el zoom de todos…');
    setAviso(null);
    try {
      const r = await seguirCaraEnTodos({ zoom, suavidad }, (hecho, total) => setOcupado(`Cambiando el zoom de todos… ${hecho}/${total}`));
      setAviso(r.ok ? `Zoom ${Math.round(zoom * 100)} % en todos los clips que siguen la cara.` : r.motivo || null);
    } finally {
      setOcupado(null);
    }
  };
  const quitar = () => {
    // Los elegidos que la siguen; si no hay ninguno elegido, todos.
    quitarSeguimientoCara(conCara.length ? conCara.map((c) => c.id) : proyecto.clips.filter((c) => c.seguirCara).map((c) => c.id));
    setAviso('Seguimiento quitado: vuelven a su encuadre de antes.');
  };
  return (
    <div className="grupo-efectos">
      <div className="grupo-efectos-titulo">
        <b>Encuadre</b>
        <span>Sobre los clips de vídeo, no en la pista de gráficos.</span>
      </div>
      <div className="seguir-cara-efecto" onPointerEnter={() => setEncima(true)} onPointerLeave={() => setEncima(false)}>
        <div className="seguir-cara-cabecera">
          <div className="seguir-cara-muestra">
            <MuestraSeguir activa={encima || !!ocupado} />
          </div>
          <div>
            <b>Seguir la cara</b>
            <span>Zoom fijo y el encuadre se mueve para que la cara quede siempre en el centro. Se aplica a {destino}.</span>
          </div>
        </div>
        <label className="campo">
          <span>Zoom</span>
          <input type="range" min={1} max={3} step={0.05} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} onDoubleClick={() => setZoom(1.6)} />
          <span className="valor">{Math.round(zoom * 100)} %</span>
        </label>
        <label className="campo">
          <span>Suavidad</span>
          <input type="range" min={0} max={1} step={0.05} value={suavidad} onChange={(e) => setSuavidad(Number(e.target.value))} onDoubleClick={() => setSuavidad(0.6)} />
          <span className="valor">{Math.round(suavidad * 100)}</span>
        </label>
        <div className="fila-botones">
          <button className="boton mini" disabled={!!ocupado} title={`Zoom con la cara siempre en el centro, en ${destino}`} onClick={seguir}>
            {conCara.length ? 'Volver a seguir' : 'Seguir la cara'}
          </button>
          {algunoSigue && (
            <button className="boton-sec mini" disabled={!!ocupado} title="Pone este zoom y esta suavidad en todos los clips que siguen la cara" onClick={enTodos}>
              Este zoom en todos
            </button>
          )}
          {algunoSigue && (
            <button className="boton-sec mini" disabled={!!ocupado} title={conCara.length ? 'Vuelven al encuadre de antes los clips elegidos' : 'Vuelven al encuadre de antes todos los clips que siguen la cara'} onClick={quitar}>
              Quitar
            </button>
          )}
        </div>
        {ocupado && (
          <div className="seguir-cara-progreso">
            <i style={{ width: `${progreso(ocupado)}%` }} />
          </div>
        )}
        <p className="ayuda">{ocupado || aviso || 'Solo mira dónde hay una cara, no quién es.'}</p>
      </div>
    </div>
  );
}

/** «… 3/8» → 37,5 (para la barra). */
function progreso(txt: string) {
  const m = txt.match(/(\d+)\/(\d+)/);
  return m ? (Number(m[1]) / Math.max(1, Number(m[2]))) * 100 : 5;
}
