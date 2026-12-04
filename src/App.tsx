import { useEffect, useRef, useState } from 'react';
import { FORMATOS } from '../shared/modelo.mjs';
import { abrir, ajustarZoomATodo, borrarSeleccion, cargarProyecto, cortarEnCabezal, guardar, importar, nuevoProyecto, pasoFotograma, saltarEdicion } from './acciones';
import { ajustar, almacen, cambiar, deshacer, irA, rehacer, reloj, reproducir, useEstado } from './estado';
import { Biblioteca } from './componentes/Biblioteca';
import { Exportar } from './componentes/Exportar';
import { Icono } from './componentes/Iconos';
import { Inspector } from './componentes/Inspector';
import { Linea } from './componentes/Linea';
import { Visor } from './componentes/Visor';
import type { Formato } from './tipos';

export function App() {
  const proyecto = useEstado((e) => e.proyecto);
  const guardado = useEstado((e) => e.guardado);
  const ruta = useEstado((e) => e.ruta);
  const [exportar, setExportar] = useState(false);
  const [altoLinea, setAltoLinea] = useState(360);
  const exportarRef = useRef(setExportar);

  // Recuperar el último trabajo al abrir
  useEffect(() => {
    window.film.recuperar().then((json) => {
      if (json) {
        try {
          const datos = JSON.parse(json);
          cargarProyecto(JSON.stringify(datos.proyecto), datos.ruta ?? null);
          if (!datos.guardado) ajustar({ guardado: false });
        } catch {
          /* autoguardado roto: se empieza de cero */
        }
      }
    });
  }, []);

  // Autoguardado (cada cambio, con 1,5 s de margen)
  useEffect(() => {
    const id = setTimeout(() => {
      const e = almacen.get();
      window.film.autoguardar(JSON.stringify({ proyecto: e.proyecto, ruta: e.ruta, guardado: e.guardado }));
    }, 1500);
    return () => clearTimeout(id);
  }, [proyecto, guardado, ruta]);

  // Menú de la app
  useEffect(
    () =>
      window.film.alMenu((id) => {
        if (id === 'nuevo') nuevoProyecto();
        else if (id === 'abrir') abrir();
        else if (id === 'guardar') guardar();
        else if (id === 'guardarComo') guardar(true);
        else if (id === 'importar') window.film.elegirMedios().then(importar);
        else if (id === 'exportar') exportarRef.current(true);
      }),
    [],
  );

  // Teclado
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest('input, select, textarea') && !(el as HTMLInputElement).type?.match(/range|checkbox/)) return;
      if (almacen.get().exportando) return;
      const cmd = e.metaKey || e.ctrlKey;
      const k = e.key.toLowerCase();
      const fps = almacen.get().proyecto.fps;
      let hecho = true;
      if (k === ' ') reproducir();
      else if (cmd && k === 'z' && e.shiftKey) rehacer();
      else if (cmd && k === 'z') deshacer();
      else if (cmd && k === 'b') cortarEnCabezal();
      else if (cmd) hecho = false;
      else if (k === 'b') ajustar({ herramienta: 'cuchilla' });
      else if (k === 'a') ajustar({ herramienta: 'seleccion' });
      else if (k === 'n') ajustar({ iman: !almacen.get().iman });
      else if (k === 'backspace' || k === 'delete') borrarSeleccion(e.shiftKey);
      else if (k === 'arrowleft') pasoFotograma(e.shiftKey ? -fps : -1);
      else if (k === 'arrowright') pasoFotograma(e.shiftKey ? fps : 1);
      else if (k === 'arrowup') saltarEdicion(-1);
      else if (k === 'arrowdown') saltarEdicion(1);
      else if (k === 'home') irA(0);
      else if (k === 'k') reproducir(false);
      else if (k === 'l') reproducir(true);
      else if (k === 'j') {
        reproducir(false);
        irA(reloj.get().t - 1);
      } else if (k === 'z' && e.shiftKey) ajustarZoomATodo((document.querySelector('.linea-scroll') as HTMLElement).clientWidth - 156);
      else if (k === 'escape') ajustar({ seleccion: [] });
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

  return (
    <div className="app" style={{ gridTemplateRows: `44px 1fr 6px ${altoLinea}px` }}>
      <header className="barra">
        <div className="marca">
          <span className="arroba">@</span>Film
        </div>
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
        <button className="boton" onClick={() => setExportar(true)}>
          <Icono n="exportar" t={14} /> Exportar
        </button>
      </header>
      <main className="centro">
        <Biblioteca />
        <Visor />
        <Inspector />
      </main>
      <div className="separador" onPointerDown={arrastrarSeparador} />
      <Linea />
      {exportar && <Exportar cerrar={() => setExportar(false)} />}
    </div>
  );
}
