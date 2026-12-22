import { useLayoutEffect, useRef, type CSSProperties } from 'react';
import { cn } from '@/lib/cn';
import { useIntroHold } from '@/lib/intro';
import { isTransitionWaiting } from '@/lib/pageTransition';
import markUrl from '@/assets/bismark-mark.svg';

// Recorta una capa a la silueta del monograma (SVG transparente con la B calada).
// La URL va entre comillas: en producción Vite incrusta el SVG como data URI con
// comillas simples, y sin comillas el navegador descarta la máscara (se vería la
// caja).
function maskFor(url: string): CSSProperties {
  return {
    maskImage: `url("${url}")`,
    maskSize: 'contain',
    maskRepeat: 'no-repeat',
    maskPosition: 'center',
    WebkitMaskImage: `url("${url}")`,
    WebkitMaskSize: 'contain',
    WebkitMaskRepeat: 'no-repeat',
    WebkitMaskPosition: 'center',
  };
}

// Fondo de la intro (public/bismark-intro.js, función backdrop): halo azul
// eléctrico #0066FF al centro sobre negro #0A0A0A con una luz radial sutil
// (shade +6 % al centro, −10 % en los bordes). Debe ser idéntico.
const INTRO_BG =
  'radial-gradient(circle at 50% 50%, rgba(0,102,255,0.24) 0, rgba(0,102,255,0.08) 26vmin, rgba(0,102,255,0) 48vmin), ' +
  'radial-gradient(120% 90% at 50% 46%, #191919 0%, #0A0A0A 52%, #090909 100%)';

// Caja del monograma dentro del lienzo de la intro (viewBox 1000×640, BOX de
// bismark-intro.js): x 274.91, y 100, 450.19×440 → en porcentajes.
const MARK_BOX: CSSProperties = { left: '27.491%', top: '15.625%', width: '45.019%', height: '68.75%' };

// Salida suave: al desmontarse, una copia de la pantalla (congelada en el punto
// exacto de su respiración) se queda encima y se desvanece con un leve
// acercamiento, revelando la página que ya se pintó debajo. Si en el mismo
// instante entra otra pantalla de carga (p. ej. del fallback de Suspense a la de
// la página), esa copia se quita y la nueva sigue sin volver a aparecer: un solo
// fondo continuo, sin parpadeo.
const CHAIN_MS = 150;
let lastGhost: { el: HTMLElement; at: number } | null = null;

function leaveGhost(el: HTMLElement) {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  // Durante la espera de una transición entre páginas esta pantalla nunca llegó a
  // verse (sigue la imagen de la página anterior): sin copia, la transición funde
  // directo a la página nueva.
  if (isTransitionWaiting()) return;
  const ghost = el.cloneNode(true) as HTMLElement;
  const mark = el.querySelector<HTMLElement>('.brand-loader-breathe');
  const ghostMark = ghost.querySelector<HTMLElement>('.brand-loader-breathe');
  if (mark && ghostMark) {
    ghostMark.style.animation = 'none';
    ghostMark.style.transform = getComputedStyle(mark).transform;
  }
  // Si aún venía apareciendo, la salida parte de su opacidad actual.
  ghost.style.setProperty('--bl-from', getComputedStyle(el).opacity);
  ghost.style.animation = '';
  ghost.classList.remove('brand-loader-in');
  ghost.classList.add('brand-loader-out');
  ghost.removeAttribute('role');
  ghost.setAttribute('aria-hidden', 'true');
  document.body.appendChild(ghost);
  const rec = { el: ghost, at: performance.now() };
  lastGhost = rec;
  const drop = () => {
    ghost.remove();
    if (lastGhost === rec) lastGhost = null;
  };
  ghost.addEventListener('animationend', drop, { once: true });
  window.setTimeout(drop, 1200);
}

// Pantalla de carga de marca.
//   fullScreen (default): el cuadro final de la intro de Bismark —monograma
//     blanco con la B calada, respirando sobre negro con halo azul—, del mismo
//     tamaño y en la misma posición. En la primera carga queda debajo de la
//     intro y la "sostiene" hasta que hay contenido; en cargas posteriores
//     (navegar dentro de la app) se ve sola.
//   fullScreen=false: versión compacta sobre fondo claro (ej. boletera).
export function BrandLoader({
  fullScreen = true,
  className,
}: {
  fullScreen?: boolean;
  className?: string;
}) {
  useIntroHold(fullScreen);
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!fullScreen || !el) return;
    if (lastGhost && performance.now() - lastGhost.at < CHAIN_MS) {
      lastGhost.el.remove();
      lastGhost = null;
      el.style.animation = 'none'; // continúa la anterior: ya estaba a la vista
    }
    return () => leaveGhost(el);
  }, [fullScreen]);

  if (!fullScreen) {
    return (
      <div role="status" aria-label="Cargando" className={cn('grid place-items-center py-14', className)}>
        <div className="relative grid h-12 w-12 place-items-center">
          <img
            src={markUrl}
            alt=""
            draggable={false}
            className="relative h-full w-full select-none object-contain opacity-90 dark:brightness-0 dark:invert"
          />
          {/* Destello diagonal recortado a la silueta del monograma. */}
          <div aria-hidden className="brand-loader-shine absolute inset-0" style={maskFor(markUrl)} />
        </div>
      </div>
    );
  }

  return (
    <div
      ref={ref}
      role="status"
      aria-label="Cargando"
      className={cn('brand-loader-in fixed inset-0 z-50 flex items-center justify-center', className)}
      style={{ background: INTRO_BG }}
    >
      {/* Mismo lienzo que el SVG de la intro: ancho clamp(280px, min(72vw,118vh), 780px), 1000:640. */}
      <div
        className="brand-loader-breathe relative"
        style={{ width: 'clamp(280px, min(72vw, 118vh), 780px)', aspectRatio: '1000 / 640' }}
      >
        <div aria-hidden className="absolute bg-white" style={{ ...MARK_BOX, ...maskFor(markUrl) }} />
      </div>
    </div>
  );
}
