import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  createRaffleSchema,
  formatTicketNumber,
  giftTicketRange,
  totalEmissions,
  type CreateRaffleInput,
  type RaffleDTO,
} from '@bismark/shared';
import { raffleService } from '@/services/raffles';
import { riferoService } from '@/services/riferos';
import { uploadService } from '@/services/uploads';
import { useAuthStore } from '@/store/auth';
import { buildRaffleUrl, buildRaffleShareUrl } from '@/lib/site';
import { ApiError, apiAssetUrl } from '@/lib/api';
import { ImagePlus, Loader2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { PageLoader, ErrorState } from '@/components/ui/misc';
import { FormSection, Field } from '@/components/ui/form-section';
import { RichTextEditor } from '@/components/ui/rich-text';
import { StickyBar, ChoiceChips } from '@/components/owner/PanelKit';
import { ToggleRow } from '@/components/owner/List';
import { cn } from '@/lib/cn';
import { toast } from 'sonner';

const MAX_IMAGES = 8;

// Atajos de tiempo de apartado (igual que en Configuración).
const RESERVE_PRESETS = [
  { label: '1 hora', minutes: 60 },
  { label: '6 horas', minutes: 360 },
  { label: '24 horas', minutes: 1440 },
  { label: '3 días', minutes: 4320 },
];
function humanReserve(min: number): string {
  if (!min || Number.isNaN(min)) return '';
  if (min < 60) return `${min} min`;
  if (min < 1440) {
    const h = Math.round((min / 60) * 10) / 10;
    return `${h} hora${h === 1 ? '' : 's'}`;
  }
  const d = Math.round((min / 1440) * 10) / 10;
  return `${d} día${d === 1 ? '' : 's'}`;
}

const STEPS = [
  { title: 'Tu rifa', desc: 'El nombre, el premio y lo que verán tus compradores.' },
  { title: 'Boletos y precio', desc: 'Cuántos boletos vendes, a qué precio y cómo se numeran.' },
  { title: 'Imágenes del premio', desc: 'Sube fotos. La primera será la principal.' },
  { title: 'Sorteo y pago', desc: 'La fecha del sorteo, las condiciones y cómo te pagan.' },
];

const STEP_FIELDS: (keyof CreateRaffleInput)[][] = [
  ['title', 'prize', 'description'],
  ['ticketPrice', 'totalTickets', 'ticketFormat', 'ticketStart', 'opportunities', 'maxTicketsPerOrder'],
  [],
  ['terms', 'paymentInstructions', 'priceListRows', 'reserveMinutes'],
];

function localToIso(local: string): string {
  if (!local) return '';
  const d = new Date(local);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString();
}
function isoToLocal(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function RaffleForm() {
  const { id } = useParams<{ id: string }>();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [step, setStep] = useState(0);
  const topRef = useRef<HTMLDivElement>(null);
  const [images, setImages] = useState<string[]>([]);
  // Progreso de subida visible: "Subiendo 2 de 3…" en vez de un spinner mudo.
  const [uploadProgress, setUploadProgress] = useState<{ done: number; total: number } | null>(null);
  const uploading = uploadProgress !== null;
  const [drawLocal, setDrawLocal] = useState('');
  const [drawError, setDrawError] = useState<string | undefined>(undefined);
  // Rifa recién creada → pantalla de éxito (publicar / ver / compartir).
  const [created, setCreated] = useState<RaffleDTO | null>(null);
  const slug = useAuthStore((s) => s.user?.slug) ?? undefined;

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    watch,
    trigger,
    formState: { errors },
  } = useForm<CreateRaffleInput>({
    resolver: zodResolver(createRaffleSchema),
    defaultValues: {
      title: '',
      description: '',
      prize: '',
      ticketPrice: 50,
      totalTickets: 100,
      ticketFormat: 3,
      ticketStart: 1,
      opportunities: 1,
      allowWinnerPublication: true,
      useDigitalDraw: false,
      showCountdown: true,
      manualSelection: true,
      comingSoon: false,
      priceListRows: 10,
      images: [],
    },
  });

  const {
    data: existing,
    isLoading: loadingRaffle,
    isError: raffleError,
    refetch: refetchRaffle,
    isFetching: fetchingRaffle,
  } = useQuery({
    queryKey: ['raffle', id],
    queryFn: () => raffleService.get(id as string),
    enabled: isEdit,
  });

  // Perfil: para que una rifa NUEVA arranque con el tiempo de apartado por defecto
  // del rifero (no un valor fijo). Comparte caché con Configuración.
  const profileQuery = useQuery({ queryKey: ['rifero-me'], queryFn: riferoService.me, staleTime: 60_000 });
  const reserveInit = useRef(false);
  useEffect(() => {
    if (isEdit || reserveInit.current) return;
    const def = profileQuery.data?.profile.defaultReserveMinutes;
    if (def != null) {
      setValue('reserveMinutes', def);
      reserveInit.current = true;
    }
  }, [isEdit, profileQuery.data, setValue]);

  useEffect(() => {
    if (!existing?.raffle) return;
    const r: RaffleDTO = existing.raffle;
    reset({
      title: r.title,
      description: r.description ?? '',
      prize: r.prize ?? '',
      ticketPrice: r.ticketPrice,
      totalTickets: r.totalTickets,
      ticketFormat: r.ticketFormat,
      ticketStart: r.ticketStart,
      opportunities: r.opportunities,
      maxTicketsPerOrder: r.maxTicketsPerOrder ?? undefined,
      terms: r.terms ?? '',
      paymentInstructions: r.paymentInstructions ?? '',
      reserveMinutes: r.reserveMinutes,
      allowWinnerPublication: r.allowWinnerPublication,
      useDigitalDraw: r.useDigitalDraw,
      showCountdown: r.showCountdown,
      manualSelection: r.manualSelection,
      comingSoon: r.comingSoon,
      priceListRows: r.priceListRows,
      images: r.images.map((img) => img.url),
    });
    setImages(r.images.map((img) => img.url));
    setDrawLocal(isoToLocal(r.drawDate));
  }, [existing, reset]);

  // Al cambiar de paso, volver al inicio del asistente. En el primer render no:
  // la pantalla ya abre arriba, con su título grande a la vista.
  const prevStep = useRef(step);
  useEffect(() => {
    if (prevStep.current === step) return;
    prevStep.current = step;
    topRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, [step]);

  const ticketFormat = Number(watch('ticketFormat')) || 3;
  const ticketStart = Number(watch('ticketStart')) || 0;
  const totalTicketsW = Number(watch('totalTickets')) || 0;
  const opportunities = Number(watch('opportunities')) || 1;

  // Resumen de emisiones y rangos manual/regalo (explicación dinámica del campo).
  const emissions = totalEmissions(totalTicketsW, opportunities);
  const giftRange = giftTicketRange(ticketStart, totalTicketsW, opportunities);
  const manualRangeText =
    totalTicketsW > 0
      ? `${formatTicketNumber(ticketStart, ticketFormat)} - ${formatTicketNumber(ticketStart + totalTicketsW - 1, ticketFormat)}`
      : '—';
  const giftRangeText = giftRange
    ? `${formatTicketNumber(giftRange.start, ticketFormat)} - ${formatTicketNumber(giftRange.end, ticketFormat)}`
    : null;
  // Si la rifa ya tiene boletos comprometidos, no se puede cambiar oportunidades.
  const raffleHasOrders = isEdit && !!existing?.raffle && existing.raffle.soldCount + existing.raffle.reservedCount > 0;

  const save = useMutation({
    mutationFn: (input: CreateRaffleInput) =>
      isEdit ? raffleService.update(id as string, input) : raffleService.create(input),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['raffles'] });
      if (isEdit) {
        toast.success('Rifa actualizada');
        void queryClient.invalidateQueries({ queryKey: ['raffle', id] });
        navigate('/admin/rifas');
        return;
      }
      // Al crear: pantalla de éxito con el siguiente paso claro (publicar).
      setCreated(res.raffle);
    },
    onError: (e) => {
      toast.error(e instanceof ApiError ? e.message : 'No se pudo guardar la rifa');
    },
  });

  const publishNow = useMutation({
    mutationFn: (raffleId: string) => raffleService.publish(raffleId),
    onSuccess: (res) => {
      toast.success('¡Publicada! Tu rifa ya está visible para tus compradores.');
      setCreated(res.raffle);
      void queryClient.invalidateQueries({ queryKey: ['raffles'] });
    },
    onError: (e) => {
      if (e instanceof ApiError && e.status === 402) {
        toast.error(e.message, { description: 'Activa un plan para publicar tus rifas.' });
        return;
      }
      toast.error(e instanceof ApiError ? e.message : 'No se pudo publicar la rifa');
    },
  });

  const shareCreated = () => {
    if (!created || !slug) return;
    const url = buildRaffleShareUrl(slug, created.eventNumber);
    if (navigator.share) {
      void navigator.share({ title: created.title, text: `Participa en mi rifa "${created.title}": ${url}`, url }).catch(() => {});
      return;
    }
    navigator.clipboard
      .writeText(url)
      .then(() => toast.success('Link copiado. ¡Compártelo!'))
      .catch(() => toast.error('No se pudo copiar el link'));
  };

  // Guardado MANUAL: solo se dispara al tocar el botón "Guardar cambios" (ver
  // abajo). El <form> nunca se autoenvía, así que llegar al último paso (la
  // fecha) ya no guarda ni saca al usuario antes de tiempo.
  const submitForm = handleSubmit((values) => {
    // La fecha del sorteo es obligatoria: de ella depende la cuenta regresiva.
    if (!drawLocal) {
      setDrawError('Indica la fecha y hora del sorteo.');
      setStep(STEPS.length - 1);
      return;
    }
    save.mutate({
      ...values,
      drawDate: localToIso(drawLocal),
      images,
    });
  });

  const next = async () => {
    const ok = await trigger(STEP_FIELDS[step]);
    if (ok) {
      setStep((s) => Math.min(s + 1, STEPS.length - 1));
    } else {
      toast.error('Revisa los campos marcados en rojo para continuar.');
    }
  };
  const back = () => {
    if (step === 0) navigate('/admin/rifas');
    else setStep((s) => s - 1);
  };

  async function handleFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    const remaining = MAX_IMAGES - images.length;
    if (remaining <= 0) {
      toast.error(`Máximo ${MAX_IMAGES} imágenes.`);
      return;
    }
    const queue = Array.from(files).slice(0, remaining);
    setUploadProgress({ done: 0, total: queue.length });
    try {
      const urls: string[] = [];
      for (const [i, file] of queue.entries()) {
        const res = await uploadService.image(file, 'prizes');
        urls.push(res.url);
        setUploadProgress({ done: i + 1, total: queue.length });
      }
      const nextImgs = [...images, ...urls];
      setImages(nextImgs);
      setValue('images', nextImgs, { shouldValidate: true });
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'No se pudieron subir las imágenes. Revisa tu conexión e inténtalo de nuevo.');
    } finally {
      setUploadProgress(null);
    }
  }
  function removeImage(url: string) {
    const nextImgs = images.filter((u) => u !== url);
    setImages(nextImgs);
    setValue('images', nextImgs, { shouldValidate: true });
  }

  if (isEdit && loadingRaffle) return <PageLoader label="Cargando rifa..." />;
  if (isEdit && raffleError && !existing) {
    return (
      <ErrorState
        title="No pudimos cargar la rifa"
        onRetry={() => void refetchRaffle()}
        retrying={fetchingRaffle}
      />
    );
  }

  // ── Pantalla de éxito tras crear: conecta crear → publicar → compartir ──
  if (created) {
    const isLive = created.status === 'PUBLISHED';
    const publicUrl = slug ? buildRaffleUrl(slug, created.eventNumber) : null;
    return (
      <div className="mx-auto max-w-xl">
        <FormSection
          title={isLive ? '¡Tu rifa está publicada! 🎉' : '¡Tu rifa está lista!'}
          description={
            isLive
              ? 'Ya es visible para tus compradores. Compártela para empezar a vender.'
              : 'Se guardó como borrador. Publícala cuando quieras que tus compradores la vean.'
          }
        >
          <div className="rounded-control bg-rf-fill px-4 py-3">
            <p className="text-caption font-semibold tabular-nums text-rf-secondary">{created.eventLabel}</p>
            <p className="text-body font-semibold text-rf-label">{created.title}</p>
          </div>

          <div className="space-y-2.5">
            {!isLive && (
              <Button
                className="w-full"
                loading={publishNow.isPending}
                loadingText="Publicando…"
                onClick={() => publishNow.mutate(created.id)}
              >
                Publicar ahora
              </Button>
            )}
            {isLive && (
              <Button className="w-full" onClick={shareCreated}>
                Compartir mi rifa
              </Button>
            )}
            {publicUrl && isLive && (
              <Button asChild variant="secondary" className="w-full">
                <a href={publicUrl} target="_blank" rel="noopener noreferrer">
                  Ver cómo se ve
                </a>
              </Button>
            )}
            <Button variant="ghost" className="w-full" onClick={() => navigate('/admin/rifas')}>
              Ir a mis rifas
            </Button>
          </div>
        </FormSection>
      </div>
    );
  }

  const exampleTicket = formatTicketNumber(ticketStart, ticketFormat);
  const progress = ((step + 1) / STEPS.length) * 100;

  return (
    <div ref={topRef} className="mx-auto max-w-xl">
      {/* Progreso del asistente (el título de pantalla ya está en el header del
          panel y el del paso lo pone la tarjeta de abajo). */}
      <div className="mb-4 flex items-center gap-3">
        <div
          className="h-1.5 flex-1 overflow-hidden rounded-full bg-rf-fill-strong"
          role="progressbar"
          aria-valuenow={step + 1}
          aria-valuemin={1}
          aria-valuemax={STEPS.length}
          aria-label="Progreso de la rifa"
        >
          <div className="rf-gem rf-gem-flat h-full rounded-full transition-[width] duration-slow ease-ios" style={{ width: `${progress}%` }} />
        </div>
        <span className="shrink-0 text-caption font-semibold tabular-nums text-rf-secondary">
          Paso {step + 1} de {STEPS.length}
        </span>
      </div>

      {/* El formulario NUNCA se envía solo: el guardado es 100% manual y solo
          ocurre al tocar "Guardar cambios". Así, avanzar al paso de la fecha no
          guarda ni redirige por accidente (ni con Enter ni con el cambio de botón). */}
      <form onSubmit={(e) => e.preventDefault()}>
        <FormSection title={STEPS[step].title} description={STEPS[step].desc}>
          {/* Paso 1: Tu rifa */}
          {step === 0 && (
            <>
              <Field label="Título de la rifa" htmlFor="title" error={errors.title?.message}>
                <Input
                  id="title"
                  placeholder="Ej. Gran rifa de la camioneta"
                  autoCapitalize="sentences"
                  enterKeyHint="next"
                  aria-invalid={!!errors.title}
                  {...register('title')}
                />
              </Field>
              <Field label="Premio" htmlFor="prize" error={errors.prize?.message}>
                <Input
                  id="prize"
                  placeholder="Ej. Camioneta 2024 0 km"
                  autoCapitalize="sentences"
                  enterKeyHint="next"
                  aria-invalid={!!errors.prize}
                  {...register('prize')}
                />
              </Field>
              <Field
                label="Descripción"
                htmlFor="description"
                hint="Aparece como cartel arriba de los boletos. Dale formato: negritas, colores, tamaño y alineación para premios, lugares y bonos."
                error={errors.description?.message}
              >
                <RichTextEditor
                  value={watch('description') ?? ''}
                  onChange={(html) => setValue('description', html, { shouldValidate: true })}
                  placeholder="Con tu boleto pagado participas por:  2º LUGAR $5,000 MXN…"
                />
              </Field>
            </>
          )}

          {/* Paso 2: Boletos y precio */}
          {step === 1 && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Precio por boleto (MXN)" htmlFor="ticketPrice" error={errors.ticketPrice?.message}>
                  <Input id="ticketPrice" type="number" inputMode="numeric" min={1} {...register('ticketPrice', { valueAsNumber: true })} />
                </Field>
                <Field
                  label="Total de boletos"
                  htmlFor="totalTickets"
                  hint={isEdit ? 'No se puede cambiar después de crear la rifa.' : undefined}
                  error={errors.totalTickets?.message}
                >
                  <Input id="totalTickets" type="number" inputMode="numeric" min={1} disabled={isEdit} {...register('totalTickets', { valueAsNumber: true })} />
                </Field>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Formato del número" htmlFor="ticketFormat" error={errors.ticketFormat?.message}>
                  {/* De 2 a 8 dígitos: hay riferos que hacen rifas de 100 boletos
                      (00-99) y otros que quieren números largos. Se puede corregir
                      mientras la rifa no tenga ventas; con la primera venta se
                      bloquea, porque cambiarlo regenera todos los boletos. */}
                  <Select
                    id="ticketFormat"
                    disabled={raffleHasOrders}
                    {...register('ticketFormat', { valueAsNumber: true })}
                  >
                    {[2, 3, 4, 5, 6, 7, 8].map((d) => (
                      <option key={d} value={d}>
                        {d} dígitos ({'0'.repeat(d - 1)}1)
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Empieza en el número" htmlFor="ticketStart" error={errors.ticketStart?.message}>
                  <Input id="ticketStart" type="number" inputMode="numeric" min={0} disabled={isEdit} {...register('ticketStart', { valueAsNumber: true })} />
                </Field>
              </div>
              <Field
                label="Máximo de boletos por compra"
                htmlFor="maxTicketsPerOrder"
                hint="Opcional. Déjalo vacío para no poner límite."
                error={errors.maxTicketsPerOrder?.message}
              >
                <Input
                  id="maxTicketsPerOrder"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  placeholder="Sin límite"
                  {...register('maxTicketsPerOrder', { setValueAs: (v) => (v === '' || v === null ? undefined : Number(v)) })}
                />
              </Field>
              <div className="rounded-control bg-rf-fill px-4 py-3 text-callout">
                <span className="text-rf-secondary">Así se verá un boleto: </span>
                <span className="font-semibold tabular-nums text-rf-label">{exampleTicket}</span>
              </div>

              {/* Oportunidades por boleto */}
              <Field
                label="Oportunidades por boleto"
                htmlFor="opportunities"
                hint={
                  raffleHasOrders
                    ? 'No se puede cambiar: esta rifa ya tiene órdenes generadas.'
                    : isEdit
                      ? 'No se puede cambiar después de crear la rifa.'
                      : 'Define cuántos números participan por cada boleto seleccionado. Si configuras 3, el cliente elige 1 boleto y el sistema le asigna 2 números de regalo automáticamente.'
                }
                error={errors.opportunities?.message}
              >
                <Input
                  id="opportunities"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={50}
                  disabled={isEdit}
                  {...register('opportunities', { valueAsNumber: true })}
                />
              </Field>

              {/* Explicación dinámica de emisiones y rangos */}
              <div
                className={cn(
                  'rounded-control px-4 py-3 text-callout',
                  opportunities > 1 ? 'bg-rf-accent/[0.08]' : 'bg-rf-fill text-rf-secondary',
                )}
              >
                {opportunities > 1 ? (
                  <>
                    <p className="text-rf-label">
                      Esta rifa tendrá{' '}
                      <strong>{totalTicketsW.toLocaleString('es-MX')}</strong> boletos seleccionables y{' '}
                      <strong>{emissions.toLocaleString('es-MX')}</strong> emisiones totales. Cada boleto comprado
                      generará{' '}
                      <strong>
                        {opportunities - 1} número{opportunities - 1 === 1 ? '' : 's'}
                      </strong>{' '}
                      de regalo.
                    </p>
                    <div className="mt-2 grid gap-1 text-caption tabular-nums">
                      <span>
                        <span className="text-rf-secondary">Rango manual:</span>{' '}
                        <strong className="font-semibold">{manualRangeText}</strong>
                      </span>
                      <span>
                        <span className="text-rf-secondary">Rango de regalo:</span>{' '}
                        <strong className="font-semibold">{giftRangeText}</strong>
                      </span>
                    </div>
                  </>
                ) : (
                  <span>Con 1 oportunidad no hay números de regalo: funciona como una rifa normal.</span>
                )}
              </div>
            </>
          )}

          {/* Paso 3: Imágenes */}
          {step === 2 && (
            <>
              <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
                {images.map((url, i) => (
                  <div key={url} className="relative aspect-square overflow-hidden rounded-control bg-rf-fill">
                    <img src={apiAssetUrl(url)} alt={`Foto ${i + 1} del premio`} loading="lazy" decoding="async" className="h-full w-full object-cover" />
                    {i === 0 && (
                      <span className="absolute bottom-1.5 left-1.5 rounded-full bg-black/60 px-2 py-0.5 text-caption font-semibold text-white">
                        Principal
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => removeImage(url)}
                      aria-label={`Quitar foto ${i + 1}`}
                      className="absolute right-0 top-0 grid h-11 w-11 place-items-center outline-none"
                    >
                      <span className="grid h-7 w-7 place-items-center rounded-full bg-black/60 text-white transition-transform active:scale-90">
                        <X className="h-4 w-4" strokeWidth={2.5} />
                      </span>
                    </button>
                  </div>
                ))}
                {images.length < MAX_IMAGES && (
                  <label
                    className={cn(
                      'rf-row grid aspect-square cursor-pointer place-items-center content-center gap-1 rounded-control bg-rf-fill px-1 text-center text-caption font-semibold text-rf-accent',
                      uploading && 'pointer-events-none opacity-60',
                    )}
                  >
                    {uploadProgress ? (
                      <Loader2 className="h-6 w-6 animate-spin text-rf-secondary" />
                    ) : (
                      <ImagePlus className="h-6 w-6" />
                    )}
                    {uploadProgress ? `Subiendo ${Math.min(uploadProgress.done + 1, uploadProgress.total)} de ${uploadProgress.total}…` : 'Agregar foto'}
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
              {errors.images && <p role="alert" className="mt-2 text-callout text-rf-danger">{errors.images.message}</p>}
              <p className="text-caption text-rf-secondary">Puedes continuar sin fotos y agregarlas después.</p>
            </>
          )}

          {/* Paso 4: Sorteo y pago */}
          {step === 3 && (
            <>
              <Field
                label="Fecha y hora del sorteo"
                htmlFor="drawDate"
                hint="Obligatoria. Con esta fecha se arma la cuenta regresiva que ven tus compradores."
                error={drawError}
              >
                <Input
                  id="drawDate"
                  type="datetime-local"
                  value={drawLocal}
                  onChange={(e) => {
                    setDrawLocal(e.target.value);
                    setDrawError(undefined);
                  }}
                />
              </Field>
              {/* Opciones de la rifa pública, agrupadas como en Ajustes. */}
              <div className="overflow-hidden rounded-control ring-1 ring-inset ring-rf-separator [&>*+*]:border-t [&>*+*]:border-rf-separator">
                {/* Mostrar/ocultar la cuenta regresiva al sorteo en la rifa pública. */}
                <ToggleRow
                  id="showCountdown"
                  title="Mostrar cuenta regresiva"
                  description="Un contador de días, horas y minutos hasta el sorteo, visible para tus compradores."
                  checked={watch('showCountdown') ?? true}
                  onCheckedChange={(v) => setValue('showCountdown', v)}
                />
                {/* "Próximamente": la rifa se anuncia en la página (foto, premio y
                    fecha) pero todavía no se pueden apartar boletos. */}
                <ToggleRow
                  id="comingSoon"
                  title="Próximamente (aún no se vende)"
                  description="La rifa se anuncia en tu página con su foto, premio y fecha, pero nadie puede apartar boletos todavía. Úsalo para crear expectativa antes de abrir la venta."
                  note={watch('comingSoon') ? 'Mientras esté activo, nadie podrá apartar boletos.' : undefined}
                  checked={watch('comingSoon') ?? false}
                  onCheckedChange={(v) => setValue('comingSoon', v)}
                />
                {/* Selección manual: apagada = la cuadrícula se oculta y el comprador
                    solo puede elegir boletos con la maquinita de la suerte. */}
                <ToggleRow
                  id="manualSelection"
                  title="Selección manual de boletos"
                  description="Activada: el comprador elige sus números en la cuadrícula. Desactivada: la cuadrícula se oculta y solo puede usar la maquinita de la suerte."
                  checked={watch('manualSelection') ?? true}
                  onCheckedChange={(v) => setValue('manualSelection', v)}
                />
              </div>
              {/* Tiempo de apartado: cuánto tiene el comprador para pagar antes de
                  que su apartado expire y los boletos se liberen. Editable por rifa. */}
              <div>
                <Label htmlFor="reserveMinutes">Tiempo para apartar (pagar)</Label>
                <p className="-mt-1 mb-3 text-caption text-rf-secondary">
                  Cuánto tiempo tiene el comprador para pagar antes de que su apartado expire y los boletos vuelvan a estar disponibles.
                </p>
                <ChoiceChips
                  label="Tiempos rápidos"
                  options={RESERVE_PRESETS.map((p) => ({ label: p.label, value: p.minutes }))}
                  value={Number(watch('reserveMinutes'))}
                  onChange={(v) => setValue('reserveMinutes', v, { shouldDirty: true })}
                />
                <Input
                  id="reserveMinutes"
                  type="number"
                  inputMode="numeric"
                  min={5}
                  max={10080}
                  enterKeyHint="next"
                  className="mt-3"
                  aria-invalid={!!errors.reserveMinutes}
                  {...register('reserveMinutes', { valueAsNumber: true })}
                />
                {(() => {
                  const eq = humanReserve(Number(watch('reserveMinutes')));
                  return eq ? (
                    <p className="mt-1.5 text-caption text-rf-secondary">
                      Ahora: <span className="font-semibold text-rf-label">{eq}</span>.
                    </p>
                  ) : null;
                })()}
                {errors.reserveMinutes && (
                  <p role="alert" className="mt-1.5 text-callout text-rf-danger">{errors.reserveMinutes.message}</p>
                )}
              </div>
              <Field
                label="Filas de la tabla de precios"
                htmlFor="priceListRows"
                hint='La lista "N boletos por $X" llega hasta esta cantidad de boletos. Por defecto 10.'
                error={errors.priceListRows?.message}
              >
                <Input
                  id="priceListRows"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={50}
                  {...register('priceListRows', { valueAsNumber: true })}
                />
              </Field>
              <Field
                label="Términos y condiciones"
                htmlFor="terms"
                hint="Aparecen al final de la rifa. Opcional."
                error={errors.terms?.message}
              >
                <Textarea id="terms" rows={3} placeholder="Reglas de la rifa, requisitos del ganador, etc." {...register('terms')} />
              </Field>
              <Field
                label="Instrucciones de pago"
                htmlFor="paymentInstructions"
                hint="Opcional. Si lo dejas vacío, se muestran tus Datos de pago (Más → Datos de pago)."
                error={errors.paymentInstructions?.message}
              >
                <Textarea id="paymentInstructions" rows={3} placeholder="Transferencia, depósito, datos de la cuenta…" {...register('paymentInstructions')} />
              </Field>
            </>
          )}
        </FormSection>

        {/* Navegación del asistente: fija para que Siguiente/Guardar siempre
            estén a la mano (en móvil, sin perseguirlos con el scroll). */}
        <StickyBar className="mt-4">
          <div className="flex items-center gap-3">
            <Button type="button" variant="ghost" onClick={back}>
              {step === 0 ? 'Cancelar' : 'Atrás'}
            </Button>
            <div className="flex-1" />
            {step < STEPS.length - 1 ? (
              <Button key="nav-next" type="button" className="min-w-[45%]" onClick={() => void next()}>
                Siguiente
              </Button>
            ) : (
              // type="button" + onClick (no submit): guarda solo con un toque
              // deliberado. La key distinta fuerza a React a montar un botón nuevo,
              // así el toque de "Siguiente" no se hereda en "Guardar".
              <Button
                key="nav-save"
                type="button"
                className="min-w-[45%]"
                loading={save.isPending}
                loadingText={isEdit ? 'Guardando…' : 'Creando…'}
                disabled={uploading}
                onClick={() => void submitForm()}
              >
                {isEdit ? 'Guardar cambios' : 'Crear rifa'}
              </Button>
            )}
          </div>
        </StickyBar>
      </form>
    </div>
  );
}
