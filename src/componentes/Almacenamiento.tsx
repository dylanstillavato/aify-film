// Almacenamiento (Archivo → Almacenamiento…): lo que ocupa cada caché y el espacio libre del disco.
// Dos limpiezas, siempre con la lista y el tamaño antes de hacer nada: lo que no usa ningún
// proyecto abierto o reciente (proxies, personas…; la app lo rehace si vuelve a hacer falta) y los
// trozos de exportaciones ya terminadas. Se puede borrar o mover a otra carpeta (Google Drive).
// Con menos de 3 GB libres, un aviso abajo a la derecha (AvisoEspacio).
import { useEffect, useState } from 'react';
import type { ArchivoAlmacen, EspacioDisco, ResumenAlmacen } from '../tipos';
import './almacen.css';

export function tamano(b: number) {
  if (!Number.isFinite(b)) return '—';
  if (b >= 1024 ** 3) return `${(b / 1024 ** 3).toFixed(1).replace('.', ',')} GB`;
  if (b >= 1024 ** 2) return `${Math.round(b / 1024 ** 2)} MB`;
  if (b >= 1024) return `${Math.round(b / 1024)} KB`;
  return `${b} B`;
}

type Tipo = 'medios' | 'trozos';
const QUE: Record<Tipo, string> = {
  medios: 'lo que no usa ningún proyecto abierto o reciente',
  trozos: 'los trozos de exportaciones ya terminadas',
};

export function Almacenamiento({ cerrar }: { cerrar: () => void }) {
  const [r, setR] = useState<ResumenAlmacen | null>(null);
  const [confirmar, setConfirmar] = useState<{ tipo: Tipo; lista: ArchivoAlmacen[] } | null>(null);
  const [haciendo, setHaciendo] = useState(false);
  const [hecho, setHecho] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const cargar = () => window.filmAlmacen.revisar().then(setR, (e) => setError(String(e?.message || e)));
  useEffect(() => {
    cargar();
  }, []);

  const hacer = async (destino: string | null) => {
    if (!confirmar) return;
    setHaciendo(true);
    setError(null);
    try {
      const res = await window.filmAlmacen.limpiar(confirmar.tipo, confirmar.lista.map((x) => x.ruta), destino);
      setR(res.resumen);
      setHecho(`${destino ? 'Movido' : 'Borrado'}: ${res.hechos} ${res.hechos === 1 ? 'archivo' : 'archivos'}, ${tamano(res.bytes)}${res.carpeta ? ` a «${res.carpeta}»` : ''}.${res.errores.length ? ` No se ha podido con ${res.errores.length}: ${res.errores.slice(0, 3).join(' · ')}` : ''}`);
      setConfirmar(null);
    } catch (e) {
      setError(String((e as Error)?.message || e));
    }
    setHaciendo(false);
  };
  const mover = async () => {
    const d = await window.filmAlmacen.elegirCarpeta();
    if (d) await hacer(d);
  };

  const enCaches = r ? r.categorias.reduce((a, c) => a + c.bytes, 0) : 0;
  const sobran = r ? r.sobran.reduce((a, x) => a + x.bytes, 0) : 0;
  const trozos = r ? r.trozosSobran.reduce((a, x) => a + x.bytes, 0) : 0;
  const nombreCat = (id: string) => r?.categorias.find((c) => c.id === id)?.nombre ?? id;

  return (
    <div className="modal-fondo" onPointerDown={(e) => e.target === e.currentTarget && !haciendo && cerrar()}>
      <div className="modal almacen">
        <h3>Almacenamiento</h3>
        {!r && !error && <p className="tenue">Mirando lo que ocupa cada cosa…</p>}
        {r && (
          <>
            <div className={`almacen-disco${r.poco ? ' poco' : ''}`}>
              <b>{tamano(r.libre)} libres</b> de {tamano(r.total)} en el disco
              {r.poco && <span> · queda poco: por debajo de 3 GB la exportación por detrás se para</span>}
              <div className="almacen-barra">
                <div style={{ width: `${Math.min(100, (1 - r.libre / r.total) * 100)}%` }} />
              </div>
            </div>
            <table className="almacen-tabla">
              <tbody>
                {r.categorias.map((c) => (
                  <tr key={c.id}>
                    <td>{c.nombre}</td>
                    <td className="num">{tamano(c.bytes)}</td>
                    <td className="num tenue">{c.sobran ? `${tamano(c.sobran)} sin usar` : ''}</td>
                  </tr>
                ))}
                <tr className="total">
                  <td>Total de @Film</td>
                  <td className="num">{tamano(enCaches)}</td>
                  <td />
                </tr>
              </tbody>
            </table>
            {!confirmar && (
              <div className="almacen-acciones">
                <button className="boton-sec" disabled={!r.sobran.length} onClick={() => setConfirmar({ tipo: 'medios', lista: r.sobran })}>
                  Limpiar lo que no se usa ({tamano(sobran)})
                </button>
                <button className="boton-sec" disabled={!r.trozosSobran.length} onClick={() => setConfirmar({ tipo: 'trozos', lista: r.trozosSobran })}>
                  Borrar trozos de exportaciones terminadas ({tamano(trozos)})
                </button>
                <p className="ayuda">
                  «Sin usar» = de medios que no están en el proyecto abierto ni en los {r.proyectos} proyectos recientes (los de la lista de recientes y los tocados en los últimos 30 días). Si alguno vuelve a hacer falta, @Film lo rehace solo. Los trozos del montaje abierto se quedan.
                </p>
              </div>
            )}
            {confirmar && (
              <div className="almacen-confirmar">
                <b>
                  ¿Quitar {QUE[confirmar.tipo]}? {confirmar.lista.length} {confirmar.lista.length === 1 ? 'elemento' : 'elementos'}, {tamano(confirmar.lista.reduce((a, x) => a + x.bytes, 0))}
                </b>
                <div className="almacen-lista">
                  {[...confirmar.lista]
                    .sort((a, b) => b.bytes - a.bytes)
                    .map((x) => (
                      <div key={x.ruta} title={x.ruta}>
                        <span className="tenue">{nombreCat(x.categoria)}</span>
                        <span className="nombre">{x.nombre}</span>
                        <span className="num">{tamano(x.bytes)}</span>
                      </div>
                    ))}
                </div>
                <div className="modal-botones">
                  <button className="boton-sec" disabled={haciendo} onClick={() => setConfirmar(null)}>
                    Cancelar
                  </button>
                  <button className="boton-sec" disabled={haciendo} onClick={mover} title={r.drive ? `Por ejemplo a Google Drive (${r.drive})` : 'Elige una carpeta'}>
                    Mover a otra carpeta…
                  </button>
                  <button className="boton peligro" disabled={haciendo} onClick={() => hacer(null)}>
                    {haciendo ? 'Un momento…' : 'Borrar'}
                  </button>
                </div>
              </div>
            )}
          </>
        )}
        {hecho && <p className="hecho">{hecho}</p>}
        {error && <pre className="error">{error}</pre>}
        {!confirmar && (
          <div className="modal-botones">
            <button className="boton-sec" disabled={haciendo} onClick={cargar}>
              Volver a mirar
            </button>
            <button className="boton" disabled={haciendo} onClick={cerrar}>
              Cerrar
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/** Aviso abajo a la derecha cuando quedan menos de 3 GB libres. */
export function AvisoEspacio({ abrir }: { abrir: () => void }) {
  const [e, setE] = useState<EspacioDisco | null>(null);
  const [oculto, setOculto] = useState(false);
  useEffect(() => {
    window.filmAlmacen.espacio().then(setE, () => {});
    return window.filmAlmacen.alEspacio((d) => {
      setE(d);
      if (!d.poco) setOculto(false);
    });
  }, []);
  if (!e?.poco || oculto) return null;
  return (
    <div className="aviso-usb aviso-espacio" role="alert">
      <div>
        <b>Queda poco disco: {tamano(e.libre)} libres</b>
        <div className="tenue mini">Por debajo de 1,5 GB @Film deja de adelantar la exportación por trozos.</div>
      </div>
      <button className="boton-sec" onClick={() => setOculto(true)}>
        Luego
      </button>
      <button className="boton" onClick={abrir}>
        Liberar espacio
      </button>
    </div>
  );
}
