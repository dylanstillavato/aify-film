// Inspector de textos y gráficos: «Detrás de la persona» (⇧⌘D). Va a todos los textos y gráficos
// seleccionados de una vez; la persona se recorta con su silueta (Vision), como los subtítulos.
import { detrasSeleccion, ponerDetrasSeleccion } from '../acciones';
import { useEstado } from '../estado';

export function CasillaDetras() {
  // Se vuelve a pintar con cada cambio del proyecto o de la selección.
  useEstado((e) => e.proyecto);
  const n = useEstado((e) => e.seleccion.length);
  const v = detrasSeleccion();
  if (v === null) return null;
  return (
    <label className="casilla" title="La persona del vídeo pasa por delante (⇧⌘D)">
      <input type="checkbox" checked={v} onChange={(e) => ponerDetrasSeleccion(e.target.checked)} /> Detrás de la persona{n > 1 ? ' (todos los seleccionados)' : ''}
    </label>
  );
}
