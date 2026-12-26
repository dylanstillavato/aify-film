import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * La política de la app ya compilada: solo corre el script que se acaba de hacer, por su huella. En `file://`,
 * «script-src 'self'» deja pasar cualquier .js del disco (y del USB de otro). Y localhost, solo con `npm run dev`.
 */
const politica = {
  name: 'politica',
  apply: 'build' as const,
  writeBundle({ dir }: { dir?: string }) {
    const html = path.join(dir!, 'index.html');
    const huellas: string[] = [];
    let t = fs.readFileSync(html, 'utf8').replace(' ws://localhost:* http://localhost:*', '');
    t = t.replace(/<script type="module"([^>]*) src="([^"]+)"/g, (_, resto, src) => {
      const h = `sha256-${crypto.createHash('sha256').update(fs.readFileSync(path.join(dir!, src))).digest('base64')}`;
      huellas.push(`'${h}'`);
      return `<script type="module"${resto} integrity="${h}" src="${src}"`;
    });
    if (!huellas.length) throw new Error('No encuentro el script de index.html para su huella.');
    fs.writeFileSync(html, t.replace("script-src 'self'", `script-src ${huellas.join(' ')}`));
  },
};

export default defineConfig({
  plugins: [react(), politica],
  base: './',
  server: { port: 5287, strictPort: true },
  build: { outDir: 'dist', emptyOutDir: true },
});
