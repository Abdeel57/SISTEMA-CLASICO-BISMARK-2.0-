import type { FastifyInstance } from 'fastify';
import { reserveTicketsSchema, reserveManualSchema, computeOrderPrice, TicketStatus } from '@bismark/shared';
import { prisma } from '../../lib/prisma.js';
import { validate } from '../../lib/http.js';
import { badRequest, conflict, notFound, forbidden } from '../../lib/errors.js';
import { requireRifero } from '../../middlewares/auth.js';
import { loadOwnedRaffle } from '../../lib/ownership.js';
import { buildTicketMap } from '../../lib/ticket-map.js';
import { toBuyerDTO, rafflePricingTiers, rafflePricingBundles } from '../../lib/serializers.js';
import { logActivity } from '../../lib/activity.js';
import {
  loadReservableRaffle,
  assertNumbersFit,
  reservationExpiry,
  resolveSellerId,
  createReservation,
  notifyNewOrder,
  buildReceipt,
} from '../../lib/reserve.js';

export default async function ticketsRoutes(app: FastifyInstance): Promise<void> {
  // GET /raffles/:id/ticket-map — mapa compacto de estados para el rifero dueño.
  // El detalle de cada boleto (comprador, orden) se pide por número al tocarlo.
  app.get('/raffles/:id/ticket-map', { preHandler: requireRifero }, async (request) => {
    const { id } = request.params as { id: string };
    const raffle = await loadOwnedRaffle(id, request.auth!);
    return buildTicketMap(raffle);
  });

  // GET /raffles/:id/tickets/:number — detalle de UN boleto (incluye comprador)
  app.get('/raffles/:id/tickets/:number', { preHandler: requireRifero }, async (request) => {
    const { id, number } = request.params as { id: string; number: string };
    await loadOwnedRaffle(id, request.auth!);
    const n = Number(number);
    if (!Number.isInteger(n)) throw badRequest('Número de boleto inválido');
    const t = await prisma.ticketNumber.findUnique({
      where: { raffleId_number: { raffleId: id, number: n } },
      include: { buyer: true, order: { select: { code: true } } },
    });
    if (!t) throw notFound('Boleto no encontrado');
    // Si es regalo, resuelve el display del boleto manual que lo generó.
    let parentDisplay: string | null = null;
    if (t.isGift && t.parentNumber != null) {
      const parent = await prisma.ticketNumber.findUnique({
        where: { raffleId_number: { raffleId: id, number: t.parentNumber } },
        select: { displayNumber: true },
      });
      parentDisplay = parent?.displayNumber ?? null;
    }
    return {
      ticket: {
        id: t.id,
        number: t.number,
        displayNumber: t.displayNumber,
        status: t.status,
        reservedUntil: t.reservedUntil?.toISOString() ?? null,
        paidAt: t.paidAt?.toISOString() ?? null,
        orderId: t.orderId,
        orderCode: t.order?.code ?? null,
        buyer: t.buyer ? toBuyerDTO(t.buyer) : null,
        isGift: t.isGift,
        parentDisplayNumber: parentDisplay,
      },
    };
  });

  // POST /public/raffles/:id/draw-gifts — sortea (sin reservar) números de regalo
  // disponibles para MOSTRARLOS al comprador mientras selecciona. No escribe nada:
  // los regalos se reservan de verdad al apartar (y se rellenan al azar si alguno
  // ya se tomó). Así los números son 100% aleatorios y visibles antes de pagar.
  app.post(
    '/public/raffles/:id/draw-gifts',
    { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } },
    async (request) => {
      const { id } = request.params as { id: string };
      const body = request.body as { count?: number };
      const count = Math.floor(Number(body?.count));
      if (!Number.isInteger(count) || count <= 0) return { gifts: [] };

      const raffle = await prisma.raffle.findUnique({
        where: { id },
        select: { status: true, opportunities: true },
      });
      if (!raffle || raffle.status !== 'PUBLISHED' || raffle.opportunities <= 1) return { gifts: [] };

      // Techo defensivo: nunca devolvemos más de lo razonable de mostrar.
      const limit = Math.min(count, 5000);
      const gifts = await prisma.$queryRaw<Array<{ number: number; displayNumber: string }>>`
        SELECT "number", "displayNumber"
        FROM "TicketNumber"
        WHERE "raffleId" = ${id} AND "isGift" = true AND "status" = 'AVAILABLE'::"TicketStatus"
        ORDER BY random()
        LIMIT ${limit}
      `;
      return { gifts };
    },
  );

  // POST /public/raffles/:id/reserve — apartar boletos (comprador sin cuenta)
  app.post(
    '/public/raffles/:id/reserve',
    { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const data = validate(reserveTicketsSchema, request.body);

      const raffle = await loadReservableRaffle(id);
      const numbers = [...new Set(data.ticketNumbers)];
      assertNumbersFit(raffle, numbers);

      const expiresAt = reservationExpiry(raffle, raffle.reserveMinutes);
      // Total autoritativo: el backend recalcula con el motor de precios (niveles
      // y paquetes) para que no se pueda manipular desde el navegador.
      const totalAmount = computeOrderPrice(numbers.length, {
        basePrice: raffle.ticketPrice,
        tiers: rafflePricingTiers(raffle),
        bundles: rafflePricingBundles(raffle),
      }).total;
      const sellerId = await resolveSellerId(data.sellerCode, raffle.riferoId);

      const result = await createReservation({
        raffle,
        numbers,
        giftNumbers: data.giftNumbers,
        buyer: data.buyer,
        sellerId,
        totalAmount,
        expiresAt,
      });

      await logActivity({ type: 'ORDER', action: 'reserve', meta: { orderId: result.order.id }, ip: request.ip });

      const profile = await notifyNewOrder({
        request,
        raffle,
        result,
        totalAmount,
        pushBody: `${result.buyer.fullName} apartó ${result.displayNumbers.length} boleto(s) · $${totalAmount.toLocaleString('es-MX')}`,
      });

      return reply.code(201).send({ receipt: buildReceipt({ raffle, profile, result, totalAmount }) });
    },
  );

  // POST /tickets/reserve-manual — el rifero reserva boletos manualmente
  app.post('/tickets/reserve-manual', { preHandler: requireRifero }, async (request) => {
    const body = request.body as { raffleId?: string };
    const raffleId = body.raffleId;
    if (!raffleId) throw badRequest('raffleId requerido');
    const raffle = await loadOwnedRaffle(raffleId, request.auth!);
    const data = validate(reserveManualSchema, request.body);

    const numbers = [...new Set(data.ticketNumbers)];
    const updated = await prisma.ticketNumber.updateMany({
      where: { raffleId: raffle.id, number: { in: numbers }, status: 'AVAILABLE' },
      data: { status: 'RIFERO_RESERVED' },
    });
    if (updated.count !== numbers.length) {
      throw conflict('Algunos boletos no estaban disponibles para reservar');
    }
    await logActivity({ userId: request.auth!.userId, type: 'TICKET', action: 'reserve_manual', meta: { raffleId, count: numbers.length } });
    return { reserved: updated.count };
  });

  // PATCH /tickets/:id/status — cambiar estado de un boleto (rifero dueño)
  app.patch('/tickets/:id/status', { preHandler: requireRifero }, async (request) => {
    const { id } = request.params as { id: string };
    const { status } = request.body as { status?: string };
    const allowed: TicketStatus[] = ['AVAILABLE', 'RIFERO_RESERVED', 'CANCELLED'];
    if (!status || !allowed.includes(status as TicketStatus)) {
      throw badRequest('Estado no permitido. Usa AVAILABLE, RIFERO_RESERVED o CANCELLED.');
    }
    const ticket = await prisma.ticketNumber.findUnique({ where: { id }, include: { raffle: true } });
    if (!ticket) throw notFound('Boleto no encontrado');
    if (request.auth!.role !== 'SUPER_ADMIN' && ticket.raffle.riferoId !== request.auth!.riferoId) {
      throw forbidden('Este boleto no te pertenece');
    }
    if (ticket.status === 'PAID' || ticket.status === 'WINNER') {
      throw conflict('No puedes cambiar el estado de un boleto pagado o ganador');
    }
    await prisma.ticketNumber.update({
      where: { id },
      data: { status: status as TicketStatus, orderId: null, buyerId: null, reservedUntil: null },
    });
    return { ok: true };
  });
}
