# @Film

**Editor de vídeo de escritorio para Mac, con línea de tiempo y propuestas de tu propio Claude.**
De la familia [Aify](https://www.useaify.app). Gratis y con código abierto (AGPL-3.0).

Montas tú, a mano, como en DaVinci Resolve, y la IA te va proponiendo hooks, subtítulos y caption
mientras cortas. La IA es tu Claude: la cuenta que ya tienes en Claude Code, sin claves ni pagos aparte.

## Qué hace ya (fase 1)

- **Línea de tiempo** con pistas de vídeo, texto, gráficos y audio. Lo que está encima sale encima en
  pantalla, mezclando tipos; las pistas se recolocan arrastrando su cabecera.
- **Cortes**: cuchilla (B), corte en el cabezal (⌘B), mover entre pistas, recortar bordes,
  imán, borrar y borrar cerrando hueco (⇧⌫), deshacer/rehacer sin límite práctico.
- **Montar como en Premiere**: arrastrar un corte (cambia la salida de uno y la entrada del otro),
  ⌘ + arrastrar un borde (recorta y cierra el hueco), ⌥⌘ + arrastrar un clip (se desliza entre sus
  vecinos), Q y W, J/K/L, marcadores (M) y monitor de origen con I, O, insertar (,) y sobrescribir (.).
- **Varias secuencias en un proyecto**: el vlog en 16:9 y sus reels en 9:16 con los mismos brutos, cada una en
  su pestaña. Marca un tramo con I y O y pulsa «Sacar», o duplica en otro formato: los vídeos llenan el lienzo
  nuevo y los textos quedan en la zona segura. Una secuencia se puede poner dentro de otra (arrástrala desde
  Medios, o «Meter en una secuencia»): doble clic la abre y lo que cambies dentro se ve fuera. Se exportan en cola.
- **Diseño desde cero** (pestaña Gráficos → «Diseño nuevo»): un editor de formas, texto, imágenes y pluma
  encima del fotograma, con marcos, auto layout, capas, guías y animación por elemento. Se guarda en el
  proyecto y sale igual al exportar. Lo que quieras repetir, a «Mis elementos» (copias sueltas, no enlazadas).
  Con su propia línea de tiempo: keyframes de sitio, escala, giro, opacidad, tamaño, color y trazado en cada
  elemento, «Grabar keyframes» (G), trayectoria en el lienzo y editor de curvas; P, S, R, T, U, J y K como en After.
- **Vídeo y audio enlazados**: un bruto con sonido en V1 arrastra su voz a A1; Alt para tocar solo uno.
- **Mezclador** (el vúmetro de la derecha de la línea de tiempo): volumen, panorámica, silencio y solo de cada
  pista y máster, con vúmetros y LUFS. Lo que se oye es lo que se exporta (el solo también).
- **Medidores de color** (pestaña Color): histograma, forma de onda, RGB y vectorscopio de lo que se ve en el visor.
- **Vista previa fluida con 4K LOG**: proxies 720p automáticos (codificador del Mac),
  dos reproductores por pista para que los jump cuts del mismo bruto no se noten.
- **Formatos** 9:16 (con la zona segura de Instagram), 16:9 y 4:3, con encuadre por clip (zoom y posición).
- **Exportar** a la carpeta `exportar/` del cliente o línea como `AAAA-MM-DD_<pieza>.mp4`:
  H.264 16 Mbps, bt709, AAC 48 kHz. Opción rápida con el codificador del Mac para largos.
- **Copia limpia** (con color, sin música, efectos ni textos) a la Biblioteca de Drive.
- Autoguardado continuo; proyectos `.aifyfilm`.

## Lo que viene

2. Cortar por el texto (transcripción con whisper; quitar muletillas y silencios).
3. Color por clip con los LUT/looks propios y música + SFX con ducking bajo la voz.
4. Panel de IA en vivo: hooks, subtítulos (palabra a palabra, frase a frase, N palabras) y caption.
5. Plantillas de cada cliente (estilo + reglas para la IA).
6. Botón «Programar» en Aify Social (Instagram y TikTok).

## Desarrollo

Necesita Node 22+ y `ffmpeg`/`ffprobe` en el PATH.

```bash
npm install
npm run dev     # Vite + Electron con recarga
npm start       # compila la interfaz y abre la app
npm test        # pruebas del modelo de la línea de tiempo
```

- `shared/modelo.mjs`: modelo de la línea de tiempo (lo usan la interfaz y el exportador).
- `electron/`: proceso principal, medios (proxies, ondas, miniaturas), servidor local con Range, exportación a ffmpeg.
- `shared/secuencias.mjs`: varias secuencias por proyecto y una dentro de otra (`electron/secuencias.mjs`: su vista previa).
- `src/`: interfaz en React (visor + motor de reproducción, línea de tiempo, biblioteca, inspector).

El primer @Film era un fork de FilmCraft; quedó archivado en
[aify-film-filmcraft](https://github.com/dylanstillavato/aify-film-filmcraft).
