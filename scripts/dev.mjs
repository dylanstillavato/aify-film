// Arranca Vite y Electron apuntando a él (recarga en caliente de la interfaz).
import { spawn } from 'node:child_process';
import { createServer } from 'vite';

const servidor = await createServer({ configFile: 'vite.config.ts' });
await servidor.listen();
const url = servidor.resolvedUrls.local[0];
const electron = spawn('npx', ['electron', '.'], { stdio: 'inherit', env: { ...process.env, VITE_DEV_URL: url } });
electron.on('close', () => {
  servidor.close();
  process.exit(0);
});
