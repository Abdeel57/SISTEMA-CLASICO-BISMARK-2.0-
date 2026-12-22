// Genera los íconos PNG de la PWA a partir de los SVG de /public.
// iOS y muchas tiendas/instaladores prefieren PNG; el SVG no basta para
// "Agregar a pantalla de inicio" ni para la instalabilidad de Lighthouse.
//
// Los archivos llevan el prefijo "bismark-" a propósito: los navegadores guardan
// el favicon y el ícono de la app instalada por URL, y con los nombres genéricos
// de antes (favicon.svg, icon-192.png…) seguían enseñando el ícono viejo.
//
// Uso: node scripts/gen-icons.mjs   (o: npm run gen:icons)
import sharp from 'sharp';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const PUBLIC = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
const ASSETS = join(PUBLIC, '..', 'src', 'assets');

async function png(svgFile, size, outFile) {
  const svg = await readFile(join(PUBLIC, svgFile));
  await sharp(svg, { density: 384 })
    .resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toFile(join(PUBLIC, outFile));
  console.log('  ✓', outFile, `(${size}×${size})`);
}

console.log('Generando íconos PNG…');
await png('bismark-icon.svg', 192, 'bismark-icon-192.png');
await png('bismark-icon.svg', 512, 'bismark-icon-512.png');
await png('bismark-maskable.svg', 512, 'bismark-maskable-512.png');
await png('bismark-apple-touch-icon.svg', 180, 'bismark-apple-touch-icon.png');
await png('bismark-favicon.svg', 32, 'bismark-favicon-32.png');

// /favicon.ico: el navegador lo pide solo (historial, marcadores, pestañas sin
// <link rel="icon">). Sin uno propio se queda con el que tenga guardado de antes.
// ICO con PNG dentro (16, 32 y 48 px), válido en todos los navegadores actuales.
{
  const svg = await readFile(join(PUBLIC, 'bismark-favicon.svg'));
  const sizes = [16, 32, 48];
  const pngs = await Promise.all(
    sizes.map((s) =>
      sharp(svg, { density: 384 })
        .resize(s, s, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
        .png()
        .toBuffer(),
    ),
  );
  const header = Buffer.alloc(6 + 16 * sizes.length);
  header.writeUInt16LE(0, 0); // reservado
  header.writeUInt16LE(1, 2); // tipo: ícono
  header.writeUInt16LE(sizes.length, 4);
  let offset = header.length;
  sizes.forEach((s, i) => {
    const e = 6 + 16 * i;
    header.writeUInt8(s, e); // ancho
    header.writeUInt8(s, e + 1); // alto
    header.writeUInt8(0, e + 2); // sin paleta
    header.writeUInt8(0, e + 3);
    header.writeUInt16LE(1, e + 4); // planos
    header.writeUInt16LE(32, e + 6); // bits por píxel
    header.writeUInt32LE(pngs[i].length, e + 8);
    header.writeUInt32LE(offset, e + 12);
    offset += pngs[i].length;
  });
  await writeFile(join(PUBLIC, 'favicon.ico'), Buffer.concat([header, ...pngs]));
  console.log('  ✓ favicon.ico (16, 32 y 48 px)');
}

// Ícono pequeño de las notificaciones (badge de Android): silueta BLANCA del
// monograma de Bismark (cuadro con la B calada) sobre transparente. Android lo
// pinta monocromo; uno a color se ve como un cuadro blanco en la barra de estado.
{
  const svg = await readFile(join(ASSETS, 'bismark-mark.svg'));
  const { data, info } = await sharp(svg, { density: 384 })
    .resize(76, 76, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  for (let i = 0; i < data.length; i += 4) {
    data[i] = 255;
    data[i + 1] = 255;
    data[i + 2] = 255;
  }
  await sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } })
    .extend({ top: 10, bottom: 10, left: 10, right: 10, background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toFile(join(PUBLIC, 'bismark-badge-96.png'));
  console.log('  ✓', 'bismark-badge-96.png', '(96×96, monocromo)');
}

// Imagen por defecto para vista previa de enlaces (Open Graph) 1200×630:
// fondo negro con una luz azul eléctrico detrás del logotipo horizontal de
// Bismark (versión clara) centrado. Es el fallback cuando una rifa no tiene
// imagen propia (la API usa la de la rifa o la del rifero cuando existe).
const background = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">' +
    '<defs><radialGradient id="g" cx="0.5" cy="0.5" r="0.62">' +
    '<stop offset="0" stop-color="#0066FF" stop-opacity="0.32"/>' +
    '<stop offset="0.55" stop-color="#0066FF" stop-opacity="0.08"/>' +
    '<stop offset="1" stop-color="#0066FF" stop-opacity="0"/>' +
    '</radialGradient></defs>' +
    '<rect width="1200" height="630" fill="#0A0A0A"/><rect width="1200" height="630" fill="url(#g)"/>' +
    '</svg>',
);
const logo = await sharp(await readFile(join(ASSETS, 'bismark-logo-light.svg')), { density: 384 })
  .resize(820, null)
  .png()
  .toBuffer();
await sharp(background)
  .composite([{ input: logo, gravity: 'center' }])
  .png()
  .toFile(join(PUBLIC, 'og-default.png'));
console.log('  ✓ og-default.png (1200×630)');
console.log('Listo.');
