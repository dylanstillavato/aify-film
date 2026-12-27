import { PanelGraficos } from './componentes/PanelGraficos';
import { useEffect, useRef, useState } from 'react';
import { FORMATOS } from '../shared/modelo.mjs';
import { soltarClaves, teclaClaves } from './claves';
import { deseleccionar, pegarIzquierda, ponerDetrasSeleccion, abrir, ajustarZoomATodo, zoomLinea, irAInicio, priorizarCabezal, seleccionarTodo, rotarSeleccion, copiarAjustes, pegarAjustes, copiarClips, cortarClips, pegarClips, borrarSeleccion, cargarProyecto, cortarEnCabezal, guardar, importar, nuevoProyecto, pasoFotograma, saltarEdicion, anadirSubtitulo, unirSeleccion, congelarAqui } from './acciones';
import { avisar, ajustar, almacen, avisoClips, cambiar, deshacer, irA, rehacer, reloj, reproducir, useEstado } from './estado';
import { deslizarSeleccion } from './reemplazo';
import { teclaMontaje } from './montaje';
import { autoguardar } from './autoguardado';
import { pidiendo } from './secuencias';
import { Biblioteca } from './componentes/Biblioteca';
import { Exportar } from './componentes/Exportar';
import { Icono } from './componentes/Iconos';
import { Inspector } from './componentes/Inspector';
import { useIAAutomatica } from './componentes/PanelIA';
import { PanelChat } from './componentes/PanelChat';
import { PanelPlantilla } from './componentes/PanelPlantilla';
import { PanelSonidos } from './componentes/PanelSonidos';
import { PanelColor } from './componentes/PanelColor';
import { Medidores } from './componentes/Medidores';
import { PanelTexto } from './componentes/PanelTexto';
import { Linea } from './componentes/Linea';
import { Ordenar } from './componentes/Ordenar';
import { Inicio } from './componentes/Inicio';
import { Visor } from './componentes/Visor';
import { usePausaTrozos } from './componentes/Trozos';
import type { Formato } from './tipos';
import { EditaConIA } from './componentes/EditaConIA';
import { EditorLamina } from './componentes/lamina/EditorLamina';
import { abierta as disenoAbierto, menuEnLamina } from './lamina';
import { Almacenamiento, AvisoEspacio } from './componentes/Almacenamiento';

export function App() {
  const proyecto = useEstado((e) => e.proyecto);
  const guardado = useEstado((e) => e.guardado);
  const ruta = useEstado((e) => e.ruta);
  const pantalla = useEstado((e) => e.pantalla);
  const [exportar, setExportar] = useState(false);
  const [almacenamiento, setAlmacenamiento] = useState(false);
  const [altoLinea, setAltoLinea] = useState(360);
  const exportarRef = useRef(setExportar);
  const [derecha, setDerecha] = useState<'clip' | 'texto' | 'ia' | 'plantilla' | 'chat'>('clip');
  // Un texto seleccionado se edita en «Texto»; un vídeo, imagen o audio en «Clip».
  const tipoSel = useEstado((e) => {
    const c = e.proyecto.clips.find((x) => x.id === e.seleccion[0]);
    return c ? e.proyecto.pistas.find((t) => t.id === c.pista)?.tipo ?? null : null;
  });
  useEffect(() => {
    if (tipoSel === 'texto') setDerecha((d) => (d === 'clip' ? 'texto' : d));
    else if (tipoSel) setDerecha((d) => (d === 'texto' ? 'clip' : d));
  }, [tipoSel]);
  const [izquierda, setIzquierda] = useState<'medios' | 'sonidos' | 'graficos' | 'color'>('medios');
  useIAAutomatica();
  usePausaTrozos();
  // Lo que hay bajo el cabezal se prepara antes (como mucho una vez cada 300 ms).
  useEffect(() => {
    let espera = 0;
    const quitar = reloj.suscribir(() => {
      if (espera) return;
      espera = window.setTimeout(() => {
        espera = 0;
        priorizarCabezal();
      }, 300);
    });
    return () => {
      quitar();
    };
  }, []);
  const [ordenar, setOrdenar] = useState<{ ruta: string; nombre: string; volumen: boolean } | null | false>(false);
  const [usb, setUsb] = useState<{ ruta: string; nombre: string } | null>(null);
  // «Edita con IA»: se ofrece sola al importar los primeros brutos en un proyecto vacío.
  const [editaIA, setEditaIA] = useState(false);
  const nMedios = Object.keys(proyecto.medios).length;
  const ofrecida = useRef(false);
  useEffect(() => {
    if (pantalla !== 'editor') ofrecida.current = false;
    else if (nMedios === 0) ofrecida.current = false;
    else if (!ofrecida.current && !proyecto.clips.length && !proyecto.versiones?.length) {
      ofrecida.current = true;
      setEditaIA(true);
    } else ofrecida.current = true;
  }, [nMedios, pantalla]);
  useEffect(() => window.film2.alUsb((d) => setUsb(d)), []);

  // Autoguardado (cada cambio, con 1,5 s de margen)
  useEffect(() => {
    const id = setTimeout(() => {
      const e = almacen.get();
      if (e.pantalla !== 'editor') return; // en el inicio no se pisa el autoguardado
      void autoguardar(e);
    }, 1500);
    return () => clearTimeout(id);
  }, [proyecto, guardado, ruta]);

  // El proceso principal decide con esto qué hace el botón rojo (inicio o salir).
  useEffect(() => window.film.pantalla(pantalla), [pantalla]);

  // Menú de la app
  useEffect(
    () =>
      window.film.alMenu((id) => {
        if (menuEnLamina(id)) return;
        if (id === 'cerrar') irAInicio();
        else if (id === 'nuevo') nuevoProyecto();
        else if (id === 'abrir') abrir();
        else if (id === 'guardar') guardar();
        else if (id === 'guardarComo') guardar(true);
        else if (id === 'importar') window.film.elegirMedios().then(importar);
        else if (id === 'exportar') exportarRef.current(true);
        else if (id === 'almacenamiento') setAlmacenamiento(true);
        else if (id === 'secuencia') almacen.get().pantalla === 'editor' && pidiendo.set({});
        else if (id === 'seleccionarTodo') {
          // En un campo de texto, su texto; en el editor, todos los clips.
          const el = document.activeElement as HTMLElement | null;
          if (el && el.matches('input:not([type=range]):not([type=checkbox]), textarea, [contenteditable]')) document.execCommand('selectAll');
          else if (almacen.get().pantalla === 'editor') seleccionarTodo();
        } else if (id === 'rotarIzq') rotarSeleccion(-90);
        else if (id === 'rotarDer') rotarSeleccion(90);
      }),
    [],
  );

  // Proyecto que llega de fuera (doble clic en Finder, `open -a @Film x.aifyfilm` o argumento).
  useEffect(() => {
    const abrirRuta = async (ruta: string) => {
      const e = almacen.get();
      if (e.ruta === ruta && e.pantalla === 'editor' && !e.guardado && !window.confirm('Este proyecto tiene cambios sin guardar. ¿Volver a cargarlo desde el archivo y perderlos?')) return;
      if (e.ruta !== ruta && e.pantalla === 'editor' && !e.guardado && !window.confirm('Hay cambios sin guardar en el proyecto abierto (se guarda una copia en el autoguardado). ¿Abrir el otro?')) return;
      cargarProyecto(await window.film2.leerProyecto(ruta), ruta);
    };
    window.film2.porAbrir().then((r) => {
      if (r) void abrirRuta(r);
    });
    return window.film2.alAbrirDeFuera(abrirRuta);
  }, []);

  // Teclado
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest('input, select, textarea') && !(el as HTMLInputElement).type?.match(/range|checkbox/)) return;
      if (almacen.get().exportando || almacen.get().pantalla !== 'editor') return;
      if (disenoAbierto.get()) return; // el editor de diseño tiene su propio teclado
      const cmd = e.metaKey || e.ctrlKey;
      const k = e.key.toLowerCase();
      const fps = almacen.get().proyecto.fps;
      let hecho = true;
      // Con keyframes elegidos en la línea de tiempo, Supr, ⌘C, ⌘X y ⌘V van para ellos.
      if (teclaClaves(e)) hecho = true;
      // J, K, L, Q, W y M, y las del monitor de origen (I, O, coma, punto… si está abierto).
      else if (teclaMontaje(e)) hecho = true;
      else if (k === ' ') reproducir();
      else if (cmd && k === 'z' && e.shiftKey) rehacer();
      else if (cmd && k === 'z') deshacer();
      else if (cmd && e.shiftKey && (k === 'd' || e.code === 'KeyD')) ponerDetrasSeleccion();
      else if (cmd && k === 'b') cortarEnCabezal();
      else if (cmd && k === 'j') unirSeleccion();
      else if (cmd && e.shiftKey && k === 'a') deseleccionar();
      else if (cmd && k === 'a') seleccionarTodo();
      else if (cmd && e.altKey && k === 'arrowleft') rotarSeleccion(-90);
      else if (cmd && e.altKey && k === 'arrowright') rotarSeleccion(90);
      else if (cmd && e.altKey && (k === 'c' || e.code === 'KeyC')) copiarAjustes();
      else if (cmd && e.altKey && (k === 'v' || e.code === 'KeyV')) pegarAjustes();
      else if (cmd && !e.altKey && (k === 'c' || e.code === 'KeyC')) hecho = copiarClips();
      else if (cmd && !e.altKey && (k === 'x' || e.code === 'KeyX')) cortarClips();
      else if (cmd && !e.altKey && (k === 'v' || e.code === 'KeyV')) pegarClips();
      else if (cmd) hecho = false;
      // ⌥, y ⌥. deslizan el contenido del clip un fotograma (⇧: diez), sin moverlo.
      else if (e.altKey && (e.code === 'Comma' || e.code === 'Period')) hecho = deslizarSeleccion((e.code === 'Comma' ? -1 : 1) * (e.shiftKey ? 10 : 1));
      else if (k === 'b') ajustar({ herramienta: 'cuchilla' });
      else if (k === 'y') ajustar({ herramienta: 'deslizar' });
      else if (k === 'a') ajustar({ herramienta: 'seleccion' });
      else if (k === 'g') avisar(pegarIzquierda(e.shiftKey));
      else if (k === 'n') ajustar({ iman: !almacen.get().iman });
      else if (k === 'f' && e.shiftKey && !e.altKey) hecho = congelarAqui();
      else if (k === 't' && !cmd) anadirSubtitulo();
      else if (k === 'backspace' || k === 'delete') borrarSeleccion(e.shiftKey);
      else if (k === 'arrowleft') pasoFotograma(e.shiftKey ? -fps : -1);
      else if (k === 'arrowright') pasoFotograma(e.shiftKey ? fps : 1);
      else if (k === 'arrowup') saltarEdicion(-1);
      else if (k === 'arrowdown') saltarEdicion(1);
      else if (k === 'home') irA(0);
      else if (k === '+' || k === '=') zoomLinea(1.5);
      else if (k === '-') zoomLinea(1 / 1.5);
      else if (k === 'z' && e.shiftKey) ajustarZoomATodo((document.querySelector('.linea-scroll') as HTMLElement).clientWidth - 156);
      else if (k === 'escape') {
        soltarClaves();
        ajustar({ seleccion: [] });
      }
      else hecho = false;
      if (hecho) e.preventDefault();
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, []);

  // Separador arrastrable entre el visor y la línea de tiempo
  const arrastrarSeparador = (e: React.PointerEvent) => {
    const y0 = e.clientY;
    const h0 = altoLinea;
    const mm = (ev: PointerEvent) => setAltoLinea(Math.max(180, Math.min(window.innerHeight - 260, h0 - (ev.clientY - y0))));
    window.addEventListener('pointermove', mm);
    window.addEventListener('pointerup', () => window.removeEventListener('pointermove', mm), { once: true });
  };

  const avisoUsb = usb && ordenar === false && (
    <div className="aviso-usb" role="status">
      <div>
        <b>Se ha conectado «{usb.nombre}»</b>
        <div className="tenue mini">¿Separo sus vídeos en proyectos?</div>
      </div>
      <button className="boton-sec" onClick={() => setUsb(null)}>
        Ahora no
      </button>
      <button
        className="boton"
        onClick={() => {
          setOrdenar({ ...usb, volumen: true });
          setUsb(null);
        }}
      >
        Ordenar vídeos
      </button>
    </div>
  );
  const espacio = (
    <>
      <AvisoEspacio abrir={() => setAlmacenamiento(true)} />
      {almacenamiento && <Almacenamiento cerrar={() => setAlmacenamiento(false)} />}
    </>
  );
  if (pantalla === 'inicio')
    return (
      <>
        <Inicio ordenar={() => setOrdenar(null)} />
        {ordenar !== false && <Ordenar origen={ordenar} cerrar={() => setOrdenar(false)} />}
        {avisoUsb}
        {espacio}
      </>
    );

  return (
    <div className="app" style={{ gridTemplateRows: `44px 1fr 6px ${altoLinea}px` }}>
      <header className="barra">
        <button className="marca marca-boton" onClick={irAInicio} title="Volver a tus proyectos">
          <span className="arroba">@</span>Film
        </button>
        <input className="nombre-proyecto" value={proyecto.nombre} onChange={(e) => cambiar((p) => ({ ...p, nombre: e.target.value }))} />
        <span className="tenue estado-guardado">{guardado ? (ruta ? 'Guardado' : '') : 'Sin guardar'}</span>
        <div className="formatos">
          {(Object.keys(FORMATOS) as Formato[]).map((f) => (
            <button key={f} className={proyecto.formato === f ? 'activo' : ''} onClick={() => cambiar((p) => ({ ...p, formato: f }))}>
              {f}
            </button>
          ))}
        </div>
        <div className="grupo">
          <button title="Deshacer (⌘Z)" onClick={deshacer}>
            <Icono n="deshacer" />
          </button>
          <button title="Rehacer (⇧⌘Z)" onClick={rehacer}>
            <Icono n="rehacer" />
          </button>
        </div>
        <button className="boton-sec" onClick={() => setOrdenar(null)} title="Separar una carpeta o un USB de brutos en vídeos">
          Ordenar vídeos
        </button>
        <button className="boton-sec" onClick={() => setEditaIA(true)} title="Tu Claude analiza los brutos y te monta una versión">
          Edita con IA
        </button>
        <button className="boton" onClick={() => setExportar(true)}>
          <Icono n="exportar" t={14} /> Exportar
        </button>
      </header>
      <main className="centro">
        <div className="columna">
          <Pestanas valor={izquierda} cambiar={setIzquierda} opciones={[['medios', 'Medios'], ['sonidos', 'Sonidos'], ['graficos', 'Gráficos'], ['color', 'Color']]} />
          {izquierda === 'medios' ? <Biblioteca /> : <div className="panel panel-scroll">{izquierda === 'graficos' ? <PanelGraficos /> : izquierda === 'color' ? <><Medidores /><PanelColor /></> : <PanelSonidos />}</div>}
        </div>
        <Visor />
        <div className="columna">
          <Pestanas valor={derecha} cambiar={setDerecha} opciones={[['clip', 'Clip'], ['texto', 'Texto'], ['plantilla', 'Plantilla'], ['chat', 'Chat']]} />
          {derecha === 'chat' ? (
            <PanelChat />
          ) : derecha === 'clip' || (derecha === 'texto' && tipoSel === 'texto') ? (
            <Inspector />
          ) : (
            <div className="panel panel-scroll">{derecha === 'texto' ? <PanelTexto /> : <PanelPlantilla />}</div>
          )}
        </div>
      </main>
      <div className="separador" onPointerDown={arrastrarSeparador} />
      <Linea />
      {exportar && <Exportar cerrar={() => setExportar(false)} />}
      {editaIA && <EditaConIA cerrar={() => setEditaIA(false)} />}
      {ordenar !== false && <Ordenar origen={ordenar} cerrar={() => setOrdenar(false)} />}
      {avisoUsb}
      {espacio}
      <EditorLamina />
      <AvisoClips />
    </div>
  );
}

/** Lo que ha hecho «Unir» o «Separar» (y por qué no, si no se puede). */
function AvisoClips() {
  const [texto, setTexto] = useState<string | null>(avisoClips.get());
  useEffect(() => {
    const quitar = avisoClips.suscribir(() => setTexto(avisoClips.get()));
    return () => void quitar();
  }, []);
  if (!texto) return null;
  return (
    <div className="aviso-usb aviso-clips" role="status" onClick={() => avisoClips.set(null)}>
      <div className="mini">{texto}</div>
    </div>
  );
}

function Pestanas<T extends string>({ valor, cambiar, opciones }: { valor: T; cambiar: (v: T) => void; opciones: [T, string][] }) {
  return (
    <div className="pestanas">
      {opciones.map(([v, et]) => (
        <button key={v} className={valor === v ? 'activa' : ''} onClick={() => cambiar(v)}>
          {et}
        </button>
      ))}
    </div>
  );
}
