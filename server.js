// Arranque de producción para hostings que ejecutan un archivo con `node`
// (Hostinger → Node.js Web Apps, archivo de entrada `server.js`).
// Hace lo mismo que `npm start` en Railway, en este orden:
//   1. aplica las migraciones pendientes de la base (prisma migrate deploy);
//   2. corre el seed (idempotente: si el sitio ya existe no toca nada);
//   3. levanta la API, que también sirve el frontend compilado (apps/web/dist).
// La API corre con tsx (TypeScript sin compilar), igual que en Railway, porque
// @bismark/shared se consume como código fuente .ts.
'use strict';
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

process.env.NODE_ENV = process.env.NODE_ENV || 'production';

const apiDir = path.join(__dirname, 'apps', 'api');
const fromApi = (id) => require.resolve(id, { paths: [apiDir] });

function run(label, args) {
  console.log(`[arranque] ${label}...`);
  const r = spawnSync(process.execPath, args, { cwd: apiDir, stdio: 'inherit', env: process.env });
  if (r.status !== 0) {
    console.error(`[arranque] Falló: ${label} (código ${r.status ?? r.signal}).`);
    process.exit(1);
  }
}

run('Migraciones', [fromApi('prisma/build/index.js'), 'migrate', 'deploy']);
run('Seed', [fromApi('tsx/cli'), 'prisma/seed.ts']);

// La API se carga en ESTE proceso (no en un hijo): algunos hostings esperan que
// el propio archivo de entrada sea el que escucha en el puerto.
require(fromApi('tsx/esm/api')).register();
import(pathToFileURL(path.join(apiDir, 'src', 'server.ts')).href).catch((err) => {
  console.error('[arranque] No se pudo iniciar la API:', err);
  process.exit(1);
});
