// Inspector: trato de cine del plano (viñeta, B/N, rojo, oscuro, cromático) y filtros de sonido del
// clip (paso alto, paso bajo con barrido, medio/lados, canales, al revés). Cada cambio, un paso de
// deshacer. Lo mismo se ve en la vista previa y sale en la exportación.
import type { AudioFx, Clip, Trato } from '../tipos';
import { SIN_FILTRO } from '../../shared/documental.mjs';

type Ed = (c: Partial<Clip>) => void;
const limpio = <T extends object>(o: T) => (Object.values(o).some((v) => v !== undefined && v !== false) ? o : undefined);

export function EditorTrato({ clip, ed }: { clip: Clip; ed: Ed }) {
  const t: Trato = clip.trato || {};
  const poner = (c: Partial<Trato>) => ed({ trato: limpio({ ...t, ...c }) as Trato | undefined });
  return (
    <>
      <h4>Trato de cine</h4>
      <label className="casilla">
        <input type="checkbox" checked={!!t.vineta} onChange={(e) => poner({ vineta: e.target.checked ? Math.PI / 5 : undefined })} /> Viñeta (π/5)
      </label>
      <label className="casilla">
        <input type="checkbox" checked={!!t.bn} onChange={(e) => poner({ bn: e.target.checked ? { modo: 'luma', contraste: 1.12, brillo: -4 } : undefined })} /> Blanco y negro
      </label>
      {t.bn && (
        <label className="campo">
          <span>Contraste</span>
          <input type="range" min={0.8} max={1.5} step={0.01} value={t.bn.contraste} onChange={(e) => poner({ bn: { ...t.bn!, contraste: Number(e.target.value) } })} />
          <span className="valor">{t.bn.contraste.toFixed(2)}</span>
        </label>
      )}
      <label className="casilla">
        <input type="checkbox" checked={!!t.rojo} onChange={(e) => poner({ rojo: e.target.checked || undefined })} /> Rojo
      </label>
      <label className="campo">
        <span>Oscuro</span>
        <input type="range" min={0.3} max={1} step={0.01} value={t.oscuro ?? 1} onChange={(e) => poner({ oscuro: Number(e.target.value) < 1 ? Number(e.target.value) : undefined })} onDoubleClick={() => poner({ oscuro: undefined })} />
        <span className="valor">{t.oscuro ? `${Math.round(t.oscuro * 100)} %` : 'no'}</span>
      </label>
      <label className="campo">
        <span>Cromático</span>
        <input type="range" min={0} max={30} step={1} value={t.cromatico ?? 0} onChange={(e) => poner({ cromatico: Number(e.target.value) || undefined })} onDoubleClick={() => poner({ cromatico: undefined })} />
        <span className="valor">{t.cromatico ? `${t.cromatico} px` : 'no'}</span>
      </label>
    </>
  );
}

export function EditorAudioFx({ clip, ed }: { clip: Clip; ed: Ed }) {
  const a: AudioFx = clip.audio || {};
  const poner = (c: Partial<AudioFx>) => ed({ audio: limpio({ ...a, ...c }) as AudioFx | undefined });
  const barrido = (a.pasoBajo?.length ?? 0) > 1 && new Set(a.pasoBajo!.map((k) => k.v)).size > 1;
  const pb = a.pasoBajo?.[0]?.v ?? SIN_FILTRO;
  const lados = a.lados?.[a.lados.length - 1]?.v ?? 1;
  return (
    <>
      <h4>Filtros</h4>
      <label className="campo">
        <span>Quitar graves</span>
        <input type="range" min={0} max={400} step={10} value={a.pasoAlto ?? 0} onChange={(e) => poner({ pasoAlto: Number(e.target.value) || undefined })} onDoubleClick={() => poner({ pasoAlto: undefined })} />
        <span className="valor">{a.pasoAlto ? `${a.pasoAlto} Hz` : 'no'}</span>
      </label>
      {barrido ? (
        <p className="ayuda">
          Bajo el agua con barrido ({a.pasoBajo!.length} puntos).{' '}
          <button className="boton-enlace" onClick={() => poner({ pasoBajo: undefined })}>
            Quitar
          </button>
        </p>
      ) : (
        <label className="campo">
          <span>Bajo el agua</span>
          <input type="range" min={200} max={SIN_FILTRO} step={50} value={pb} onChange={(e) => poner({ pasoBajo: Number(e.target.value) < SIN_FILTRO ? [{ t: clip.in, v: Number(e.target.value) }] : undefined })} onDoubleClick={() => poner({ pasoBajo: undefined })} />
          <span className="valor">{pb < SIN_FILTRO ? `${Math.round(pb)} Hz` : 'no'}</span>
        </label>
      )}
      <label className="campo">
        <span>Abrir estéreo</span>
        <input type="range" min={1} max={5} step={0.1} value={lados} onChange={(e) => poner({ lados: Number(e.target.value) > 1 ? [{ t: clip.in, v: Number(e.target.value) }] : undefined, medio: undefined })} onDoubleClick={() => poner({ lados: undefined, medio: undefined })} />
        <span className="valor">{lados > 1 ? `×${lados.toFixed(1)}` : 'no'}</span>
      </label>
      <label className="campo">
        <span>Izquierda · derecha</span>
        <input type="range" min={-1} max={1} step={0.05} value={a.canales ? a.canales[1] - a.canales[0] : 0} onChange={(e) => { const v = Number(e.target.value); poner({ canales: v ? [Math.min(1, 1 - v), Math.min(1, 1 + v)] : undefined }); }} onDoubleClick={() => poner({ canales: undefined })} />
        <span className="valor">{a.canales ? `${Math.round(a.canales[0] * 100)} · ${Math.round(a.canales[1] * 100)}` : 'centro'}</span>
      </label>
      <label className="casilla">
        <input type="checkbox" checked={!!a.reverso} onChange={(e) => poner({ reverso: e.target.checked || undefined })} /> Al revés
      </label>
    </>
  );
}
