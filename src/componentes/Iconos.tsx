const RUTAS: Record<string, string> = {
  play: 'M7 5l12 7-12 7z',
  pausa: 'M7 5h4v14H7zM13 5h4v14h-4z',
  anterior: 'M6 5h2v14H6zM20 5v14L9 12z',
  siguiente: 'M16 5h2v14h-2zM4 5l11 7-11 7z',
  cuchilla: 'M9 3l2 9-6 9h3l4-6 4 6h3l-6-9 2-9h-2l-1.5 7L10 3z',
  flecha: 'M6 3l12 9-6 1 3 7-2 1-3-7-4 4z',
  deslizar: 'M2 12l4-4v3h4v2H6v3zM22 12l-4 4v-3h-4v-2h4V8zM11 4h2v16h-2z',
  iman: 'M5 4h4v8a3 3 0 006 0V4h4v8a7 7 0 01-14 0zM5 4v3h4V4M15 4v3h4V4',
  ojo: 'M12 6c5 0 9 6 9 6s-4 6-9 6-9-6-9-6 4-6 9-6zm0 3a3 3 0 100 6 3 3 0 000-6z',
  ojoNo: 'M3 4l17 16-1.4 1.4-3.2-3C14.3 18.8 13.2 19 12 19c-5 0-9-7-9-7a17 17 0 014.2-4.6L1.6 5.4zM12 5c5 0 9 7 9 7a17 17 0 01-2.6 3.4L8.6 6C9.6 5.4 10.8 5 12 5z',
  candado: 'M7 10V8a5 5 0 0110 0v2h1v11H6V10zm2 0h6V8a3 3 0 00-6 0z',
  altavoz: 'M4 9h4l5-4v14l-5-4H4zM16 8a5 5 0 010 8M18 5a9 9 0 010 14',
  silencio: 'M4 9h4l5-4v14l-5-4H4zM16 9l5 6M21 9l-5 6',
  mas: 'M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6z',
  deshacer: 'M9 7V3L3 9l6 6v-4h5a4 4 0 010 8h-2v2h2a6 6 0 000-12z',
  rehacer: 'M15 7V3l6 6-6 6v-4h-5a4 4 0 000 8h2v2h-2a6 6 0 010-12z',
  exportar: 'M11 3h2v10l3-3 1.4 1.4L12 17l-5.4-5.6L8 10l3 3zM4 19h16v2H4z',
  carpeta: 'M3 5h7l2 2h9v12H3z',
  copiar: 'M8 3h12v2H10v10h8V5h2v12H8zM4 7h2v12h10v2H4z',
  duplicar: 'M8 3h12v2H10v10h8V5h2v12H8zM4 7h2v12h10v2H4zM13 7h2v2h2v2h-2v2h-2v-2h-2V9h2z',
};

export function Icono({ n, t = 16 }: { n: string; t?: number }) {
  const trazo = n === 'iman' || n === 'altavoz' || n === 'silencio';
  return (
    <svg width={t} height={t} viewBox="0 0 24 24" aria-hidden="true">
      <path d={RUTAS[n]} fill={trazo ? 'none' : 'currentColor'} stroke={trazo ? 'currentColor' : 'none'} strokeWidth={trazo ? 2 : 0} strokeLinejoin="round" />
    </svg>
  );
}
