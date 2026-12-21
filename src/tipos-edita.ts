// Tipos de «Edita con IA» (shared/brutos.mjs, electron/analisis.mjs). Van aparte de tipos.ts y
// se suman a Proyecto y a window: los proyectos viejos no llevan nada de esto y se ven igual.
import type { Clip, Medio, Pista } from './tipos';

export interface VentanaBruto {
  t: number;
  dur: number;
  nitidez: number;
  movimiento: number;
  temblor: number;
  luz: number;
  altos: number;
  bajos: number;
}
export interface AnalisisBruto {
  clave: string;
  duracion: number;
  fps: number;
  ventanas: VentanaBruto[];
  error?: string;
}
export type Pesos = { nitidez: number; estabilidad: number; exposicion: number; movimiento: number };

export interface VersionMontaje {
  id: string;
  nombre: string;
  clips: Clip[];
  pistas: Pista[];
  creada: number;
  origen: 'ia' | 'mano';
  resumen?: string;
}

export interface EventoPreferencia {
  tipo: 'version' | 'toma' | 'pesos';
  elegida?: string;
  descartadas?: string[];
  por?: string;
  pesos?: Pesos;
  cuando?: number;
}
export interface Preferencias {
  eventos: EventoPreferencia[];
}

declare module './tipos' {
  interface Proyecto {
    nota?: string; // lo que se quiere del vídeo (duración, tono, público, qué cortar)
    duracionObjetivo?: number | null; // s; si no, la de la nota
    versiones?: VersionMontaje[];
    versionActiva?: string | null;
  }
}

declare global {
  interface Window {
    filmEdita: {
      analizar(lista: { id: string; medio: Medio }[]): Promise<Record<string, AnalisisBruto | { error: string } | null>>;
      cancelar(): Promise<void>;
      version(datos: unknown): Promise<any>;
      preferencias(): Promise<Preferencias>;
      guardarPreferencias(prefs: Preferencias): Promise<boolean>;
      alProgreso(fn: (d: { hecho: number; total: number; medio?: string }) => void): () => void;
    };
  }
}
