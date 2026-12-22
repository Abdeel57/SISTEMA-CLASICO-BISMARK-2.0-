import type { CSSProperties } from 'react';

// Color de marca del rifero en las páginas públicas. <RiferoTheme> define las
// variables CSS; aquí están los valores que las usan.

// Brillo metálico (dorado, plata o cualquier color con "Acabado metálico"):
// luces y sombras translúcidas ENCIMA del color de marca, así el mismo degradado
// sirve para cualquier tono. <RiferoTheme> lo pone en --rifero-sheen solo cuando
// el rifero activa el acabado; si no, la variable no existe y queda `none`.
export const BRAND_SHEEN =
  'linear-gradient(160deg, rgb(255 255 255 / 0.55) 0%, rgb(255 255 255 / 0.1) 30%, rgb(0 0 0 / 0.1) 50%, rgb(255 255 255 / 0.32) 68%, rgb(0 0 0 / 0.24) 100%)';

// Relleno de marca para `background` (incluye el brillo si está activo).
export const BRAND_FILL = 'var(--rifero-sheen, none), var(--rifero-primary, #0066FF)';

// Texto legible sobre el color de marca: negro con colores claros (dorado,
// plata), blanco con oscuros. Lo calcula index.css (--rifero-on).
export const ON_BRAND = 'var(--rifero-on, #fff)';

// La marca como texto sobre el fondo de la página: más oscura en claro y más
// clara en oscuro, para que un dorado o una plata se sigan leyendo (--rifero-ink).
export const BRAND_INK = 'var(--rifero-ink, var(--rifero-primary))';

// Relleno + texto, para `style` (le gana a las clases de <Button>).
export const brandFill: CSSProperties = { background: BRAND_FILL, color: ON_BRAND };

// Colores rápidos de Apariencia. Dorado y plata activan el acabado metálico.
export const BRAND_PRESETS = [
  { key: 'azul', label: 'Azul Bismark', color: '#0066FF', metallic: false },
  { key: 'dorado', label: 'Dorado', color: '#D4AF37', metallic: true },
  { key: 'plata', label: 'Plata', color: '#C0C0C0', metallic: true },
] as const;
