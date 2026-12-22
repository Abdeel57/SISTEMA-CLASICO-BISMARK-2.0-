import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Plus,
  Pencil,
  Trash2,
  Eye,
  EyeOff,
  MoreHorizontal,
  ShoppingBag,
  ArrowUp,
  ArrowDown,
  Gift,
  Truck,
  MapPin,
  FileSpreadsheet,
} from 'lucide-react';
import { formatMXN, type ArticleDTO } from '@bismark/shared';
import { articleService } from '@/services/articles';
import { ApiError, apiAssetUrl } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { PageLoader, EmptyState, ErrorState } from '@/components/ui/misc';
import { PanelIntro, PANEL_CARD, IconButton } from '@/components/owner/PanelKit';
import { HeaderAction } from '@/components/owner/AdminChrome';
import { ActionSheet, type SheetAction } from '@/components/owner/ActionSheet';
import { cn } from '@/lib/cn';
import { toast } from 'sonner';

const ARTICLES_KEY = ['articles'] as const;

function ArticleCard({
  article,
  index,
  count,
  onMove,
  moving,
}: {
  article: ArticleDTO;
  index: number;
  count: number;
  onMove: (from: number, to: number) => void;
  moving: boolean;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const cover = article.images[0]?.url;
  const editHref = `/admin/articulos/${article.id}/editar`;

  const visibility = useMutation({
    mutationFn: (hidden: boolean) => articleService.update(article.id, { hidden }),
    onSuccess: (_r, hidden) => {
      toast.success(hidden ? 'Artículo oculto de tu página.' : 'Artículo visible en tu página.');
      void queryClient.invalidateQueries({ queryKey: ARTICLES_KEY });
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : 'No se pudo cambiar la visibilidad'),
  });

  const remove = useMutation({
    mutationFn: () => articleService.remove(article.id),
    onSuccess: () => {
      toast.success('Artículo eliminado.');
      setConfirmDelete(false);
      void queryClient.invalidateQueries({ queryKey: ARTICLES_KEY });
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : 'No se pudo eliminar el artículo'),
  });

  const actions: SheetAction[] = [
    { label: 'Editar artículo', icon: Pencil, onSelect: () => navigate(editHref) },
    { label: 'Subir en la lista', icon: ArrowUp, onSelect: () => onMove(index, index - 1), hidden: index === 0, disabled: moving },
    {
      label: 'Bajar en la lista',
      icon: ArrowDown,
      onSelect: () => onMove(index, index + 1),
      hidden: index === count - 1,
      disabled: moving,
    },
    {
      label: article.hidden ? 'Mostrar en la página' : 'Ocultar de la página',
      icon: article.hidden ? Eye : EyeOff,
      onSelect: () => visibility.mutate(!article.hidden),
    },
    { label: 'Eliminar artículo', icon: Trash2, destructive: true, onSelect: () => setConfirmDelete(true) },
  ];

  const delivery = [article.allowPickup && 'Recoger', article.allowShipping && 'Envío'].filter(Boolean).join(' · ');

  return (
    <article className={cn(PANEL_CARD, 'overflow-hidden')}>
      <div className="flex gap-3.5 p-4">
        <button
          type="button"
          onClick={() => navigate(editHref)}
          aria-label={`Editar ${article.name}`}
          className="relative h-24 w-24 shrink-0 overflow-hidden rounded-control bg-rf-fill-strong outline-none focus-visible:ring-2 focus-visible:ring-rf-accent/45"
        >
          {cover ? (
            <img src={apiAssetUrl(cover)} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
          ) : (
            <span className="grid h-full w-full place-items-center text-rf-tertiary">
              <ShoppingBag className="h-8 w-8" />
            </span>
          )}
          {article.hidden && (
            <span className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-1 bg-black/60 py-0.5 text-caption font-semibold text-white">
              <EyeOff className="h-3 w-3" /> Oculto
            </span>
          )}
        </button>

        <div className="min-w-0 flex-1">
          <h3 className="line-clamp-2 text-body font-semibold leading-snug text-rf-label">{article.name}</h3>
          <p className="mt-0.5 text-heading tabular-nums text-rf-accent">{formatMXN(article.price)}</p>
          <p className="mt-1 flex items-center gap-1.5 text-callout text-rf-secondary">
            <Gift className="h-4 w-4 shrink-0" />
            {article.ticketsPerUnit} {article.ticketsPerUnit === 1 ? 'boleto' : 'boletos'} de regalo por pieza
          </p>
          <p className="mt-0.5 flex items-center gap-1.5 text-callout text-rf-secondary">
            {article.allowShipping ? <Truck className="h-4 w-4 shrink-0" /> : <MapPin className="h-4 w-4 shrink-0" />}
            {delivery}
            {article.allowShipping &&
              (article.shippingCost > 0 ? ` (${formatMXN(article.shippingCost)})` : ' gratis')}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-3 border-t border-rf-separator px-4 py-2.5">
        <p className="min-w-0 flex-1 text-callout text-rf-secondary">
          <span className="font-semibold tabular-nums text-rf-label">{article.soldQty}</span> vendidas
          {article.pendingQty > 0 && (
            <>
              {' · '}
              <span className="font-semibold tabular-nums text-rf-warning">{article.pendingQty}</span> por pagar
            </>
          )}
        </p>
        <Button variant="secondary" size="sm" onClick={() => navigate(editHref)}>
          <Pencil className="h-[18px] w-[18px]" /> Editar
        </Button>
        <IconButton icon={MoreHorizontal} label="Más acciones" onClick={() => setMenuOpen(true)} />
      </div>

      <ActionSheet
        open={menuOpen}
        onOpenChange={setMenuOpen}
        title={article.name}
        description={`${formatMXN(article.price)} · ${article.hidden ? 'Oculto' : 'Visible'}`}
        actions={actions}
      />

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="¿Eliminar este artículo?"
        description={
          <>
            <span className="font-semibold text-rf-label">{article.name}</span> dejará de mostrarse y ya no se podrá
            comprar. Las compras que ya se hicieron se conservan en Órdenes y en los reportes.
          </>
        }
        confirmLabel="Sí, eliminar"
        destructive
        loading={remove.isPending}
        onConfirm={() => remove.mutate()}
      />
    </article>
  );
}

export default function Articles() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ARTICLES_KEY,
    queryFn: () => articleService.list(),
  });
  const items = data?.items ?? [];

  // Reordenar: se mueve en pantalla al instante y se guarda; si falla, se recarga.
  const reorder = useMutation({
    mutationFn: (ids: string[]) => articleService.reorder(ids),
    onError: (e) => {
      toast.error(e instanceof ApiError ? e.message : 'No se pudo cambiar el orden');
      void queryClient.invalidateQueries({ queryKey: ARTICLES_KEY });
    },
  });
  const move = (from: number, to: number) => {
    if (to < 0 || to >= items.length) return;
    const next = [...items];
    const [it] = next.splice(from, 1);
    next.splice(to, 0, it!);
    queryClient.setQueryData(ARTICLES_KEY, { items: next });
    reorder.mutate(next.map((a) => a.id));
  };

  return (
    <div>
      <HeaderAction label="Nuevo artículo" icon={Plus} onClick={() => navigate('/admin/articulos/nuevo')} />
      <PanelIntro description="Productos a la venta en tu página. Cada compra regala boletos para la rifa que elija tu cliente." />

      {isLoading ? (
        <PageLoader label="Cargando tus artículos..." />
      ) : isError ? (
        <ErrorState
          title="No pudimos cargar tus artículos"
          description={error instanceof ApiError ? error.message : undefined}
          onRetry={() => void refetch()}
          retrying={isFetching}
        />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<ShoppingBag />}
          title="Aún no tienes artículos"
          description="Agrega gorras, playeras o lo que vendas: tu cliente lo compra y recibe boletos de regalo para tus rifas."
          action={
            <Button onClick={() => navigate('/admin/articulos/nuevo')}>
              <Plus className="h-5 w-5" /> Agregar artículo
            </Button>
          }
        />
      ) : (
        <>
          <div className="grid items-start gap-3 lg:grid-cols-2">
            {items.map((a, i) => (
              <ArticleCard
                key={a.id}
                article={a}
                index={i}
                count={items.length}
                onMove={move}
                moving={reorder.isPending}
              />
            ))}
          </div>
          <p className="mt-4 flex items-center gap-1.5 px-1 text-caption text-rf-secondary">
            <FileSpreadsheet className="h-4 w-4 shrink-0" />
            Las compras aparecen en Órdenes (filtro «Artículos») y el reporte de artículos vendidos está en Reportes.
          </p>
        </>
      )}
    </div>
  );
}
