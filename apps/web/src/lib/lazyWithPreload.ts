import { createElement, lazy, useState, type ComponentType } from 'react';

// React.lazy con precarga: `Comp.preload()` baja el código de la página antes de
// navegar (al ver o tocar el enlace). Si ya se precargó, la página se pinta en
// el mismo cuadro, sin pasar por el fallback de Suspense (la pantalla de carga).
export type Preloadable<P> = ComponentType<P> & { preload: () => Promise<unknown> };

export function lazyWithPreload<P extends object>(
  factory: () => Promise<{ default: ComponentType<P> }>,
): Preloadable<P> {
  let loaded: ComponentType<P> | null = null;
  let promise: Promise<{ default: ComponentType<P> }> | null = null;
  const load = () =>
    (promise ??= factory().then(
      (m) => {
        loaded = m.default;
        return m;
      },
      (err: unknown) => {
        promise = null; // un fallo de red no deja la precarga trabada
        throw err;
      },
    ));
  const Lazy = lazy(load);

  function PreloadableRoute(props: P) {
    // Se decide una sola vez por montaje: cambiar de Lazy al componente ya
    // cargado en un re-render remontaría la página y perdería su estado.
    const [pick] = useState(() => ({ Comp: (loaded ?? Lazy) as ComponentType<P> }));
    return createElement(pick.Comp, props);
  }
  return Object.assign(PreloadableRoute, { preload: load });
}
