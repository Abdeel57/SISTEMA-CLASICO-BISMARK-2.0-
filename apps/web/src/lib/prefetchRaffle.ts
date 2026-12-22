import type { QueryClient } from '@tanstack/react-query';
import { publicService } from '@/services/publicSite';
import { apiAssetUrl } from '@/lib/api';
import { preloadImages } from '@/hooks/useImagesReady';
import { PublicRaffleRoute, PublicRiferoRoute } from '@/pages/public/routes';

// Precarga todo lo que la página de una rifa espera antes de mostrarse: su
// código, sus datos y sus imágenes clave (logo + galería del premio, las mismas
// que useImagesReady en PublicRaffle). Con eso, al entrar no hay pantalla de
// carga: la transición funde directo a la rifa. Las claves de caché son las
// mismas que usa PublicRaffle; si cambian allá, cambian aquí.
// `withMap`: también el mapa de boletos (pesado en rifas grandes), solo cuando
// el visitante ya mostró intención de entrar.
export function prefetchRaffle(
  qc: QueryClient,
  slug: string,
  eventNumber: number,
  { withMap = false }: { withMap?: boolean } = {},
): void {
  if (!slug || !Number.isFinite(eventNumber)) return;
  PublicRaffleRoute.preload().catch(() => {});
  const key = ['public-raffle', slug, eventNumber];
  qc.prefetchQuery({ queryKey: key, queryFn: () => publicService.raffleByEvent(slug, eventNumber) })
    .then(() => {
      const raffle = qc.getQueryData<Awaited<ReturnType<typeof publicService.raffleByEvent>>>(key)?.raffle;
      if (!raffle) return;
      preloadImages(
        [raffle.rifero?.logoUrl, ...(raffle.images ?? []).map((im) => im?.url)].map((u) =>
          u ? apiAssetUrl(u) : null,
        ),
      );
      if (withMap) {
        void qc.prefetchQuery({
          queryKey: ['public-ticket-map', raffle.id],
          queryFn: () => publicService.raffleTicketMap(raffle.id),
        });
      }
    })
    .catch(() => {});
}

// Igual, para volver al inicio (logo de la barra de la rifa): código, datos y
// las imágenes que PublicRifero espera (portada, logo y portadas de las rifas).
export function prefetchHome(qc: QueryClient, slug: string): void {
  if (!slug) return;
  PublicRiferoRoute.preload().catch(() => {});
  const key = ['public-rifero', slug];
  qc.prefetchQuery({ queryKey: key, queryFn: () => publicService.riferoBySubdomain(slug) })
    .then(() => {
      const rifero = qc.getQueryData<Awaited<ReturnType<typeof publicService.riferoBySubdomain>>>(key)?.rifero;
      if (!rifero) return;
      preloadImages(
        [rifero.coverUrl, rifero.logoUrl, ...(rifero.raffles ?? []).map((r) => r.coverUrl)].map((u) =>
          u ? apiAssetUrl(u) : null,
        ),
      );
    })
    .catch(() => {});
}
