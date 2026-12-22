// Apartado de boletos, compartido por las dos formas de comprar:
//   - boletos sueltos (POST /public/raffles/:id/reserve)
//   - un artículo que trae boletos de regalo (POST /public/articles/:id/reserve)
// Ambas pasan por los MISMOS candados, el mismo bloqueo de boletos, los mismos
// regalos de oportunidades, la misma atribución al vendedor y los mismos avisos.
import type { FastifyRequest } from 'fastify';
import { Prisma, type Raffle, type Order, type Buyer, type RiferoProfile } from '@prisma/client';
import { normalizeCountryCode, type BuyerInput, type OrderArticleDTO, type OrderReceiptDTO } from '@bismark/shared';
import { prisma } from './prisma.js';
import { badRequest, conflict, notFound, forbidden } from './errors.js';
import { getPlanContext } from './plan.js';
import { newOrderCode } from './codes.js';
import { buildPaymentProfile, riferoPaymentContact } from './serializers.js';
import { sendNewOrderEmail } from './mailer.js';
import { sendPushToUser } from './push.js';
import { env } from '../config/env.js';

export type ReservableRaffle = Raffle & { rifero: { autoReleaseExpired: boolean } };

// La rifa existe, está publicada, ya está a la venta y el rifero tiene plan activo.
export async function loadReservableRaffle(raffleId: string): Promise<ReservableRaffle> {
  const raffle = await prisma.raffle.findUnique({
    where: { id: raffleId },
    include: { rifero: { select: { autoReleaseExpired: true } } },
  });
  if (!raffle) throw notFound('Rifa no encontrada');
  if (raffle.status !== 'PUBLISHED') throw forbidden('Esta rifa no está disponible para apartar');
  // "Próximamente": se anuncia pero aún no se vende. El candado va aquí (no
  // solo en la interfaz) para que nadie aparte llamando a la API directo.
  if (raffle.comingSoon) throw forbidden('Esta rifa aún no está a la venta');

  const ctx = await getPlanContext(raffle.riferoId);
  if (!ctx.hasActivePlan) throw forbidden('Esta rifa no está disponible en este momento');
  return raffle;
}

// Los números elegidos existen en la rifa y no rebasan el tope por orden.
export function assertNumbersFit(raffle: Raffle, numbers: number[]): void {
  if (numbers.some((n) => n < raffle.ticketStart || n > raffle.ticketEnd)) {
    throw badRequest('Algunos boletos están fuera del rango de la rifa');
  }
  if (raffle.maxTicketsPerOrder && numbers.length > raffle.maxTicketsPerOrder) {
    throw badRequest(`Máximo ${raffle.maxTicketsPerOrder} boletos por orden`);
  }
}

// Si el rifero desactivó la liberación automática, el apartado NO expira:
// expiresAt = null (sin cuenta regresiva y el job nunca lo libera).
export function reservationExpiry(raffle: ReservableRaffle, minutes: number): Date | null {
  return raffle.rifero.autoReleaseExpired ? new Date(Date.now() + minutes * 60_000) : null;
}

// Atribución de venta: si llegó un código de vendedor (de su link) y existe un
// vendedor ACTIVO de ESTE rifero con ese código, se le atribuye la orden. Si no,
// queda como venta directa (null). Nunca rompe el apartado.
export async function resolveSellerId(sellerCode: string | undefined, riferoId: string): Promise<string | null> {
  if (!sellerCode || !sellerCode.trim()) return null;
  const seller = await prisma.user.findFirst({
    where: {
      sellerCode: sellerCode.trim().toUpperCase(),
      role: 'SELLER',
      status: 'ACTIVE',
      memberOfRiferoId: riferoId,
    },
    select: { id: true },
  });
  return seller?.id ?? null;
}

// Campos extra de la orden (los del artículo). Los básicos los pone createReservation.
export type OrderExtraData = Omit<
  Prisma.OrderUncheckedCreateInput,
  'code' | 'raffleId' | 'buyerId' | 'totalAmount' | 'status' | 'expiresAt' | 'sellerId'
>;

export interface ReservationResult {
  order: Order;
  buyer: Buyer;
  displayNumbers: string[];
  giftDisplayNumbers: string[];
}

// Bloquea los boletos, crea comprador y orden, y asigna los regalos de las
// oportunidades. Todo en UNA transacción: si algo falla, no queda nada a medias.
export async function createReservation(input: {
  raffle: ReservableRaffle;
  numbers: number[];
  giftNumbers?: number[];
  buyer: BuyerInput;
  sellerId: string | null;
  totalAmount: number;
  expiresAt: Date | null;
  orderExtra?: OrderExtraData;
}): Promise<ReservationResult> {
  const { raffle, numbers, buyer: buyerInput, sellerId, totalAmount, expiresAt } = input;
  const raffleId = raffle.id;

  return prisma.$transaction(async (tx) => {
    // Bloqueo optimista: sólo cambian los que están AVAILABLE.
    const updated = await tx.ticketNumber.updateMany({
      where: { raffleId, number: { in: numbers }, status: 'AVAILABLE' },
      data: { status: 'RESERVED', reservedUntil: expiresAt },
    });
    if (updated.count !== numbers.length) {
      throw conflict('Algunos boletos ya no están disponibles. Actualiza y vuelve a intentar.');
    }

    const buyer = await tx.buyer.create({
      data: {
        fullName: buyerInput.fullName,
        phone: buyerInput.phone,
        country: normalizeCountryCode(buyerInput.country),
        whatsapp: buyerInput.whatsapp || buyerInput.phone,
        state: buyerInput.state || null,
      },
    });

    const order = await tx.order.create({
      data: {
        ...(input.orderExtra ?? {}),
        code: newOrderCode(),
        raffleId,
        buyerId: buyer.id,
        totalAmount,
        status: 'RESERVED',
        expiresAt,
        sellerId,
      },
    });

    const ticketRows = await tx.ticketNumber.findMany({
      where: { raffleId, number: { in: numbers } },
      select: { id: true, number: true, displayNumber: true },
      orderBy: { number: 'asc' },
    });

    await tx.ticketNumber.updateMany({
      where: { id: { in: ticketRows.map((t) => t.id) } },
      data: { orderId: order.id, buyerId: buyer.id },
    });

    await tx.orderTicket.createMany({
      data: ticketRows.map((t) => ({ orderId: order.id, ticketId: t.id })),
    });

    // ── Oportunidades: boletos de REGALO ──────────────────────────────
    // Por cada boleto manual se asignan (opportunities - 1) números del pool
    // de regalo. Se toman al azar y se BLOQUEAN con FOR UPDATE SKIP LOCKED:
    // dos compras simultáneas nunca reciben el mismo regalo (cada una salta
    // las filas ya bloqueadas por la otra). Si no alcanza el pool, se lanza
    // un error y la transacción revierte: nunca se crea una orden incompleta.
    const giftDisplayNumbers: string[] = [];
    const giftsPerManual = raffle.opportunities - 1;
    if (giftsPerManual > 0) {
      const totalGiftsNeeded = ticketRows.length * giftsPerManual;

      // 1) Reserva primero los regalos PROPUESTOS (los que el comprador vio
      //    sorteados al seleccionar) que sigan disponibles. El filtro
      //    isGift+AVAILABLE en SQL ignora números inválidos o ya tomados, así
      //    que un proposed manipulado no puede colar boletos manuales.
      const proposed = [...new Set(input.giftNumbers ?? [])];
      let giftRows: Array<{ id: string; displayNumber: string }> = [];
      if (proposed.length > 0) {
        giftRows = await tx.$queryRaw<Array<{ id: string; displayNumber: string }>>`
          SELECT "id", "displayNumber"
          FROM "TicketNumber"
          WHERE "raffleId" = ${raffleId} AND "isGift" = true AND "status" = 'AVAILABLE'::"TicketStatus"
            AND "number" IN (${Prisma.join(proposed)})
          LIMIT ${totalGiftsNeeded}
          FOR UPDATE SKIP LOCKED
        `;
      }

      // 2) Si faltan (no se propusieron, o alguno ya se tomó), rellena al azar.
      if (giftRows.length < totalGiftsNeeded) {
        const have = giftRows.map((g) => g.id);
        const more = await tx.$queryRaw<Array<{ id: string; displayNumber: string }>>`
          SELECT "id", "displayNumber"
          FROM "TicketNumber"
          WHERE "raffleId" = ${raffleId} AND "isGift" = true AND "status" = 'AVAILABLE'::"TicketStatus"
            ${have.length > 0 ? Prisma.sql`AND "id" NOT IN (${Prisma.join(have)})` : Prisma.empty}
          ORDER BY random()
          LIMIT ${totalGiftsNeeded - giftRows.length}
          FOR UPDATE SKIP LOCKED
        `;
        giftRows = giftRows.concat(more);
      }

      if (giftRows.length < totalGiftsNeeded) {
        throw conflict(
          'No hay suficientes oportunidades de regalo disponibles para completar tu compra. Intenta con menos boletos.',
        );
      }
      // Reparte los regalos: cada boleto manual recibe su bloque y queda como
      // parentNumber (para poder rastrear qué manual generó cada regalo).
      for (let i = 0; i < ticketRows.length; i++) {
        const slice = giftRows.slice(i * giftsPerManual, (i + 1) * giftsPerManual);
        if (slice.length === 0) continue;
        await tx.ticketNumber.updateMany({
          where: { id: { in: slice.map((g) => g.id) } },
          data: {
            status: 'RESERVED',
            reservedUntil: expiresAt,
            orderId: order.id,
            buyerId: buyer.id,
            parentNumber: ticketRows[i]!.number,
          },
        });
        giftDisplayNumbers.push(...slice.map((g) => g.displayNumber));
      }
      await tx.orderTicket.createMany({
        data: giftRows.map((g) => ({ orderId: order.id, ticketId: g.id })),
      });
    }

    // NO se crea el boleto digital aquí: se genera solo cuando el organizador
    // confirma el pago (en PATCH /orders/:id/mark-paid).
    return {
      order,
      buyer,
      displayNumbers: ticketRows.map((t) => t.displayNumber),
      giftDisplayNumbers,
    };
  });
}

// Avisa al rifero de la nueva orden (correo + push). No bloquea la respuesta y
// nunca lanza: un fallo del aviso no debe romper el apartado. Devuelve el perfil
// (lo necesita el recibo).
export async function notifyNewOrder(input: {
  request: FastifyRequest;
  raffle: Raffle;
  result: ReservationResult;
  totalAmount: number;
  pushBody: string;
}): Promise<RiferoProfile> {
  const { request, raffle, result, totalAmount } = input;
  const profile = await prisma.riferoProfile.findUniqueOrThrow({
    where: { id: raffle.riferoId },
    include: { user: { select: { email: true, name: true } } },
  });

  // La columna email guarda el "usuario" de acceso; solo es un correo real si
  // contiene @ (el aviso principal es el push de abajo).
  if (profile.user.email.includes('@')) {
    const base = env.publicWebUrl || `${request.protocol}://${request.headers.host ?? ''}`;
    void sendNewOrderEmail({
      to: profile.user.email,
      riferoName: profile.user.name,
      buyerName: result.buyer.fullName,
      raffleTitle: raffle.title,
      eventLabel: `E${raffle.eventNumber}`,
      ticketCount: result.displayNumbers.length,
      totalAmount,
      orderCode: result.order.code,
      panelUrl: `${base}/admin/ordenes`,
    });
  }

  // Push al rifero (solo organizadores). Best-effort, sin await.
  void sendPushToUser(profile.userId, {
    title: 'Nueva orden 🎟️',
    body: input.pushBody,
    url: '/admin/ordenes',
  });

  return profile;
}

// Recibo que ve el comprador tras apartar.
export function buildReceipt(input: {
  raffle: Raffle;
  profile: RiferoProfile;
  result: ReservationResult;
  totalAmount: number;
  allowedMethodIds?: string[] | null;
  article?: OrderArticleDTO | null;
}): OrderReceiptDTO {
  const { raffle, profile, result, totalAmount } = input;
  return {
    code: result.order.code,
    raffleTitle: raffle.title,
    eventLabel: `E${raffle.eventNumber}`,
    ticketNumbers: result.displayNumbers,
    giftNumbers: result.giftDisplayNumbers,
    opportunities: raffle.opportunities,
    totalAmount,
    status: result.order.status,
    expiresAt: result.order.expiresAt?.toISOString() ?? null,
    digitalTicketCode: null, // aún no existe; se genera al confirmar el pago
    riferoPublicName: profile.publicName,
    riferoWhatsapp: riferoPaymentContact(profile).whatsapp,
    paymentProfile: buildPaymentProfile(
      profile,
      profile.payInstructions || raffle.paymentInstructions,
      input.allowedMethodIds ?? null,
    ),
    article: input.article ?? null,
  };
}
