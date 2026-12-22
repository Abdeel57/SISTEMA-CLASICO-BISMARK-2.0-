import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { ImagePlus, Loader2, X, Plus, Trash2, Layers, Package, MapPin, Truck, Eye, Wallet } from 'lucide-react';
import {
  LIMITS,
  computeOrderPrice,
  formatMXN,
  createArticleSchema,
  type CreateArticleInput,
  type ArticleDTO,
} from '@bismark/shared';
import { articleService } from '@/services/articles';
import { riferoService } from '@/services/riferos';
import { uploadService } from '@/services/uploads';
import { ApiError, apiAssetUrl } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { FormSection, Field } from '@/components/ui/form-section';
import { PageLoader, ErrorState } from '@/components/ui/misc';
import { PanelIntro, StickyBar, ChoiceChips, IconButton } from '@/components/owner/PanelKit';
import { ListGroup, ToggleRow } from '@/components/owner/List';
import { cn } from '@/lib/cn';
import { toast } from 'sonner';

type TierRow = { minQty: string; unitPrice: string };
type BundleRow = { qty: string; price: string };
type Errors = Partial<Record<string, string>>;

const toInt = (s: string): number => {
  const n = parseInt(s, 10);
  return Number.isFinite(n) ? n : NaN;
};

// 0 = usar el tiempo de apartado de la rifa elegida.
const RESERVE_PRESETS = [
  { label: 'Igual que la rifa', value: 0 },
  { label: '30 min', value: 30 },
  { label: '1 hora', value: 60 },
  { label: '3 horas', value: 180 },
  { label: '12 horas', value: 720 },
  { label: '24 horas', value: 1440 },
  { label: '48 horas', value: 2880 },
];

function minutesLabel(m: number): string {
  if (m % 1440 === 0) return `${m / 1440} ${m === 1440 ? 'día' : 'días'}`;
  if (m % 60 === 0) return `${m / 60} ${m === 60 ? 'hora' : 'horas'}`;
  return `${m} min`;
}

export default function ArticleForm() {
  const { id } = useParams<{ id: string }>();
  const isEdit = !!id;
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const articleQ = useQuery({
    queryKey: ['article', id],
    queryFn: () => articleService.get(id!),
    enabled: isEdit,
  });
  const profileQ = useQuery({ queryKey: ['rifero', 'me'], queryFn: () => riferoService.me() });
  const siteMethods = profileQ.data?.profile.paymentMethods ?? [];

  const [images, setImages] = useState<string[]>([]);
  const [uploadProgress, setUploadProgress] = useState<{ done: number; total: number } | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [ticketsPerUnit, setTicketsPerUnit] = useState('1');
  const [maxPerOrder, setMaxPerOrder] = useState('');
  const [tiers, setTiers] = useState<TierRow[]>([]);
  const [bundles, setBundles] = useState<BundleRow[]>([]);
  const [allowPickup, setAllowPickup] = useState(true);
  const [pickupInfo, setPickupInfo] = useState('');
  const [allowShipping, setAllowShipping] = useState(false);
  const [shippingCost, setShippingCost] = useState('0');
  const [reserveMinutes, setReserveMinutes] = useState(0);
  const [allMethods, setAllMethods] = useState(true);
  const [methodIds, setMethodIds] = useState<string[]>([]);
  const [visible, setVisible] = useState(true);
  const [errors, setErrors] = useState<Errors>({});

  // Prellenar al editar.
  useEffect(() => {
    const a: ArticleDTO | undefined = articleQ.data?.article;
    if (!a) return;
    setImages(a.images.map((im) => im.url));
    setName(a.name);
    setDescription(a.description ?? '');
    setPrice(String(a.price));
    setTicketsPerUnit(String(a.ticketsPerUnit));
    setMaxPerOrder(a.maxPerOrder ? String(a.maxPerOrder) : '');
    setTiers(a.pricingTiers.map((t) => ({ minQty: String(t.minQty), unitPrice: String(t.unitPrice) })));
    setBundles(a.pricingBundles.map((b) => ({ qty: String(b.qty), price: String(b.price) })));
    setAllowPickup(a.allowPickup);
    setPickupInfo(a.pickupInfo ?? '');
    setAllowShipping(a.allowShipping);
    setShippingCost(String(a.shippingCost));
    setReserveMinutes(a.reserveMinutes ?? 0);
    setAllMethods(a.paymentMethodIds.length === 0);
    setMethodIds(a.paymentMethodIds);
    setVisible(!a.hidden);
  }, [articleQ.data]);

  const cleanTiers = useMemo(
    () =>
      tiers
        .map((t) => ({ minQty: toInt(t.minQty), unitPrice: toInt(t.unitPrice) }))
        .filter((t) => t.minQty >= 2 && t.unitPrice >= 0),
    [tiers],
  );
  const cleanBundles = useMemo(
    () =>
      bundles
        .map((b) => ({ qty: toInt(b.qty), price: toInt(b.price) }))
        .filter((b) => b.qty >= 2 && b.price >= 0),
    [bundles],
  );
  const priceNum = toInt(price);
  const tpuNum = toInt(ticketsPerUnit);
  const sampleQtys = useMemo(() => {
    const set = new Set<number>([1, 2, 3, 5]);
    cleanBundles.forEach((b) => set.add(b.qty));
    cleanTiers.forEach((t) => set.add(t.minQty));
    return [...set].sort((a, b) => a - b).slice(0, 7);
  }, [cleanTiers, cleanBundles]);

  // Opciones de apartado: si lo guardado no es un atajo, se agrega como opción.
  const reserveOptions = RESERVE_PRESETS.some((o) => o.value === reserveMinutes)
    ? RESERVE_PRESETS
    : [...RESERVE_PRESETS, { label: minutesLabel(reserveMinutes), value: reserveMinutes }];

  const uploading = uploadProgress !== null;
  async function handleFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    const remaining = LIMITS.maxArticleImages - images.length;
    if (remaining <= 0) {
      toast.error(`Máximo ${LIMITS.maxArticleImages} fotos.`);
      return;
    }
    const queue = Array.from(files).slice(0, remaining);
    setUploadProgress({ done: 0, total: queue.length });
    try {
      const urls: string[] = [];
      for (const [i, file] of queue.entries()) {
        const res = await uploadService.image(file, 'articles');
        urls.push(res.url);
        setUploadProgress({ done: i + 1, total: queue.length });
      }
      setImages((cur) => [...cur, ...urls]);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'No se pudieron subir las fotos. Revisa tu conexión e inténtalo de nuevo.');
    } finally {
      setUploadProgress(null);
    }
  }

  const save = useMutation({
    mutationFn: (input: CreateArticleInput) =>
      isEdit ? articleService.update(id!, input) : articleService.create(input),
    onSuccess: () => {
      toast.success(isEdit ? 'Artículo guardado.' : 'Artículo creado. Ya aparece en tu página.');
      void queryClient.invalidateQueries({ queryKey: ['articles'] });
      void queryClient.invalidateQueries({ queryKey: ['article', id] });
      navigate('/admin/articulos');
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : 'No se pudo guardar el artículo'),
  });

  const onSave = () => {
    const input: CreateArticleInput = {
      name: name.trim(),
      description: description.trim(),
      price: priceNum,
      ticketsPerUnit: tpuNum,
      maxPerOrder: maxPerOrder.trim() ? toInt(maxPerOrder) : null,
      pricingTiers: cleanTiers,
      pricingBundles: cleanBundles,
      allowPickup,
      pickupInfo: pickupInfo.trim(),
      allowShipping,
      shippingCost: allowShipping ? toInt(shippingCost || '0') : 0,
      reserveMinutes: reserveMinutes > 0 ? reserveMinutes : null,
      paymentMethodIds: allMethods ? [] : methodIds,
      hidden: !visible,
      images,
    };
    const parsed = createArticleSchema.safeParse(input);
    const next: Errors = {};
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? 'form');
        if (!next[key]) next[key] = issue.message;
      }
    }
    if (!allMethods && methodIds.length === 0 && siteMethods.length > 0) {
      next.paymentMethodIds = 'Elige al menos un método de pago o activa «Todos los métodos».';
    }
    if (Number.isNaN(input.shippingCost)) next.shippingCost = 'Escribe el costo de envío (0 = gratis)';
    setErrors(next);
    const first = Object.values(next)[0];
    if (first) {
      toast.error(first);
      return;
    }
    save.mutate(parsed.success ? parsed.data : input);
  };

  if (isEdit && articleQ.isLoading) return <PageLoader label="Cargando artículo..." />;
  if (isEdit && articleQ.isError) {
    return <ErrorState title="No pudimos cargar el artículo" onRetry={() => void articleQ.refetch()} retrying={articleQ.isFetching} />;
  }

  return (
    <div>
      <PanelIntro
        description={
          isEdit
            ? 'Los cambios aplican a las compras nuevas; las ya hechas conservan su precio.'
            : 'Tu cliente compra este artículo y recibe boletos de regalo para la rifa que elija.'
        }
      />

      <div className="grid gap-3">
        {/* ── Fotos ── */}
        <FormSection title="Fotos" description={`Hasta ${LIMITS.maxArticleImages}. La primera es la principal.`}>
          <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
            {images.map((url, i) => (
              <div key={url} className="relative aspect-square overflow-hidden rounded-control bg-rf-fill">
                <img src={apiAssetUrl(url)} alt={`Foto ${i + 1}`} loading="lazy" decoding="async" className="h-full w-full object-cover" />
                {i === 0 && (
                  <span className="absolute bottom-1.5 left-1.5 rounded-full bg-black/60 px-2 py-0.5 text-caption font-semibold text-white">
                    Principal
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setImages((cur) => cur.filter((u) => u !== url))}
                  aria-label={`Quitar foto ${i + 1}`}
                  className="absolute right-0 top-0 grid h-11 w-11 place-items-center outline-none"
                >
                  <span className="grid h-7 w-7 place-items-center rounded-full bg-black/60 text-white transition-transform active:scale-90">
                    <X className="h-4 w-4" strokeWidth={2.5} />
                  </span>
                </button>
              </div>
            ))}
            {images.length < LIMITS.maxArticleImages && (
              <label
                className={cn(
                  'rf-row grid aspect-square cursor-pointer place-items-center content-center gap-1 rounded-control bg-rf-fill px-1 text-center text-caption font-semibold text-rf-accent',
                  uploading && 'pointer-events-none opacity-60',
                )}
              >
                {uploadProgress ? <Loader2 className="h-6 w-6 animate-spin text-rf-secondary" /> : <ImagePlus className="h-6 w-6" />}
                {uploadProgress
                  ? `Subiendo ${Math.min(uploadProgress.done + 1, uploadProgress.total)} de ${uploadProgress.total}…`
                  : 'Agregar foto'}
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    void handleFiles(e.target.files);
                    e.target.value = '';
                  }}
                />
              </label>
            )}
          </div>
        </FormSection>

        {/* ── Datos ── */}
        <FormSection title="Artículo">
          <Field label="Nombre" htmlFor="art-name" error={errors.name}>
            <Input id="art-name" value={name} maxLength={80} placeholder="Gorra bordada" onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label="Descripción (opcional)" htmlFor="art-desc" error={errors.description}>
            <Textarea
              id="art-desc"
              value={description}
              maxLength={1000}
              rows={3}
              placeholder="Talla única, ajustable. Colores: negro y blanco."
              onChange={(e) => setDescription(e.target.value)}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Precio por pieza" htmlFor="art-price" error={errors.price}>
              <Input
                id="art-price"
                type="number"
                inputMode="numeric"
                min={1}
                placeholder="250"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
              />
            </Field>
            <Field label="Boletos de regalo por pieza" htmlFor="art-tpu" error={errors.ticketsPerUnit}>
              <Input
                id="art-tpu"
                type="number"
                inputMode="numeric"
                min={1}
                placeholder="2"
                value={ticketsPerUnit}
                onChange={(e) => setTicketsPerUnit(e.target.value)}
              />
            </Field>
          </div>
          <Field
            label="Máximo de piezas por compra (opcional)"
            htmlFor="art-max"
            hint={`Vacío = hasta ${LIMITS.maxArticleQtyPerOrder}. También se respeta el máximo de boletos de cada rifa.`}
            error={errors.maxPerOrder}
          >
            <Input
              id="art-max"
              type="number"
              inputMode="numeric"
              min={1}
              max={LIMITS.maxArticleQtyPerOrder}
              placeholder="Sin límite"
              value={maxPerOrder}
              onChange={(e) => setMaxPerOrder(e.target.value)}
            />
          </Field>
          {priceNum > 0 && tpuNum > 0 && (
            <p className="rounded-control bg-rf-fill px-3 py-2.5 text-callout text-rf-label">
              Al comprar 1 pieza ({formatMXN(priceNum)}) tu cliente elige{' '}
              <strong>
                {tpuNum} {tpuNum === 1 ? 'número' : 'números'}
              </strong>{' '}
              en la rifa que prefiera; con 3 piezas, <strong>{tpuNum * 3}</strong>.
            </p>
          )}
        </FormSection>

        {/* ── Promociones (por piezas) ── */}
        <FormSection
          title="Promociones"
          description="Son propias del artículo y cuentan piezas, no boletos. El cliente siempre paga el total más barato."
        >
          <div className="space-y-3">
            <p className="flex items-center gap-2 text-callout font-semibold text-rf-label">
              <Layers className="h-4 w-4 text-rf-accent" /> Precio por cantidad
            </p>
            {tiers.map((t, i) => (
              <div key={i} className="flex items-end gap-2">
                <div className="flex-1">
                  <Label>A partir de (piezas)</Label>
                  <Input
                    type="number"
                    inputMode="numeric"
                    min={2}
                    placeholder="3"
                    value={t.minQty}
                    onChange={(e) => setTiers((rows) => rows.map((r, j) => (j === i ? { ...r, minQty: e.target.value } : r)))}
                  />
                </div>
                <div className="flex-1">
                  <Label>Precio por pieza</Label>
                  <Input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    placeholder="200"
                    value={t.unitPrice}
                    onChange={(e) => setTiers((rows) => rows.map((r, j) => (j === i ? { ...r, unitPrice: e.target.value } : r)))}
                  />
                </div>
                <IconButton
                  icon={Trash2}
                  label="Quitar nivel"
                  tone="accent"
                  className="mb-[3px] text-rf-danger active:bg-rf-danger/10"
                  onClick={() => setTiers((rows) => rows.filter((_, j) => j !== i))}
                />
              </div>
            ))}
            <Button variant="secondary" size="sm" onClick={() => setTiers((rows) => [...rows, { minQty: '', unitPrice: '' }])}>
              <Plus className="h-[18px] w-[18px]" /> Agregar nivel
            </Button>
          </div>

          <div className="space-y-3">
            <p className="flex items-center gap-2 text-callout font-semibold text-rf-label">
              <Package className="h-4 w-4 text-rf-accent" /> Paquetes
            </p>
            {bundles.map((b, i) => (
              <div key={i} className="flex items-end gap-2">
                <div className="flex-1">
                  <Label>Piezas</Label>
                  <Input
                    type="number"
                    inputMode="numeric"
                    min={2}
                    placeholder="2"
                    value={b.qty}
                    onChange={(e) => setBundles((rows) => rows.map((r, j) => (j === i ? { ...r, qty: e.target.value } : r)))}
                  />
                </div>
                <div className="flex-1">
                  <Label>Precio del paquete</Label>
                  <Input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    placeholder="450"
                    value={b.price}
                    onChange={(e) => setBundles((rows) => rows.map((r, j) => (j === i ? { ...r, price: e.target.value } : r)))}
                  />
                </div>
                <IconButton
                  icon={Trash2}
                  label="Quitar paquete"
                  tone="accent"
                  className="mb-[3px] text-rf-danger active:bg-rf-danger/10"
                  onClick={() => setBundles((rows) => rows.filter((_, j) => j !== i))}
                />
              </div>
            ))}
            <Button variant="secondary" size="sm" onClick={() => setBundles((rows) => [...rows, { qty: '', price: '' }])}>
              <Plus className="h-[18px] w-[18px]" /> Agregar paquete
            </Button>
          </div>

          {(cleanTiers.length > 0 || cleanBundles.length > 0) && priceNum > 0 && (
            <div className="divide-y divide-rf-separator overflow-hidden rounded-control ring-1 ring-inset ring-rf-separator">
              {sampleQtys.map((n) => {
                const r = computeOrderPrice(n, { basePrice: priceNum, tiers: cleanTiers, bundles: cleanBundles });
                return (
                  <div key={n} className="flex min-h-[44px] items-center justify-between gap-3 px-4 py-2 text-callout">
                    <span className="font-medium text-rf-label">
                      {n} {n === 1 ? 'pieza' : 'piezas'}
                    </span>
                    <span className="flex items-center gap-2 tabular-nums">
                      {r.savings > 0 && <span className="text-caption text-rf-secondary line-through">{formatMXN(r.baseTotal)}</span>}
                      <span className="font-semibold text-rf-label">{formatMXN(r.total)}</span>
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </FormSection>
      </div>

      {/* ── Entrega ── */}
      <ListGroup
        header="Entrega"
        footer={errors.allowPickup ?? 'Tu cliente elige al apartar. Puedes activar las dos.'}
      >
        <ToggleRow
          id="art-pickup"
          icon={MapPin}
          title="Recoger en persona"
          description="El cliente pasa por su artículo."
          checked={allowPickup}
          onCheckedChange={setAllowPickup}
        />
        {allowPickup && (
          <div className="px-4 py-3">
            <Label htmlFor="art-pickup-info">Dónde y cuándo (opcional)</Label>
            <Textarea
              id="art-pickup-info"
              rows={2}
              maxLength={300}
              value={pickupInfo}
              placeholder="Local en Av. Juárez 120, de lunes a sábado de 10 a 6."
              onChange={(e) => setPickupInfo(e.target.value)}
            />
          </div>
        )}
        <ToggleRow
          id="art-shipping"
          icon={Truck}
          title="Envío a domicilio"
          description="El cliente escribe su dirección al apartar."
          checked={allowShipping}
          onCheckedChange={setAllowShipping}
        />
        {allowShipping && (
          <div className="px-4 py-3">
            <Label htmlFor="art-ship-cost">Costo de envío</Label>
            <Input
              id="art-ship-cost"
              type="number"
              inputMode="numeric"
              min={0}
              placeholder="0"
              value={shippingCost}
              onChange={(e) => setShippingCost(e.target.value)}
            />
            <p className={cn('mt-1.5 text-caption', errors.shippingCost ? 'text-rf-danger' : 'text-rf-secondary')}>
              {errors.shippingCost ?? 'Se suma al total de la compra. 0 = envío gratis.'}
            </p>
          </div>
        )}
      </ListGroup>

      {/* ── Pago ── */}
      <ListGroup header="Pago">
        <div className="px-4 py-3">
          <Label>Tiempo para pagar</Label>
          <ChoiceChips label="Tiempo para pagar" options={reserveOptions} value={reserveMinutes} onChange={setReserveMinutes} />
          <p className="mt-1.5 text-caption text-rf-secondary">
            Si no paga a tiempo, la compra se libera igual que un apartado de boletos.
          </p>
        </div>
        <ToggleRow
          id="art-all-methods"
          icon={Wallet}
          title="Todos los métodos de pago"
          description={
            siteMethods.length === 0
              ? 'Aún no tienes métodos de pago guardados (Métodos de pago).'
              : 'Desactívalo para elegir con cuáles se paga este artículo.'
          }
          checked={allMethods}
          onCheckedChange={setAllMethods}
          disabled={siteMethods.length === 0}
        />
        {!allMethods &&
          siteMethods.map((m) => (
            <ToggleRow
              key={m.id}
              id={`art-method-${m.id}`}
              title={m.bank}
              description={m.holderName ?? undefined}
              checked={methodIds.includes(m.id)}
              onCheckedChange={(on) =>
                setMethodIds((cur) => (on ? [...cur, m.id] : cur.filter((x) => x !== m.id)))
              }
            />
          ))}
      </ListGroup>
      {errors.paymentMethodIds && <p className="mt-2 px-4 text-caption text-rf-danger">{errors.paymentMethodIds}</p>}

      {/* ── Visibilidad ── */}
      <ListGroup>
        <ToggleRow
          id="art-visible"
          icon={Eye}
          title="Mostrar en mi página"
          description="Apagado: el artículo queda guardado pero nadie lo ve."
          checked={visible}
          onCheckedChange={setVisible}
        />
      </ListGroup>

      <StickyBar>
        <Button className="w-full" loading={save.isPending} loadingText="Guardando…" disabled={uploading} onClick={onSave}>
          {isEdit ? 'Guardar cambios' : 'Crear artículo'}
        </Button>
      </StickyBar>
    </div>
  );
}
