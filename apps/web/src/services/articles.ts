import { apiFetch } from '@/lib/api';
import type {
  ArticleDTO,
  PublicArticleDTO,
  CreateArticleInput,
  UpdateArticleInput,
  ReserveArticleInput,
  OrderReceiptDTO,
} from '@bismark/shared';

// Artículos a la venta: el cliente compra el artículo y recibe boletos de regalo
// (boletos por pieza × cantidad) en la rifa que elija.
export const articleService = {
  // ── Panel del rifero ──
  list: () => apiFetch<{ items: ArticleDTO[] }>('/articles'),
  get: (id: string) => apiFetch<{ article: ArticleDTO }>(`/articles/${id}`),
  create: (input: CreateArticleInput) =>
    apiFetch<{ article: ArticleDTO }>('/articles', { method: 'POST', body: input }),
  update: (id: string, input: UpdateArticleInput) =>
    apiFetch<{ article: ArticleDTO }>(`/articles/${id}`, { method: 'PATCH', body: input }),
  remove: (id: string) => apiFetch<{ ok: boolean }>(`/articles/${id}`, { method: 'DELETE' }),
  reorder: (ids: string[]) => apiFetch<{ ok: boolean }>('/articles/reorder', { method: 'POST', body: { ids } }),

  // ── Página pública ──
  publicGet: (id: string, site = '_') =>
    apiFetch<{ article: PublicArticleDTO }>(`/public/articles/${encodeURIComponent(id)}`, { query: { site } }),
  reserve: (id: string, input: ReserveArticleInput) =>
    apiFetch<{ receipt: OrderReceiptDTO }>(`/public/articles/${encodeURIComponent(id)}/reserve`, {
      method: 'POST',
      body: input,
    }),
};
