// El autoguardado: el proyecto abierto en un archivo (autoguardado.aifyfilm), entero, un segundo y medio después
// de cada cambio. La interfaz manda la secuencia abierta en cada guardado y las demás solo cuando cambian (al
// dejarlas), cada una con su huella: con un vlog de 1.500 clips y diez reels en el mismo proyecto, mover un clip
// no puede volver a leer y escribir en texto los once montajes. Aquí se guardan esos textos y se pegan.
//
// Seguro: si el autoguardado que hay es de OTRO proyecto con cambios sin guardar (p. ej. se pulsa «Nuevo» sin
// guardar), antes de pisarlo se copia a copias/ (se quedan las 20 últimas).
import fs from 'node:fs';
import path from 'node:path';
import { escribirEntero } from './escribir.mjs';
import { sanearProyecto } from '../shared/sanear.mjs';
import { activarSecuencia, esSecuencia, hayMontaje, resolverSecuencias } from '../shared/secuencias.mjs';

/** `alCambiar(proyecto)` recibe el proyecto listo para exportarlo por detrás (con lo de las secuencias que lleve dentro). */
export function crearAutoguardado({ ruta, copias, alCambiar }) {
  const guardadas = new Map(); // huella → { texto, s (la secuencia, saneada), hay }
  let ultimo = null; // lo último que se ha escrito aquí: { quien, guardado, hay, marca }
  let abierto = null; // { proyecto, secuencias }

  const marcaDe = () => {
    try {
      const st = fs.statSync(ruta());
      return `${st.size}|${st.mtimeMs}`;
    } catch {
      return null;
    }
  };
  const quienEs = (d) => d.ruta || d.proyecto?.nombre;
  /** Lo que hay en el archivo. Solo se lee si no lo hemos escrito nosotros. */
  const antes = () => {
    const marca = marcaDe();
    if (!marca) return null;
    if (ultimo?.marca === marca) return ultimo;
    const d = JSON.parse(fs.readFileSync(ruta(), 'utf8'));
    return { quien: quienEs(d), guardado: d.guardado, hay: hayMontaje(d.proyecto) };
  };
  const conTodas = (proyecto, secuencias) => (secuencias ? { ...proyecto, secuencias } : proyecto);

  return {
    /**
     * `d` = { proyecto (JSON sin la lista de secuencias), ruta, guardado, secuencias: [huellas en orden] | null,
     * nuevas: { huella: JSON } }. true, o { faltan } si alguna huella no se conoce (la interfaz la manda otra vez).
     */
    guardar(d) {
      if (typeof d?.proyecto !== 'string') throw new Error('Eso no es un autoguardado.');
      for (const [h, texto] of Object.entries(d.nuevas ?? {})) {
        const [s] = sanearProyecto({ secuencias: [JSON.parse(texto)] }).secuencias;
        guardadas.set(h, { texto, s, hay: !!s?.clips?.length });
      }
      const orden = Array.isArray(d.secuencias) ? d.secuencias : null;
      const faltan = orden?.filter((h) => !guardadas.has(h)) ?? [];
      if (faltan.length) return { faltan };
      for (const h of guardadas.keys()) if (!orden?.includes(h)) guardadas.delete(h);

      const proyecto = JSON.parse(d.proyecto);
      const lista = orden?.map((h) => guardadas.get(h));
      try {
        const sano = sanearProyecto(proyecto);
        abierto = { proyecto: sano, secuencias: lista?.map((x) => x.s) };
        const conOtras = Object.values(sano.medios ?? {}).some(esSecuencia);
        alCambiar(conOtras ? resolverSecuencias(conTodas(sano, abierto.secuencias)) : sano);
      } catch {}
      const ahora = { quien: quienEs({ ruta: d.ruta, proyecto }), guardado: d.guardado, hay: !!proyecto?.clips?.length || !!lista?.some((x) => x.hay) };
      try {
        const viejo = antes();
        const otro = viejo && viejo.quien !== ahora.quien && !viejo.guardado && viejo.hay;
        // Un proyecto vacío nunca pisa a otro sin guardar que tiene clips (pasó el 2026-12-05 al recargar: entró un
        // «Sin título» vacío y se llevó el montaje). Se guarda cuando tenga algo.
        if (otro && !ahora.hay) return true;
        if (otro) {
          const dir = copias();
          fs.mkdirSync(dir, { recursive: true });
          fs.copyFileSync(ruta(), path.join(dir, `autoguardado-${new Date().toISOString().replace(/[:.]/g, '-')}.aifyfilm`));
          const viejas = fs.readdirSync(dir).filter((f) => f.endsWith('.aifyfilm')).sort();
          for (const f of viejas.slice(0, Math.max(0, viejas.length - 20))) fs.unlinkSync(path.join(dir, f));
        }
      } catch {
        /* el seguro nunca impide guardar */
      }
      const junto = lista ? `${d.proyecto.slice(0, -1)},"secuencias":[${lista.map((x) => x.texto).join(',')}]}` : d.proyecto;
      escribirEntero(ruta(), `{"proyecto":${junto},"ruta":${JSON.stringify(d.ruta ?? null)},"guardado":${JSON.stringify(!!d.guardado)}}`);
      ultimo = { ...ahora, marca: marcaDe() };
      return true;
    },
    /** Las demás secuencias del proyecto abierto, cada una como si estuviera abierta y lista para exportar. */
    otras() {
      const p = abierto?.secuencias && conTodas(abierto.proyecto, abierto.secuencias);
      return p ? p.secuencias.filter((s) => s.id !== p.secuencia).map((s) => resolverSecuencias(activarSecuencia(p, s.id))) : [];
    },
  };
}
