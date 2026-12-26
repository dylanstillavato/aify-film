// Efectos de un clic: tarjetas por grupos con su miniatura animada y la ventana para elegir qué
// imágenes o vídeos salen.
import { useEffect, useState } from 'react';
import { anadirGrafico, ponerFundidoAqui } from '../acciones';
import { almacen, useMedios } from '../estado';
import type { Clip, TipoGrafico } from '../tipos';
import { camaraEn } from '../../shared/efectos.mjs';
import { Efecto, efectoPersona, esCamaraTipo, intensidadFlash, MEDIOS_EFECTO } from './Efectos';
import { FiltroRgb, transformCamara } from './Camara';
import { TIPOS_GRAFICO } from './Graficos';
import { SeguirCaraEfecto } from './SeguirCaraEfecto';

type DefEfecto = { tipo: TipoGrafico; nombre: string; ayuda: string; quieto: number };
/** Pocos y buenos, por para qué sirven. `quieto`: segundo que enseña la miniatura parada. */
const GRUPOS: { nombre: string; ayuda: string; efectos: DefEfecto[] }[] = [
  {
    nombre: 'Transiciones',
    ayuda: 'Ponlos justo en un corte.',
    efectos: [
      { tipo: 'flash', nombre: 'Flash', ayuda: 'Fogonazo blanco que se apaga', quieto: 0.06 },
      { tipo: 'flashpersona', nombre: 'Flash en la persona', ayuda: 'El fogonazo solo sobre quien sale', quieto: 0.06 },
      { tipo: 'glitch', nombre: 'Glitch', ayuda: 'Colores separados y saltos digitales', quieto: 0.07 },
    ],
  },
  {
    nombre: 'Énfasis',
    ayuda: 'En la palabra clave: mueven el vídeo, no los textos.',
    efectos: [
      { tipo: 'zoomgolpe', nombre: 'Zoom de golpe', ayuda: 'Acerca al 112 % de un golpe y se queda', quieto: 0.6 },
      { tipo: 'temblor', nombre: 'Temblor', ayuda: 'Sacudida de cámara que se apaga', quieto: 0.05 },
      { tipo: 'latido', nombre: 'Latido', ayuda: 'Pulso rápido, para un golpe o un beat', quieto: 0.06 },
    ],
  },
  {
    nombre: 'Con tus imágenes',
    ayuda: 'Te deja elegir qué imágenes o vídeos salen.',
    efectos: [
      { tipo: 'tarjeta', nombre: 'Tarjeta', ayuda: 'Una imagen o vídeo que entra girando', quieto: 1.2 },
      { tipo: 'sello', nombre: 'Sello de logo', ayuda: 'Círculo con tu logo', quieto: 1.2 },
      { tipo: 'muro', nombre: 'Muro detrás', ayuda: 'Seis imágenes detrás de la persona', quieto: 1.4 },
      { tipo: 'orbita', nombre: 'Órbita', ayuda: 'Tarjetas girando alrededor de la persona', quieto: 1.4 },
    ],
  },
  {
    nombre: 'Vlog documental',
    ayuda: 'Rótulos y cortes de cine, como en los vlogs de SOLD OUT.',
    efectos: [
      { tipo: 'flashcorte', nombre: 'Flash de corte', ayuda: 'Un fotograma blanco al 85 % y otro al 35 %', quieto: 0 },
      { tipo: 'siluetanegro', nombre: 'Silueta en negro', ayuda: 'La persona en blanco sobre negro y vuelve el fondo', quieto: 0.05 },
      { tipo: 'siluetaparpadeo', nombre: 'Silueta que parpadea', ayuda: 'La persona en blanco dos veces', quieto: 0 },
      { tipo: 'numerogrande', nombre: 'Número grande', ayuda: 'Cifra en Didot con una línea espaciada', quieto: 1 },
      { tipo: 'dia', nombre: 'Día', ayuda: 'El día enorme con la fecha debajo', quieto: 1 },
      { tipo: 'lugar', nombre: 'Lugar · hora', ayuda: 'Etiqueta pequeña con glitch RGB', quieto: 1 },
      { tipo: 'maquina', nombre: 'Día a máquina', ayuda: 'Letra a letra, con la fecha', quieto: 1 },
      { tipo: 'oficina', nombre: 'Lugar con barra', ayuda: 'Etiqueta, barra blanca y frase grande', quieto: 1.5 },
      { tipo: 'featuring', nombre: 'Featuring', ayuda: 'Nombre en serif con flecha a mano', quieto: 1.2 },
      { tipo: 'episodio', nombre: 'Episodio', ayuda: 'EPISODIO y número en Bodoni', quieto: 1.2 },
      { tipo: 'subarriba', nombre: 'Frase arriba', ayuda: 'Subtítulo pequeño en minúscula arriba', quieto: 1 },
      { tipo: 'puntos', nombre: 'Lista de puntos', ayuda: 'Una línea más en cada punto', quieto: 1 },
      { tipo: 'cabeza', nombre: 'Detrás de la cabeza', ayuda: 'Palabras que salen de detrás de la cabeza', quieto: 1.5 },
      { tipo: 'terminal', nombre: 'Subtítulos terminal', ayuda: '«/subtitulos» en naranja y la frase tecleada', quieto: 1.5 },
      { tipo: 'bandas', nombre: 'Bandas de cine', ayuda: 'Franjas negras arriba y abajo', quieto: 1 },
      { tipo: 'velonegro', nombre: 'Entrar desde negro', ayuda: 'Abre desde negro en 3 fotogramas', quieto: 0.04 },
    ],
  },
  {
    nombre: 'Ambiente',
    ayuda: 'Para dar textura a un tramo o al vídeo entero.',
    efectos: [
      { tipo: 'destello', nombre: 'Fuga de luz', ayuda: 'Luz cálida que cruza la imagen', quieto: 0.6 },
      { tipo: 'pelicula', nombre: 'Película', ayuda: 'Grano, viñeta y un leve parpadeo', quieto: 1 },
    ],
  },
];
const LISTA = GRUPOS.flatMap((g) => g.efectos);

const LADO = 132; // px de la miniatura (cuadrada)
const MEDIOS_MUESTRA = { medios: [0, 1, 2, 3, 4, 5].map((i) => `muestra:${i}`).join(','), tipos: 'i,i,i,i,i,i' };

/** Miniatura de un efecto sobre una escena de ejemplo; se anima al pasar el ratón. */
function MuestraEfecto({ e, activa }: { e: DefEfecto; activa: boolean }) {
  const def = TIPOS_GRAFICO[e.tipo];
  const [t, setT] = useState(e.quieto);
  useEffect(() => {
    if (!activa) {
      setT(e.quieto);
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
      setT(((ahora - t0) / 1000) % (def.dur + 0.5));
    };
    requestAnimationFrame(paso);
    return () => {
      vivo = false;
    };
  }, [activa, def.dur, e.quieto]);
  const c: Clip = {
    id: `muestra-${e.tipo}`,
    medio: '',
    pista: 'g',
    start: 0,
    in: 0,
    dur: def.dur,
    grafico: { tipo: e.tipo, datos: { ...def.datos, ...(MEDIOS_EFECTO[e.tipo] ? MEDIOS_MUESTRA : {}) }, y: def.y, escala: 1 },
  };
  const cam = esCamaraTipo(e.tipo) ? camaraEn([c], t) : { e: 1, x: 0, y: 0, rgb: 0 };
  const flashPersona = e.tipo === 'flashpersona' ? intensidadFlash(t, def.dur) : 0;
  const idRgb = `rgb-muestra-${e.tipo}`;
  const persona = efectoPersona(c.grafico);
  const dentro = t < def.dur;
  return (
    <div className="muestra-efecto" style={{ width: '100%', aspectRatio: '1' }}>
      {cam.rgb !== 0 && <FiltroRgb id={idRgb} desplazamiento={cam.rgb * LADO} />}
      <div className="escena" style={{ transform: transformCamara(cam) || undefined, filter: cam.rgb ? `url(#${idRgb})` : undefined }}>
        <div className="escena-ventana" />
        {persona && dentro && <Efecto c={c} local={t} ancho={LADO} capa="detras" fijo />}
        <div className="escena-persona">
          <div className="cabeza" />
          <div className="cuerpo" />
          {flashPersona > 0 && (
            <>
              <div className="cabeza blanco" style={{ opacity: flashPersona }} />
              <div className="cuerpo blanco" style={{ opacity: flashPersona }} />
            </>
          )}
        </div>
      </div>
      {dentro && !esCamaraTipo(e.tipo) && <Efecto c={c} local={t} ancho={LADO} capa={persona ? 'delante' : undefined} fijo />}
      {dentro && e.tipo === 'glitch' && <Efecto c={c} local={t} ancho={LADO} fijo />}
    </div>
  );
}

const FUNDIDOS = [
  { tipo: 'encadenado' as const, nombre: 'Fundido', ayuda: 'Un plano se disuelve en el siguiente' },
  { tipo: 'negro' as const, nombre: 'Fundido a negro', ayuda: 'Se va a negro y vuelve' },
];

/** Miniatura del fundido: dos planos de muestra que se mezclan (o pasan por negro) en bucle. */
function MuestraFundido({ tipo, activa }: { tipo: 'encadenado' | 'negro'; activa: boolean }) {
  const [u, setU] = useState(0.5);
  useEffect(() => {
    if (!activa) {
      setU(0.5);
      return;
    }
    let vivo = true;
    const t0 = performance.now();
    const paso = (ahora: number) => {
      if (!vivo) return;
      requestAnimationFrame(paso);
      const k = ((ahora - t0) / 1000) % 2.4; // quieto, fundido de 1 s, quieto
      setU(Math.min(1, Math.max(0, (k - 0.7) / 1)));
    };
    requestAnimationFrame(paso);
    return () => {
      vivo = false;
    };
  }, [activa]);
  const opB = tipo === 'encadenado' ? u : u < 0.5 ? 0 : 1;
  const negro = tipo === 'negro' ? 1 - Math.abs(u - 0.5) * 2 : 0;
  return (
    <div className="muestra-efecto" style={{ width: '100%', aspectRatio: '1', position: 'relative', overflow: 'hidden' }}>
      <div className="escena" style={{ position: 'absolute', inset: 0 }}>
        <div className="escena-ventana" />
        <div className="escena-persona">
          <div className="cabeza" />
          <div className="cuerpo" />
        </div>
      </div>
      <div style={{ position: 'absolute', inset: 0, opacity: opB, background: 'linear-gradient(160deg, #e9b872 0%, #b5562f 55%, #3b2a4a 100%)' }} />
      <div style={{ position: 'absolute', inset: 0, background: '#000', opacity: negro }} />
    </div>
  );
}

export function EfectosGraficos() {
  const [eligiendo, setEligiendo] = useState<TipoGrafico | null>(null);
  const [encima, setEncima] = useState<TipoGrafico | null>(null);
  const [encimaFundido, setEncimaFundido] = useState<string | null>(null);
  const [aviso, setAviso] = useState('');
  return (
    <>
      <h4>Efectos</h4>
      <p className="ayuda">Un clic y se pone en el cabezal; luego lo estiras o lo mueves en la línea de tiempo. Pasa el ratón por encima para verlo.</p>
      <SeguirCaraEfecto />
      {GRUPOS.map((g) => (
        <div key={g.nombre} className="grupo-efectos">
          <div className="grupo-efectos-titulo">
            <b>{g.nombre}</b>
            <span>{g.ayuda}</span>
          </div>
          <div className="rejilla-efectos">
            {g.efectos.map((e) => (
              <button
                key={e.tipo}
                className="tarjeta-efecto"
                title={`Poner «${e.nombre}» en el cabezal`}
                onPointerEnter={() => setEncima(e.tipo)}
                onPointerLeave={() => setEncima((x) => (x === e.tipo ? null : x))}
                onClick={() => (MEDIOS_EFECTO[e.tipo] ? setEligiendo(e.tipo) : anadirGrafico(e.tipo))}
              >
                <MuestraEfecto e={e} activa={encima === e.tipo} />
                <b>{e.nombre}</b>
                <span>{e.ayuda}</span>
              </button>
            ))}
            {g.nombre === 'Transiciones' &&
              FUNDIDOS.map((f) => (
                <button
                  key={f.tipo}
                  className="tarjeta-efecto"
                  title={`Poner «${f.nombre}» en el clip de vídeo elegido o en el corte más cercano al cabezal`}
                  onPointerEnter={() => setEncimaFundido(f.tipo)}
                  onPointerLeave={() => setEncimaFundido((x) => (x === f.tipo ? null : x))}
                  onClick={() => setAviso(ponerFundidoAqui(f.tipo) ? '' : 'Elige un clip de vídeo o pon el cabezal cerca de un corte.')}
                >
                  <MuestraFundido tipo={f.tipo} activa={encimaFundido === f.tipo} />
                  <b>{f.nombre}</b>
                  <span>{f.ayuda}</span>
                </button>
              ))}
          </div>
          {g.nombre === 'Transiciones' && aviso && <p className="ayuda">{aviso}</p>}
        </div>
      ))}
      {eligiendo && <ElegirMedios tipo={eligiendo} cerrar={() => setEligiendo(null)} />}
    </>
  );
}

function ElegirMedios({ tipo, cerrar }: { tipo: TipoGrafico; cerrar: () => void }) {
  const n = MEDIOS_EFECTO[tipo] || 1;
  const proyecto = almacen.get().proyecto;
  const estados = useMedios();
  const lista = Object.entries(proyecto.medios).filter(([, m]) => (m.tipo === 'video' || m.tipo === 'imagen') && !m.incluido && !m.secuencia);
  const [sel, setSel] = useState<string[]>([]);
  const nombre = LISTA.find((x) => x.tipo === tipo)?.nombre;
  const alternar = (id: string) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : n === 1 ? [id] : s.length >= n ? s : [...s, id]));
  const poner = () => {
    anadirGrafico(tipo, undefined, { medios: sel.join(','), tipos: sel.map((id) => (proyecto.medios[id].tipo === 'imagen' ? 'i' : 'v')).join(',') });
    cerrar();
  };
  return (
    <div className="modal-fondo" onPointerDown={(e) => e.target === e.currentTarget && cerrar()}>
      <div className="modal modal-ancho">
        <h3>{nombre}</h3>
        <p className="ayuda">
          {n === 1 ? 'Elige la imagen o el vídeo.' : `Elige hasta ${n} imágenes o vídeos, en el orden en que quieres que salgan (si eliges menos, se repiten).`} Para usar otros, impórtalos antes en Medios.
        </p>
        <div className="elegir-medios">
          {lista.map(([id, m]) => {
            const url = estados[id]?.urlProxy;
            const i = sel.indexOf(id);
            return (
              <button key={id} className={i >= 0 ? 'activo' : ''} onClick={() => alternar(id)} title={m.nombre}>
                {url ? m.tipo === 'imagen' ? <img src={url} alt="" /> : <video src={`${url}#t=${Math.min(1, m.duracion / 3)}`} muted preload="metadata" /> : null}
                {i >= 0 && <span className="numero">{i + 1}</span>}
                <span className="nombre">{m.nombre}</span>
              </button>
            );
          })}
          {!lista.length && <p className="ayuda">No hay imágenes ni vídeos en el proyecto.</p>}
        </div>
        <div className="modal-botones">
          <button className="boton-enlace" onClick={cerrar}>
            Cancelar
          </button>
          <button className="boton" disabled={!sel.length} onClick={poner}>
            Poner efecto{sel.length ? ` (${sel.length})` : ''}
          </button>
        </div>
      </div>
    </div>
  );
}
