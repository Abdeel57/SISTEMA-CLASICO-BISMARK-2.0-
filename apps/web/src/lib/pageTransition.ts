import { useEffect } from 'react';
import { useLocation, type NavigateFunction } from 'react-router-dom';

// Transición entre páginas públicas (inicio ⇄ rifa) con la View Transitions API:
// el navegador congela la imagen de la página actual, montamos la nueva y, en
// cuanto avisa que ya tiene lo esencial (datos + imágenes clave, usePageReady),
// funde una en la otra. Así no hay corte a blanco ni destello de la pantalla de
// carga. Si la nueva tarda más de MAX_WAIT_MS, se funde hacia la pantalla de
// carga, que después sale con su propia animación. Sin soporte del navegador o
// con "reducir movimiento": navegación normal.
const MAX_WAIT_MS = 650;

type ViewTransitionDoc = Document & {
  startViewTransition?: (update: () => Promise<void>) => { finished: Promise<void> };
};

let pending: { path: string; done: () => void } | null = null;

export function navigateSmooth(navigate: NavigateFunction, to: string): void {
  const url = new URL(to, window.location.href);
  const samePage = url.pathname === window.location.pathname;
  const go = () => {
    navigate(to);
    // La página nueva empieza arriba (salvo que el enlace apunte a una sección).
    if (!samePage && !url.hash) window.scrollTo(0, 0);
  };

  const doc = document as ViewTransitionDoc;
  if (samePage || !doc.startViewTransition || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    go();
    return;
  }

  pending?.done();
  const root = document.documentElement;
  root.classList.add('vt-page');
  const vt = doc.startViewTransition(
    () =>
      new Promise<void>((resolve) => {
        const timer = window.setTimeout(() => done(), MAX_WAIT_MS);
        const done = () => {
          window.clearTimeout(timer);
          if (pending?.done === done) pending = null;
          resolve();
        };
        pending = { path: url.pathname, done };
        go();
      }),
  );
  const cleanup = () => root.classList.remove('vt-page');
  vt.finished.then(cleanup, cleanup);
}

/** ¿Hay una transición esperando a la página nueva? (en pantalla sigue la anterior) */
export function isTransitionWaiting(): boolean {
  return pending !== null;
}

/** La página avisa que ya puede mostrarse: termina la espera de la transición. */
export function usePageReady(ready: boolean): void {
  const { pathname } = useLocation();
  useEffect(() => {
    if (ready && pending && pending.path === pathname) pending.done();
  }, [ready, pathname]);
}
