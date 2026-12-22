import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Gift, MapPin, Minus, Plus, ShoppingBag, Truck, Check, Ticket, ArrowRight, Info, X } from 'lucide-react';
import {
  articleQtyCap,
  raffleTicketCap,
  computeOrderPrice,
  nextDealHint,
  formatDate,
  intlLocale,
  type PublicArticleDTO,
  type PublicRaffleSummaryDTO,
} from '@bismark/shared';
import { useT, useMoney, useLocale } from '@/store/site';
import { apiAssetUrl } from '@/lib/api';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { LazyImage } from '@/components/public/LazyImage';
import { navigateSmooth } from '@/lib/pageTransition';
import { prefetchRaffle } from '@/lib/prefetchRaffle';

const BRAND = 'var(--rifero-primary)';
const BRAND_INK = 'var(--rifero-ink)';
const BRAND_SOFT = 'color-mix(in srgb, var(--rifero-primary) 10%, transparent)';

// Tope de piezas por pedido: el del artículo y el del sistema, sin que los
// boletos de regalo pasen del tope por orden de la rifa (0 = no cabe ni una).
export function articleMaxQty(
  a: Pick<PublicArticleDTO, 'maxPerOrder' | 'ticketsPerUnit'>,
  raffleMaxTickets?: number | null,
): number {
  return articleQtyCap(a, raffleMaxTickets);
}

// Insignia "+N boletos de regalo" (por pieza en la tarjeta; total en el diálogo).
function useGiftLabel() {
  const tr = useT();
  const locale = useLocale();
  return (n: number, key: 'articles.giftBadge' | 'articles.giftBadgeShort' | 'articles.youGet' = 'articles.giftBadge') =>
    tr(key, {
      // Con separador de miles, igual que el precio ("1,000 boletos").
      n: n.toLocaleString(intlLocale(locale)),
      noun: tr(n === 1 ? 'common.ticket' : 'common.tickets'),
    });
}

function ArticleCard({ article, onOpen }: { article: PublicArticleDTO; onOpen: () => void }) {
  const tr = useT();
  const fmt = useMoney();
  const gift = useGiftLabel();
  const img = article.images[0] ? apiAssetUrl(article.images[0].url) : null;
  // La mejor promoción por pieza, para enseñarla debajo del precio.
  const bestTier = [...article.pricingTiers].sort((a, b) => a.unitPrice - b.unitPrice)[0];
  const firstBundle = article.pricingBundles[0];

  // Minimalista: la foto va limpia (nada encima, las de producto traen su propio
  // texto) y debajo van nombre, regalo y precio. Toda la tarjeta abre la compra:
  // el botón "Comprar" estira su ::after sobre la tarjeta entera, así hay un solo
  // elemento enfocable por artículo.
  return (
    <article
      data-reveal="tilt"
      className="group relative flex flex-col motion-safe:transition-transform motion-safe:duration-200 motion-safe:active:scale-[0.985]"
    >
      <div className="relative isolate aspect-square overflow-hidden rounded-2xl bg-muted">
        {img ? (
          <LazyImage
            src={img}
            alt=""
            className="rv-media h-full w-full"
            imgClassName="transition-[opacity,transform] duration-500 ease-out motion-safe:group-hover:scale-[1.04]"
            width={480}
            height={480}
          />
        ) : (
          <div className="grid h-full w-full place-items-center" style={{ background: BRAND_SOFT }}>
            <ShoppingBag className="h-9 w-9 opacity-50" style={{ color: BRAND_INK }} />
          </div>
        )}
        {/* Filo fino para que las fotos con fondo blanco no se pierdan en la página. */}
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 rounded-2xl ring-1 ring-inset ring-black/[0.07] dark:ring-white/10"
        />
      </div>

      <div className="flex flex-1 flex-col px-0.5 pt-3">
        <h3 className="line-clamp-2 font-display text-sm font-semibold leading-snug tracking-tight sm:text-[15px]">
          {article.name}
        </h3>
        <p className="rf-brand-ink mt-1 flex min-w-0 items-center gap-1 text-xs font-semibold">
          <Gift className="h-3.5 w-3.5 shrink-0" />
          {/* En celular (2 columnas) no cabe "de regalo": el moño ya lo dice. */}
          <span className="truncate sm:hidden">{gift(article.ticketsPerUnit, 'articles.giftBadgeShort')}</span>
          <span className="hidden truncate sm:inline">{gift(article.ticketsPerUnit)}</span>
        </p>
        {(bestTier || firstBundle) && (
          <p className="mt-0.5 line-clamp-1 text-[11px] text-muted-foreground">
            {bestTier
              ? tr('articles.tier', { qty: bestTier.minQty, price: fmt(bestTier.unitPrice) })
              : tr('articles.bundle', { qty: firstBundle!.qty, price: fmt(firstBundle!.price) })}
          </p>
        )}
        {/* Precio y "Comprar" al fondo: quedan alineados aunque el nombre ocupe
            una o dos líneas. */}
        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-3">
          <span className="font-ticket text-base font-bold leading-none sm:text-lg">{fmt(article.price)}</span>
          <button
            type="button"
            onClick={onOpen}
            aria-label={`${tr('articles.buy')}: ${article.name}`}
            className="shrink-0 rounded-full outline-none after:absolute after:inset-0 after:rounded-2xl focus-visible:after:ring-2 focus-visible:after:ring-foreground focus-visible:after:ring-offset-4 focus-visible:after:ring-offset-background"
          >
            {/* El efecto va en este span y no en el botón: un transform o filter en
                el botón encogería el ::after que cubre la tarjeta. rf-on-brand pone
                el texto negro o blanco según qué tan claro sea el color del rifero;
                el filo en oscuro hace que se vea aunque la marca sea negra. */}
            <span className="rf-on-brand block rounded-full px-3.5 py-2 text-xs font-bold leading-none shadow-sm transition-opacity duration-200 group-hover:opacity-85 dark:ring-1 dark:ring-white/15">
              {tr('articles.buy')}
            </span>
          </button>
        </div>
      </div>
    </article>
  );
}

// Galería deslizable (scroll-snap) con puntitos.
function Gallery({ article }: { article: PublicArticleDTO }) {
  const tr = useT();
  const ref = useRef<HTMLDivElement>(null);
  const [idx, setIdx] = useState(0);
  const imgs = article.images;
  if (imgs.length === 0) {
    return (
      <div
        className="grid aspect-[4/3] w-full place-items-center"
        style={{ background: 'linear-gradient(135deg, var(--rifero-primary), var(--rifero-secondary))' }}
      >
        <ShoppingBag className="h-12 w-12 text-white/60" />
      </div>
    );
  }
  return (
    <div className="relative">
      <div
        ref={ref}
        onScroll={(e) => {
          const el = e.currentTarget;
          setIdx(Math.round(el.scrollLeft / Math.max(1, el.clientWidth)));
        }}
        // Foto completa (sin recortar): las de producto suelen traer texto y fondo
        // blanco hasta la orilla. Cuadrada en celular, 4:3 en pantallas grandes.
        className="flex aspect-square w-full snap-x snap-mandatory overflow-x-auto bg-white sm:aspect-[4/3] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {imgs.map((im, i) => (
          <img
            key={im.id}
            src={apiAssetUrl(im.url)}
            alt={tr('articles.photo', { n: i + 1, name: article.name })}
            className="h-full w-full shrink-0 snap-center object-contain"
            loading={i === 0 ? 'eager' : 'lazy'}
          />
        ))}
      </div>
      {imgs.length > 1 && (
        <div className="absolute inset-x-0 bottom-2.5 flex justify-center gap-1.5">
          {imgs.map((im, i) => (
            <button
              key={im.id}
              type="button"
              aria-label={tr('articles.photo', { n: i + 1, name: article.name })}
              onClick={() => ref.current?.scrollTo({ left: i * ref.current.clientWidth, behavior: 'smooth' })}
              // Oscuros: la galería tiene fondo blanco y unos puntos blancos no se verían.
              className={`h-2 rounded-full transition-all ${i === idx ? 'w-5 bg-zinc-900/75' : 'w-2 bg-zinc-900/20'}`}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function BuyDialog({
  article,
  raffles,
  onClose,
}: {
  article: PublicArticleDTO;
  raffles: PublicRaffleSummaryDTO[];
  onClose: () => void;
}) {
  const tr = useT();
  const fmt = useMoney();
  const locale = useLocale();
  const gift = useGiftLabel();
  const navigate = useNavigate();
  const [qtyRaw, setQty] = useState(1);
  const [raffleId, setRaffleId] = useState<string | null>(raffles.length === 1 ? raffles[0]!.id : null);
  const chosen = raffles.find((r) => r.id === raffleId) ?? null;
  // Piezas máximas: sin rifa elegida aún, con el tope del sistema; ya elegida,
  // sin que los boletos de regalo pasen del tope por orden de esa rifa.
  const cap = articleMaxQty(article, chosen?.maxTicketsPerOrder);
  const blocked = !!chosen && cap < 1; // ni una pieza cabe en la rifa elegida
  const max = Math.max(1, cap);
  const qty = Math.min(qtyRaw, max);

  const cfg = useMemo(
    () => ({ basePrice: article.price, tiers: article.pricingTiers, bundles: article.pricingBundles }),
    [article],
  );
  const price = computeOrderPrice(qty, cfg);
  const hint = qty < max ? nextDealHint(qty, cfg) : null;
  const tickets = qty * article.ticketsPerUnit;
  const promos = [
    ...article.pricingTiers.map((t) => tr('articles.tier', { qty: t.minQty, price: fmt(t.unitPrice) })),
    ...article.pricingBundles.map((b) => tr('articles.bundle', { qty: b.qty, price: fmt(b.price) })),
  ];

  // Mientras se elige la cantidad se precarga la rifa (código, datos, imágenes y
  // boletos), y al continuar la rifa ya recibe el artículo: entra sin pantalla de
  // carga. "_" = el rifero de este sitio, igual que en App.tsx (SITE).
  const queryClient = useQueryClient();
  const chosenEvent = chosen?.eventNumber;
  useEffect(() => {
    if (chosenEvent != null) prefetchRaffle(queryClient, '_', chosenEvent, { withMap: true });
  }, [chosenEvent, queryClient]);

  const go = () => {
    if (!chosen || blocked) return;
    queryClient.setQueryData(['public-article', article.id, '_'], { article });
    navigateSmooth(navigate, `/e${chosen.eventNumber}?articulo=${encodeURIComponent(article.id)}&cantidad=${qty}`);
  };

  return (
    // El diálogo se desliza (alto máximo y scroll del componente base) y el pie con
    // el botón va pegado abajo: así "Elegir mis números" siempre se ve, aunque la
    // foto, la descripción y la rifa no quepan. (Antes, overflow-hidden en el
    // diálogo dejaba lo de abajo cortado y sin scroll en celular.)
    <DialogContent hideClose className="max-w-lg gap-0 overscroll-contain p-0 sm:p-0">
      {/* Cerrar: círculo blanco para que se vea sobre cualquier foto. Va en una
          franja de alto 0 pegada arriba, así no se va con el scroll. */}
      <div className="sticky top-0 z-10 h-0">
        <DialogClose
          aria-label={tr('common.close')}
          className="absolute right-3 top-3 grid h-9 w-9 place-items-center rounded-full bg-white/90 text-zinc-900 shadow-md outline-none transition hover:bg-white focus-visible:ring-2 focus-visible:ring-white"
        >
          <X className="h-5 w-5" strokeWidth={2.5} />
        </DialogClose>
      </div>
      <Gallery article={article} />

      <div className="grid gap-4 px-5 pb-5 pt-4 sm:px-6 sm:pb-6">
        <div>
          <DialogTitle className="pr-6 font-display text-xl font-extrabold leading-tight tracking-tight">
            {article.name}
          </DialogTitle>
          <p className="rf-brand-ink mt-1 font-ticket text-2xl font-bold">{fmt(article.price)}</p>
          {article.description ? (
            <DialogDescription className="mt-2 whitespace-pre-line text-sm leading-relaxed">
              {article.description}
            </DialogDescription>
          ) : (
            <DialogDescription className="sr-only">{gift(article.ticketsPerUnit)}</DialogDescription>
          )}
        </div>

        {promos.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {promos.map((p) => (
              <span
                key={p}
                className="rf-brand-ink rounded-full px-2.5 py-1 text-xs font-bold"
                style={{ background: BRAND_SOFT }}
              >
                {p}
              </span>
            ))}
          </div>
        )}

        {/* Cantidad + total */}
        <div className="rounded-2xl border bg-card p-3.5">
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-bold">{tr('articles.quantity')}</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label={tr('articles.less')}
                disabled={qty <= 1}
                onClick={() => setQty((q) => Math.max(1, Math.min(q, max) - 1))}
                className="grid h-10 w-10 place-items-center rounded-full border bg-background transition-colors disabled:opacity-40"
              >
                <Minus className="h-4 w-4" />
              </button>
              <span className="w-10 text-center font-ticket text-xl font-bold tabular-nums" aria-live="polite">
                {qty}
              </span>
              <button
                type="button"
                aria-label={tr('articles.more')}
                disabled={qty >= max}
                onClick={() => setQty((q) => Math.min(max, q + 1))}
                className="rf-on-brand grid h-10 w-10 place-items-center rounded-full transition-opacity disabled:opacity-40"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
          </div>
          {qty >= max && max > 1 && (
            <p className="mt-1.5 text-right text-[11px] font-semibold text-muted-foreground">
              {tr('articles.maxReached', { n: max })}
            </p>
          )}

          <div className="mt-3 flex items-end justify-between gap-3 border-t pt-3">
            <span className="rf-brand-ink inline-flex items-center gap-1.5 text-sm font-semibold">
              <Ticket className="h-4 w-4" /> {gift(tickets, 'articles.youGet')}
            </span>
            <div className="text-right">
              {price.savings > 0 && (
                <p className="text-xs text-muted-foreground line-through">{fmt(price.baseTotal)}</p>
              )}
              <p className="font-ticket text-2xl font-bold leading-none">{fmt(price.total)}</p>
            </div>
          </div>
          {price.savings > 0 && (
            <p className="mt-1 text-right text-xs font-bold text-emerald-600">
              {tr('articles.youSave', { amount: fmt(price.savings) })}
            </p>
          )}
          {hint && (
            <p className="rf-brand-ink mt-2 rounded-lg px-2.5 py-1.5 text-center text-xs font-semibold" style={{ background: BRAND_SOFT }}>
              {tr('articles.dealHint', { add: hint.addQty, at: hint.atQty, total: fmt(hint.newTotal) })}
            </p>
          )}
        </div>

        {/* Formas de entrega (se elige al apartar) */}
        <div className="flex flex-wrap gap-2 text-xs font-semibold text-muted-foreground">
          {article.allowPickup && (
            <span className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1">
              <MapPin className="h-3.5 w-3.5" /> {tr('articles.pickup')}
            </span>
          )}
          {article.allowShipping && (
            <span className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1">
              <Truck className="h-3.5 w-3.5" />{' '}
              {article.shippingCost > 0
                ? `${tr('articles.shipping')} · ${fmt(article.shippingCost)}`
                : tr('articles.freeShipping')}
            </span>
          )}
        </div>

        {/* Rifa donde se canjean los boletos de regalo */}
        {raffles.length === 0 ? (
          <p className="flex items-start gap-2 rounded-xl bg-muted px-3 py-2.5 text-sm text-muted-foreground">
            <Info className="mt-0.5 h-4 w-4 shrink-0" /> {tr('articles.noRaffles')}
          </p>
        ) : raffles.length === 1 ? (
          <div className="rounded-xl px-3 py-2.5 text-sm" style={{ background: BRAND_SOFT }}>
            <span className="text-muted-foreground">{tr('articles.forRaffle')}:</span>{' '}
            <strong className="font-extrabold">
              {raffles[0]!.eventLabel} · {raffles[0]!.title}
            </strong>
            {blocked && (
              <span className="mt-1.5 flex items-start gap-1.5 text-xs font-bold text-amber-700">
                <Info className="mt-px h-3.5 w-3.5 shrink-0" />
                {tr('articles.raffleCap', { n: raffleTicketCap(raffles[0]!.maxTicketsPerOrder) })}
              </span>
            )}
          </div>
        ) : (
          <fieldset>
            <legend className="mb-2 text-sm font-bold">{tr('articles.pickRaffle')}</legend>
            <div className="grid gap-2" role="radiogroup">
              {raffles.map((r) => {
                const on = r.id === raffleId;
                // La rifa no admite ni una pieza (su tope de boletos es menor).
                const off = articleMaxQty(article, r.maxTicketsPerOrder) < 1;
                const cover = r.coverUrl ? apiAssetUrl(r.coverUrl) : null;
                return (
                  <button
                    key={r.id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    disabled={off}
                    onClick={() => setRaffleId(r.id)}
                    className="flex items-center gap-3 rounded-xl border-2 p-2 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50"
                    style={{ borderColor: on ? BRAND : 'hsl(var(--border))', background: on ? BRAND_SOFT : undefined }}
                  >
                    <span className="h-12 w-16 shrink-0 overflow-hidden rounded-lg bg-muted">
                      {cover ? (
                        <img src={cover} alt="" className="h-full w-full object-cover" loading="lazy" />
                      ) : (
                        <span
                          className="grid h-full w-full place-items-center"
                          style={{ background: 'linear-gradient(135deg, var(--rifero-primary), var(--rifero-secondary))' }}
                        >
                          <Ticket className="h-5 w-5 text-white/70" />
                        </span>
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-extrabold">{r.title}</span>
                      {off ? (
                        <span className="block text-xs font-semibold text-amber-700">
                          {tr('articles.raffleCap', { n: raffleTicketCap(r.maxTicketsPerOrder) })}
                        </span>
                      ) : (
                        <span className="block truncate text-xs text-muted-foreground">
                          {r.eventLabel}
                          {r.drawDate ? ` · ${formatDate(r.drawDate, locale)}` : ''}
                        </span>
                      )}
                    </span>
                    <span
                      className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 ${on ? 'rf-on-brand' : ''}`}
                      style={{ borderColor: on ? BRAND : 'hsl(var(--border))' }}
                    >
                      {on && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
                    </span>
                  </button>
                );
              })}
            </div>
          </fieldset>
        )}

        <button type="button" onClick={onClose} className="py-1 text-sm font-semibold text-muted-foreground">
          {tr('common.close')}
        </button>
      </div>

      {/* Pie pegado abajo: el botón para seguir y qué pasa después. */}
      <div className="sticky bottom-0 z-10 border-t bg-background px-5 pb-4 pt-3 sm:px-6 sm:pb-5">
        {chosen && !blocked && (
          <p className="mb-2.5 text-center text-xs leading-snug text-muted-foreground">{tr('articles.nextSteps')}</p>
        )}
        {/* Botón nativo (no <Button>): sus clases bg-primary/text-primary-foreground
            chocarían con rf-on-brand, que pone texto negro o blanco según la marca. */}
        <button
          type="button"
          disabled={!chosen || blocked}
          onClick={go}
          className="rf-on-brand inline-flex h-12 w-full select-none items-center justify-center gap-2 rounded-xl px-8 font-display text-base font-extrabold uppercase tracking-wide shadow-sm transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50"
        >
          {tr('articles.pickNumbers')} <ArrowRight className="h-4 w-4" />
        </button>
      </div>
    </DialogContent>
  );
}

// Cuadrícula de artículos + diálogo de compra. `raffles` = rifas donde se pueden
// canjear los boletos de regalo (publicadas y con venta abierta).
export function ArticlesGrid({
  articles,
  raffles,
}: {
  articles: PublicArticleDTO[];
  raffles: PublicRaffleSummaryDTO[];
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const open = articles.find((a) => a.id === openId) ?? null;
  return (
    <>
      {/* Pocos artículos: centrados, como la rifa de arriba; 4 o más: la cuadrícula
          completa. Sin bordes, la separación vertical marca las filas. */}
      <div
        className={`grid gap-x-3 gap-y-7 sm:gap-x-5 sm:gap-y-9 ${
          articles.length === 1
            ? 'mx-auto max-w-[15rem]'
            : articles.length === 2
              ? 'mx-auto max-w-xl grid-cols-2'
              : articles.length === 3
                ? 'mx-auto max-w-3xl grid-cols-2 sm:grid-cols-3'
                : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4'
        }`}
      >
        {articles.map((a) => (
          <ArticleCard key={a.id} article={a} onOpen={() => setOpenId(a.id)} />
        ))}
      </div>
      <Dialog open={!!open} onOpenChange={(o) => !o && setOpenId(null)}>
        {open && <BuyDialog key={open.id} article={open} raffles={raffles} onClose={() => setOpenId(null)} />}
      </Dialog>
    </>
  );
}
