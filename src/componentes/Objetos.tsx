// Objetos animados (motion graphics): lupa, portátil, móvil, casa, llave, bombilla, reloj,
// dinero, ubicación, check, gráfica que sube y corazón. Cada uno entra con un pop con rebote y
// un destello alrededor, anima sus partes (la tapa del portátil se abre, la bombilla se
// enciende, el pin cae…), flota mientras está y sale encogiendo. Todo depende solo del tiempo
// local del clip, así que la exportación sale igual que la vista previa.
import { useId } from 'react';
import type { Grafico } from '../tipos';

const SANS = '"Helvetica Neue", Helvetica, Arial, sans-serif';
const lim = (x: number) => Math.max(0, Math.min(1, x));
const suave = (x: number) => 1 - Math.pow(1 - lim(x), 3);
/** Rebote al llegar (se pasa un poco y vuelve). */
const rebote = (x: number) => {
  const t = lim(x);
  const c = 1.7;
  return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2);
};
/** Cae y rebota en el suelo. */
const cae = (x: number) => {
  const t = lim(x);
  const n = 7.5625;
  const d = 2.75;
  if (t < 1 / d) return n * t * t;
  if (t < 2 / d) return n * (t - 1.5 / d) ** 2 + 0.75;
  if (t < 2.5 / d) return n * (t - 2.25 / d) ** 2 + 0.9375;
  return n * (t - 2.625 / d) ** 2 + 0.984375;
};
/** Tramo de una animación: 0 antes de `a`, 1 después de `b`. */
const tramo = (t: number, a: number, b: number) => lim((t - a) / (b - a));

/** Aclara (f > 0) u oscurece (f < 0) un color. */
function tono(hex: string, f: number) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((x) => x + x).join('') : h.slice(0, 6), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(f >= 0 ? v + (255 - v) * f : v * (1 + f)));
  return `rgb(${c.join(',')})`;
}

type Dibujo = (t: number, ac: string, id: string) => React.ReactNode;

/** Degradado vertical de un color (más claro arriba). */
const Deg = ({ id, c, a = 0.25, b = -0.25 }: { id: string; c: string; a?: number; b?: number }) => (
  <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stopColor={tono(c, a)} />
    <stop offset="1" stopColor={tono(c, b)} />
  </linearGradient>
);

const DIBUJOS: Record<string, { acento: string; dibujo: Dibujo }> = {
  lupa: {
    acento: '#1E78FF',
    dibujo: (t, ac, id) => {
      // Busca: da vueltas pequeñas, y un brillo cruza el cristal.
      const b = tramo(t, 0.5, 1);
      const dx = Math.sin(t * 3.2) * 9 * b;
      const dy = Math.cos(t * 3.2) * 6 * b;
      const brillo = ((t - 0.45) % 1.6) / 1.6;
      return (
        <g transform={`translate(${dx} ${dy})`}>
          <defs>
            <Deg id={`${id}a`} c={ac} />
            <clipPath id={`${id}c`}>
              <circle cx="84" cy="84" r="46" />
            </clipPath>
          </defs>
          <line x1="120" y1="120" x2="168" y2="168" stroke="#2a2a33" strokeWidth="22" strokeLinecap="round" />
          <line x1="120" y1="120" x2="166" y2="166" stroke="#4a4a58" strokeWidth="10" strokeLinecap="round" />
          <circle cx="84" cy="84" r="46" fill="#bfe3ff" opacity="0.35" />
          <g clipPath={`url(#${id}c)`}>
            <rect x={-60 + brillo * 220} y="20" width="22" height="140" fill="#fff" opacity={t > 0.45 ? 0.55 : 0} transform="rotate(30 84 84)" />
          </g>
          <circle cx="84" cy="84" r="50" fill="none" stroke={`url(#${id}a)`} strokeWidth="15" />
          <path d="M58 70 A30 30 0 0 1 78 54" stroke="#fff" strokeWidth="6" strokeLinecap="round" fill="none" opacity="0.85" />
        </g>
      );
    },
  },
  portatil: {
    acento: '#6C5CE7',
    dibujo: (t, ac, id) => {
      // La tapa se abre, la pantalla se enciende y aparecen líneas en ella.
      const abre = suave(tramo(t, 0.25, 0.7));
      const luz = tramo(t, 0.65, 0.9);
      const barra = (i: number, w: number) => tramo(t, 0.8 + i * 0.12, 1.1 + i * 0.12) * w;
      return (
        <g>
          <defs>
            <Deg id={`${id}p`} c={ac} a={0.35} b={-0.15} />
            <linearGradient id={`${id}b`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#d9dbe3" />
              <stop offset="1" stopColor="#8d90a0" />
            </linearGradient>
          </defs>
          <g transform={`translate(0 148) scale(1 ${0.05 + 0.95 * abre}) translate(0 -148)`}>
            <rect x="32" y="44" width="136" height="104" rx="9" fill="#24242c" />
            <rect x="40" y="52" width="120" height="88" rx="4" fill="#0d0d12" />
            <rect x="40" y="52" width="120" height="88" rx="4" fill={`url(#${id}p)`} opacity={luz} />
            <g opacity={luz}>
              <rect x="52" y="66" width={barra(0, 60)} height="9" rx="4.5" fill="#fff" />
              <rect x="52" y="84" width={barra(1, 90)} height="7" rx="3.5" fill="#fff" opacity="0.7" />
              <rect x="52" y="98" width={barra(2, 74)} height="7" rx="3.5" fill="#fff" opacity="0.7" />
              <rect x="52" y="116" width={barra(3, 40)} height="12" rx="6" fill={tono(ac, 0.75)} />
            </g>
          </g>
          <path d="M18 148 H182 L194 162 Q195 168 188 168 H12 Q5 168 6 162 Z" fill={`url(#${id}b)`} />
          <rect x="84" y="150" width="32" height="5" rx="2.5" fill="#6e7180" />
        </g>
      );
    },
  },
  movil: {
    acento: '#22C55E',
    dibujo: (t, ac, id) => {
      // Llega una notificación: el móvil vibra y sale la burbuja.
      const vib = t > 0.6 && t < 1.0 ? Math.sin(t * 90) * 3 : 0;
      const noti = rebote(tramo(t, 0.62, 0.95));
      return (
        <g>
          <defs>
            <Deg id={`${id}m`} c={ac} />
          </defs>
          <g transform={`rotate(${vib} 100 100)`}>
            <rect x="58" y="16" width="84" height="168" rx="16" fill="#1d1d24" />
            <rect x="64" y="24" width="72" height="152" rx="11" fill="#f3f4f8" />
            <rect x="86" y="27" width="28" height="7" rx="3.5" fill="#1d1d24" />
            <rect x="72" y="120" width="56" height="8" rx="4" fill="#d5d7e0" />
            <rect x="72" y="134" width="40" height="8" rx="4" fill="#d5d7e0" />
          </g>
          <g transform={`translate(100 70) scale(${noti}) translate(-100 -70)`}>
            <rect x="40" y="48" width="120" height="44" rx="14" fill={`url(#${id}m)`} />
            <circle cx="62" cy="70" r="11" fill="#fff" opacity="0.9" />
            <rect x="80" y="61" width="62" height="7" rx="3.5" fill="#fff" />
            <rect x="80" y="74" width="44" height="6" rx="3" fill="#fff" opacity="0.7" />
            <circle cx="156" cy="50" r="10" fill="#E0284B" />
            <text x="156" y="54.5" textAnchor="middle" fontSize="13" fontWeight="700" fill="#fff" fontFamily={SANS}>
              1
            </text>
          </g>
        </g>
      );
    },
  },
  casa: {
    acento: '#FF6A00',
    dibujo: (t, ac, id) => {
      // Las paredes suben, el tejado cae y se encienden las ventanas.
      const muro = suave(tramo(t, 0.1, 0.45));
      const tejado = cae(tramo(t, 0.35, 0.85));
      const luz = tramo(t, 0.9, 1.1);
      return (
        <g>
          <defs>
            <Deg id={`${id}t`} c={ac} />
            <linearGradient id={`${id}w`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#ffffff" />
              <stop offset="1" stopColor="#dfe2ea" />
            </linearGradient>
          </defs>
          <ellipse cx="100" cy="176" rx={70 * muro} ry="7" fill="#000" opacity="0.18" />
          <g transform={`translate(0 174) scale(1 ${muro}) translate(0 -174)`}>
            <rect x="46" y="92" width="108" height="82" rx="4" fill={`url(#${id}w)`} />
            <rect x="88" y="126" width="26" height="48" rx="3" fill={tono(ac, -0.45)} />
            <circle cx="108" cy="152" r="2.5" fill="#F2E14C" />
            <rect x="58" y="108" width="22" height="22" rx="3" fill={luz > 0 ? '#F2E14C' : '#9aa1b3'} opacity={0.6 + 0.4 * luz} />
            <rect x="122" y="108" width="22" height="22" rx="3" fill={luz > 0 ? '#F2E14C' : '#9aa1b3'} opacity={0.6 + 0.4 * luz} />
          </g>
          <g transform={`translate(0 ${(tejado - 1) * 110})`} opacity={t > 0.35 ? 1 : 0}>
            <rect x="128" y="50" width="14" height="30" fill={tono(ac, -0.35)} />
            <path d="M34 98 L100 40 L166 98 Q170 104 162 104 H38 Q30 104 34 98 Z" fill={`url(#${id}t)`} />
          </g>
        </g>
      );
    },
  },
  llave: {
    acento: '#F2B705',
    dibujo: (t, ac, id) => {
      // Gira como al abrir una puerta y le cruza un brillo.
      const giro = suave(tramo(t, 0.55, 0.95)) * -90 + suave(tramo(t, 1.05, 1.35)) * 90;
      return (
        <g transform={`rotate(${giro} 64 100)`}>
          <defs>
            <Deg id={`${id}k`} c={ac} a={0.4} b={-0.3} />
          </defs>
          <circle cx="64" cy="100" r="36" fill={`url(#${id}k)`} />
          <circle cx="64" cy="100" r="15" fill="none" stroke={tono(ac, -0.4)} strokeWidth="6" />
          <rect x="92" y="91" width="86" height="18" rx="6" fill={`url(#${id}k)`} />
          <rect x="146" y="105" width="12" height="22" rx="3" fill={`url(#${id}k)`} />
          <rect x="164" y="105" width="12" height="16" rx="3" fill={`url(#${id}k)`} />
          <path d="M42 86 A26 26 0 0 1 60 72" stroke="#fff" strokeWidth="5" strokeLinecap="round" fill="none" opacity="0.8" />
        </g>
      );
    },
  },
  bombilla: {
    acento: '#F2E14C',
    dibujo: (t, ac, id) => {
      // Se enciende (parpadea una vez) y salen rayos.
      const on = t < 0.55 ? 0 : t < 0.62 ? 1 : t < 0.68 ? 0.2 : 1;
      const rayos = suave(tramo(t, 0.65, 1.0));
      return (
        <g>
          <defs>
            <radialGradient id={`${id}g`} cx="0.45" cy="0.4" r="0.7">
              <stop offset="0" stopColor="#ffffff" />
              <stop offset="0.5" stopColor={ac} />
              <stop offset="1" stopColor={tono(ac, -0.25)} />
            </radialGradient>
          </defs>
          <circle cx="100" cy="82" r={70} fill={ac} opacity={0.25 * on} />
          {Array.from({ length: 8 }, (_, i) => {
            const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
            const r0 = 62;
            const r1 = 62 + 22 * rayos;
            return <line key={i} x1={100 + Math.cos(a) * r0} y1={82 + Math.sin(a) * r0} x2={100 + Math.cos(a) * r1} y2={82 + Math.sin(a) * r1} stroke={ac} strokeWidth="7" strokeLinecap="round" opacity={rayos} />;
          })}
          <path d="M100 32 A46 46 0 0 1 128 115 Q122 122 122 132 H78 Q78 122 72 115 A46 46 0 0 1 100 32 Z" fill={on ? `url(#${id}g)` : '#e6e8ee'} />
          <path d="M84 132 V110 Q100 96 116 110 V132" fill="none" stroke={on ? tono(ac, -0.45) : '#a7abb8'} strokeWidth="4" />
          <rect x="78" y="134" width="44" height="10" rx="4" fill="#8d90a0" />
          <rect x="80" y="146" width="40" height="10" rx="4" fill="#6e7180" />
          <rect x="88" y="158" width="24" height="9" rx="4" fill="#4a4a58" />
          <path d="M78 58 A28 28 0 0 1 94 46" stroke="#fff" strokeWidth="6" strokeLinecap="round" fill="none" opacity="0.8" />
        </g>
      );
    },
  },
  reloj: {
    acento: '#E0284B',
    dibujo: (t, ac, id) => {
      // Las agujas dan vueltas rápidas y frenan.
      const v = suave(tramo(t, 0.3, 1.4));
      const min = v * 720;
      const hora = v * 120;
      return (
        <g>
          <defs>
            <Deg id={`${id}r`} c={ac} />
          </defs>
          <circle cx="100" cy="104" r="72" fill={`url(#${id}r)`} />
          <circle cx="100" cy="104" r="60" fill="#fff" />
          {Array.from({ length: 12 }, (_, i) => (
            <line key={i} x1="100" y1="50" x2="100" y2={i % 3 ? 56 : 60} stroke="#2a2a33" strokeWidth={i % 3 ? 3 : 5} strokeLinecap="round" transform={`rotate(${i * 30} 100 104)`} />
          ))}
          <line x1="100" y1="104" x2="100" y2="74" stroke="#2a2a33" strokeWidth="7" strokeLinecap="round" transform={`rotate(${hora} 100 104)`} />
          <line x1="100" y1="104" x2="100" y2="60" stroke={ac} strokeWidth="4" strokeLinecap="round" transform={`rotate(${min} 100 104)`} />
          <circle cx="100" cy="104" r="6" fill="#2a2a33" />
          <rect x="88" y="20" width="24" height="14" rx="4" fill={tono(ac, -0.3)} />
        </g>
      );
    },
  },
  dinero: {
    acento: '#22C55E',
    dibujo: (t, ac, id) => {
      // Caen tres monedas y se apilan; el billete de detrás se despliega.
      const billete = suave(tramo(t, 0.1, 0.45));
      const moneda = (i: number) => cae(tramo(t, 0.35 + i * 0.18, 0.75 + i * 0.18));
      return (
        <g>
          <defs>
            <Deg id={`${id}d`} c={ac} />
            <linearGradient id={`${id}o`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#FFE27A" />
              <stop offset="1" stopColor="#D99A00" />
            </linearGradient>
          </defs>
          <g transform={`translate(78 96) rotate(${-14 * billete}) scale(${billete}) translate(-78 -96)`}>
            <rect x="18" y="62" width="124" height="68" rx="8" fill={`url(#${id}d)`} />
            <rect x="26" y="70" width="108" height="52" rx="5" fill="none" stroke="#fff" strokeWidth="3" opacity="0.6" />
            <circle cx="80" cy="96" r="17" fill="#fff" opacity="0.85" />
            <text x="80" y="104" textAnchor="middle" fontSize="22" fontWeight="800" fill={tono(ac, -0.35)} fontFamily={SANS}>
              €
            </text>
          </g>
          {[0, 1, 2].map((i) => {
            const y = 160 - i * 16;
            return (
              <g key={i} transform={`translate(0 ${(moneda(i) - 1) * 170})`} opacity={moneda(i) > 0 ? 1 : 0}>
                <ellipse cx="140" cy={y + 6} rx="34" ry="12" fill="#B77F00" />
                <ellipse cx="140" cy={y} rx="34" ry="12" fill={`url(#${id}o)`} />
                <ellipse cx="140" cy={y} rx="22" ry="7" fill="none" stroke="#fff" strokeWidth="2" opacity="0.6" />
              </g>
            );
          })}
        </g>
      );
    },
  },
  ubicacion: {
    acento: '#E0284B',
    dibujo: (t, ac, id) => {
      // El pin cae, rebota y del suelo salen ondas.
      const c = cae(tramo(t, 0.05, 0.7));
      const onda = ((t - 0.7) % 1.2) / 1.2;
      return (
        <g>
          <defs>
            <Deg id={`${id}u`} c={ac} />
          </defs>
          {t > 0.7 && <ellipse cx="100" cy="170" rx={20 + 60 * onda} ry={(20 + 60 * onda) * 0.28} fill="none" stroke={ac} strokeWidth="4" opacity={1 - onda} />}
          <ellipse cx="100" cy="170" rx={26 * c} ry={8 * c} fill="#000" opacity="0.22" />
          <g transform={`translate(0 ${(c - 1) * 140})`}>
            <path d="M100 168 C76 132 50 110 50 78 A50 50 0 0 1 150 78 C150 110 124 132 100 168 Z" fill={`url(#${id}u)`} />
            <circle cx="100" cy="78" r="20" fill="#fff" />
            <path d="M68 60 A36 36 0 0 1 88 40" stroke="#fff" strokeWidth="6" strokeLinecap="round" fill="none" opacity="0.6" />
          </g>
        </g>
      );
    },
  },
  check: {
    acento: '#22C55E',
    dibujo: (t, ac, id) => {
      // El círculo se dibuja y luego la marca.
      const aro = suave(tramo(t, 0.05, 0.5));
      const marca = suave(tramo(t, 0.45, 0.8));
      const L = 2 * Math.PI * 70;
      return (
        <g>
          <defs>
            <Deg id={`${id}c`} c={ac} />
          </defs>
          <circle cx="100" cy="100" r="70" fill={`url(#${id}c)`} opacity={aro} />
          <circle cx="100" cy="100" r="70" fill="none" stroke={tono(ac, 0.5)} strokeWidth="8" strokeDasharray={L} strokeDashoffset={L * (1 - aro)} transform="rotate(-90 100 100)" />
          <path d="M66 102 L90 126 L138 78" fill="none" stroke="#fff" strokeWidth="16" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="110" strokeDashoffset={110 * (1 - marca)} />
        </g>
      );
    },
  },
  subida: {
    acento: '#1E78FF',
    dibujo: (t, ac, id) => {
      // Las barras crecen y la flecha sube por encima.
      const barra = (i: number) => suave(tramo(t, 0.15 + i * 0.12, 0.5 + i * 0.12));
      const flecha = suave(tramo(t, 0.6, 1.1));
      const alturas = [40, 66, 92, 124];
      return (
        <g>
          <defs>
            <Deg id={`${id}s`} c={ac} />
          </defs>
          <line x1="22" y1="172" x2="182" y2="172" stroke="#fff" strokeWidth="5" strokeLinecap="round" opacity="0.8" />
          {alturas.map((h, i) => (
            <rect key={i} x={32 + i * 38} y={172 - h * barra(i)} width="28" height={h * barra(i)} rx="5" fill={`url(#${id}s)`} />
          ))}
          <path d="M30 140 L72 108 L108 118 L168 50" fill="none" stroke="#F2E14C" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="220" strokeDashoffset={220 * (1 - flecha)} />
          <path d="M150 46 L172 46 L172 68" fill="none" stroke="#F2E14C" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" opacity={flecha > 0.95 ? 1 : 0} />
        </g>
      );
    },
  },
  corazon: {
    acento: '#E0284B',
    dibujo: (t, ac, id) => {
      // Late y suelta corazones pequeños que suben.
      const late = t > 0.5 ? 1 + 0.08 * Math.max(0, Math.sin(t * 9)) : 1;
      const p = (i: number) => (((t - 0.6 - i * 0.35) % 1.2) + 1.2) % 1.2 / 1.2;
      const forma = 'M100 170 C40 130 20 96 20 70 A40 40 0 0 1 100 52 A40 40 0 0 1 180 70 C180 96 160 130 100 170 Z';
      return (
        <g>
          <defs>
            <Deg id={`${id}h`} c={ac} />
          </defs>
          {t > 0.6 &&
            [0, 1, 2].map((i) => (
              <path key={i} d={forma} fill={ac} opacity={(1 - p(i)) * 0.8} transform={`translate(${[150, 40, 120][i]} ${40 - p(i) * 60}) scale(0.18) translate(-100 -110)`} />
            ))}
          <g transform={`translate(100 110) scale(${late}) translate(-100 -110)`}>
            <path d={forma} fill={`url(#${id}h)`} />
            <path d="M48 70 A22 22 0 0 1 70 52" stroke="#fff" strokeWidth="8" strokeLinecap="round" fill="none" opacity="0.7" />
          </g>
        </g>
      );
    },
  },
};

export const OBJETOS = Object.keys(DIBUJOS);
export const acentoObjeto = (tipo: string) => DIBUJOS[tipo]?.acento || '#1E78FF';

/** Un objeto animado con su entrada, su flotar, su salida y el texto (opcional) debajo. */
/** ¿Emoji en negativo? (va en la capa del negativo, como los subtítulos en negativo). */
/** Paletas del estilo «Difuminado» (azulejo con degradado y el icono o la letra desenfocados). */
export const PALETAS_DIFUSO: Record<string, { nombre: string; arriba: string; abajo: string; icono: string }> = {
  fuego: { nombre: 'Fuego', arriba: '#3a0516', abajo: '#FF6A1F', icono: '#14000a' },
  lima: { nombre: 'Lima', arriba: '#E9FF3A', abajo: '#A8F03A', icono: '#7B2CFF' },
  bosque: { nombre: 'Bosque', arriba: '#06210f', abajo: '#0c3a1a', icono: '#5BF08A' },
  hielo: { nombre: 'Hielo', arriba: '#5ED8FF', abajo: '#3FB8F0', icono: '#FF4FD8' },
  orquidea: { nombre: 'Orquídea', arriba: '#F58BEA', abajo: '#9B3FD6', icono: '#12001c' },
  noche: { nombre: 'Noche', arriba: '#0a1240', abajo: '#2436b8', icono: '#86D4FF' },
  aurora: { nombre: 'Aurora', arriba: '#FF0A78', abajo: '#6B5BFF', icono: '#FFFFFF' },
  neon: { nombre: 'Neón', arriba: '#020c03', abajo: '#05170a', icono: '#59F21A' },
  rubi: { nombre: 'Rubí', arriba: '#1c0009', abajo: '#3d0016', icono: '#FF3B6B' },
};

/** Banderas y mundos: su dibujo es su color, así que van siempre como en el iPhone. */
export const emojiConSuColor = (e?: string) => /\p{Regional_Indicator}|[\u{1F30D}-\u{1F30F}]/u.test(e || '');

export const emojiNegativo = (g?: Grafico) => g?.tipo === 'emoji' && g.datos.unicolor === 'neg' && !emojiConSuColor(g.datos.emoji);

export function Objeto({ g, local, dur, k, tinte }: { g: Grafico; local: number; dur: number; k: number; tinte?: string }) {
  const id = useId().replace(/:/g, '');
  const esEmoji = g.tipo === 'emoji';
  const def = esEmoji ? null : DIBUJOS[g.tipo];
  if (!esEmoji && !def) return null;
  // Emoji: como en el iPhone, o de un solo color (silueta del color elegido).
  // Negativo: silueta (el color lo pone la capa del negativo con `tinte`; suelto, su color).
  const modo = esEmoji && !emojiConSuColor(g.datos.emoji) ? g.datos.unicolor : '';
  const neg = esEmoji && modo === 'neg';
  const unicolor = esEmoji && (modo === 'si' || neg);
  const difuso = esEmoji && modo === 'difuso';
  const ac = tinte || g.acento || (esEmoji ? (neg ? '#1E78FF' : unicolor ? '#FFFFFF' : '#F2E14C') : def!.acento);
  const e = tramo(local, 0, 0.55);
  const fuera = tramo(local, dur - 0.3, dur);
  const escala = rebote(e) * (1 - fuera * fuera * (2.7 * fuera - 1.7));
  const giro = (1 - suave(e)) * -16 + Math.sin(local * 1.8) * 2 * tramo(local, 0.5, 1);
  const flota = Math.sin(local * 2.4) * 5 * tramo(local, 0.5, 1);
  // Destello al entrar: rayitas que salen del centro.
  const d = tramo(local, 0.12, 0.6);
  const lado = 420 * k;
  const texto = (g.datos.texto || '').trim();
  const t2 = suave(tramo(local, 0.45, 0.8)) * (1 - fuera);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14 * k }}>
      <svg width={lado} height={lado} viewBox="0 0 200 200" style={{ overflow: 'visible', transform: `translateY(${flota * k}px) rotate(${giro}deg) scale(${Math.max(0, escala)})`, filter: tinte ? undefined : `drop-shadow(0 ${10 * k}px ${16 * k}px rgba(0,0,0,.35))` }}>
        {d > 0 && d < 1 && (
          <g opacity={1 - d}>
            {Array.from({ length: 10 }, (_, i) => {
              const a = (i / 10) * Math.PI * 2;
              const r0 = 70 + 40 * d;
              const r1 = r0 + 26 * (1 - d);
              return <line key={i} x1={100 + Math.cos(a) * r0} y1={100 + Math.sin(a) * r0} x2={100 + Math.cos(a) * r1} y2={100 + Math.sin(a) * r1} stroke={i % 2 && !tinte ? '#fff' : ac} strokeWidth="6" strokeLinecap="round" />;
            })}
          </g>
        )}
        {difuso ? (
          <Difuso g={g} local={local} id={id} tinte={tinte} />
        ) : esEmoji ? (
          <>
            {unicolor && (
              <defs>
                <filter id={`${id}u`}>
                  <feFlood floodColor={ac} />
                  <feComposite in2="SourceAlpha" operator="in" />
                </filter>
              </defs>
            )}
            <text x="100" y="104" textAnchor="middle" dominantBaseline="central" fontSize="150" fontFamily='"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif' filter={unicolor ? `url(#${id}u)` : undefined}>
              {g.datos.emoji || '✨'}
            </text>
          </>
        ) : (
          def!.dibujo(local, ac, id)
        )}
      </svg>
      {texto && (
        <div
          style={{
            fontFamily: g.fuente ? `"${g.fuente}", ${SANS}` : SANS,
            fontWeight: 700,
            fontSize: 58 * k,
            letterSpacing: '-0.01em',
            color: tinte || g.color || '#fff',
            background: (!difuso && g.fondo) || 'transparent',
            padding: !difuso && g.fondo ? `${8 * k}px ${22 * k}px` : 0,
            borderRadius: 14 * k,
            whiteSpace: 'nowrap',
            textShadow: g.fondo || tinte ? undefined : `0 ${3 * k}px ${14 * k}px rgba(0,0,0,.5)`,
            opacity: t2,
            transform: `translateY(${(1 - t2) * 24 * k}px)`,
          }}
        >
          {texto}
        </div>
      )}
    </div>
  );
}

/**
 * Estilo «Difuminado»: azulejo redondeado con degradado, borde con brillo y el icono (o la letra)
 * como una mancha de luz desenfocada que se enfoca un poco al entrar y respira mientras está.
 */
function Difuso({ g, local, id, tinte }: { g: Grafico; local: number; id: string; tinte?: string }) {
  const pal = PALETAS_DIFUSO[g.datos.paleta || 'aurora'] || PALETAS_DIFUSO.aurora;
  const abajo = tinte || g.fondo || pal.abajo;
  const arriba = tinte || (g.fondo ? tono(g.fondo, -0.7) : pal.arriba);
  const icono = tinte || g.acento || pal.icono;
  // Desenfoque: de muy borroso a su punto al entrar, y luego respira.
  const enfoque = 1 - suave(tramo(local, 0.15, 0.9));
  const base = 3 + Number(g.datos.desenfoque ?? 0.5) * 14; // barra «Desenfoque» (0-1)
  const sd = base + enfoque * 18 + Math.sin(local * 2.2) * 1.2;
  const forma = 'M100 12 C170 12 188 30 188 100 C188 170 170 188 100 188 C30 188 12 170 12 100 C12 30 30 12 100 12 Z';
  return (
    <g>
      <defs>
        <clipPath id={`${id}dc`}>
          <path d={forma} />
        </clipPath>
        <linearGradient id={`${id}dg`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={arriba} />
          <stop offset="1" stopColor={abajo} />
        </linearGradient>
        <filter id={`${id}d1`} x="-50%" y="-50%" width="200%" height="200%">
          <feFlood floodColor={icono} />
          <feComposite in2="SourceAlpha" operator="in" />
          <feGaussianBlur stdDeviation={sd} />
        </filter>
        <filter id={`${id}d2`} x="-50%" y="-50%" width="200%" height="200%">
          <feFlood floodColor={icono} />
          <feComposite in2="SourceAlpha" operator="in" />
          <feGaussianBlur stdDeviation={sd * 2.4} />
        </filter>
        <filter id={`${id}db`} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="3" />
        </filter>
      </defs>
      <g clipPath={`url(#${id}dc)`}>
        <rect x="0" y="0" width="200" height="200" fill={`url(#${id}dg)`} />
        <text x="100" y="106" textAnchor="middle" dominantBaseline="central" fontSize="140" fontWeight="800" fontFamily='"Apple Color Emoji", "Helvetica Neue", sans-serif' filter={`url(#${id}d2)`} opacity="0.7">
          {g.datos.emoji || '✨'}
        </text>
        <text x="100" y="106" textAnchor="middle" dominantBaseline="central" fontSize="132" fontWeight="800" fontFamily='"Apple Color Emoji", "Helvetica Neue", sans-serif' filter={`url(#${id}d1)`}>
          {g.datos.emoji || '✨'}
        </text>
        {/* Borde con luz (como un cristal) */}
        <path d={forma} fill="none" stroke={tono(abajo.startsWith("#") ? abajo : "#ffffff", 0.6)} strokeOpacity="0.8" strokeWidth="7" filter={`url(#${id}db)`} />
      </g>
      <path d={forma} fill="none" stroke="#ffffff" strokeOpacity="0.35" strokeWidth="1.2" />
    </g>
  );
}
