// Artículos a la venta. El cliente compra un artículo y recibe boletos de regalo
// (ticketsPerUnit por pieza) que canjea en la rifa activa que elija, a mano o
// con la maquinita. Los artículos son generales del sitio, no de una rifa.
import type { FastifyInstance, FastifyRequest } from 'fastify';
import {
  createArticleSchema,
  updateArticleSchema,
  reorderArticlesSchema,
  reserveArticleSchema,
  computeOrderPrice,
  articleQtyLabel,
  articleQtyCap,
  raffleTicketCap,
} from '@bismark/shared';
import { prisma } from '../../lib/prisma.js';
import { validate } from '../../lib/http.js';
import { badRequest, forbidden, notFound } from '../../lib/errors.js';
import { requireRifero } from '../../middlewares/auth.js';
import { logActivity } from '../../lib/activity.js';
import { getPlanContext } from '../../lib/plan.js';
import { findSiteProfile } from '../public/public.routes.js';
import {
  toArticleDTO,
  toPublicArticleDTO,
  toOrderArticleDTO,
  articlePricingTiers,
  articlePricingBundles,
  riferoPaymentMethods,
  orderAllowedMethodIds,
  type ArticleWithImages,
} from '../../lib/serializers.js';
import {
  loadReservableRaffle,
  assertNumbersFit,
  reservationExpiry,
  resolveSellerId,
  createReservation,
  notifyNewOrder,
  buildReceipt,
} from '../../lib/reserve.js';

const IMAGES_INCLUDE = { images: { orderBy: { sortOrder: 'asc' } } } as const;

// Artículo del rifero de la sesión (o SUPER_ADMIN). Los borrados no existen.
async function loadOwnedArticle(
  id: string,
  auth: { role: string; riferoId: string | null },
): Promise<ArticleWithImages> {
  const article = await prisma.article.findFirst({ where: { id, deletedAt: null }, include: IMAGES_INCLUDE });
  if (!article) throw notFound('Artículo no encontrado');
  if (auth.role !== 'SUPER_ADMIN' && article.riferoId !== auth.riferoId) {
    throw forbidden('Este artículo no te pertenece');
  }
  return article;
}

// Piezas vendidas (pagadas) y apartadas por artículo.
async function articleCounts(ids: string[]): Promise<Map<string, { soldQty: number; pendingQty: number }>> {
  const out = new Map<string, { soldQty: number; pendingQty: number }>();
  if (ids.length === 0) return out;
  const grouped = await prisma.order.groupBy({
    by: ['articleId', 'status'],
    where: { articleId: { in: ids }, status: { in: ['PAID', 'RESERVED', 'PENDING'] } },
    _sum: { articleQty: true },
  });
  for (const g of grouped) {
    if (!g.articleId) continue;
    const cur = out.get(g.articleId) ?? { soldQty: 0, pendingQty: 0 };
    const qty = g._sum.articleQty ?? 0;
    if (g.status === 'PAID') cur.soldQty += qty;
    else cur.pendingQty += qty;
    out.set(g.articleId, cur);
  }
  return out;
}

async function articleDTO(id: string) {
  const a = await prisma.article.findUniqueOrThrow({ where: { id }, include: IMAGES_INCLUDE });
  const counts = await articleCounts([id]);
  return toArticleDTO(a, counts.get(id) ?? { soldQty: 0, pendingQty: 0 });
}

// Solo se guardan los ids de métodos de pago que existen en el sitio.
async function cleanMethodIds(riferoId: string, ids: string[] | undefined): Promise<string[] | undefined> {
  if (ids === undefined) return undefined;
  const profile = await prisma.riferoProfile.findUnique({ where: { id: riferoId } });
  if (!profile) return [];
  const known = new Set(riferoPaymentMethods(profile).map((m) => m.id));
  return [...new Set(ids)].filter((id) => known.has(id));
}

// Sitio activo (plan vigente, sin suspender) para la parte pública.
async function assertSiteActive(riferoId: string): Promise<void> {
  const profile = await prisma.riferoProfile.findUnique({ where: { id: riferoId }, select: { status: true } });
  const ctx = await getPlanContext(riferoId);
  if (!profile || profile.status === 'SUSPENDED' || profile.status === 'DELETED' || !ctx.hasActivePlan) {
    throw forbidden('Este artículo no está disponible en este momento');
  }
}

export default async function articlesRoutes(app: FastifyInstance): Promise<void> {
  // ── Panel del rifero ──────────────────────────────────────────

  // GET /articles — artículos del rifero (sin los borrados)
  app.get('/articles', { preHandler: requireRifero }, async (request) => {
    const riferoId = request.auth!.riferoId!;
    const items = await prisma.article.findMany({
      where: { riferoId, deletedAt: null },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      include: IMAGES_INCLUDE,
    });
    const counts = await articleCounts(items.map((a) => a.id));
    return { items: items.map((a) => toArticleDTO(a, counts.get(a.id) ?? { soldQty: 0, pendingQty: 0 })) };
  });

  // GET /articles/:id
  app.get('/articles/:id', { preHandler: requireRifero }, async (request) => {
    const { id } = request.params as { id: string };
    await loadOwnedArticle(id, request.auth!);
    return { article: await articleDTO(id) };
  });

  // POST /articles — crear
  app.post('/articles', { preHandler: requireRifero }, async (request) => {
    const riferoId = request.auth!.riferoId!;
    const data = validate(createArticleSchema, request.body);
    // Los nuevos van al final de la lista.
    const last = await prisma.article.aggregate({
      where: { riferoId, deletedAt: null },
      _max: { sortOrder: true },
    });
    const created = await prisma.article.create({
      data: {
        riferoId,
        name: data.name.trim(),
        description: data.description?.trim() || null,
        price: data.price,
        ticketsPerUnit: data.ticketsPerUnit,
        maxPerOrder: data.maxPerOrder ?? null,
        pricingTiers: data.pricingTiers ?? [],
        pricingBundles: data.pricingBundles ?? [],
        allowPickup: data.allowPickup,
        pickupInfo: data.pickupInfo?.trim() || null,
        allowShipping: data.allowShipping,
        shippingCost: data.allowShipping ? (data.shippingCost ?? 0) : 0,
        reserveMinutes: data.reserveMinutes ?? null,
        paymentMethodIds: (await cleanMethodIds(riferoId, data.paymentMethodIds)) ?? [],
        hidden: data.hidden ?? false,
        sortOrder: (last._max.sortOrder ?? -1) + 1,
        images: data.images?.length ? { create: data.images.map((url, i) => ({ url, sortOrder: i })) } : undefined,
      },
    });
    await logActivity({
      userId: request.auth!.userId,
      type: 'ADMIN',
      action: 'article_create',
      meta: { articleId: created.id },
    });
    return { article: await articleDTO(created.id) };
  });

  // PATCH /articles/:id — editar (campos parciales)
  app.patch('/articles/:id', { preHandler: requireRifero }, async (request) => {
    const { id } = request.params as { id: string };
    const current = await loadOwnedArticle(id, request.auth!);
    const data = validate(updateArticleSchema, request.body);

    // La regla "al menos una forma de entrega" se revisa ya combinada con lo guardado.
    const allowPickup = data.allowPickup ?? current.allowPickup;
    const allowShipping = data.allowShipping ?? current.allowShipping;
    if (!allowPickup && !allowShipping) throw badRequest('Activa al menos una forma de entrega (recoger o envío)');

    await prisma.$transaction(async (tx) => {
      if (data.images) {
        await tx.articleImage.deleteMany({ where: { articleId: id } });
        if (data.images.length) {
          await tx.articleImage.createMany({
            data: data.images.map((url, i) => ({ articleId: id, url, sortOrder: i })),
          });
        }
      }
      await tx.article.update({
        where: { id },
        data: {
          ...(data.name !== undefined ? { name: data.name.trim() } : {}),
          ...(data.description !== undefined ? { description: data.description.trim() || null } : {}),
          ...(data.price !== undefined ? { price: data.price } : {}),
          ...(data.ticketsPerUnit !== undefined ? { ticketsPerUnit: data.ticketsPerUnit } : {}),
          ...(data.maxPerOrder !== undefined ? { maxPerOrder: data.maxPerOrder } : {}),
          ...(data.pricingTiers !== undefined ? { pricingTiers: data.pricingTiers } : {}),
          ...(data.pricingBundles !== undefined ? { pricingBundles: data.pricingBundles } : {}),
          allowPickup,
          ...(data.pickupInfo !== undefined ? { pickupInfo: data.pickupInfo.trim() || null } : {}),
          allowShipping,
          ...(data.shippingCost !== undefined ? { shippingCost: data.shippingCost } : {}),
          ...(data.reserveMinutes !== undefined ? { reserveMinutes: data.reserveMinutes } : {}),
          ...(data.paymentMethodIds !== undefined
            ? { paymentMethodIds: (await cleanMethodIds(current.riferoId, data.paymentMethodIds)) ?? [] }
            : {}),
          ...(data.hidden !== undefined ? { hidden: data.hidden } : {}),
        },
      });
    });

    await logActivity({ userId: request.auth!.userId, type: 'ADMIN', action: 'article_update', meta: { articleId: id } });
    return { article: await articleDTO(id) };
  });

  // DELETE /articles/:id — borrado lógico: las órdenes ya hechas conservan su
  // artículo (nombre, cantidad, precio) y el artículo desaparece de la página.
  app.delete('/articles/:id', { preHandler: requireRifero }, async (request) => {
    const { id } = request.params as { id: string };
    await loadOwnedArticle(id, request.auth!);
    await prisma.article.update({ where: { id }, data: { deletedAt: new Date(), hidden: true } });
    await logActivity({ userId: request.auth!.userId, type: 'ADMIN', action: 'article_delete', meta: { articleId: id } });
    return { ok: true };
  });

  // POST /articles/reorder — guarda el orden en que se muestran en la página.
  app.post('/articles/reorder', { preHandler: requireRifero }, async (request) => {
    const riferoId = request.auth!.riferoId!;
    const { ids } = validate(reorderArticlesSchema, request.body);
    const owned = await prisma.article.findMany({
      where: { id: { in: ids }, riferoId, deletedAt: null },
      select: { id: true },
    });
    const ownedSet = new Set(owned.map((a) => a.id));
    const ordered = ids.filter((id) => ownedSet.has(id));
    await prisma.$transaction(ordered.map((id, i) => prisma.article.update({ where: { id }, data: { sortOrder: i } })));
    return { ok: true };
  });

  // ── Página pública ────────────────────────────────────────────

  // GET /public/articles/:id — un artículo visible (para canjear en la rifa).
  app.get('/public/articles/:id', async (request) => {
    const { id } = request.params as { id: string };
    const site = (request.query as { site?: string }).site ?? '_';
    const profile = await findSiteProfile(site);
    const article = await prisma.article.findFirst({
      where: { id, deletedAt: null, hidden: false, ...(profile ? { riferoId: profile.id } : {}) },
      include: IMAGES_INCLUDE,
    });
    if (!article) throw notFound('Este artículo ya no está disponible');
    await assertSiteActive(article.riferoId);
    return { article: toPublicArticleDTO(article) };
  });

  // POST /public/articles/:id/reserve — comprar un artículo y apartar sus boletos
  // de regalo en la rifa elegida. El precio, los boletos y el envío los calcula
  // SIEMPRE el servidor: nada de lo que mande el navegador cambia el total.
  app.post(
    '/public/articles/:id/reserve',
    { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } },
    async (request: FastifyRequest, reply) => {
      const { id } = request.params as { id: string };
      const data = validate(reserveArticleSchema, request.body);

      const article = await prisma.article.findFirst({
        where: { id, deletedAt: null, hidden: false },
        include: IMAGES_INCLUDE,
      });
      if (!article) throw notFound('Este artículo ya no está disponible');

      const raffle = await loadReservableRaffle(data.raffleId);
      if (raffle.hidden || raffle.riferoId !== article.riferoId) {
        throw forbidden('Esta rifa no está disponible para canjear boletos');
      }

      // Cantidad de piezas y boletos que da la compra. Las piezas tampoco pueden
      // dar más boletos de los que la rifa permite en una orden.
      const maxQty = articleQtyCap(article, raffle.maxTicketsPerOrder);
      if (maxQty < 1) {
        throw badRequest(
          `Esta rifa permite máximo ${raffleTicketCap(raffle.maxTicketsPerOrder)} boletos por pedido y una pieza de este artículo da ${article.ticketsPerUnit}. Elige otra rifa.`,
        );
      }
      if (data.quantity > maxQty) throw badRequest(`Máximo ${maxQty} piezas por pedido`);
      const ticketsNeeded = data.quantity * article.ticketsPerUnit;

      const numbers = [...new Set(data.ticketNumbers)];
      if (numbers.length !== ticketsNeeded) {
        throw badRequest(
          `Tu compra incluye ${ticketsNeeded} ${ticketsNeeded === 1 ? 'boleto' : 'boletos'}: elige exactamente ${ticketsNeeded} ${ticketsNeeded === 1 ? 'número' : 'números'}.`,
        );
      }
      assertNumbersFit(raffle, numbers);

      // Entrega: solo las formas que el artículo tiene activas.
      if (data.deliveryMethod === 'SHIPPING' && !article.allowShipping) {
        throw badRequest('Este artículo no tiene envío a domicilio');
      }
      if (data.deliveryMethod === 'PICKUP' && !article.allowPickup) {
        throw badRequest('Este artículo solo se entrega por envío a domicilio');
      }
      const isShipping = data.deliveryMethod === 'SHIPPING';
      const shippingCost = isShipping ? article.shippingCost : 0;

      // Total autoritativo: promociones propias del artículo + envío.
      const subtotal = computeOrderPrice(data.quantity, {
        basePrice: article.price,
        tiers: articlePricingTiers(article),
        bundles: articlePricingBundles(article),
      }).total;
      const totalAmount = subtotal + shippingCost;

      // Reglas de pago propias: tiempo de apartado del artículo (o el de la rifa).
      const expiresAt = reservationExpiry(raffle, article.reserveMinutes ?? raffle.reserveMinutes);
      const sellerId = await resolveSellerId(data.sellerCode, raffle.riferoId);

      const address = isShipping && data.shippingAddress
        ? {
            street: data.shippingAddress.street,
            neighborhood: data.shippingAddress.neighborhood || null,
            city: data.shippingAddress.city,
            state: data.shippingAddress.state,
            zip: data.shippingAddress.zip,
            references: data.shippingAddress.references || null,
          }
        : undefined;

      const result = await createReservation({
        raffle,
        numbers,
        giftNumbers: data.giftNumbers,
        buyer: data.buyer,
        sellerId,
        totalAmount,
        expiresAt,
        orderExtra: {
          articleId: article.id,
          articleName: article.name,
          articleQty: data.quantity,
          articleTickets: ticketsNeeded,
          articleSubtotal: subtotal,
          deliveryMethod: data.deliveryMethod,
          shippingCost,
          ...(address ? { shippingAddress: address } : {}),
          deliveryStatus: 'PENDING',
        },
      });

      await logActivity({
        type: 'ORDER',
        action: 'reserve_article',
        meta: { orderId: result.order.id, articleId: article.id },
        ip: request.ip,
      });

      const profile = await notifyNewOrder({
        request,
        raffle,
        result,
        totalAmount,
        pushBody: `${result.buyer.fullName} compró ${articleQtyLabel(article.name, data.quantity)} · ${result.displayNumbers.length} boleto(s) · $${totalAmount.toLocaleString('es-MX')}`,
      });

      return reply.code(201).send({
        receipt: buildReceipt({
          raffle,
          profile,
          result,
          totalAmount,
          allowedMethodIds: orderAllowedMethodIds(riferoPaymentMethods(profile), article),
          article: toOrderArticleDTO({ ...result.order, article }),
        }),
      });
    },
  );
}
