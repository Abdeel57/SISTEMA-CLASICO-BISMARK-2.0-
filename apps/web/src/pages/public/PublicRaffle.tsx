import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useForm, type UseFormRegister, type FieldErrors } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  Ticket,
  Trophy,
  Copy,
  Download,
  ExternalLink,
  CheckCircle2,
  Triangle,
  X,
  Hash,
  ChevronDown,
  FileText,
  Clock,
  Minus,
  Plus,
  Gift,
  MapPin,
  Truck,
  ShoppingBag,
  Info,
} from 'lucide-react';
import {
  formatDate,
  waReserveMessage,
  buildWhatsappLink,
  dialCodeForCountry,
  formatPhoneIntl,
  computeOrderPrice,
  nextDealHint,
  MEXICAN_STATES,
  US_STATES,
  PHONE_COUNTRIES,
  raffleTicketCap,
  articleQtyLabel,
  deliveryText,
  type BuyerInput,
  type DeliveryMethod,
  type ShippingAddressInput,
  type PublicArticleDTO,
  type OrderReceiptDTO,
  type MessageKey,
} from '@bismark/shared';
import { useT, useMoney, useLocale, useCurrency } from '@/store/site';
import { ApiError, apiAssetUrl } from '@/lib/api';
import { sanitizeHtml, isRichHtml } from '@/lib/sanitizeHtml';
import { decodeTicketMap, applyTicketChanges, type TicketMapData } from '@/lib/ticketMap';
import { useTicketChanges } from '@/lib/pwa/useTicketChanges';
import { track } from '@/lib/analytics';
import { pixelTrack } from '@/lib/pixel';
import { publicService } from '@/services/publicSite';
import { ticketService } from '@/services/tickets';
import { articleService } from '@/services/articles';
import { articleMaxQty } from '@/components/public/ArticlesSection';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useHideOnScroll } from '@/hooks/useHideOnScroll';
import { useImagesReady } from '@/hooks/useImagesReady';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Separator } from '@/components/ui/misc';
import { BrandLoader } from '@/components/brand/BrandLoader';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { RiferoTheme } from '@/components/brand/RiferoTheme';
import { WhatsAppButton } from '@/components/brand/WhatsAppButton';
import { PoweredBy } from '@/components/brand/PoweredBy';
import { BismarkCta } from '@/components/brand/BismarkCta';
import { TicketGrid } from '@/components/TicketGrid';
import { GoToNumber } from '@/components/public/GoToNumber';
import { RaffleBrandBar, BAR_TOTAL } from '@/components/public/RaffleBrandBar';
import { PromoBanner } from '@/components/public/PromoBanner';
import { PaymentCard } from '@/components/public/PaymentCard';
import { SafeSeal } from '@/components/public/SafeSeal';
import { RaffleCountdown } from '@/components/public/RaffleCountdown';
import { ReserveTimer } from '@/components/public/ReserveTimer';
import { recallBuyer, rememberBuyer } from '@/lib/offline/buyerMemory';
import { rememberReferral, getReferral } from '@/lib/referral';
import { useScrollFx } from '@/hooks/useScrollFx';
import { usePageReady } from '@/lib/pageTransition';
import { prefetchHome } from '@/lib/prefetchRaffle';
import { SmoothLink } from '@/components/public/SmoothLink';
import { BRAND_FILL } from '@/lib/brand';
import { toast } from 'sonner';

interface Props {
  subdomain?: string;
}

// Formulario del comprador (estilo referencia: País · WhatsApp · Nombre(s) · Apellidos · Estado).
// Los mensajes de error viajan traducidos: el esquema se arma con el idioma del sitio.
type Translate = (key: MessageKey, vars?: Record<string, string | number>) => string;

// `needsDelivery`: compra de artículo (hay que elegir cómo se entrega y, con
// envío, la dirección). En la compra normal de boletos esos campos no aplican.
const makeReserveSchema = (tr: Translate, needsDelivery = false) =>
  z
    .object({
      // País del teléfono: México (+52) por defecto; USA (+1) para clientes en USA.
      country: z.string().min(2).max(2).default('MX'),
      whatsapp: z.string().min(10, tr('buyer.errWhatsapp')).max(20),
      nombres: z.string().trim().min(2, tr('buyer.errFirstName')).max(60),
      // Opcional: permite nombres de una sola palabra y el prellenado de nombres ya guardados.
      apellidos: z.string().trim().max(60).optional().or(z.literal('')),
      state: z.string().max(60).optional().or(z.literal('')),
      deliveryMethod: z.enum(['PICKUP', 'SHIPPING']).optional(),
      street: z.string().trim().max(120).optional().or(z.literal('')),
      neighborhood: z.string().trim().max(80).optional().or(z.literal('')),
      city: z.string().trim().max(80).optional().or(z.literal('')),
      zip: z.string().trim().max(10).optional().or(z.literal('')),
      references: z.string().trim().max(200).optional().or(z.literal('')),
    })
    .superRefine((v, ctx) => {
      if (!needsDelivery) return;
      if (!v.deliveryMethod) {
        ctx.addIssue({ code: 'custom', path: ['deliveryMethod'], message: tr('delivery.errMethod') });
        return;
      }
      if (v.deliveryMethod !== 'SHIPPING') return;
      if ((v.street ?? '').trim().length < 3) {
        ctx.addIssue({ code: 'custom', path: ['street'], message: tr('delivery.errStreet') });
      }
      if ((v.city ?? '').trim().length < 2) {
        ctx.addIssue({ code: 'custom', path: ['city'], message: tr('delivery.errCity') });
      }
      if ((v.state ?? '').trim().length < 2) {
        ctx.addIssue({ code: 'custom', path: ['state'], message: tr('delivery.errState') });
      }
      if (!/^\d{5}$/.test((v.zip ?? '').trim())) {
        ctx.addIssue({ code: 'custom', path: ['zip'], message: tr('delivery.errZip') });
      }
    });
type ReserveFormInput = z.infer<ReturnType<typeof makeReserveSchema>>;
const EMPTY_FORM: ReserveFormInput = { country: 'MX', whatsapp: '', nombres: '', apellidos: '', state: '' };

// Lo que recibe la mutación de apartado: el comprador y, si es compra de
// artículo, cómo se entrega.
interface ReserveVars {
  buyer: BuyerInput;
  delivery?: { method: DeliveryMethod; address?: ShippingAddressInput };
}

// Separa un nombre completo guardado en nombres / apellidos (para prellenar).
function splitName(full: string): { nombres: string; apellidos: string } {
  const w = (full || '').trim().split(/\s+/).filter(Boolean);
  if (w.length <= 1) return { nombres: w[0] ?? '', apellidos: '' };
  return { nombres: w.slice(0, -1).join(' '), apellidos: w[w.length - 1] };
}

// ── Galería del premio: swipe con el dedo, sin flechas ni miniaturas ──
function PrizeGallery({ images, title }: { images: { id: string; url: string }[]; title: string }) {
  const [index, setIndex] = useState(0);
  const touchX = useRef<number | null>(null);

  if (images.length === 0) {
    return (
      <div className="grid aspect-[4/3] w-full place-items-center bg-muted">
        <Ticket className="h-12 w-12 text-muted-foreground/50" />
      </div>
    );
  }

  const count = images.length;
  const safeIndex = Math.min(index, count - 1);
  const current = images[safeIndex];
  const go = (dir: number) => setIndex((i) => (i + dir + count) % count);

  return (
    <div
      className="relative aspect-[4/3] w-full select-none overflow-hidden bg-muted"
      onTouchStart={(e) => {
        touchX.current = e.touches[0].clientX;
      }}
      onTouchEnd={(e) => {
        if (touchX.current === null) return;
        const dx = e.changedTouches[0].clientX - touchX.current;
        touchX.current = null;
        if (count > 1 && Math.abs(dx) > 40) go(dx < 0 ? 1 : -1);
      }}
    >
      <img
        src={apiAssetUrl(current.url)}
        alt={title}
        draggable={false}
        className="rv-media h-full w-full object-cover"
      />
    </div>
  );
}

// Lista de boletos del recibo. Muestra SIEMPRE, sin clics, los boletos elegidos
// y —si la rifa dio oportunidades— los números de regalo con sus números reales
// (no solo la cantidad). Sin regalos, solo la lista de boletos.
function ReceiptTickets({ ticketNumbers, giftNumbers }: { ticketNumbers: string[]; giftNumbers: string[] }) {
  const tr = useT();
  const hasGifts = giftNumbers.length > 0;

  return (
    <>
      <p className="mb-1 text-[11px] text-muted-foreground">
        {tr('receipt.yourTickets', { n: ticketNumbers.length })}
      </p>
      <p className="text-sm font-semibold tabular-nums">{ticketNumbers.join(', ')}</p>

      {hasGifts && (
        <div className="mt-3 rounded-lg bg-[var(--rifero-primary)]/8 p-2.5">
          <p className="flex items-center gap-1.5 text-[11px] font-bold text-[var(--rifero-ink)]">
            {tr('receipt.giftTickets', { n: giftNumbers.length })}
          </p>
          <p className="mt-0.5 text-sm font-semibold tabular-nums">{giftNumbers.join(', ')}</p>
          <p className="mt-1.5 text-[11px] leading-snug text-muted-foreground">
            {tr('receipt.giftExplain', { total: ticketNumbers.length + giftNumbers.length })}
          </p>
        </div>
      )}
    </>
  );
}

// ── Compra de artículo: resumen (va en lugar de la tabla de precios) ──
function ArticleSummary({
  article,
  qty,
  maxQty,
  tickets,
  onQty,
}: {
  article: PublicArticleDTO;
  qty: number;
  maxQty: number;
  tickets: number;
  onQty: (n: number) => void;
}) {
  const tr = useT();
  const queryClient = useQueryClient();
  const fmt = useMoney();
  const cfg = { basePrice: article.price, tiers: article.pricingTiers, bundles: article.pricingBundles };
  const price = computeOrderPrice(qty, cfg);
  const hint = qty < maxQty ? nextDealHint(qty, cfg) : null;
  const img = article.images[0] ? apiAssetUrl(article.images[0].url) : null;
  return (
    <div data-reveal="fade" className="bg-zinc-950 py-5 text-white lg:rounded-3xl lg:py-7 lg:shadow-[0_20px_45px_-18px_rgba(0,0,0,0.6)] lg:ring-1 lg:ring-white/10">
      <div className="mx-auto max-w-2xl px-4 lg:max-w-none lg:px-7">
        <p className="mb-3 text-center font-display text-sm font-extrabold uppercase tracking-[0.22em] text-[var(--rifero-ink)]">
          {tr('articleMode.badge')}
        </p>
        <div className="flex items-center gap-3">
          <div className="grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-xl bg-white/10 ring-1 ring-white/15">
            {img ? (
              <img src={img} alt={article.name} className="h-full w-full object-cover" />
            ) : (
              <ShoppingBag className="h-8 w-8 text-white/50" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="font-display text-lg font-extrabold uppercase leading-tight">{article.name}</p>
            <p className="mt-0.5 text-sm text-white/60">{tr('articles.each', { price: fmt(article.price) })}</p>
          </div>
        </div>

        <div className="mt-4 flex items-center justify-between gap-3 rounded-xl bg-white/5 p-3 ring-1 ring-white/10">
          <span className="text-sm font-bold uppercase tracking-wide">{tr('articles.quantity')}</span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label={tr('articles.less')}
              disabled={qty <= 1}
              onClick={() => onQty(Math.max(1, qty - 1))}
              className="grid h-10 w-10 place-items-center rounded-full border border-white/25 transition-opacity disabled:opacity-35"
            >
              <Minus className="h-4 w-4" />
            </button>
            <span className="w-10 text-center font-ticket text-xl font-bold tabular-nums" aria-live="polite">
              {qty}
            </span>
            <button
              type="button"
              aria-label={tr('articles.more')}
              disabled={qty >= maxQty}
              onClick={() => onQty(Math.min(maxQty, qty + 1))}
              className="rf-on-brand grid h-10 w-10 place-items-center rounded-full transition-opacity disabled:opacity-35"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>
        </div>
        {qty >= maxQty && maxQty > 1 && (
          <p className="mt-1 text-right text-[11px] font-semibold text-white/50">{tr('articles.maxReached', { n: maxQty })}</p>
        )}

        <div className="mt-3 flex items-end justify-between gap-3">
          <span className="inline-flex items-center gap-1.5 text-sm font-extrabold text-emerald-300">
            <Gift className="h-4 w-4 shrink-0" />
            {tr('articles.youGet', { n: tickets, noun: tr(tickets === 1 ? 'common.ticket' : 'common.tickets') })}
          </span>
          <div className="text-right">
            {price.savings > 0 && <p className="text-xs text-white/45 line-through">{fmt(price.baseTotal)}</p>}
            <p className="font-ticket text-2xl font-bold leading-none tabular-nums">{fmt(price.total)}</p>
          </div>
        </div>
        {price.savings > 0 && (
          <p className="mt-1 text-right text-xs font-extrabold uppercase tracking-wide text-emerald-400">
            {tr('raffle.youSave', { amount: fmt(price.savings) })}
          </p>
        )}
        {hint && (
          <p className="mt-2 rounded-lg bg-[var(--rifero-primary)]/15 px-3 py-1.5 text-center text-xs font-bold text-white/90">
            {tr('articles.dealHint', { add: hint.addQty, at: hint.atQty, total: fmt(hint.newTotal) })}
          </p>
        )}

        <div className="mt-3 flex flex-wrap justify-center gap-2 text-xs font-semibold text-white/70">
          {article.allowPickup && (
            <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 ring-1 ring-white/15">
              <MapPin className="h-3.5 w-3.5" /> {tr('articles.pickup')}
            </span>
          )}
          {article.allowShipping && (
            <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 ring-1 ring-white/15">
              <Truck className="h-3.5 w-3.5" />{' '}
              {article.shippingCost > 0
                ? `${tr('articles.shipping')} · ${fmt(article.shippingCost)}`
                : tr('articles.freeShipping')}
            </span>
          )}
        </div>

        <div className="mt-4 flex flex-col items-center gap-3">
          {/* Atajo (solo PC): baja directo al selector de números */}
          <a
            href="#apartar"
            className="rf-on-brand hidden w-full items-center justify-center gap-2 rounded-xl py-3 font-display text-base font-extrabold uppercase tracking-wide transition-transform hover:-translate-y-0.5 lg:flex"
          >
            {tr('articles.pickNumbers')}
            <ChevronDown className="h-5 w-5" />
          </a>
          <SmoothLink
            to={{ pathname: '/', hash: '#articulos' }}
            onIntent={() => prefetchHome(queryClient, '_')}
            className="text-sm font-semibold text-white/70 underline underline-offset-2 hover:text-white"
          >
            {tr('articleMode.change')}
          </SmoothLink>
        </div>
      </div>
    </div>
  );
}

// ── Compra de artículo: forma de entrega (y dirección con envío) + totales ──
// Dirección: mismo estilo que los demás campos, un poco más bajos porque van
// dentro de la tarjeta de "Envío a domicilio".
const ADDRESS_FIELD =
  'h-11 rounded-xl border-transparent bg-muted text-base placeholder:font-semibold placeholder:uppercase placeholder:tracking-wide focus-visible:border-[var(--rifero-primary)] focus-visible:bg-background focus-visible:ring-[var(--rifero-primary)]';

function DeliveryFields({
  article,
  method,
  register,
  setMethod,
  errors,
  itemsTotal,
}: {
  article: PublicArticleDTO;
  method: DeliveryMethod | undefined;
  register: UseFormRegister<ReserveFormInput>;
  setMethod: (m: DeliveryMethod) => void;
  errors: FieldErrors<ReserveFormInput>;
  itemsTotal: number;
}) {
  const tr = useT();
  const fmt = useMoney();
  const shipping = method === 'SHIPPING' ? article.shippingCost : 0;
  const options: { key: DeliveryMethod; icon: JSX.Element; label: string; detail: string }[] = [];
  if (article.allowPickup) {
    options.push({
      key: 'PICKUP',
      icon: <MapPin className="h-4 w-4" />,
      label: tr('articles.pickup'),
      detail: tr('delivery.free'),
    });
  }
  if (article.allowShipping) {
    options.push({
      key: 'SHIPPING',
      icon: <Truck className="h-4 w-4" />,
      label: tr('articles.shipping'),
      detail: article.shippingCost > 0 ? `+ ${fmt(article.shippingCost)}` : tr('delivery.free'),
    });
  }
  // Con una sola forma de entrega no hay nada que elegir: se muestra como dato
  // (sin botón de opción, antes parecía un selector que no dejaba cambiar) y
  // queda elegida aunque el formulario trajera otra.
  const only = options.length === 1 ? options[0].key : null;
  useEffect(() => {
    if (only && method !== only) setMethod(only);
  }, [only, method, setMethod]);
  const err = (m?: string) => (m ? <p className="mt-1 text-sm text-destructive">{m}</p> : null);

  // Se abre dentro de la tarjeta elegida: la dirección de envío o dónde recoger.
  const details = (key: DeliveryMethod) =>
    key === 'SHIPPING' ? (
      <div role="group" aria-label={tr('delivery.address')} className="space-y-2 px-3 pb-3 text-foreground">
        <div>
          <Input autoComplete="street-address" placeholder={tr('delivery.street')} className={ADDRESS_FIELD} {...register('street')} />
          {err(errors.street?.message)}
        </div>
        <Input placeholder={tr('delivery.neighborhood')} className={ADDRESS_FIELD} {...register('neighborhood')} />
        {/* Apilados: lado a lado, "CIUDAD O MUNICIPIO" y "CÓDIGO POSTAL" (en
            mayúsculas) no caben en celular. */}
        <div>
          <Input autoComplete="address-level2" placeholder={tr('delivery.city')} className={ADDRESS_FIELD} {...register('city')} />
          {err(errors.city?.message)}
        </div>
        <div>
          <Input
            autoComplete="postal-code"
            inputMode="numeric"
            maxLength={5}
            placeholder={tr('delivery.zip')}
            className={ADDRESS_FIELD}
            {...register('zip')}
          />
          {err(errors.zip?.message)}
        </div>
        <Input placeholder={tr('delivery.references')} className={ADDRESS_FIELD} {...register('references')} />
        <p className="px-1 text-xs text-muted-foreground">{tr('delivery.stateHint')}</p>
      </div>
    ) : article.pickupInfo ? (
      <p className="whitespace-pre-line px-3.5 pb-3 text-sm text-foreground">
        <span className="font-semibold">{tr('delivery.pickupWhere')}:</span> {article.pickupInfo}
      </p>
    ) : null;

  return (
    <div className="space-y-3 pt-1">
      <div className="space-y-2">
        <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
          {tr(only ? 'delivery.titleOne' : 'delivery.title')}
        </p>
        <div role={only ? undefined : 'radiogroup'} aria-label={only ? undefined : tr('delivery.title')} className="space-y-2">
          {options.map((o) => {
            const on = method === o.key;
            // Elegida: fondo blanco y aro rf-brand-ink (la marca oscurecida lo justo
            // para verse sobre blanco, también con dorado). Sin elegir: gris como
            // los demás campos. Una sola forma de entrega: borde fino, sin opción.
            const card = only
              ? 'rf-brand-ink ring-1 ring-inset ring-border'
              : on
                ? 'rf-brand-ink bg-background ring-2 ring-current'
                : 'bg-muted';
            const row = (
              <>
                {!only && (
                  <span
                    aria-hidden
                    className={`grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full border-2 ${on ? 'border-current' : 'border-muted-foreground/40'}`}
                  >
                    {on && <span className="h-2 w-2 rounded-full bg-current" />}
                  </span>
                )}
                <span className={`shrink-0 ${on || only ? '' : 'text-muted-foreground'}`}>{o.icon}</span>
                <span className="min-w-0 flex-1 truncate text-sm font-bold text-foreground">{o.label}</span>
                <span className="shrink-0 text-xs font-semibold text-muted-foreground">{o.detail}</span>
              </>
            );
            return (
              <div key={o.key} className={`rounded-xl transition-[background-color,box-shadow] duration-150 ${card}`}>
                {only ? (
                  <div className="flex h-12 items-center gap-2.5 px-3.5">{row}</div>
                ) : (
                  <button
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => setMethod(o.key)}
                    className={`flex h-12 w-full items-center gap-2.5 rounded-xl px-3.5 text-left outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground ${on ? '' : 'hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'}`}
                  >
                    {row}
                  </button>
                )}
                {(on || only) && details(o.key)}
              </div>
            );
          })}
        </div>
        {err(errors.deliveryMethod?.message)}
      </div>

      <div className="space-y-1 rounded-xl border p-3 text-sm">
        <div className="flex justify-between">
          <span className="text-muted-foreground">{tr('buyer.items')}</span>
          <span className="font-semibold tabular-nums">{fmt(itemsTotal)}</span>
        </div>
        {method === 'SHIPPING' && (
          <div className="flex justify-between">
            <span className="text-muted-foreground">{tr('buyer.shipping')}</span>
            <span className="font-semibold tabular-nums">
              {/* "Envío  Gratis" (antes salía "Envío  Envío gratis"). */}
              {shipping > 0 ? fmt(shipping) : tr('delivery.free')}
            </span>
          </div>
        )}
        <div className="flex justify-between border-t pt-1.5 text-base">
          <span className="font-extrabold">{tr('buyer.total')}</span>
          <span className="rf-brand-ink font-black tabular-nums">
            {fmt(itemsTotal + shipping)}
          </span>
        </div>
      </div>
    </div>
  );
}

export default function PublicRaffle({ subdomain }: Props) {
  // Idioma y moneda del sitio ("Modo USA"): todo lo que ve el comprador.
  const tr = useT();
  const fmt = useMoney();
  const locale = useLocale();
  // Moneda real del sitio para los eventos del pixel: si un sitio cobra en
  // dólares y reportáramos MXN, Meta calcularía mal el retorno de la inversión.
  const currency = useCurrency();
  const params = useParams<{ slug: string; eventParam: string; ref?: string }>();
  const slug = subdomain ?? params.slug ?? '';
  const eventNumber = parseInt((params.eventParam ?? '').replace(/^e/i, ''), 10);

  // Captura la referencia del vendedor (de /eN/CODE o ?ref=CODE) para atribuir
  // la venta al apartar. Persiste en la sesión aunque el comprador navegue.
  useEffect(() => {
    rememberReferral(params.ref ?? new URLSearchParams(window.location.search).get('ref'));
  }, [params.ref]);

  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [selected, setSelected] = useState<number[]>([]);
  const [buyerOpen, setBuyerOpen] = useState(false);
  const [goToOpen, setGoToOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [folioOpen, setFolioOpen] = useState(false);
  const [folio, setFolio] = useState('');
  const [receipt, setReceipt] = useState<OrderReceiptDTO | null>(null);

  const { data, isLoading, isError } = useQuery({
    queryKey: ['public-raffle', slug, eventNumber],
    queryFn: () => publicService.raffleByEvent(slug, eventNumber),
    enabled: !!slug && Number.isFinite(eventNumber),
  });

  const raffle = data?.raffle;

  // ── Compra de artículo (?articulo=ID&cantidad=N) ───────────────────────────
  // El cliente compra un artículo y recibe boletos de regalo en ESTA rifa: elige
  // exactamente (boletos por pieza × cantidad) números, a mano o con la maquinita.
  const [searchParams, setSearchParams] = useSearchParams();
  const articleId = searchParams.get('articulo');
  const articleQuery = useQuery({
    queryKey: ['public-article', articleId, slug],
    queryFn: () => articleService.publicGet(articleId!, slug || '_'),
    enabled: !!articleId,
    retry: false,
    // Lo que el organizador cambie (entrega, costo de envío, precio) se ve al
    // volver a la pestaña, sin recargar.
    refetchOnWindowFocus: true,
  });
  const article = articleQuery.data?.article ?? null;
  const articleMode = !!article;
  const articleUnavailable = !!articleId && articleQuery.isError;
  const [articleQtyRaw, setArticleQtyRaw] = useState(() => {
    const n = parseInt(searchParams.get('cantidad') ?? '1', 10);
    return Number.isFinite(n) && n >= 1 ? n : 1;
  });
  // Piezas máximas: las del artículo, sin pasarse del tope de boletos de la rifa.
  const articleQtyMax = article ? articleMaxQty(article, raffle?.maxTicketsPerOrder) : 0;
  const articleTooMany = articleMode && articleQtyMax < 1;
  const articleQty = article ? Math.max(1, Math.min(articleQtyRaw, Math.max(1, articleQtyMax))) : 0;
  const ticketsNeeded = article ? articleQty * article.ticketsPerUnit : 0;
  const articleMissing = articleMode ? Math.max(0, ticketsNeeded - selected.length) : 0;
  const articlePricingCfg = article
    ? { basePrice: article.price, tiers: article.pricingTiers, bundles: article.pricingBundles }
    : null;
  const articlePrice = articlePricingCfg ? computeOrderPrice(articleQty, articlePricingCfg) : null;
  const setArticleQty = (n: number) => {
    setArticleQtyRaw(n);
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('cantidad', String(n));
        return next;
      },
      { replace: true },
    );
  };
  // Si baja la cantidad, se quitan los números que sobran.
  useEffect(() => {
    if (!articleMode) return;
    setSelected((s) => (s.length > ticketsNeeded ? s.slice(0, ticketsNeeded) : s));
  }, [articleMode, ticketsNeeded]);

  // Mapa compacto de boletos (1 byte por boleto): escala a 1,000,000.
  const mapQuery = useQuery({
    queryKey: ['public-ticket-map', raffle?.id],
    queryFn: () => publicService.raffleTicketMap(raffle!.id),
    enabled: !!raffle?.id,
  });
  // Si el mapa ya se precargó (desde el inicio), la cuadrícula sale de inmediato.
  const [ticketMap, setTicketMap] = useState<TicketMapData | null>(() =>
    mapQuery.data ? decodeTicketMap(mapQuery.data) : null,
  );
  useEffect(() => {
    if (mapQuery.data) setTicketMap(decodeTicketMap(mapQuery.data));
  }, [mapQuery.data]);

  // Tiempo real: parcha el mapa con los cambios incrementales (cada ~4.5 s).
  useTicketChanges(raffle?.id, (items) => {
    setTicketMap((m) => (m ? applyTicketChanges(m, items) : m));
  });

  // ── Vista previa de los NÚMEROS de regalo (oportunidades) ──────────────────
  // Al seleccionar, el backend sortea al azar números de regalo DISPONIBLES y los
  // mostramos antes de apartar. No se reservan aquí; al apartar se reservan esos
  // mismos (y se rellenan al azar si alguno ya se tomó). Random real y visible.
  const giftsPerManual = Math.max(0, (raffle?.opportunities ?? 1) - 1);
  const giftCount = giftsPerManual * selected.length;
  const [giftPreviewNumbers, setGiftPreviewNumbers] = useState<{ number: number; displayNumber: string }[]>([]);
  useEffect(() => {
    const rid = raffle?.id;
    if (!rid || giftCount <= 0) {
      setGiftPreviewNumbers([]);
      return;
    }
    let cancelled = false;
    // Debounce: evita un sorteo por cada toque al agregar/quitar boletos rápido.
    const t = setTimeout(() => {
      ticketService
        .drawGifts(rid, giftCount)
        .then((res) => {
          if (!cancelled) setGiftPreviewNumbers(res.gifts);
        })
        .catch(() => {
          /* si falla, queda solo el conteo; al apartar el backend los sortea igual */
        });
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [raffle?.id, giftCount]);

  // ── Pixel de Facebook: embudo del comprador ────────────────────────────────
  // ViewContent: abrió la rifa (una vez por rifa).
  useEffect(() => {
    if (!raffle?.id) return;
    pixelTrack('ViewContent', {
      content_type: 'product',
      content_ids: [raffle.id],
      content_name: raffle.title,
      value: raffle.ticketPrice,
      currency,
    });
  }, [raffle?.id, raffle?.title, raffle?.ticketPrice]);

  // AddToCart: la PRIMERA vez que elige boletos. Se rearma al vaciar la
  // selección, para no reportar un evento por cada toque en la cuadrícula.
  const cartReported = useRef(false);
  useEffect(() => {
    if (selected.length === 0) {
      cartReported.current = false;
      return;
    }
    if (cartReported.current || !raffle?.id) return;
    cartReported.current = true;
    pixelTrack('AddToCart', {
      content_type: 'product',
      content_ids: [raffle.id],
      content_name: raffle.title,
      num_items: selected.length,
      value: articlePrice ? articlePrice.total : selected.length * raffle.ticketPrice,
      currency,
    });
  }, [selected.length, raffle?.id, raffle?.title, raffle?.ticketPrice, articlePrice?.total]);

  const reserveFormSchema = useMemo(() => makeReserveSchema(tr, articleMode), [tr, articleMode]);
  const form = useForm<ReserveFormInput>({
    resolver: zodResolver(reserveFormSchema),
    defaultValues: { ...EMPTY_FORM },
  });

  const reserveMutation = useMutation({
    mutationFn: ({ buyer, delivery }: ReserveVars) => {
      const common = {
        buyer: { ...buyer, whatsapp: buyer.whatsapp || buyer.phone },
        ticketNumbers: selected,
        // Regalos que el comprador vio sorteados: el backend reserva estos mismos
        // (y rellena al azar si alguno ya se tomó). Vacío = los sortea el backend.
        giftNumbers: giftPreviewNumbers.map((g) => g.number),
        // Atribuye la venta al vendedor cuyo link trajo al comprador (si hay).
        sellerCode: getReferral() ?? '',
      };
      // Compra de artículo: el servidor calcula precio, boletos y envío.
      if (article && delivery) {
        return articleService.reserve(article.id, {
          ...common,
          raffleId: raffle!.id,
          quantity: articleQty,
          deliveryMethod: delivery.method,
          shippingAddress: delivery.method === 'SHIPPING' ? delivery.address : undefined,
        });
      }
      return ticketService.reserve(raffle!.id, common);
    },
    onSuccess: (res, { buyer: variables }) => {
      track('order_reserved', {
        ticketCount: res.receipt.ticketNumbers.length,
        totalAmount: res.receipt.totalAmount,
      });
      // Pixel: apartado hecho. Se reporta como CompleteRegistration ("Completar
      // registro"), que es el evento de conversión con el que el rifero optimiza
      // sus campañas. NO es un Purchase a propósito: el pago es manual y todavía
      // no está confirmado; reportarlo como venta inflaría el ROAS y entrenaría
      // mal la optimización de Meta.
      pixelTrack('CompleteRegistration', {
        content_type: 'product',
        content_ids: [raffle?.id ?? ''],
        content_name: raffle?.title,
        num_items: res.receipt.ticketNumbers.length,
        value: res.receipt.totalAmount,
        currency: 'MXN',
      });
      setBuyerOpen(false);
      setSelected([]);
      form.reset({ ...EMPTY_FORM });
      void queryClient.invalidateQueries({ queryKey: ['public-ticket-map', raffle?.id] });

      // Si el sitio NO recibe comprobantes en la plataforma, al apartar mandamos al
      // comprador directo a WhatsApp del rifero con el resumen de su apartado y la
      // liga a los "Métodos de pago" de esta página (?pago=1 abre el modal de datos
      // bancarios) para que sepa a dónde transferir.
      const waNumber = res.receipt.riferoWhatsapp || raffle?.rifero.whatsapp || '';
      // Lada del número al que se envía: la del WhatsApp de pagos o, en su
      // defecto, la del de contacto (México +52 / USA +1).
      const waDial = dialCodeForCountry(
        res.receipt.riferoWhatsapp
          ? res.receipt.paymentProfile.whatsappCountry
          : raffle?.rifero.whatsappCountry,
      );
      if (raffle && !raffle.allowProofUpload && waNumber) {
        const art = res.receipt.article;
        // Un artículo puede cobrarse solo con algunos métodos: su liga lleva a
        // "Verificar boletos", que muestra los métodos de ESA orden.
        const paymentUrl = art
          ? `${window.location.origin}/verificar?tel=${encodeURIComponent(variables.phone)}`
          : `${window.location.origin}${window.location.pathname}?pago=1`;
        const message = waReserveMessage({
          articleLine: art ? articleQtyLabel(art.name, art.quantity) : undefined,
          deliveryLine: art ? deliveryText(art.deliveryMethod, locale, art.shippingAddress) : undefined,
          raffleName: raffle.title,
          ticketNumbers: res.receipt.ticketNumbers.join(', '),
          giftNumbers: res.receipt.giftNumbers.join(', '),
          total: fmt(res.receipt.totalAmount),
          orderCode: res.receipt.code,
          buyerName: variables.fullName,
          buyerPhone: variables.phone,
          buyerState: variables.state,
          paymentUrl,
          locale,
        });
        // Pequeña espera antes de salir del sitio: le da tiempo al pixel de
        // enviar la conversión. Sin esto, el navegador puede cortar la petición
        // al saltar a WhatsApp y la venta no se registraría en Meta.
        const url = buildWhatsappLink(waNumber, message, waDial);
        window.setTimeout(() => {
          window.location.href = url;
        }, 400);
        return;
      }

      // Comportamiento normal: ir a "Verificar boletos" (con su teléfono): ahí ve su
      // orden, sube el comprobante, ve los números de cuenta y, una vez que el
      // organizador confirme el pago, abre su boleto digital.
      const tel = encodeURIComponent(variables.phone);
      navigate(`/verificar?tel=${tel}`);
    },
    onError: (err) => {
      // Boletos ya no disponibles u otro error: refrescar cuadrícula.
      toast.error(err instanceof ApiError ? err.message : tr('raffle.reserveFailed'));
      void queryClient.invalidateQueries({ queryKey: ['public-ticket-map', raffle?.id] });
      setBuyerOpen(false);
    },
  });

  // La pestaña muestra el nombre de la página de rifas, no el del evento.
  useDocumentTitle(raffle?.rifero.publicName);

  // Cintillo + promo + panel se ocultan/reaparecen en sincronía al hacer scroll.
  const barHidden = useHideOnScroll();

  // Liga "Métodos de pago" (?pago=1): abre el modal de datos de pago al cargar.
  // Es la liga que recibe el comprador en su mensaje de WhatsApp tras apartar.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('pago') === '1') {
      setPayOpen(true);
    }
  }, []);

  // Sostener la pantalla de carga hasta que el logo y TODAS las imágenes del
  // premio (galería) estén listas, para que la página no se vea "armándose" con
  // las imágenes apareciendo. El hook tiene tope de seguridad para imágenes
  // rotas o lentas.
  const prizeImages = (raffle?.images ?? []).map((im) =>
    im?.url ? apiAssetUrl(im.url) : null,
  );
  const criticalImageUrls = [
    raffle?.rifero?.logoUrl ? apiAssetUrl(raffle.rifero.logoUrl) : null,
    ...prizeImages,
  ];
  const imagesReady = useImagesReady(criticalImageUrls);

  // Efectos al deslizar (mismos que el inicio; estilos en index.css). La
  // cuadrícula de boletos no se anima: debe estar lista para usarse al instante.
  const fxRef = useRef<HTMLDivElement>(null);
  useScrollFx(fxRef, !!raffle && imagesReady);
  // Transición desde otra página: ya hay algo que mostrar (la rifa o el aviso).
  usePageReady(!isLoading && !(!!articleId && articleQuery.isLoading) && (!raffle || imagesReady));

  if (isLoading || (!!articleId && articleQuery.isLoading)) {
    return <BrandLoader />;
  }

  if (isError || !data || data.active === false || !raffle) {
    return (
      <div className="grid min-h-screen place-items-center bg-background px-6">
        <div className="max-w-sm text-center">
          <div className="mx-auto mb-5 grid h-16 w-16 place-items-center rounded-2xl bg-muted">
            <Ticket className="h-8 w-8 text-muted-foreground" />
          </div>
          <h1 className="text-2xl font-extrabold">{tr('raffle.unavailable.title')}</h1>
          <p className="mt-2 text-muted-foreground">{tr('raffle.unavailable.body')}</p>
          <div className="mt-8">
            <PoweredBy />
          </div>
        </div>
      </div>
    );
  }

  // Datos listos pero faltan las imágenes clave: seguimos en la pantalla de carga.
  if (!imagesReady) {
    return <BrandLoader />;
  }

  const rifero = raffle.rifero;
  // Single-tenant: el perfil del rifero es la raíz del sitio.
  const riferoHref = '/';
  const verificarHref = '/verificar';
  const pay = raffle.paymentProfile;
  // El acceso derecho del cintillo SIEMPRE lleva a "Verificar boletos": ahí el
  // comprador ve el estado de su orden, abre su boleto digital cuando ya está
  // pagada y, si el sitio NO recibe comprobantes, envía su pago por WhatsApp
  // desde cada orden. Solo cambia la etiqueta según se suban comprobantes o no.
  const uploadAction = raffle.allowProofUpload
    ? { line1: tr('bar.upload.l1'), line2: tr('bar.upload.l2'), href: verificarHref, pulse: true }
    : { line1: tr('bar.verify.l1'), line2: tr('bar.verify.l2'), href: verificarHref, pulse: true };
  const hasPayInfo = !!(pay.holderName || pay.bank || pay.clabe || pay.cardNumber || pay.concept || pay.instructions);
  // El cintillo (RaffleBrandBar) tiene altura fija; el panel de selección va justo debajo.
  // La barra publica su alto real en --brand-bar-h (incluye el notch del teléfono
  // y el aire del logo); el valor fijo queda como respaldo si aún no se midió.
  const barH = `var(--brand-bar-h, ${BAR_TOTAL}px)`;
  const panelTopCss = `calc(${barH} + 6px)`;
  // Igual que la promo: al esconderse se detiene bajo la banda de color.
  const panelHiddenShift = `calc(-1 * (${barH} - var(--brand-top-band, 0px)))`;
  const heroPadTopPx = 30;

  // Precio con promociones de volumen (niveles + paquetes). El mismo cálculo lo
  // hace el backend al apartar, así que lo que ve el comprador es lo que paga.
  const pricingCfg = {
    basePrice: raffle.ticketPrice,
    tiers: raffle.pricingTiers,
    bundles: raffle.pricingBundles,
  };
  const priceResult = computeOrderPrice(selected.length, pricingCfg);
  const dealHint = nextDealHint(selected.length, pricingCfg);
  const hasDeals = raffle.pricingTiers.length > 0 || raffle.pricingBundles.length > 0;

  const onSubmitBuyer = (values: ReserveFormInput) => {
    // El WhatsApp es el contacto (también el teléfono); el nombre se arma con nombres + apellidos.
    const buyer: BuyerInput = {
      fullName: [values.nombres, values.apellidos]
        .map((s) => (s ?? '').trim().toUpperCase())
        .filter(Boolean)
        .join(' '),
      phone: values.whatsapp,
      country: values.country || 'MX',
      whatsapp: values.whatsapp,
      state: (values.state || '').toUpperCase(),
    };
    // Recuerda los datos para que la próxima vez no tenga que teclearlos de nuevo.
    rememberBuyer(buyer);
    let delivery: ReserveVars['delivery'];
    if (article && values.deliveryMethod) {
      delivery = {
        method: values.deliveryMethod,
        address:
          values.deliveryMethod === 'SHIPPING'
            ? {
                street: (values.street ?? '').trim(),
                neighborhood: (values.neighborhood ?? '').trim(),
                city: (values.city ?? '').trim(),
                state: buyer.state ?? '',
                zip: (values.zip ?? '').trim(),
                references: (values.references ?? '').trim(),
              }
            : undefined,
      };
    }
    reserveMutation.mutate({ buyer, delivery });
  };

  // Abre el formulario del comprador pre-llenado con sus datos recordados.
  const openBuyer = () => {
    // Artículo fresco al abrir el formulario: formas de entrega, costo de envío
    // y precio que el organizador pudo cambiar con la página ya abierta.
    if (articleId) void articleQuery.refetch();
    // Pixel: el comprador entró al checkout (llenar datos para apartar).
    pixelTrack('InitiateCheckout', {
      content_type: 'product',
      content_ids: [raffle?.id ?? ''],
      content_name: raffle?.title,
      num_items: selected.length,
      value: articlePrice ? articlePrice.total : priceResult.total,
      currency,
    });
    // Compra de artículo: si solo hay una forma de entrega, queda elegida; la
    // dirección escrita en un intento anterior se conserva.
    const cur = form.getValues();
    const deliveryDefaults = article
      ? {
          deliveryMethod:
            cur.deliveryMethod ??
            (article.allowPickup && !article.allowShipping
              ? ('PICKUP' as const)
              : !article.allowPickup && article.allowShipping
                ? ('SHIPPING' as const)
                : undefined),
          street: cur.street ?? '',
          neighborhood: cur.neighborhood ?? '',
          city: cur.city ?? '',
          zip: cur.zip ?? '',
          references: cur.references ?? '',
        }
      : {};
    const saved = recallBuyer();
    if (saved) {
      const { nombres, apellidos } = splitName(saved.fullName);
      form.reset({
        country: saved.country || 'MX',
        whatsapp: saved.whatsapp || saved.phone || '',
        nombres,
        apellidos,
        state: saved.state || '',
        ...deliveryDefaults,
      });
    } else {
      form.reset({ ...EMPTY_FORM, ...deliveryDefaults });
    }
    setBuyerOpen(true);
  };

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(tr('common.copied', { label }));
    } catch {
      toast.error(tr('common.copyFailed'));
    }
  };

  // Nombre y apellidos del comprador: se muestran y guardan en MAYÚSCULAS.
  const nombresField = form.register('nombres');
  const apellidosField = form.register('apellidos');
  // País del teléfono: define la lada (+52 México / +1 USA) y la lista de estados.
  const selectedCountry = form.watch('country') || 'MX';
  const statesForCountry = selectedCountry === 'US' ? US_STATES : MEXICAN_STATES;
  const countryField = form.register('country');
  const deliveryMethod = form.watch('deliveryMethod');
  const toUpperLive =
    (field: { onChange: (e: ChangeEvent<HTMLInputElement>) => void }) =>
    (e: ChangeEvent<HTMLInputElement>) => {
      e.target.value = e.target.value.toUpperCase();
      field.onChange(e);
    };

  return (
    <RiferoTheme primaryColor={rifero.primaryColor} secondaryColor={rifero.secondaryColor} metallic={rifero.brandMetallic}>
      <div ref={fxRef} className="min-h-screen bg-background">
        <div aria-hidden data-scroll-progress className="fx-progress" style={{ background: BRAND_FILL }} />
        {/* ── Cintillo fijo de la rifa (métodos de pago · logo → perfil · sube tu pago → verificar) ── */}
        <RaffleBrandBar
          logoUrl={rifero.logoUrl}
          publicName={rifero.publicName}
          verified={rifero.verified}
          logoScale={rifero.logoScale}
          logoGlow={rifero.logoGlow}
          riferoHref={riferoHref}
          left={{ line1: tr('bar.pay.l1'), line2: tr('bar.pay.l2'), onClick: () => setPayOpen(true) }}
          right={uploadAction}
          hidden={barHidden}
        />

        {/* ── Promoción/aviso de la rifa (se configura en el panel: Promociones).
            Fija bajo el cintillo, salvo cuando el panel de apartado está abierto
            (selección activa): ahí cede el espacio y se desplaza con la página. ── */}
        {raffle.promoEnabled && raffle.promoTitle && (
          <PromoBanner
            title={raffle.promoTitle}
            subtitle={raffle.promoSubtitle}
            colorFrom={raffle.promoColorFrom}
            colorTo={raffle.promoColorTo}
            sticky={selected.length === 0}
            topPx={BAR_TOTAL}
            hidden={barHidden}
          />
        )}

        {/* ── Panel de selección flotante (se mantiene arriba al deslizar) ── */}
        {selected.length > 0 && (
          <div
            className="fixed inset-x-0 z-40 animate-fade-in border-b-4 border-[var(--rifero-primary)] bg-zinc-950/[0.97] text-white shadow-[0_16px_30px_-6px_rgba(0,0,0,0.55)] transform-gpu transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform"
            style={{ top: panelTopCss, transform: barHidden ? `translateY(${panelHiddenShift})` : undefined }}
          >
            <div className="mx-auto max-w-2xl px-4 py-2.5 lg:max-w-4xl lg:py-3">
              <button
                type="button"
                onClick={openBuyer}
                disabled={articleMode && articleMissing > 0}
                className={`${articleMode && articleMissing > 0 ? 'cursor-not-allowed opacity-50' : 'attn-pulse'} rf-on-brand flex w-full items-center justify-center gap-2 rounded-lg py-2.5 text-base font-black uppercase tracking-wide active:scale-[0.99] sm:text-lg lg:mx-auto lg:max-w-xl lg:py-3`}
              >
                <span aria-hidden className="attn-arrow-l">→</span>{' '}
                {articleMode ? tr('articleMode.continue') : tr('raffle.reserve')}{' '}
                <span aria-hidden className="attn-arrow-r">←</span>
              </button>

              <div className="mt-2 flex max-h-24 flex-wrap justify-center gap-1.5 overflow-y-auto">
                {selected.map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setSelected(selected.filter((x) => x !== n))}
                    className="inline-flex items-center gap-1 rounded border-2 border-[var(--rifero-primary)] px-1.5 py-0.5 text-xs font-bold tabular-nums transition-colors hover:bg-[var(--rifero-primary)] hover:text-[var(--rifero-on)]"
                    title={tr('raffle.removeTicket')}
                  >
                    {String(n).padStart(raffle.ticketFormat, '0')}
                    <X className="h-3 w-3 opacity-70" />
                  </button>
                ))}
              </div>

              {articleMode && article && articlePrice ? (
                <>
                  <p className="mt-2 text-center text-sm font-extrabold uppercase tracking-wide text-[#ffe600] [text-shadow:0_1px_2px_rgba(0,0,0,0.55)]">
                    {tr('articleMode.progress', { done: selected.length, total: ticketsNeeded })} ·{' '}
                    {articleQtyLabel(article.name, articleQty)} · {fmt(articlePrice.total)}
                  </p>
                  <p
                    className={`text-center text-xs font-extrabold uppercase tracking-wide ${
                      articleMissing > 0 ? 'text-white/85' : 'text-emerald-400'
                    }`}
                  >
                    {articleMissing > 0 ? tr('articleMode.missing', { n: articleMissing }) : tr('articleMode.ready')}
                  </p>
                </>
              ) : (
              <p className="mt-2 text-center text-sm font-extrabold uppercase tracking-wide text-[#ffe600] [text-shadow:0_1px_2px_rgba(0,0,0,0.55)]">
                {selected.length} {tr(selected.length === 1 ? 'common.ticket' : 'common.tickets')} ·{' '}
                {priceResult.savings > 0 && (
                  <span className="font-semibold text-white/55 line-through">{fmt(priceResult.baseTotal)}</span>
                )}{' '}
                {fmt(priceResult.total)}
              </p>
              )}
              {!articleMode && priceResult.savings > 0 && (
                <p className="text-center text-xs font-extrabold uppercase tracking-wide text-emerald-400">
                  {tr('raffle.youSave', { amount: fmt(priceResult.savings) })}
                </p>
              )}
              {giftCount > 0 && (
                <div className="mt-1.5">
                  <p className="text-center text-sm font-extrabold uppercase tracking-wide text-emerald-300 [text-shadow:0_1px_2px_rgba(0,0,0,0.55)]">
                    {tr('raffle.giftTickets', {
                      count: giftCount,
                      noun: tr(giftCount === 1 ? 'common.ticket' : 'common.tickets'),
                    })}
                  </p>
                  {giftPreviewNumbers.length > 0 && (
                    <div className="mx-auto mt-1 flex max-h-20 max-w-md flex-wrap justify-center gap-1 overflow-y-auto">
                      {giftPreviewNumbers.map((g) => (
                        <span
                          key={g.number}
                          className="rounded border border-emerald-400/60 px-1.5 py-0.5 text-xs font-bold tabular-nums text-emerald-200"
                        >
                          {g.displayNumber}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}
              {!articleMode && dealHint && (
                <p className="text-center text-xs font-semibold text-white/90">
                  {tr('raffle.dealHint', {
                    add: dealHint.addQty,
                    at: dealHint.atQty,
                    total: fmt(dealHint.newTotal),
                  })}
                </p>
              )}
              <p className="text-center text-xs font-semibold text-[#ffe600]/90">
                {tr('raffle.removeHint')} ·{' '}
                <button type="button" onClick={() => setSelected([])} className="underline hover:text-white">
                  {tr('raffle.clearAll')}
                </button>
              </p>
            </div>
          </div>
        )}

        {/* ── Hero estilo rifa (fondo blanco) ── */}
        <header className="bg-background text-foreground">
          {/* Título a TODO LO ANCHO y pegado a la barra (sin espacio blanco), estilo referencia.
              El padding-top dinámico (ya oscuro) libra el logo que sobresale del header. */}
          <div
            className="bg-gradient-to-b from-zinc-800 to-zinc-950 text-center shadow-md"
            style={{ paddingTop: heroPadTopPx }}
          >
            <div className="mx-auto max-w-2xl px-4 pb-4 lg:max-w-5xl lg:pb-7">
              <h1 data-reveal className="text-3xl font-black uppercase leading-[1.05] tracking-tight text-white sm:text-4xl lg:text-5xl">
                {raffle.title}
              </h1>
              {raffle.prize && (
                <p data-reveal className="mt-2 text-sm font-semibold uppercase tracking-wide text-white/70 sm:text-base lg:text-lg">
                  {raffle.prize}
                </p>
              )}
              {raffle.drawDate && (
                <p data-reveal className="mt-2 text-base font-extrabold uppercase tracking-wide text-white sm:text-lg lg:text-xl">
                  {formatDate(raffle.drawDate, locale)}
                </p>
              )}
            </div>
          </div>

          {/* ── Bloque principal: premio + precios.
              Móvil: se apilan igual que siempre (imagen, cuenta regresiva y la banda
              negra de precios a todo lo ancho).
              PC: van lado a lado en un ancho cómodo, para que el premio y la lista de
              precios se vean juntos sin tener que desplazar la página. ── */}
          <div className="lg:mx-auto lg:grid lg:max-w-6xl lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:items-start lg:gap-8 lg:px-6 lg:pt-7">
            {/* Columna izquierda (PC): llamado, imagen del premio y cuenta regresiva */}
            <div className="lg:min-w-0">
              {/* Llamado a la lista de boletos — flechas y texto grandes (según
                  referencia). Sin venta abierta no hay lista a la que apuntar. */}
              {!raffle.comingSoon && (
                <div data-reveal="zoom" className="mt-3 flex items-center justify-center gap-3 lg:mt-0">
                  <Triangle className="rv-nudge h-7 w-7 rotate-180 fill-[var(--rifero-primary)] text-[var(--rifero-ink)] sm:h-9 sm:w-9" />
                  <span className="text-xl font-black uppercase tracking-wide sm:text-2xl">
                    {tr('raffle.ticketsBelow')}
                  </span>
                  <Triangle className="rv-nudge h-7 w-7 rotate-180 fill-[var(--rifero-primary)] text-[var(--rifero-ink)] sm:h-9 sm:w-9" />
                </div>
              )}

              {/* Imagen del premio con marco de marca */}
              <div className="mx-auto max-w-2xl px-4 pb-4 pt-3 lg:max-w-none lg:px-0">
                <div
                  data-reveal
                  className="overflow-hidden rounded-2xl border-4 border-[var(--rifero-primary)] shadow-[0_14px_32px_-10px_rgba(0,0,0,0.5)]"
                >
                  <PrizeGallery images={raffle.images} title={raffle.title} />
                </div>
              </div>

              {/* ── Cuenta regresiva al sorteo (debajo de la imagen, mismo fondo del hero).
                  Se puede ocultar por rifa desde el panel (paso "Sorteo y pago"). ── */}
              {raffle.showCountdown && (
                <div data-reveal>
                  <RaffleCountdown drawDate={raffle.drawDate} status={raffle.status} />
                </div>
              )}
            </div>

            {/* ── "Próximamente": en vez de la lista de precios, un anticipo. El
                precio no se muestra porque todavía puede cambiar. ── */}
            {raffle.comingSoon ? (
              <div data-reveal className="bg-zinc-950 px-6 py-8 text-center text-white lg:rounded-3xl lg:py-10 lg:shadow-[0_20px_45px_-18px_rgba(0,0,0,0.6)] lg:ring-1 lg:ring-white/10">
                <span
                  className="inline-flex items-center gap-2 rounded-full px-4 py-1.5 font-display text-xs font-extrabold uppercase tracking-[0.2em]"
                  style={{
                    background: 'color-mix(in srgb, var(--rifero-primary) 18%, transparent)',
                    color: 'var(--rifero-ink)',
                  }}
                >
                  <Clock className="h-4 w-4" />
                  {tr('raffle.comingSoonTitle')}
                </span>
                <p className="mx-auto mt-4 max-w-sm text-sm leading-relaxed text-white/70 lg:text-base">
                  {tr('raffle.comingSoonBody')}
                </p>
                {raffle.drawDate && (
                  <div className="mt-5">
                    <p className="font-ticket text-[11px] uppercase tracking-[0.22em] text-white/45">
                      {tr('raffle.comingSoonDate')}
                    </p>
                    <p className="mt-1 font-display text-xl font-extrabold uppercase tracking-wide lg:text-2xl">
                      {formatDate(raffle.drawDate, locale)}
                    </p>
                  </div>
                )}
                {rifero.whatsapp && (
                  <a
                    href={buildWhatsappLink(
                      rifero.whatsapp,
                      tr('raffle.comingSoonWa', { title: raffle.title }),
                      dialCodeForCountry(rifero.whatsappCountry),
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-6 inline-flex items-center justify-center gap-2 rounded-xl bg-[#25D366] px-6 py-3 font-display text-sm font-extrabold uppercase tracking-wide text-white transition-transform hover:-translate-y-0.5"
                  >
                    {tr('raffle.comingSoonNotify')}
                  </a>
                )}
              </div>
            ) : articleMode && article && articlePrice ? (
              <ArticleSummary
                article={article}
                qty={articleQty}
                maxQty={articleQtyMax}
                tickets={ticketsNeeded}
                onQty={setArticleQty}
              />
            ) : (
            /* ── Tabla de precios (única sección en negro). Cada fila ya refleja la
                mejor oferta (paquetes/niveles) para esa cantidad. En PC es la tarjeta
                de la derecha; en móvil, la banda negra de siempre. ── */
            <div data-reveal="fade" className="bg-zinc-950 py-5 text-white lg:rounded-3xl lg:py-7 lg:shadow-[0_20px_45px_-18px_rgba(0,0,0,0.6)] lg:ring-1 lg:ring-white/10">
              <div className="mx-auto max-w-2xl px-4 lg:max-w-none lg:px-7">
                {/* Encabezado (solo PC): da contexto a la columna de precios */}
                <p className="mb-3 hidden text-center font-display text-sm font-extrabold uppercase tracking-[0.22em] text-[var(--rifero-ink)] lg:block">
                  {tr('raffle.prices')}
                </p>
                <div>
                  {Array.from({ length: raffle.priceListRows ?? 10 }, (_, i) => i + 1).map((n) => {
                    const row = computeOrderPrice(n, pricingCfg);
                    return (
                      <div
                        key={n}
                        data-reveal={n % 2 ? 'left' : 'right'}
                        className="flex items-center justify-center gap-1.5 py-1.5 text-sm font-bold uppercase tracking-wide lg:py-2 lg:text-base"
                      >
                        <span className="text-[var(--rifero-ink)]">{n}</span>
                        <span>{tr(n === 1 ? 'raffle.ticketFor' : 'raffle.ticketsFor')}</span>
                        {row.savings > 0 && (
                          <span className="text-xs font-semibold text-white/40 line-through lg:text-sm">
                            {fmt(row.baseTotal)}
                          </span>
                        )}
                        <span className="tabular-nums">{fmt(row.total)}</span>
                      </div>
                    );
                  })}
                </div>

                {/* Promociones por cantidad (niveles y paquetes) */}
                {hasDeals && (
                  <div className="mt-3 flex flex-wrap justify-center gap-2">
                    {raffle.pricingBundles
                      .slice()
                      .sort((a, b) => a.qty - b.qty)
                      .map((b, i) => (
                        <span
                          key={`b${i}`}
                          data-reveal="zoom"
                          className="rounded-full bg-[var(--rifero-primary)]/15 px-3 py-1 text-xs font-extrabold uppercase tracking-wide text-[var(--rifero-ink)] ring-1 ring-[var(--rifero-primary)]/30"
                        >
                          {tr('raffle.bundle', { qty: b.qty, price: fmt(b.price) })}
                        </span>
                      ))}
                    {raffle.pricingTiers
                      .slice()
                      .sort((a, b) => a.minQty - b.minQty)
                      .map((t, i) => (
                        <span
                          key={`t${i}`}
                          data-reveal="zoom"
                          className="rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-extrabold uppercase tracking-wide text-emerald-400 ring-1 ring-emerald-500/30"
                        >
                          {tr('raffle.tier', { qty: t.minQty, price: fmt(t.unitPrice) })}
                        </span>
                      ))}
                  </div>
                )}

                {/* Atajo (solo PC): baja directo al selector de boletos */}
                <a
                  href="#apartar"
                  className="mt-5 hidden w-full items-center justify-center gap-2 rf-on-brand rounded-xl py-3 font-display text-base font-extrabold uppercase tracking-wide transition-transform hover:-translate-y-0.5 lg:flex"
                >
                  {tr('raffle.pickTickets')}
                  <ChevronDown className="h-5 w-5" />
                </a>
              </div>
            </div>
            )}
          </div>
        </header>

        <div className="mx-auto max-w-2xl px-4 pt-6 lg:max-w-6xl lg:px-6 lg:pt-10">
          {/* Promoción / descripción del rifero (cartel con texto enriquecido) */}
          {raffle.description &&
            (isRichHtml(raffle.description) ? (
              <div
                data-reveal
                className="rt-content mt-6 text-base leading-snug lg:mx-auto lg:max-w-3xl lg:text-lg"
                dangerouslySetInnerHTML={{ __html: sanitizeHtml(raffle.description) }}
              />
            ) : (
              <p data-reveal className="mt-6 whitespace-pre-line text-center text-base font-extrabold uppercase leading-snug text-[var(--rifero-ink)] lg:mx-auto lg:max-w-3xl lg:text-lg">
                {raffle.description}
              </p>
            ))}

          {/* Selector de boletos. En "Próximamente" no se muestra: la rifa se
              anuncia, pero todavía no hay nada que apartar. */}
          {!raffle.comingSoon && (
          <div id="apartar" className="mt-8 scroll-mt-20">
            {/* Banner negro de instrucción (en PC, tarjeta redondeada dentro del ancho) */}
            {articleUnavailable && (
              <div className="mb-4 flex items-start gap-2.5 rounded-2xl border-2 border-amber-300 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900 lg:mx-auto lg:max-w-2xl">
                <Info className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  {tr('articleMode.unavailable')}{' '}
                  <SmoothLink to={{ pathname: '/', hash: '#articulos' }} className="underline">
                    {tr('articles.title')}
                  </SmoothLink>
                </span>
              </div>
            )}
            <div data-reveal className="-mx-4 mb-4 bg-zinc-950 px-4 py-3 text-center lg:mx-0 lg:rounded-2xl lg:py-4">
              <h2 className="text-lg font-black uppercase leading-tight tracking-wide text-white sm:text-xl lg:text-2xl">
                {articleMode
                  ? tr(raffle.manualSelection ? 'articleMode.pickN' : 'articleMode.machineN', { n: ticketsNeeded })
                  : tr(raffle.manualSelection ? 'raffle.tapYourNumber' : 'raffle.letMachinePick')}
              </h2>
            </div>

            {/* Atajo: escribir el número en lugar de buscarlo en la cuadrícula.
                Sin selección manual no aplica (no se eligen números a mano). */}
            {raffle.manualSelection && !articleTooMany && (
              <button
                type="button"
                onClick={() => setGoToOpen(true)}
                data-reveal="zoom"
                className="mb-4 flex h-14 w-full items-center justify-center gap-2 rounded-2xl border-2 border-[var(--rifero-primary)] text-base font-extrabold uppercase tracking-wide text-[var(--rifero-ink)] transition-colors hover:bg-[var(--rifero-primary)]/10 active:scale-[0.99] sm:text-lg lg:mx-auto lg:max-w-lg"
              >
                <Hash className="h-5 w-5" />
                {tr('raffle.goToNumber')}
              </button>
            )}

            {articleTooMany ? (
              <p className="rounded-2xl border-2 border-amber-300 bg-amber-50 px-4 py-3 text-center text-sm font-bold text-amber-900 lg:mx-auto lg:max-w-2xl">
                {tr('articleMode.tooMany', { n: raffleTicketCap(raffle.maxTicketsPerOrder) })}
              </p>
            ) : !ticketMap ? (
              <BrandLoader fullScreen={false} />
            ) : (
              <TicketGrid
                // Al cambiar la cantidad de piezas se reinicia la maquinita.
                key={articleMode ? `art-${ticketsNeeded}` : 'raffle'}
                map={ticketMap}
                selectable
                minimal
                luckyOnly={!raffle.manualSelection}
                selected={selected}
                onSelectionChange={setSelected}
                fixedCount={articleMode ? ticketsNeeded : undefined}
                maxSelectable={articleMode ? ticketsNeeded : (raffle.maxTicketsPerOrder ?? undefined)}
                ticketPrice={raffle.ticketPrice}
                confirmLabel={tr('raffle.reserve')}
                onConfirm={openBuyer}
              />
            )}
          </div>
          )}

          {/* Ganadores */}
          {raffle.winners.length > 0 && (
            <div className="mt-8 lg:mt-12">
              <h2 data-reveal className="mb-3 flex items-center gap-2 text-lg font-extrabold lg:justify-center lg:text-2xl">
                <Trophy className="h-5 w-5 text-[var(--rifero-ink)] lg:h-6 lg:w-6" />
                {tr('raffle.winners')}
              </h2>
              {raffle.winners.find((w) => w.evidenceUrl)?.evidenceUrl && (
                <video
                  src={apiAssetUrl(raffle.winners.find((w) => w.evidenceUrl)!.evidenceUrl!)}
                  controls
                  playsInline
                  className="mb-3 w-full rounded-2xl border bg-black lg:mx-auto lg:max-w-3xl"
                />
              )}
              <div className="grid gap-3 lg:grid-cols-2 lg:gap-4">
                {raffle.winners
                  .slice()
                  .sort((a, b) => a.position - b.position)
                  .map((w) => (
                    <Card key={w.id} data-reveal="tilt">
                      <CardContent className="flex items-center gap-3 p-4">
                        <div className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-amber-100 text-lg font-extrabold text-amber-700 dark:bg-amber-950 dark:text-amber-300">
                          {w.position}°
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm text-muted-foreground">{tr('raffle.winningTicket')}</p>
                          <p className="text-xl font-extrabold tabular-nums">{w.ticketDisplayNumber}</p>
                          {w.prizeDescription && (
                            <p className="line-clamp-1 text-sm text-muted-foreground">{w.prizeDescription}</p>
                          )}
                        </div>
                      </CardContent>
                    </Card>
                  ))}
              </div>
            </div>
          )}

          {/* Términos (plegados: solo se cargan al pulsar, para los curiosos) */}
          {raffle.terms && (
            <details data-reveal className="group mt-8 overflow-hidden rounded-2xl border bg-card shadow-sm [&_summary::-webkit-details-marker]:hidden lg:mx-auto lg:mt-12 lg:max-w-3xl">
              <summary className="flex cursor-pointer list-none items-center gap-2.5 px-4 py-3.5 font-display text-base font-extrabold tracking-tight">
                <FileText className="h-5 w-5 shrink-0 text-muted-foreground" />
                <span className="flex-1">{tr('raffle.terms')}</span>
                <ChevronDown className="h-5 w-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
              </summary>
              <p className="whitespace-pre-line border-t px-4 py-3.5 text-sm leading-relaxed text-muted-foreground">
                {raffle.terms}
              </p>
            </details>
          )}
        </div>

        {/* ── Barra de preguntas por WhatsApp (ancho completo) ── */}
        {rifero.whatsapp && (
          <div data-reveal="fade" className="mt-10 lg:mt-14">
            <a
              href={buildWhatsappLink(
                rifero.whatsapp,
                rifero.whatsappName
                  ? `¡Hola, *${rifero.whatsappName}*! 👋\n\nTengo una pregunta sobre la rifa:\n🎟️ *${raffle.title}*`
                  : `¡Hola *${rifero.publicName}*! 👋\n\nTengo una pregunta sobre la rifa:\n🎟️ *${raffle.title}*`,
                dialCodeForCountry(rifero.whatsappCountry),
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="rf-on-brand block py-4 text-center font-extrabold uppercase leading-tight tracking-wide transition-opacity hover:opacity-90 lg:py-6 lg:text-lg"
            >
              <span className="underline">{tr('raffle.whatsappQuestions')}</span>
              <br />
              <span className="text-lg tabular-nums lg:text-2xl">
                {formatPhoneIntl(rifero.whatsapp, rifero.whatsappCountry)}
              </span>
              {rifero.whatsappName && (
                <>
                  <br />
                  <span className="text-sm font-semibold normal-case tracking-normal opacity-90">
                    {tr('raffle.attendedBy', { name: rifero.whatsappName })}
                  </span>
                </>
              )}
            </a>
          </div>
        )}

        {/* Cierre de marca: banda a todo el ancho. Pegada a la barra de WhatsApp (sin
            hueco); si el rifero no tiene WhatsApp, conserva separación con mt-10. */}
        <div data-reveal="fade">
          <BismarkCta className={rifero.whatsapp ? undefined : 'mt-10'} />
        </div>
      </div>

      {/* ── Diálogo: métodos de pago del rifero ── */}
      <Dialog open={payOpen} onOpenChange={setPayOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="font-display uppercase tracking-tight">{tr('pay.title')}</DialogTitle>
            <DialogDescription>{tr('pay.desc')}</DialogDescription>
          </DialogHeader>

          {hasPayInfo ? (
            <PaymentCard pay={pay} />
          ) : (
            <p className="text-sm text-muted-foreground">{tr('pay.none')}</p>
          )}

          {(pay.whatsapp || rifero.whatsapp) && (
            <DialogFooter>
              <WhatsAppButton
                phone={(pay.whatsapp || rifero.whatsapp)!}
                dialCode={dialCodeForCountry(pay.whatsapp ? pay.whatsappCountry : rifero.whatsappCountry)}
                size="lg"
                label={
                  (pay.whatsapp ? pay.whatsappName : rifero.whatsappName)
                    ? tr('pay.askTo', { name: (pay.whatsapp ? pay.whatsappName : rifero.whatsappName) as string })
                    : tr('pay.ask')
                }
                message={`¡Hola *${rifero.publicName}*! 👋\n\nTengo una pregunta sobre los *métodos de pago* de la rifa:\n🎟️ *${raffle.title}*`}
              />
            </DialogFooter>
          )}
        </DialogContent>
      </Dialog>

      {/* ── Diálogo: formulario del comprador ── */}
      <Dialog open={buyerOpen} onOpenChange={(o) => !reserveMutation.isPending && setBuyerOpen(o)}>
        {/* La ventana se desliza con el alto máximo y el scroll del componente base.
            Antes `overflow-hidden` los anulaba y el formulario de artículo, más
            largo, quedaba cortado sin llegar a APARTAR. `block`: la X y el pie
            pegados se miden contra la ventana entera y no contra una fila de la
            cuadrícula. */}
        <DialogContent hideClose className="block gap-0 overscroll-contain p-0">
          {/* Cerrar: botón rojo en la esquina (estilo referencia), siempre a la vista. */}
          <div className="sticky top-0 z-20 h-0">
            <button
              type="button"
              onClick={() => setBuyerOpen(false)}
              aria-label={tr('common.close')}
              disabled={reserveMutation.isPending}
              className="absolute right-0 top-0 grid h-10 w-10 place-items-center rounded-bl-2xl rounded-tr-2xl bg-red-600 text-white shadow-md transition hover:bg-red-700 disabled:opacity-50"
            >
              <X className="h-5 w-5" strokeWidth={3} />
            </button>
          </div>

          <div className="px-5 py-6">
            <DialogTitle className="px-7 text-center text-lg font-black uppercase leading-tight tracking-tight">
              {tr('buyer.title')}
            </DialogTitle>
            <DialogDescription className="sr-only">{tr('buyer.desc')}</DialogDescription>

            {articleMode && article && articlePrice ? (
              <>
                <p className="mt-2 text-center text-xl font-black uppercase" style={{ color: 'var(--rifero-ink)' }}>
                  {articleQtyLabel(article.name, articleQty)}
                </p>
                <p className="text-center text-sm font-bold text-muted-foreground">
                  {tr('articles.youGet', {
                    n: ticketsNeeded,
                    noun: tr(ticketsNeeded === 1 ? 'common.ticket' : 'common.tickets'),
                  })}
                </p>
              </>
            ) : (
            <p className="mt-2 text-center text-xl font-black uppercase" style={{ color: 'var(--rifero-ink)' }}>
              {selected.length} {tr(selected.length === 1 ? 'raffle.ticketFor' : 'raffle.ticketsFor')}{' '}
              {priceResult.savings > 0 && (
                <span className="text-base font-bold text-muted-foreground line-through">
                  {fmt(priceResult.baseTotal)}
                </span>
              )}{' '}
              {fmt(priceResult.total)}
            </p>
            )}
            {!articleMode && priceResult.savings > 0 && (
              <p className="text-center text-sm font-extrabold uppercase text-emerald-600">
                {tr('raffle.youSave', { amount: fmt(priceResult.savings) })}
              </p>
            )}

            <form onSubmit={form.handleSubmit(onSubmitBuyer)} className="mt-5 space-y-3">
              {/* País + WhatsApp: la bandera/lada define el +52 (México) o +1 (USA)
                  para que el comprobante llegue por WhatsApp a cualquier cliente. */}
              <div>
                <div className="flex gap-2">
                  {/* Selector de país (bandera + lada) */}
                  <div className="relative shrink-0">
                    <select
                      aria-label={tr('buyer.phoneCountry')}
                      className="h-12 appearance-none rounded-xl border-2 bg-background pl-3 pr-7 text-base font-semibold focus-visible:border-[var(--rifero-primary)] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--rifero-primary)]"
                      {...countryField}
                      onChange={(e) => {
                        void countryField.onChange(e);
                        // Limpia el estado: las listas de México y USA no coinciden.
                        form.setValue('state', '');
                      }}
                    >
                      {PHONE_COUNTRIES.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.flag} +{c.dialCode}
                        </option>
                      ))}
                    </select>
                    <Triangle className="pointer-events-none absolute right-2 top-1/2 h-2.5 w-2.5 -translate-y-1/2 rotate-180 fill-muted-foreground text-muted-foreground" />
                  </div>

                  {/* Número WhatsApp (la lada ya se eligió en el selector de la izquierda) */}
                  <div className="flex-1">
                    <Input
                      type="tel"
                      inputMode="numeric"
                      autoComplete="tel"
                      placeholder={tr('buyer.whatsapp')}
                      className="h-12 rounded-xl border-2 text-base placeholder:font-semibold placeholder:uppercase placeholder:tracking-wide focus-visible:border-[var(--rifero-primary)] focus-visible:ring-[var(--rifero-primary)]"
                      {...form.register('whatsapp')}
                    />
                  </div>
                </div>
                {form.formState.errors.whatsapp && (
                  <p className="mt-1 text-sm text-destructive">{form.formState.errors.whatsapp.message}</p>
                )}
              </div>

              {/* Nombre(s) / Apellidos / Estado (gris relleno) */}
              <div>
                <Input
                  autoComplete="given-name"
                  placeholder={tr('buyer.firstName')}
                  className="h-12 rounded-xl border-transparent bg-muted text-base uppercase placeholder:font-semibold placeholder:uppercase placeholder:tracking-wide focus-visible:border-[var(--rifero-primary)] focus-visible:bg-background focus-visible:ring-[var(--rifero-primary)]"
                  {...nombresField}
                  onChange={toUpperLive(nombresField)}
                />
                {form.formState.errors.nombres && (
                  <p className="mt-1 text-sm text-destructive">{form.formState.errors.nombres.message}</p>
                )}
              </div>

              <div>
                <Input
                  autoComplete="family-name"
                  placeholder={tr('buyer.lastName')}
                  className="h-12 rounded-xl border-transparent bg-muted text-base uppercase placeholder:font-semibold placeholder:uppercase placeholder:tracking-wide focus-visible:border-[var(--rifero-primary)] focus-visible:bg-background focus-visible:ring-[var(--rifero-primary)]"
                  {...apellidosField}
                  onChange={toUpperLive(apellidosField)}
                />
                {form.formState.errors.apellidos && (
                  <p className="mt-1 text-sm text-destructive">{form.formState.errors.apellidos.message}</p>
                )}
              </div>

              <Select
                className="h-12 rounded-xl border-transparent bg-muted text-base uppercase tracking-wide focus-visible:border-[var(--rifero-primary)] focus-visible:bg-background focus-visible:ring-[var(--rifero-primary)]"
                {...form.register('state')}
              >
                <option value="">
                  {tr(selectedCountry === 'US' ? 'buyer.selectStateUsa' : 'buyer.selectState')}
                </option>
                {statesForCountry.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </Select>
              {form.formState.errors.state && (
                <p className="-mt-2 text-sm text-destructive">{form.formState.errors.state.message}</p>
              )}

              {articleMode && article && articlePrice && (
                <DeliveryFields
                  article={article}
                  method={deliveryMethod}
                  register={form.register}
                  setMethod={(m) => form.setValue('deliveryMethod', m, { shouldValidate: form.formState.isSubmitted })}
                  errors={form.formState.errors}
                  itemsTotal={articlePrice.total}
                />
              )}

              {/* APARTAR. Texto negro o blanco según la marca (misma regla que
                  .rf-on-brand; va en línea porque <Button> trae text-primary-foreground).
                  Si el navegador no entiende el color relativo, descarta el estilo y
                  queda text-white. Va en un pie pegado abajo, siempre a la vista
                  mientras el formulario se desliza; el degradado de arriba avisa que
                  hay más contenido debajo. */}
              <div className="sticky bottom-0 z-10 -mx-5 bg-background px-5 pb-3 pt-2 before:pointer-events-none before:absolute before:inset-x-0 before:bottom-full before:h-3 before:bg-gradient-to-t before:from-background before:to-transparent">
                <Button
                  type="submit"
                  loading={reserveMutation.isPending}
                  className="h-14 w-full rounded-xl text-lg font-black uppercase tracking-wide text-white shadow-lg transition hover:brightness-110"
                  style={{
                    backgroundColor: 'var(--rifero-primary)',
                    backgroundImage: 'var(--rifero-sheen, none)',
                    color: 'var(--rifero-on, #fff)',
                  }}
                >
                  {articleMode ? tr('buyer.reserveArticle') : tr('raffle.reserve')}
                </Button>
              </div>

              <p className="pt-1 text-center text-sm font-bold text-emerald-600">
                {tr(raffle.allowProofUpload ? 'buyer.afterUpload' : 'buyer.afterWhatsapp')}
              </p>
            </form>
          </div>
        </DialogContent>
      </Dialog>

      {/* ── Diálogo: resumen / recibo ── */}
      <Dialog open={!!receipt} onOpenChange={(o) => !o && setReceipt(null)}>
        <DialogContent>
          {receipt && (
            <>
              <DialogHeader>
                <div className="mx-auto mb-2 grid h-14 w-14 place-items-center rounded-full bg-emerald-100 text-emerald-600 dark:bg-emerald-950">
                  <CheckCircle2 className="h-8 w-8" />
                </div>
                <DialogTitle className="text-center">{tr('receipt.title')}</DialogTitle>
                <DialogDescription className="text-center">{tr('receipt.desc')}</DialogDescription>
              </DialogHeader>

              <div className="space-y-4">
                {/* Folio + tiempo restante */}
                <div className="flex items-center justify-between rounded-xl bg-muted p-3">
                  <div>
                    <p className="text-[11px] text-muted-foreground">{tr('receipt.code')}</p>
                    <p className="text-lg font-extrabold tracking-wide">{receipt.code}</p>
                  </div>
                  <Button variant="ghost" size="sm" onClick={() => copyText(receipt.code, tr('receipt.codeLabel'))}>
                    <Copy className="h-4 w-4" />
                    {tr('common.copy')}
                  </Button>
                </div>

                <ReserveTimer expiresAt={receipt.expiresAt} />

                {/* Boletos y total */}
                <div className="rounded-xl border p-3">
                  <ReceiptTickets ticketNumbers={receipt.ticketNumbers} giftNumbers={receipt.giftNumbers} />

                  <Separator className="my-3" />
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">{tr('receipt.totalToPay')}</span>
                    <span className="text-xl font-extrabold text-[var(--rifero-ink)]">
                      {fmt(receipt.totalAmount)}
                    </span>
                  </div>
                </div>

                {/* Datos para tu pago: tarjetas bancarias del rifero */}
                <div>
                  <p className="mb-2 text-sm font-bold">{tr('receipt.paymentData')}</p>
                  <PaymentCard pay={receipt.paymentProfile} />
                </div>

                {/* Acciones */}
                <div className="grid gap-2">
                  {receipt.riferoWhatsapp && (
                    <WhatsAppButton
                      phone={receipt.riferoWhatsapp}
                      dialCode={dialCodeForCountry(receipt.paymentProfile.whatsappCountry)}
                      size="lg"
                      label={
                        receipt.paymentProfile.whatsappName
                          ? tr('receipt.sendProofTo', { name: receipt.paymentProfile.whatsappName })
                          : tr('receipt.sendProof')
                      }
                      message={waReserveMessage({
                        articleLine: receipt.article
                          ? articleQtyLabel(receipt.article.name, receipt.article.quantity)
                          : undefined,
                        deliveryLine: receipt.article
                          ? deliveryText(receipt.article.deliveryMethod, locale, receipt.article.shippingAddress)
                          : undefined,
                        raffleName: raffle.title,
                        ticketNumbers: receipt.ticketNumbers.join(', '),
                        giftNumbers: receipt.giftNumbers.join(', '),
                        total: fmt(receipt.totalAmount),
                        orderCode: receipt.code,
                        locale,
                      })}
                    />
                  )}
                  {receipt.digitalTicketCode && (
                    <>
                      <Button asChild variant="outline" size="lg">
                        <a
                          href={apiAssetUrl(`/tickets/digital/${receipt.digitalTicketCode}/pdf`)}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <Download className="h-5 w-5" />
                          {tr('receipt.download')}
                        </a>
                      </Button>
                      <Button asChild variant="ghost" size="lg">
                        <a href={`/boleto/${receipt.digitalTicketCode}`} target="_blank" rel="noopener noreferrer">
                          <ExternalLink className="h-5 w-5" />
                          {tr('receipt.view')}
                        </a>
                      </Button>
                    </>
                  )}
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* ── Teclado grande "Ir a mi número" (agrega a la misma selección) ── */}
      <GoToNumber
        open={goToOpen}
        onOpenChange={setGoToOpen}
        map={ticketMap}
        selected={selected}
        onSelect={setSelected}
        max={articleMode ? ticketsNeeded : raffle.maxTicketsPerOrder}
      />

      {/* ── "Sube tu pago aquí": abre tu página de pago con tu folio ── */}
      <Dialog open={folioOpen} onOpenChange={setFolioOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{tr('folio.title')}</DialogTitle>
            <DialogDescription>{tr('folio.desc')}</DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const f = folio.trim().toUpperCase();
              if (!f) return;
              setFolioOpen(false);
              navigate(`/pago/${f}`);
            }}
            className="space-y-3"
          >
            <Input
              autoFocus
              value={folio}
              onChange={(e) => setFolio(e.target.value)}
              placeholder="BSK-XXXX"
              className="h-12 text-center text-lg font-bold uppercase tracking-wide"
            />
            <DialogFooter>
              <Button type="submit" size="lg" className="w-full">
                {tr('folio.cta')}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <SafeSeal />
    </RiferoTheme>
  );
}

