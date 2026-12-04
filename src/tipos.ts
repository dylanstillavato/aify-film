export type Formato = '9:16' | '16:9' | '4:3';

export interface Medio {
  ruta: string;
  nombre: string;
  tipo: 'video' | 'audio' | 'imagen';
  duracion: number;
  ancho: number;
  alto: number;
  fps: number;
  audio: boolean;
  codec: string;
  log: boolean;
  clave: string;
}

export interface Pista {
  id: string;
  tipo: 'video' | 'audio';
  papel?: 'voz' | 'musica' | 'sfx';
  nombre: string;
  oculta?: boolean;
  muda?: boolean;
  bloqueada?: boolean;
}

export interface Clip {
  id: string;
  medio: string;
  pista: string;
  start: number;
  in: number;
  dur: number;
  volumen?: number;
  escala?: number;
  x?: number;
  y?: number;
  enlace?: string;
  look?: string;
}

export interface Proyecto {
  version: number;
  nombre: string;
  formato: Formato;
  fps: number;
  cliente: string | null;
  medios: Record<string, Medio>;
  pistas: Pista[];
  clips: Clip[];
}

/** Lo que se calcula al abrir (no se guarda en el proyecto). */
export interface EstadoMedio {
  urlProxy?: string;
  proxyPct?: number;
  picos?: number[];
  tira?: { url: string; n: number; intervalo: number; ancho: number; alto: number };
  error?: string;
}

export interface Destino {
  etiqueta: string;
  linea: string;
  carpeta: string;
}

declare global {
  interface Window {
    film: {
      elegirMedios(): Promise<string[]>;
      analizar(ruta: string): Promise<Medio>;
      preparar(id: string, medio: Medio): Promise<boolean>;
      rutaDeArchivo(f: File): string;
      guardar(json: string, ruta?: string | null): Promise<string | null>;
      abrir(): Promise<{ ruta: string; json: string } | null>;
      autoguardar(json: string): Promise<boolean>;
      recuperar(): Promise<string | null>;
      destinos(): Promise<Destino[]>;
      elegirCarpeta(): Promise<string | null>;
      exportar(p: Proyecto, op: { carpeta: string; pieza: string; fecha: string; limpia: boolean; rapido: boolean; linea: string }): Promise<{ salida: string; biblioteca: string | null }>;
      cancelarExportacion(): Promise<boolean>;
      mostrarEnFinder(ruta: string): Promise<void>;
      alProgresoMedio(fn: (d: { id: string } & EstadoMedio) => void): () => void;
      alProgresoExport(fn: (d: { pct: number }) => void): () => void;
      alMenu(fn: (id: string) => void): () => void;
    };
  }
}
