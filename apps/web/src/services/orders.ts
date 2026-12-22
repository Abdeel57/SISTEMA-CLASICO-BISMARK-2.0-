import { apiFetch } from '@/lib/api';
import type { OrderDTO, PaymentProofDTO, BuyerInput, MarkPaidInput, DeliveryStatus } from '@bismark/shared';

export type OrderFilter = 'pending' | 'paid' | 'all';

export const orderService = {
  // kind='articles' → solo compras de artículos.
  list: (status: OrderFilter = 'all', raffleId?: string, q?: string, kind?: 'articles') =>
    apiFetch<{ items: OrderDTO[] }>('/orders', { query: { status, raffleId, q, kind } }),
  get: (id: string) => apiFetch<{ order: OrderDTO }>(`/orders/${id}`),
  // Corrige los datos del comprador de una orden (errores de captura del cliente).
  updateBuyer: (id: string, buyer: BuyerInput) =>
    apiFetch<{ order: OrderDTO }>(`/orders/${id}/buyer`, { method: 'PATCH', body: buyer }),
  markPaid: (id: string, body?: MarkPaidInput) =>
    apiFetch<{ order: OrderDTO }>(`/orders/${id}/mark-paid`, { method: 'PATCH', body: body ?? {} }),
  // Libera los boletos: 'available' = de vuelta a la venta; 'reserved' = de vuelta a apartado.
  release: (id: string, target: 'available' | 'reserved') =>
    apiFetch<{ order: OrderDTO }>(`/orders/${id}/release`, { method: 'PATCH', body: { target } }),
  // Entrega del artículo (solo compras de artículos): pendiente ↔ entregado.
  setDelivery: (id: string, status: DeliveryStatus) =>
    apiFetch<{ order: OrderDTO }>(`/orders/${id}/delivery`, { method: 'PATCH', body: { status } }),
  cancel: (id: string) => apiFetch<{ order: OrderDTO }>(`/orders/${id}/cancel`, { method: 'PATCH' }),
  reject: (id: string) => apiFetch<{ order: OrderDTO }>(`/orders/${id}/reject`, { method: 'PATCH' }),
  proofs: (id: string) => apiFetch<{ items: PaymentProofDTO[] }>(`/orders/${id}/proof`),
  // # de órdenes que requieren acción del rifero (badge de la tuerca).
  pendingCount: () => apiFetch<{ count: number }>('/orders/pending-count'),
};
