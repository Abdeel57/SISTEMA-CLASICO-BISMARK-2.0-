import { lazyWithPreload } from '@/lib/lazyWithPreload';

// Páginas públicas que se precargan antes de navegar (ver lib/prefetchRaffle.ts):
// así el paso inicio ⇄ rifa no muestra la pantalla de carga.
export const PublicRiferoRoute = lazyWithPreload(() => import('./PublicRifero'));
export const PublicRaffleRoute = lazyWithPreload(() => import('./PublicRaffle'));
