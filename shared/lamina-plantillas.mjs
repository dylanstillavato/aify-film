// Plantillas de partida del editor de diseño: pocas, sobrias y hechas de nodos normales (todo se cambia). Los
// tamaños de los textos son aproximados: al ponerlas, el editor los mide y coloca los marcos (`colocar`).
import { crearNodo, solido } from './lamina.mjs';

const NEGRO = '#111111';
const texto = (t, tam, peso, color, mas = {}) => crearNodo('texto', { texto: t, tam, peso, ancho: Math.round(t.length * tam * 0.52), alto: Math.round(tam * 1.2), rellenos: [solido(color)], ...mas });
const pila = (nombre, dir, hueco, relleno, hijos, mas = {}, auto = {}) => crearNodo('marco', { nombre, ancho: 10, alto: 10, rellenos: [], recorta: undefined, auto: { dir, hueco, relleno, eje: 'ini', cruz: 'ini', ancho: 'contenido', alto: 'contenido', ...auto }, hijos, ...mas });
const entra = (tipo, dur, retraso = 0, mas = {}) => ({ tipo, dur, retraso, curva: 'frena', ...mas });

export const PLANTILLAS_LAMINA = [
  {
    id: 'rotulo',
    nombre: 'Rótulo inferior',
    ayuda: 'Nombre y cargo con una barra. La barra crece y el texto sube detrás',
    // (sitio: de dónde cuelga en el lienzo, en partes del ancho y del alto)
    sitio: { x: 0.08, y: 0.72 },
    crear: () =>
      pila('Rótulo inferior', 'h', 22, [0, 0, 0, 0], [
        crearNodo('linea', { nombre: 'Barra', ancho: 112, giro: 90, bordes: [solido('#FFFFFF')], grosor: 6, anima: { entra: entra('dibuja', 0.4) } }),
        pila('Textos', 'v', 4, [0, 0, 0, 0], [
          texto('Nombre y apellido', 60, 700, '#FFFFFF', { nombre: 'Nombre' }),
          texto('Cargo o empresa', 36, 400, '#FFFFFF', { nombre: 'Cargo', opacidad: 0.8 }),
        ], { escalona: { paso: 0.12, entra: entra('sube', 0.45, 0.2, { fuerza: 0.4 }), sale: { tipo: 'fundido', dur: 0.25 } } }),
      ], { anima: { sale: { tipo: 'fundido', dur: 0.25 } } }, { cruz: 'centro' }),
  },
  {
    id: 'precio',
    nombre: 'Tarjeta de precio',
    ayuda: 'Producto, precio y una nota pequeña',
    sitio: { x: 0.5, y: 0.5 },
    crear: () =>
      pila('Tarjeta de precio', 'v', 20, [44, 48, 44, 48], [
        texto('Producto', 40, 500, NEGRO, { nombre: 'Producto' }),
        pila('Precio', 'h', 10, [0, 0, 0, 0], [texto('49', 150, 700, NEGRO, { nombre: 'Cifra', interlineado: 0.95, espaciado: -0.03 }), texto('€ al mes', 40, 400, NEGRO, { nombre: 'Unidad' })], {}, { cruz: 'fin' }),
        crearNodo('linea', { nombre: 'Separador', ancho: 420, bordes: [solido(NEGRO, 0.15)], grosor: 2, llenaX: true }),
        texto('IVA incluido', 30, 400, NEGRO, { nombre: 'Nota', opacidad: 0.6 }),
      ], { rellenos: [solido('#FFFFFF')], radio: 20, recorta: true, anima: { entra: entra('sube', 0.45, 0, { fuerza: 0.6 }), sale: { tipo: 'fundido', dur: 0.25 } } }),
  },
  {
    id: 'lista',
    nombre: 'Lista',
    ayuda: 'Título y puntos numerados que entran uno detrás de otro',
    sitio: { x: 0.08, y: 0.3 },
    crear: () =>
      pila('Lista', 'v', 36, [0, 0, 0, 0], [
        texto('Lo que necesitas', 72, 700, '#FFFFFF', { nombre: 'Título', espaciado: -0.015 }),
        pila('Puntos', 'v', 22, [0, 0, 0, 0], ['Primer punto', 'Segundo punto', 'Tercer punto'].map((t, i) =>
          pila(`Punto ${i + 1}`, 'h', 24, [0, 0, 0, 0], [texto(String(i + 1), 48, 400, '#FFFFFF', { nombre: 'Número', opacidad: 0.55, modo: 'alto', ancho: 40 }), texto(t, 48, 500, '#FFFFFF', { nombre: 'Texto' })]),
        ), { escalona: { paso: 0.35, entra: entra('sube', 0.4, 0.3, { fuerza: 0.35 }), sale: { tipo: 'fundido', dur: 0.2 } } }),
      ], { anima: { sale: { tipo: 'fundido', dur: 0.25 } } }),
  },
  {
    id: 'boton',
    nombre: 'Botón',
    ayuda: 'Se ajusta a su texto',
    sitio: { x: 0.5, y: 0.7 },
    crear: () => pila('Botón', 'h', 12, [26, 48, 26, 48], [texto('Reservar mesa', 44, 600, NEGRO, { nombre: 'Texto' })], { rellenos: [solido('#FFFFFF')], radio: 999, anima: { entra: entra('pop', 0.4, 0, { fuerza: 0.5 }), sale: { tipo: 'fundido', dur: 0.2 } } }, { cruz: 'centro' }),
  },
  {
    id: 'etiqueta',
    nombre: 'Etiqueta',
    ayuda: 'Una palabra en su recuadro, para señalar algo',
    sitio: { x: 0.5, y: 0.2 },
    crear: () => pila('Etiqueta', 'h', 10, [12, 22, 12, 22], [texto('NOVEDAD', 34, 600, '#FFFFFF', { nombre: 'Texto', espaciado: 0.06 })], { rellenos: [], bordes: [solido('#FFFFFF')], grosor: 3, lado: 'dentro', radio: 6, anima: { entra: entra('fundido', 0.3), sale: { tipo: 'fundido', dur: 0.2 } } }),
  },
];
