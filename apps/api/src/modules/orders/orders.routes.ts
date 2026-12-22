import type { FastifyInstance } from 'fastify';
import { prisma } from '../../lib/prisma.js';
import { badRequest, conflict } from '../../lib/errors.js';
import { validate } from '../../lib/http.js';
import { requireStaff } from '../../middlewares/auth.js';
import { loadAccessibleOrder } from '../../lib/ownership.js';
import { toOrderDTO, type OrderWithRelations } from '../../lib/serializers.js';
import { logActivity } from '../../lib/activity.js';
import { newDigitalTicketCode } from '../../lib/codes.js';
import { buyerSchema, normalizeCountryCode, markPaidSchema, updateDeliverySchema } from '@bismark/shared';
import type { OrderStatus } from '@bismark/shared';
import type { FastifyRequest } from 'fastify';

const ORDER_INCLUDE = {
  raffle: true,
  buyer: true,
  tickets: true,
  paymentProofs: { orderBy: { uploadedAt: 'asc' } as const },
  digitalTicket: true,
  seller: { select: { id: true, name: true, sellerCode: true } },
  article: { include: { images: { orderBy: { sortOrder: 'asc' }, take: 1 } } },
} as const;

// Acota por vendedor: un SELLER solo ve/gestiona sus propias órdenes; los
// administradores ven todas las del rifero.
function sellerScope(request: FastifyRequest): { sellerId?: string } {
  return request.auth!.role === 'SELLER' ? { sellerId: request.auth!.userId } : {};
}

export default async function ordersRoutes(app: FastifyInstance): Promise<void> {
  // GET /orders?status=pending|paid|all&raffleId=...&kind=articles
  // Administradores ven todas las órdenes del rifero; vendedores solo las suyas.
  app.get('/orders', { preHandler: requireStaff }, async (request) => {
    const riferoId = request.auth!.riferoId!;
    const q = request.query as { status?: string; raffleId?: string; q?: string; kind?: string };

    let statusFilter: OrderStatus[] | undefined;
    if (q.status === 'pending') statusFilter = ['RESERVED', 'PENDING'];
    else if (q.status === 'paid') statusFilter = ['PAID'];
    else statusFilter = undefined; // all

    // Búsqueda libre: folio, nombre/teléfono del comprador, título de la rifa y
    // NÚMERO DE BOLETO (manual o de regalo). El match por boleto se apoya en el
    // índice de orderId, así encuentra la orden aunque NO esté entre las recientes.
    const term = q.q?.trim();
    const searchWhere = term
      ? {
          OR: [
            { code: { contains: term, mode: 'insensitive' as const } },
            { buyer: { fullName: { contains: term, mode: 'insensitive' as const } } },
            { buyer: { phone: { contains: term } } },
            { raffle: { title: { contains: term, mode: 'insensitive' as const } } },
            { articleName: { contains: term, mode: 'insensitive' as const } },
            // displayNumber con ceros a la izquierda: "123" encuentra "00123".
            { tickets: { some: { displayNumber: { contains: term } } } },
            // Si es puramente numérico, también match exacto por valor del boleto.
            ...(/^\d+$/.test(term) ? [{ tickets: { some: { number: Number(term) } } }] : []),
          ],
        }
      : {};

    const orders = await prisma.order.findMany({
      where: {
        raffle: { riferoId },
        ...sellerScope(request),
        ...(q.raffleId ? { raffleId: q.raffleId } : {}),
        ...(statusFilter ? { status: { in: statusFilter } } : {}),
        // Solo compras de artículos (para la lista de entregas).
        ...(q.kind === 'articles' ? { articleName: { not: null } } : {}),
        ...searchWhere,
      },
      orderBy: { createdAt: 'desc' },
      include: ORDER_INCLUDE,
      take: 500,
    });

    return { items: orders.map((o) => toOrderDTO(o as OrderWithRelations)) };
  });

  // GET /orders/pending-count — # de órdenes que requieren acción.
  // Alimenta el badge de "órdenes nuevas" (acotado por vendedor si aplica).
  app.get('/orders/pending-count', { preHandler: requireStaff }, async (request) => {
    const riferoId = request.auth!.riferoId!;
    const count = await prisma.order.count({
      where: { raffle: { riferoId }, ...sellerScope(request), status: { in: ['RESERVED', 'PENDING'] } },
    });
    return { count };
  });

  // GET /orders/:id
  app.get('/orders/:id', { preHandler: requireStaff }, async (request) => {
    const { id } = request.params as { id: string };
    await loadAccessibleOrder(id, request.auth!);
    const order = await prisma.order.findUniqueOrThrow({ where: { id }, include: ORDER_INCLUDE });
    return { order: toOrderDTO(order as OrderWithRelations) };
  });

  // PATCH /orders/:id/buyer — corrige los DATOS del comprador (nombre/teléfono/
  // WhatsApp/estado) cuando el cliente se equivocó. No toca boletos, montos ni
  // estado de la orden. Cada orden tiene su propio Buyer, así que no afecta a otras.
  app.patch('/orders/:id/buyer', { preHandler: requireStaff }, async (request) => {
    const { id } = request.params as { id: string };
    const order = await loadAccessibleOrder(id, request.auth!);
    const data = validate(buyerSchema, request.body);

    await prisma.buyer.update({
      where: { id: order.buyerId },
      data: {
        fullName: data.fullName,
        phone: data.phone,
        country: normalizeCountryCode(data.country),
        whatsapp: data.whatsapp || data.phone,
        state: data.state || null,
      },
    });

    await logActivity({ userId: request.auth!.userId, type: 'ORDER', action: 'edit_buyer', meta: { orderId: id } });
    const fresh = await prisma.order.findUniqueOrThrow({ where: { id }, include: ORDER_INCLUDE });
    return { order: toOrderDTO(fresh as OrderWithRelations) };
  });

  // PATCH /orders/:id/mark-paid — confirma el pago. Acepta (opcional) cómo pagó el
  // cliente (efectivo/transferencia/…) y una nota, para dejar registro.
  app.patch('/orders/:id/mark-paid', { preHandler: requireStaff }, async (request) => {
    const { id } = request.params as { id: string };
    const order = await loadAccessibleOrder(id, request.auth!);
    if (order.status === 'PAID') throw conflict('La orden ya está pagada');
    if (order.status === 'CANCELLED' || order.status === 'REJECTED' || order.status === 'EXPIRED') {
      throw badRequest('No puedes marcar como pagada una orden cancelada/rechazada/expirada');
    }
    const pay = validate(markPaidSchema, request.body ?? {});

    const now = new Date();
    await prisma.$transaction([
      prisma.ticketNumber.updateMany({
        where: { orderId: id },
        data: { status: 'PAID', paidAt: now, reservedUntil: null },
      }),
      prisma.order.update({
        where: { id },
        data: {
          status: 'PAID',
          paidAt: now,
          expiresAt: null,
          paymentMethod: pay.paymentMethod ?? null,
          paymentNote: pay.paymentNote || null,
        },
      }),
      prisma.paymentProof.updateMany({ where: { orderId: id, status: 'PENDING' }, data: { status: 'APPROVED', reviewedAt: now } }),
      // El boleto digital se genera AQUÍ (al confirmar el pago), no en la reserva. Idempotente.
      prisma.digitalTicket.upsert({
        where: { orderId: id },
        update: {},
        create: { orderId: id, code: newDigitalTicketCode() },
      }),
    ]);

    await logActivity({ userId: request.auth!.userId, type: 'ORDER', action: 'mark_paid', meta: { orderId: id } });
    const fresh = await prisma.order.findUniqueOrThrow({ where: { id }, include: ORDER_INCLUDE });
    return { order: toOrderDTO(fresh as OrderWithRelations) };
  });

  // PATCH /orders/:id/cancel
  app.patch('/orders/:id/cancel', { preHandler: requireStaff }, async (request) => {
    const { id } = request.params as { id: string };
    await loadAccessibleOrder(id, request.auth!);
    await releaseOrder(id, 'CANCELLED');
    await logActivity({ userId: request.auth!.userId, type: 'ORDER', action: 'cancel', meta: { orderId: id } });
    const fresh = await prisma.order.findUniqueOrThrow({ where: { id }, include: ORDER_INCLUDE });
    return { order: toOrderDTO(fresh as OrderWithRelations) };
  });

  // PATCH /orders/:id/reject
  app.patch('/orders/:id/reject', { preHandler: requireStaff }, async (request) => {
    const { id } = request.params as { id: string };
    await loadAccessibleOrder(id, request.auth!);
    await releaseOrder(id, 'REJECTED');
    await prisma.paymentProof.updateMany({ where: { orderId: id, status: 'PENDING' }, data: { status: 'REJECTED', reviewedAt: new Date() } });
    await logActivity({ userId: request.auth!.userId, type: 'ORDER', action: 'reject', meta: { orderId: id } });
    const fresh = await prisma.order.findUniqueOrThrow({ where: { id }, include: ORDER_INCLUDE });
    return { order: toOrderDTO(fresh as OrderWithRelations) };
  });

  // PATCH /orders/:id/release — libera los boletos de una orden. Dos destinos:
  //   target=available → vuelven a la VENTA (disponibles); orden CANCELLED.
  //   target=reserved  → vuelven a APARTADO (el comprador los conserva, sin pago);
  //                      orden RESERVED con nuevo tiempo de apartado.
  // En ambos se borra el boleto digital (la orden deja de estar pagada). Útil para
  // corregir una orden marcada como pagada por error.
  app.patch('/orders/:id/release', { preHandler: requireStaff }, async (request) => {
    const { id } = request.params as { id: string };
    const order = await loadAccessibleOrder(id, request.auth!);
    if (order.status === 'CANCELLED' || order.status === 'REJECTED' || order.status === 'EXPIRED') {
      throw badRequest('Esta orden ya está cerrada; sus boletos ya se liberaron.');
    }
    const target = (request.body as { target?: string })?.target === 'reserved' ? 'reserved' : 'available';

    if (target === 'available') {
      await prisma.$transaction([
        prisma.digitalTicket.deleteMany({ where: { orderId: id } }),
        prisma.ticketNumber.updateMany({
          where: { orderId: id, status: { in: ['RESERVED', 'PENDING_PAYMENT', 'PAID'] } },
          data: { status: 'AVAILABLE', orderId: null, buyerId: null, reservedUntil: null, paidAt: null },
        }),
        prisma.order.update({
          where: { id },
          data: { status: 'CANCELLED', expiresAt: null, paidAt: null, paymentMethod: null, paymentNote: null },
        }),
      ]);
    } else {
      // Una compra de artículo conserva su propio tiempo de apartado.
      const article = order.articleId
        ? await prisma.article.findUnique({ where: { id: order.articleId }, select: { reserveMinutes: true } })
        : null;
      const reserveMinutes = article?.reserveMinutes ?? order.raffle.reserveMinutes ?? 120;
      const expiresAt = new Date(Date.now() + reserveMinutes * 60_000);
      await prisma.$transaction([
        prisma.digitalTicket.deleteMany({ where: { orderId: id } }),
        // Los boletos siguen ligados a la orden/comprador, pero vuelven a apartado.
        prisma.ticketNumber.updateMany({
          where: { orderId: id, status: { in: ['PENDING_PAYMENT', 'PAID'] } },
          data: { status: 'RESERVED', reservedUntil: expiresAt, paidAt: null },
        }),
        prisma.paymentProof.updateMany({ where: { orderId: id, status: 'APPROVED' }, data: { status: 'PENDING' } }),
        prisma.order.update({
          where: { id },
          data: { status: 'RESERVED', expiresAt, paidAt: null, paymentMethod: null, paymentNote: null },
        }),
      ]);
    }

    await logActivity({
      userId: request.auth!.userId,
      type: 'ORDER',
      action: target === 'available' ? 'release_available' : 'release_reserved',
      meta: { orderId: id },
    });
    const fresh = await prisma.order.findUniqueOrThrow({ where: { id }, include: ORDER_INCLUDE });
    return { order: toOrderDTO(fresh as OrderWithRelations) };
  });

  // PATCH /orders/:id/delivery — marca la entrega del artículo (PENDING | DELIVERED).
  // Solo aplica a compras de artículos; vendedores, solo en sus propias ventas.
  app.patch('/orders/:id/delivery', { preHandler: requireStaff }, async (request) => {
    const { id } = request.params as { id: string };
    const order = await loadAccessibleOrder(id, request.auth!);
    if (!order.articleName) throw badRequest('Esta orden no incluye un artículo');
    const { status } = validate(updateDeliverySchema, request.body);
    if (status === 'DELIVERED' && order.status !== 'PAID') {
      throw badRequest('Primero confirma el pago de la orden para marcarla como entregada');
    }
    await prisma.order.update({
      where: { id },
      data: { deliveryStatus: status, deliveredAt: status === 'DELIVERED' ? new Date() : null },
    });
    await logActivity({
      userId: request.auth!.userId,
      type: 'ORDER',
      action: status === 'DELIVERED' ? 'delivery_done' : 'delivery_pending',
      meta: { orderId: id },
    });
    const fresh = await prisma.order.findUniqueOrThrow({ where: { id }, include: ORDER_INCLUDE });
    return { order: toOrderDTO(fresh as OrderWithRelations) };
  });
}

// Libera boletos de una orden (vuelven a AVAILABLE) y marca el estado final.
async function releaseOrder(orderId: string, finalStatus: 'CANCELLED' | 'REJECTED'): Promise<void> {
  await prisma.$transaction([
    prisma.ticketNumber.updateMany({
      where: { orderId, status: { in: ['RESERVED', 'PENDING_PAYMENT', 'PAID'] } },
      data: { status: 'AVAILABLE', orderId: null, buyerId: null, reservedUntil: null, paidAt: null },
    }),
    prisma.order.update({ where: { id: orderId }, data: { status: finalStatus, expiresAt: null } }),
  ]);
}
