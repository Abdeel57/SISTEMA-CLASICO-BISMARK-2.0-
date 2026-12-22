// Mapean modelos Prisma -> DTOs de @bismark/shared. Mantener alineado con types.ts.
import {
  eventLabel,
  formatTicketNumber,
  isLocale,
  isCurrency,
  PAY_BADGES,
  type Locale,
  type Currency,
  type AuthUserDTO,
  type FaqItemDTO,
  type PlanDTO,
  type RiferoProfileDTO,
  type PublicRiferoDTO,
  type RaffleDTO,
  type PublicRaffleSummaryDTO,
  type BuyerDTO,
  type OrderDTO,
  type WinnerDTO,
  type RaffleImageDTO,
  type PaymentProofDTO,
  type PaymentMethodDTO,
  type PriceTier,
  type PriceBundle,
  type PublicArticleDTO,
  type ArticleDTO,
  type OrderArticleDTO,
  type ShippingAddressDTO,
  type PublicRaffleDTO,
} from '@bismark/shared';
import type {
  User,
  RiferoProfile,
  Plan,
  Raffle,
  RaffleImage,
  Buyer,
  Order,
  Winner,
  TicketNumber,
  PaymentProof,
  DigitalTicket,
  Subscription,
  Article,
  ArticleImage,
} from '@prisma/client';

const iso = (d: Date | null | undefined): string | null => (d ? d.toISOString() : null);

export function toAuthUserDTO(user: User, profile?: RiferoProfile | null): AuthUserDTO {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone ?? null,
    role: user.role,
    status: user.status,
    hasProfile: !!profile,
    isOwner: !!profile,
    // El dueño deriva su rifero del perfil; el staff, de su membresía.
    riferoId: profile?.id ?? user.memberOfRiferoId ?? null,
    slug: profile?.slug ?? null,
    sellerCode: user.sellerCode ?? null,
  };
}

export function toPlanDTO(plan: Plan): PlanDTO {
  return {
    id: plan.id,
    name: plan.name,
    slug: plan.slug,
    price: plan.price,
    priceYearly: plan.priceYearly,
    currency: plan.currency,
    billingPeriod: plan.billingPeriod,
    maxActiveRaffles: plan.maxActiveRaffles,
    maxTicketsPerRaffle: plan.maxTicketsPerRaffle,
    allowProofUpload: plan.allowProofUpload,
    allowMultipleWinners: plan.allowMultipleWinners,
    allowReportsExcel: plan.allowReportsExcel,
    allowReportsPdf: plan.allowReportsPdf,
    allowVerificationBadge: plan.allowVerificationBadge,
    allowDigitalDraw: plan.allowDigitalDraw,
    allowCustomDomainFuture: plan.allowCustomDomainFuture,
    features: Array.isArray(plan.features) ? (plan.features as string[]) : [],
    status: plan.status,
    sortOrder: plan.sortOrder,
  };
}

export interface PlanCtxLite {
  hasActivePlan: boolean;
  plan: Plan | null;
  subscriptionStatus: Subscription['status'] | null;
}

// Preguntas frecuentes personalizadas del rifero (lista JSON de {q, a}).
// Vacía = el frontend muestra las DEFAULT_FAQS.
export function riferoFaqs(p: RiferoProfile): FaqItemDTO[] {
  const raw = p.faqs;
  if (!Array.isArray(raw)) return [];
  return (raw as unknown[]).filter(
    (f): f is FaqItemDTO =>
      !!f && typeof f === 'object' && typeof (f as FaqItemDTO).q === 'string' && typeof (f as FaqItemDTO).a === 'string',
  );
}

// Métodos de pago del rifero: lista JSON; si está vacía, sintetiza uno con los
// campos pay* legados para que los perfiles existentes sigan mostrando su tarjeta.
export function riferoPaymentMethods(p: RiferoProfile): PaymentMethodDTO[] {
  const raw = p.paymentMethods;
  if (Array.isArray(raw) && raw.length > 0) {
    return (raw as unknown[]).filter(
      (m): m is PaymentMethodDTO => !!m && typeof m === 'object' && typeof (m as PaymentMethodDTO).bank === 'string',
    );
  }
  if (p.payBank || p.payClabe || p.payCardNumber || p.payHolderName) {
    return [
      {
        id: 'legacy',
        bank: p.payBank ?? 'Transferencia',
        holderName: p.payHolderName ?? null,
        clabe: p.payClabe ?? null,
        cardNumber: p.payCardNumber ?? null,
        concept: p.payConcept ?? null,
        instructions: null,
      },
    ];
  }
  return [];
}

// Insignias «Aceptamos» del rifero: solo las conocidas (la columna es texto libre).
export function riferoPayBadges(p: RiferoProfile): string[] {
  const known = new Set<string>(PAY_BADGES);
  return (p.payBadges ?? []).filter((b) => known.has(b));
}

// Idioma y moneda del sitio ("Modo USA"). Las columnas son texto libre en la BD:
// se normalizan aquí para que el resto de la app confíe en los tipos.
export function siteLocale(p: RiferoProfile): Locale {
  return isLocale(p.locale) ? p.locale : 'es';
}
export function siteCurrency(p: RiferoProfile): Currency {
  return isCurrency(p.currency) ? p.currency : 'MXN';
}

// WhatsApp donde el comprador coordina el PAGO: el de comprobantes y, si no está
// configurado, el de contacto — cada uno con SU país (lada) y quién atiende.
export function riferoPaymentContact(p: RiferoProfile): {
  whatsapp: string | null;
  whatsappCountry: string;
  whatsappName: string | null;
} {
  if (p.payWhatsapp) {
    return { whatsapp: p.payWhatsapp, whatsappCountry: p.payWhatsappCountry, whatsappName: p.payWhatsappName ?? null };
  }
  return { whatsapp: p.whatsapp ?? null, whatsappCountry: p.whatsappCountry, whatsappName: p.whatsappName ?? null };
}

export function toRiferoProfileDTO(p: RiferoProfile, ctx: PlanCtxLite): RiferoProfileDTO {
  return {
    id: p.id,
    userId: p.userId,
    publicName: p.publicName,
    slug: p.slug,
    subdomain: p.subdomain,
    customDomain: p.customDomain ?? null,
    logoUrl: p.logoUrl ?? null,
    coverUrl: p.coverUrl ?? null,
    description: p.description ?? null,
    whatsapp: p.whatsapp ?? null,
    whatsappCountry: p.whatsappCountry,
    whatsappName: p.whatsappName ?? null,
    facebook: p.facebook ?? null,
    instagram: p.instagram ?? null,
    tiktok: p.tiktok ?? null,
    primaryColor: p.primaryColor,
    secondaryColor: p.secondaryColor,
    templateKey: p.templateKey,
    logoScale: p.logoScale,
    logoGlow: p.logoGlow,
    publicDarkMode: p.publicDarkMode,
    brandMetallic: p.brandMetallic,
    payHolderName: p.payHolderName ?? null,
    payBank: p.payBank ?? null,
    payClabe: p.payClabe ?? null,
    payCardNumber: p.payCardNumber ?? null,
    payConcept: p.payConcept ?? null,
    payInstructions: p.payInstructions ?? null,
    payWhatsapp: p.payWhatsapp ?? null,
    payWhatsappCountry: p.payWhatsappCountry,
    payWhatsappName: p.payWhatsappName ?? null,
    paymentMethods: riferoPaymentMethods(p),
    payBadges: riferoPayBadges(p),
    faqs: riferoFaqs(p),
    defaultReserveMinutes: p.defaultReserveMinutes,
    allowProofUpload: p.allowProofUpload,
    autoReleaseExpired: p.autoReleaseExpired,
    showWinners: p.showWinners,
    useDigitalDraw: p.useDigitalDraw,
    facebookPixelId: p.facebookPixelId ?? null,
    facebookDomainVerification: p.facebookDomainVerification ?? null,
    locale: siteLocale(p),
    currency: siteCurrency(p),
    status: p.status,
    verified: p.verified,
    hasActivePlan: ctx.hasActivePlan,
    activePlan: ctx.plan ? toPlanDTO(ctx.plan) : null,
    subscriptionStatus: ctx.subscriptionStatus,
    createdAt: p.createdAt.toISOString(),
  };
}

export interface RaffleStats {
  soldCount: number; // PAID
  reservedCount: number; // RESERVED + PENDING_PAYMENT
  availableCount: number;
  // Boletos pagados que llegaron de regalo con un artículo: cuentan como vendidos
  // (están ocupados) pero su dinero es del artículo, no del precio del boleto.
  articleSoldCount?: number;
}

export function toRaffleImageDTO(img: RaffleImage): RaffleImageDTO {
  return { id: img.id, url: img.url, sortOrder: img.sortOrder };
}

// Precios por cantidad guardados como JSON (rifas y artículos). Filtran formas inválidas.
function parsePricingTiers(raw: unknown): PriceTier[] {
  if (!Array.isArray(raw)) return [];
  return (raw as unknown[]).filter(
    (t): t is PriceTier =>
      !!t &&
      typeof t === 'object' &&
      typeof (t as PriceTier).minQty === 'number' &&
      typeof (t as PriceTier).unitPrice === 'number',
  );
}

function parsePricingBundles(raw: unknown): PriceBundle[] {
  if (!Array.isArray(raw)) return [];
  return (raw as unknown[]).filter(
    (b): b is PriceBundle =>
      !!b &&
      typeof b === 'object' &&
      typeof (b as PriceBundle).qty === 'number' &&
      typeof (b as PriceBundle).price === 'number',
  );
}

export function rafflePricingTiers(r: Raffle): PriceTier[] {
  return parsePricingTiers(r.pricingTiers);
}

export function rafflePricingBundles(r: Raffle): PriceBundle[] {
  return parsePricingBundles(r.pricingBundles);
}

export function articlePricingTiers(a: Article): PriceTier[] {
  return parsePricingTiers(a.pricingTiers);
}

export function articlePricingBundles(a: Article): PriceBundle[] {
  return parsePricingBundles(a.pricingBundles);
}

// ── Artículos a la venta ─────────────────────────────────────
export type ArticleWithImages = Article & { images: ArticleImage[] };

// Ids de métodos de pago que acepta el artículo (vacío = todos los del sitio).
export function articlePaymentMethodIds(a: Pick<Article, 'paymentMethodIds'>): string[] {
  const raw = a.paymentMethodIds;
  if (!Array.isArray(raw)) return [];
  return (raw as unknown[]).filter((v): v is string => typeof v === 'string' && v.length > 0);
}

// Métodos de pago que aplican a una compra. Si el artículo restringe métodos que
// el rifero ya borró (ids viejos), se cae a TODOS: el comprador nunca se queda sin
// forma de pagar.
export function filterPaymentMethods(methods: PaymentMethodDTO[], allowedIds: string[] | null): PaymentMethodDTO[] {
  if (!allowedIds || allowedIds.length === 0) return methods;
  const allowed = methods.filter((m) => allowedIds.includes(m.id));
  return allowed.length > 0 ? allowed : methods;
}

// Ids efectivos de una orden con artículo: null = acepta todos los métodos.
export function orderAllowedMethodIds(
  methods: PaymentMethodDTO[],
  article: Pick<Article, 'paymentMethodIds'> | null | undefined,
): string[] | null {
  if (!article) return null;
  const ids = articlePaymentMethodIds(article);
  if (ids.length === 0) return null;
  const effective = methods.filter((m) => ids.includes(m.id)).map((m) => m.id);
  return effective.length > 0 ? effective : null;
}

// Datos de pago que ve el comprador. `instructions` la decide cada pantalla (así se
// conserva cómo cada una combinaba las del perfil con las de la rifa).
export function buildPaymentProfile(
  p: RiferoProfile,
  instructions: string | null,
  allowedMethodIds: string[] | null = null,
): PublicRaffleDTO['paymentProfile'] {
  return {
    holderName: p.payHolderName,
    bank: p.payBank,
    clabe: p.payClabe,
    cardNumber: p.payCardNumber,
    concept: p.payConcept,
    instructions,
    ...riferoPaymentContact(p),
    methods: filterPaymentMethods(riferoPaymentMethods(p), allowedMethodIds),
    // Si la orden limita sus métodos (artículo con métodos propios), no se
    // ofrecen otras formas de pago.
    badges: allowedMethodIds ? [] : riferoPayBadges(p),
  };
}

export function toPublicArticleDTO(a: ArticleWithImages): PublicArticleDTO {
  return {
    id: a.id,
    name: a.name,
    description: a.description ?? null,
    price: a.price,
    ticketsPerUnit: a.ticketsPerUnit,
    maxPerOrder: a.maxPerOrder ?? null,
    pricingTiers: articlePricingTiers(a),
    pricingBundles: articlePricingBundles(a),
    allowPickup: a.allowPickup,
    pickupInfo: a.pickupInfo ?? null,
    allowShipping: a.allowShipping,
    shippingCost: a.shippingCost,
    images: [...a.images]
      .sort((x, y) => x.sortOrder - y.sortOrder)
      .map((img) => ({ id: img.id, url: img.url, sortOrder: img.sortOrder })),
  };
}

export function toArticleDTO(a: ArticleWithImages, counts: { soldQty: number; pendingQty: number }): ArticleDTO {
  return {
    ...toPublicArticleDTO(a),
    reserveMinutes: a.reserveMinutes ?? null,
    paymentMethodIds: articlePaymentMethodIds(a),
    hidden: a.hidden,
    sortOrder: a.sortOrder,
    soldQty: counts.soldQty,
    pendingQty: counts.pendingQty,
    createdAt: a.createdAt.toISOString(),
  };
}

function parseShippingAddress(raw: unknown): ShippingAddressDTO | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const s = (k: string): string => (typeof r[k] === 'string' ? (r[k] as string) : '');
  if (!s('street')) return null;
  return {
    street: s('street'),
    neighborhood: s('neighborhood') || null,
    city: s('city'),
    state: s('state'),
    zip: s('zip'),
    references: s('references') || null,
  };
}

// Artículo comprado en una orden (null = orden normal de boletos). La marca de
// "orden con artículo" es articleName: sobrevive aunque el artículo se borre.
export function toOrderArticleDTO(
  o: Order & { article?: (Article & { images?: ArticleImage[] }) | null },
): OrderArticleDTO | null {
  if (!o.articleName) return null;
  const firstImage = o.article?.images?.length
    ? [...o.article.images].sort((x, y) => x.sortOrder - y.sortOrder)[0]!.url
    : null;
  return {
    id: o.articleId ?? null,
    name: o.articleName,
    quantity: o.articleQty ?? 1,
    tickets: o.articleTickets ?? 0,
    subtotal: o.articleSubtotal ?? Math.max(0, o.totalAmount - (o.shippingCost ?? 0)),
    imageUrl: firstImage,
    deliveryMethod: o.deliveryMethod === 'SHIPPING' ? 'SHIPPING' : 'PICKUP',
    shippingCost: o.shippingCost ?? 0,
    shippingAddress: parseShippingAddress(o.shippingAddress),
    pickupInfo: o.article?.pickupInfo ?? null,
    deliveryStatus: o.deliveryStatus === 'DELIVERED' ? 'DELIVERED' : 'PENDING',
    deliveredAt: iso(o.deliveredAt),
    paymentMethodIds: o.article ? articlePaymentMethodIds(o.article) : [],
  };
}

export function toRaffleDTO(raffle: Raffle, images: RaffleImage[], stats: RaffleStats): RaffleDTO {
  return {
    id: raffle.id,
    riferoId: raffle.riferoId,
    eventNumber: raffle.eventNumber,
    eventLabel: eventLabel(raffle.eventNumber),
    title: raffle.title,
    slug: raffle.slug,
    description: raffle.description ?? null,
    prize: raffle.prize ?? null,
    ticketPrice: raffle.ticketPrice,
    totalTickets: raffle.totalTickets,
    ticketFormat: raffle.ticketFormat,
    ticketStart: raffle.ticketStart,
    ticketEnd: raffle.ticketEnd,
    maxTicketsPerOrder: raffle.maxTicketsPerOrder ?? null,
    startDate: iso(raffle.startDate),
    endDate: iso(raffle.endDate),
    drawDate: iso(raffle.drawDate),
    status: raffle.status,
    hidden: raffle.hidden,
    terms: raffle.terms ?? null,
    paymentInstructions: raffle.paymentInstructions ?? null,
    reserveMinutes: raffle.reserveMinutes,
    allowWinnerPublication: raffle.allowWinnerPublication,
    useDigitalDraw: raffle.useDigitalDraw,
    showCountdown: raffle.showCountdown,
    priceListRows: raffle.priceListRows,
    manualSelection: raffle.manualSelection,
    comingSoon: raffle.comingSoon,
    opportunities: raffle.opportunities,
    pricingTiers: rafflePricingTiers(raffle),
    pricingBundles: rafflePricingBundles(raffle),
    promoEnabled: raffle.promoEnabled,
    promoTitle: raffle.promoTitle ?? null,
    promoSubtitle: raffle.promoSubtitle ?? null,
    promoColorFrom: raffle.promoColorFrom ?? null,
    promoColorTo: raffle.promoColorTo ?? null,
    images: images.map(toRaffleImageDTO),
    soldCount: stats.soldCount,
    reservedCount: stats.reservedCount,
    availableCount: stats.availableCount,
    estimatedRevenue: Math.max(0, stats.soldCount - (stats.articleSoldCount ?? 0)) * raffle.ticketPrice,
    createdAt: raffle.createdAt.toISOString(),
  };
}

export function toPublicRaffleSummaryDTO(
  raffle: Raffle,
  soldCount: number,
  coverUrl: string | null,
): PublicRaffleSummaryDTO {
  return {
    id: raffle.id,
    eventNumber: raffle.eventNumber,
    eventLabel: eventLabel(raffle.eventNumber),
    title: raffle.title,
    prize: raffle.prize ?? null,
    ticketPrice: raffle.ticketPrice,
    totalTickets: raffle.totalTickets,
    soldCount,
    coverUrl,
    status: raffle.status,
    drawDate: iso(raffle.drawDate),
    comingSoon: raffle.comingSoon,
    maxTicketsPerOrder: raffle.maxTicketsPerOrder ?? null,
  };
}

export function toPublicRiferoDTO(
  p: RiferoProfile,
  raffles: PublicRaffleSummaryDTO[],
  articles?: PublicArticleDTO[],
): PublicRiferoDTO {
  return {
    id: p.id,
    publicName: p.publicName,
    slug: p.slug,
    logoUrl: p.logoUrl ?? null,
    coverUrl: p.coverUrl ?? null,
    description: p.description ?? null,
    whatsapp: p.whatsapp ?? null,
    whatsappCountry: p.whatsappCountry,
    whatsappName: p.whatsappName ?? null,
    facebook: p.facebook ?? null,
    instagram: p.instagram ?? null,
    tiktok: p.tiktok ?? null,
    primaryColor: p.primaryColor,
    secondaryColor: p.secondaryColor,
    templateKey: p.templateKey,
    logoScale: p.logoScale,
    logoGlow: p.logoGlow,
    publicDarkMode: p.publicDarkMode,
    brandMetallic: p.brandMetallic,
    verified: p.verified,
    facebookPixelId: p.facebookPixelId ?? null,
    locale: siteLocale(p),
    currency: siteCurrency(p),
    faqs: riferoFaqs(p),
    raffles,
    ...(articles ? { articles } : {}),
  };
}

export function toBuyerDTO(b: Buyer): BuyerDTO {
  return {
    id: b.id,
    fullName: b.fullName,
    phone: b.phone,
    country: b.country ?? 'MX',
    whatsapp: b.whatsapp ?? null,
    state: b.state ?? null,
  };
}

export function toPaymentProofDTO(pp: PaymentProof): PaymentProofDTO {
  return {
    id: pp.id,
    method: pp.method,
    fileUrl: pp.fileUrl,
    note: pp.note ?? null,
    status: pp.status,
    uploadedAt: pp.uploadedAt.toISOString(),
    reviewedAt: iso(pp.reviewedAt),
  };
}

export type OrderWithRelations = Order & {
  raffle: Raffle;
  buyer: Buyer;
  tickets: TicketNumber[];
  paymentProofs?: PaymentProof[];
  digitalTicket?: DigitalTicket | null;
  seller?: Pick<User, 'id' | 'name' | 'sellerCode'> | null;
  article?: (Article & { images?: ArticleImage[] }) | null;
};

export function toOrderDTO(o: OrderWithRelations): OrderDTO {
  const sortedTickets = [...o.tickets].sort((a, b) => a.number - b.number);
  // Separa boletos elegidos (manuales) de los de regalo (oportunidades).
  const manual = sortedTickets.filter((t) => !t.isGift).map((t) => t.displayNumber);
  const gifts = sortedTickets.filter((t) => t.isGift).map((t) => t.displayNumber);
  const latestProof = o.paymentProofs && o.paymentProofs.length > 0 ? o.paymentProofs[o.paymentProofs.length - 1] : null;
  return {
    id: o.id,
    code: o.code,
    raffleId: o.raffleId,
    raffleTitle: o.raffle.title,
    eventLabel: eventLabel(o.raffle.eventNumber),
    buyer: toBuyerDTO(o.buyer),
    ticketNumbers: manual,
    giftNumbers: gifts,
    opportunities: o.raffle.opportunities,
    totalAmount: o.totalAmount,
    status: o.status,
    expiresAt: iso(o.expiresAt),
    paidAt: iso(o.paidAt),
    paymentMethod: o.paymentMethod ?? null,
    paymentNote: o.paymentNote ?? null,
    hasProof: !!latestProof,
    proof: latestProof ? toPaymentProofDTO(latestProof) : null,
    digitalTicketCode: o.digitalTicket?.code ?? null,
    seller: o.seller ? { id: o.seller.id, name: o.seller.name, sellerCode: o.seller.sellerCode ?? null } : null,
    article: toOrderArticleDTO(o),
    createdAt: o.createdAt.toISOString(),
  };
}

export function toWinnerDTO(
  w: Winner & { ticket: TicketNumber; buyer?: Buyer | null },
  includeBuyer: boolean,
): WinnerDTO {
  return {
    id: w.id,
    raffleId: w.raffleId,
    position: w.position,
    prizeDescription: w.prizeDescription ?? null,
    ticketDisplayNumber: w.ticket.displayNumber,
    published: w.published,
    evidenceUrl: w.evidenceUrl ?? null,
    buyer: includeBuyer && w.buyer ? toBuyerDTO(w.buyer) : undefined,
  };
}

// Util: formatea boletos a su displayNumber dado el formato de la rifa.
export function formatTickets(numbers: number[], padding: number): string[] {
  return [...numbers].sort((a, b) => a - b).map((n) => formatTicketNumber(n, padding));
}
