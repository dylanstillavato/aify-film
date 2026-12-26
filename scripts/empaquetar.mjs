// Empaqueta @Film para Mac: un .dmg por arquitectura (Apple Silicon y Intel), cada uno
// solo con el ffmpeg/ffprobe de su arquitectura. Firma ad-hoc (sin cuenta de desarrollador
// de Apple): la primera vez hay que abrirla con clic derecho → Abrir.
//
//   node scripts/empaquetar.mjs            # las dos
//   node scripts/empaquetar.mjs arm64      # solo una

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import { build } from 'electron-builder';

const arquitecturas = process.argv[2] ? [process.argv[2]] : ['arm64', 'x64'];
const FFMPEG = 'node_modules/ffmpeg-static/ffmpeg';

function ffmpegPara(arch) {
  // ffmpeg-static solo guarda el binario de una arquitectura: se baja el que toca.
  const actual = execFileSync('file', [FFMPEG]).toString();
  const quiere = arch === 'arm64' ? 'arm64' : 'x86_64';
  if (actual.includes(quiere)) return;
  fs.rmSync(FFMPEG, { force: true });
  execFileSync('node', ['node_modules/ffmpeg-static/install.js'], { stdio: 'inherit', env: { ...process.env, npm_config_arch: arch } });
}

execFileSync('npx', ['vite', 'build'], { stdio: 'inherit' });

for (const arch of arquitecturas) {
  ffmpegPara(arch);
  const otra = arch === 'arm64' ? 'x64' : 'arm64';
  await build({
    mac: ['dmg'],
    [arch]: true,
    config: {
      appId: 'app.useaify.film',
      productName: '@Film',
      copyright: 'Aify · AGPL-3.0',
      directories: { output: 'out', buildResources: 'build' },
      files: [
        'electron/**',
        'shared/**',
        'dist/**',
        'package.json',
        '!node_modules/ffprobe-static/bin/{win32,linux}/**',
        `!node_modules/ffprobe-static/bin/darwin/${otra}/**`,
      ],
      asarUnpack: ['node_modules/ffmpeg-static/**', 'node_modules/ffprobe-static/**', 'electron/caras/caras', 'electron/persona/persona'],
      mac: {
        category: 'public.app-category.video',
        icon: 'build/icon.png',
        identity: '-',
        hardenedRuntime: false,
        target: [{ target: 'dmg', arch: [arch] }],
        artifactName: `aify-film-mac-${arch === 'arm64' ? 'apple' : 'intel'}.\${ext}`,
      },
      dmg: { title: '@Film', artifactName: `aify-film-mac-${arch === 'arm64' ? 'apple' : 'intel'}.\${ext}` },
      // Sin las puertas de atrás de Electron: que nadie use @Film (y los permisos que le has dado sobre tus carpetas)
      // como un Node cualquiera. Los interruptores AIFY_FILM_* siguen: solo abren la interfaz de la app.
      electronFuses: {
        runAsNode: false,
        enableNodeOptionsEnvironmentVariable: false,
        enableNodeCliInspectArguments: false,
        onlyLoadAppFromAsar: true,
        resetAdHocDarwinSignature: true,
      },
      publish: null,
    },
  });
}

// Dejar el ffmpeg de este Mac para seguir desarrollando.
ffmpegPara(os.arch() === 'arm64' ? 'arm64' : 'x64');
console.log('Listo: out/aify-film-mac-*.dmg');
