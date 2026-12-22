import { useEffect, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { Ticket, Clock, ChevronDown, ArrowRight, PlayCircle, Trophy, QrCode } from 'lucide-react';
import {
  RaffleStatus,
  formatDate,
  buildWhatsappLink,
  dialCodeForCountry,
  DEFAULT_FAQS,
  DEFAULT_FAQS_EN,
  type PublicRaffleSummaryDTO,
} from '@bismark/shared';
import { useT, useMoney, useLocale } from '@/store/site';
import { apiAssetUrl } from '@/lib/api';
import { publicService, type PublicRiferoWinner } from '@/services/publicSite';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useImagesReady } from '@/hooks/useImagesReady';
import { useScrollFx } from '@/hooks/useScrollFx';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/misc';
import { BrandLoader } from '@/components/brand/BrandLoader';
import { RiferoTheme } from '@/components/brand/RiferoTheme';
import { VerifiedBadge } from '@/components/brand/VerifiedBadge';
import { FacebookIcon, InstagramIcon, TiktokIcon, WhatsappIcon } from '@/components/brand/SocialIcons';
import { PoweredBy } from '@/components/brand/PoweredBy';
import { BismarkCta } from '@/components/brand/BismarkCta';
import { LazyImage } from '@/components/public/LazyImage';
import { SafeSeal } from '@/components/public/SafeSeal';
import { ArticlesGrid } from '@/components/public/ArticlesSection';
import { SmoothLink } from '@/components/public/SmoothLink';
import { prefetchRaffle } from '@/lib/prefetchRaffle';
import { usePageReady } from '@/lib/pageTransition';
import { isIntroPlaying } from '@/lib/intro';
import { rememberReferral } from '@/lib/referral';
import { BRAND_FILL, brandFill } from '@/lib/brand';

interface Props {
  subdomain?: string;
  // Si se pasa, NO hace fetch público: renderiza con estos datos. Lo usa el panel
  // del rifero para verse a sí mismo (vista previa) aunque no tenga plan activo.
  previewData?: Awaited<ReturnType<typeof publicService.riferoBySubdomain>>;
}

const BRAND = 'var(--rifero-primary)';
const BRAND_INK = 'var(--rifero-ink)';
const BRAND_SOFT = 'color-mix(in srgb, var(--rifero-primary) 10%, transparent)';

// Precarga de las rifas: después de la presentación de entrada (~2 s).
const PREFETCH_AFTER_MS = 2200;

// Días que faltan para el sorteo (null si no hay fecha o ya pasó).
function daysToDraw(drawDate: string | null): number | null {
  if (!drawDate) return null;
  const ms = new Date(drawDate).getTime() - Date.now();
  if (ms <= 0) return null;
  return Math.ceil(ms / 86_400_000);
}

// ── Tarjeta de rifa (pensada para móvil: insignias sobre la imagen,
//    días al sorteo y precio tipo talón de boleto) ────────────────
function RafflePost({ raffle, basePath, slug }: { raffle: PublicRaffleSummaryDTO; basePath: string; slug: string }) {
  const tr = useT();
  const queryClient = useQueryClient();
  // Al acercarse al enlace (cursor, toque, foco) se baja también el mapa de boletos.
  const onIntent = () => prefetchRaffle(queryClient, slug, raffle.eventNumber, { withMap: true });
  const fmt = useMoney();
  const locale = useLocale();
  const cover = raffle.coverUrl ? apiAssetUrl(raffle.coverUrl) : null;
  const finished = raffle.status === RaffleStatus.FINISHED;
  const href = `${basePath}/e${raffle.eventNumber}`;
  const days = finished ? null : daysToDraw(raffle.drawDate);

  return (
    <article
      data-reveal="tilt"
      className="group overflow-hidden rounded-2xl border bg-card shadow-sm transition-[transform,box-shadow] duration-300 ease-out motion-safe:hover:-translate-y-1 motion-safe:hover:shadow-xl"
    >
      {/* Imagen con insignias superpuestas (sin cabecera redundante) */}
      <SmoothLink to={href} onIntent={onIntent} className="relative block overflow-hidden active:opacity-95">
        {cover ? (
          <div className="rv-media aspect-[16/9] w-full bg-muted transition-transform duration-700 ease-out motion-safe:group-hover:scale-[1.04]">
            <LazyImage src={cover} alt={raffle.title} className="h-full w-full" width={640} height={360} />
          </div>
        ) : (
          <div
            className="grid aspect-[16/9] w-full place-items-center"
            style={{ background: 'linear-gradient(135deg, var(--rifero-primary), var(--rifero-secondary))' }}
          >
            <Ticket className="h-10 w-10 text-white/60" />
          </div>
        )}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/55 to-transparent" />

        {/* "Próximamente": sello arriba, para que se distinga de un vistazo. */}
        {raffle.comingSoon && (
          <span
            className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-extrabold uppercase tracking-wide text-white shadow-md"
            style={{ background: 'rgba(0,0,0,0.7)', border: '1.5px solid rgba(255,255,255,0.55)' }}
          >
            <Clock className="h-3.5 w-3.5" />
            {tr('profile.comingSoonBadge')}
          </span>
        )}

        <div className="absolute bottom-2.5 left-3 flex items-center gap-2 text-white">
          {days !== null && !raffle.comingSoon && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-black/65 px-2.5 py-1 text-[11px] font-bold">
              <Clock className="h-3.5 w-3.5" />
              {days === 1 ? tr('profile.drawsTomorrow') : tr('profile.daysLeft', { n: days as number })}
            </span>
          )}
          {raffle.drawDate && (
            <span className="text-[11px] font-semibold text-white/85 [text-shadow:0_1px_2px_rgba(0,0,0,0.6)]">
              {formatDate(raffle.drawDate, locale)}
            </span>
          )}
        </div>
      </SmoothLink>

      {/* Cuerpo compacto: título + premio a la izquierda, precio a la derecha */}
      <div className="p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="font-display text-lg font-extrabold uppercase leading-tight tracking-tight">
              {raffle.title}
            </h3>
            {raffle.prize && <p className="mt-0.5 line-clamp-1 text-sm text-muted-foreground">{raffle.prize}</p>}
          </div>
          {/* Sin venta abierta no se muestra precio: aún puede cambiar. */}
          {!raffle.comingSoon && (
            <div className="shrink-0 text-right">
              <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                {tr('profile.perTicket')}
              </p>
              <p className="font-ticket text-2xl font-bold leading-tight" style={{ color: BRAND_INK }}>
                {fmt(raffle.ticketPrice)}
              </p>
            </div>
          )}
        </div>

        <Button
          asChild
          size="lg"
          variant={raffle.comingSoon ? 'outline' : 'default'}
          className={`mt-3.5 w-full rounded-xl font-display font-extrabold uppercase tracking-wide ${
            raffle.comingSoon ? '' : 'rf-on-brand'
          } ${finished || raffle.comingSoon ? '' : 'attn-pulse'}`}
          style={raffle.comingSoon ? { borderColor: BRAND, color: BRAND_INK } : undefined}
        >
          <SmoothLink to={href} onIntent={onIntent}>
            {tr(
              raffle.comingSoon
                ? 'profile.comingSoonCta'
                : finished
                  ? 'profile.seeResult'
                  : 'profile.buyTickets',
            )}{' '}
            <ArrowRight className="h-4 w-4" />
          </SmoothLink>
        </Button>
      </div>
    </article>
  );
}

// ── Tarjeta de ganador (oro para el 1er lugar) ──────────────────
function WinnerCard({ w }: { w: PublicRiferoWinner }) {
  const tr = useT();
  const first = w.position === 1;
  return (
    <div data-reveal="left" className="flex items-center gap-3 rounded-2xl border bg-card p-3.5 shadow-sm">
      <div
        className="grid h-12 w-12 shrink-0 place-items-center rounded-xl"
        style={
          first
            ? { background: '#fff3d6', color: '#8a5b00' }
            : { background: BRAND_SOFT, color: BRAND_INK }
        }
      >
        {first ? (
          <Trophy className="h-5 w-5" />
        ) : (
          <span className="font-display text-lg font-extrabold">{w.position}°</span>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
          {first ? tr('profile.firstPlace') : tr('profile.nthPlace', { n: w.position })} ·{' '}
          {w.eventLabel} · {w.raffleTitle}
        </p>
        <p
          className="mt-0.5 inline-block rounded-md border border-dashed px-2 py-0.5 font-ticket text-xl font-bold leading-tight"
          style={{
            color: first ? '#8a5b00' : BRAND_INK,
            borderColor: first ? '#e9c478' : 'color-mix(in srgb, var(--rifero-primary) 35%, transparent)',
          }}
        >
          {w.ticketDisplayNumber}
        </p>
        {w.prizeDescription && <p className="mt-0.5 line-clamp-1 text-sm text-muted-foreground">{w.prizeDescription}</p>}
      </div>
      {w.evidenceUrl && (
        <a
          href={apiAssetUrl(w.evidenceUrl)}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold"
          style={{ background: BRAND_SOFT, color: BRAND_INK }}
        >
          <PlayCircle className="h-4 w-4" /> {tr('profile.video')}
        </a>
      )}
    </div>
  );
}

// Convierte la mención "Verificar mis boletos" de una respuesta en enlace real
// (las respuestas personalizadas son texto plano).
function linkifyAnswer(text: string, verificarHref: string): React.ReactNode {
  const phrase = 'Verificar mis boletos';
  const idx = text.indexOf(phrase);
  if (idx === -1) return text;
  return (
    <>
      {text.slice(0, idx)}
      <Link to={verificarHref} className="font-semibold underline" style={{ color: BRAND_INK }}>
        {phrase}
      </Link>
      {text.slice(idx + phrase.length)}
    </>
  );
}

// ── Pregunta frecuente (acordeón nativo, numerado) ──────────────
function Faq({ n, q, children }: { n: number; q: string; children: React.ReactNode }) {
  return (
    <details
      data-reveal={n % 2 ? 'left' : 'right'}
      className="group rounded-2xl border bg-card px-4 py-3.5 shadow-sm transition-colors open:border-[var(--rifero-primary)]/40 [&_summary::-webkit-details-marker]:hidden">
      <summary className="flex cursor-pointer list-none items-center gap-3 font-display text-sm font-extrabold uppercase tracking-tight">
        <span className="font-ticket text-xs font-bold text-muted-foreground/50 transition-colors group-open:text-[var(--rifero-ink)]">
          {String(n).padStart(2, '0')}
        </span>
        <span className="flex-1">{q}</span>
        <ChevronDown
          className="h-5 w-5 shrink-0 transition-transform group-open:rotate-180"
          style={{ color: BRAND_INK }}
        />
      </summary>
      <div className="mt-2.5 pl-8 text-sm leading-relaxed text-muted-foreground">{children}</div>
    </details>
  );
}

// Título de sección compacto: líneas decorativas a los lados (ahorra alto y
// se siente más editorial que el título con barra debajo). Mixto (no MAYÚSCULAS)
// en Bricolage Grotesque, con un punto en el color del rifero como acento fresco.
function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <div data-reveal className="mb-4 flex items-center gap-3.5">
      <span
        className="rv-line-l h-px flex-1"
        style={{ background: 'linear-gradient(90deg, transparent, color-mix(in srgb, var(--rifero-primary) 45%, transparent))' }}
      />
      <h2 className="shrink-0 font-display text-xl font-extrabold tracking-[-0.02em] sm:text-2xl">
        {children}
        <span className="text-[var(--rifero-ink)]">.</span>
      </h2>
      <span
        className="rv-line-r h-px flex-1"
        style={{ background: 'linear-gradient(90deg, color-mix(in srgb, var(--rifero-primary) 45%, transparent), transparent)' }}
      />
    </div>
  );
}

export default function PublicRifero({ subdomain, previewData }: Props) {
  const tr = useT();
  const locale = useLocale();
  const params = useParams<{ slug: string }>();
  const slug = subdomain ?? params.slug ?? previewData?.rifero?.slug ?? '';
  // Single-tenant: el perfil vive en la raíz; todos los enlaces son absolutos.
  const basePath = '';
  const verificarHref = '/verificar';

  // Captura ?ref=CODE (link general del vendedor) para atribuir la venta luego.
  useEffect(() => {
    if (previewData) return;
    rememberReferral(new URLSearchParams(window.location.search).get('ref'));
  }, [previewData]);

  const query = useQuery({
    queryKey: ['public-rifero', slug],
    queryFn: () => publicService.riferoBySubdomain(slug),
    enabled: !!slug && !previewData,
  });
  const data = previewData ?? query.data;
  const isError = query.isError;

  useDocumentTitle(data?.rifero?.publicName ?? data?.publicName);

  // Sostener la pantalla de carga hasta que el banner (portada), el logo y las
  // portadas de TODAS las rifas estén listos, para que la página no se vea
  // "armándose" con las imágenes apareciendo de a poco. El hook tiene tope de
  // seguridad para no quedarse esperando por una imagen rota o lenta.
  const raffleCovers = (data?.rifero?.raffles ?? []).map((r) =>
    r.coverUrl ? apiAssetUrl(r.coverUrl) : null,
  );
  const heroImageUrls = [
    data?.rifero?.coverUrl ? apiAssetUrl(data.rifero.coverUrl) : null,
    data?.rifero?.logoUrl ? apiAssetUrl(data.rifero.logoUrl) : null,
    ...raffleCovers,
  ];
  const imagesReady = useImagesReady(heroImageUrls);

  // Llegando con un ancla (#articulos desde "Cambiar artículo", #rifas): baja a
  // esa sección cuando la página ya se pintó (la navegación interna no lo hace sola).
  const pageReady = !!data?.rifero && (!!previewData || imagesReady);
  useEffect(() => {
    if (!pageReady) return;
    const id = window.location.hash.slice(1);
    if (!id) return;
    const t = window.setTimeout(() => document.getElementById(id)?.scrollIntoView({ block: 'start' }), 60);
    return () => window.clearTimeout(t);
  }, [pageReady]);

  // Efectos al deslizar (entrada escalonada, parallax de la portada y barra de
  // progreso). No en la vista previa del panel: ahí la página vive dentro de otra.
  const fxRef = useRef<HTMLDivElement>(null);
  useScrollFx(fxRef, pageReady && !previewData);

  // Transición desde otra página: ya hay contenido que mostrar.
  usePageReady(pageReady || isError || (!!data && !data.rifero));

  // Con la página ya pintada y el navegador libre, se precargan las rifas
  // (código, datos e imágenes): al tocar una, entra sin pantalla de carga.
  // Espera a que termine la intro y la presentación de entrada: descargar y
  // decodificar imágenes en ese momento le robaba cuadros a la animación en
  // el teléfono.
  const queryClient = useQueryClient();
  const raffleEvents = (data?.rifero?.raffles ?? []).slice(0, 4).map((r) => r.eventNumber).join(',');
  useEffect(() => {
    if (!pageReady || previewData || !raffleEvents) return;
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
    let timer = 0;
    let idle = 0;
    let scheduled = false;
    const run = () => raffleEvents.split(',').forEach((n) => prefetchRaffle(queryClient, slug, Number(n)));
    const schedule = () => {
      if (scheduled) return;
      scheduled = true;
      document.removeEventListener('bismark-intro:done', schedule);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (w.requestIdleCallback) idle = w.requestIdleCallback(run, { timeout: 2500 });
        else run();
      }, PREFETCH_AFTER_MS);
    };
    if (isIntroPlaying()) {
      document.addEventListener('bismark-intro:done', schedule);
      timer = window.setTimeout(schedule, 9500); // por si la intro se quita sin avisar
    } else schedule();
    return () => {
      document.removeEventListener('bismark-intro:done', schedule);
      window.clearTimeout(timer);
      if (idle) window.cancelIdleCallback?.(idle);
    };
  }, [pageReady, previewData, raffleEvents, queryClient, slug]);

  if (!previewData && query.isLoading) {
    return <BrandLoader />;
  }

  if (isError || !data || data.active === false || !data.rifero) {
    return (
      <div className="grid min-h-screen place-items-center bg-background px-6">
        <div className="max-w-sm text-center">
          <div className="mx-auto mb-5 grid h-16 w-16 place-items-center rounded-2xl bg-muted">
            <Clock className="h-8 w-8 text-muted-foreground" />
          </div>
          <h1 className="text-2xl font-extrabold">{tr('profile.inactiveTitle')}</h1>
          <p className="mt-2 text-muted-foreground">
            {data?.publicName ? `${data.publicName} ` : ''}
            {tr('profile.inactiveBody')}
          </p>
          <div className="mt-8">
            <PoweredBy />
          </div>
        </div>
      </div>
    );
  }

  // Datos listos pero faltan las imágenes clave: seguimos en la pantalla de carga
  // (salvo en la vista previa del panel, que debe sentirse instantánea).
  if (!previewData && !imagesReady) {
    return <BrandLoader />;
  }

  const rifero = data.rifero;
  const winners = data.winners ?? [];
  const cover = rifero.coverUrl ? apiAssetUrl(rifero.coverUrl) : null;
  const logo = rifero.logoUrl ? apiAssetUrl(rifero.logoUrl) : null;
  // Foto de perfil (estilo FB), ajustable desde Apariencia, con tope para no romper el layout.
  const photoPx = Math.min(Math.round((120 * (rifero.logoScale ?? 100)) / 100), 168);

  // Las rifas "próximamente" se anuncian aparte: no compiten con las que sí se
  // pueden comprar ahora (si no, el comprador toca una que no está a la venta).
  const active = rifero.raffles.filter((r) => r.status === RaffleStatus.PUBLISHED && !r.comingSoon);
  const comingSoon = rifero.raffles.filter((r) => r.status === RaffleStatus.PUBLISHED && r.comingSoon);
  const finished = rifero.raffles.filter((r) => r.status === RaffleStatus.FINISHED);
  // Artículos a la venta: dan boletos de regalo en una de las rifas con venta abierta.
  const articles = rifero.articles ?? [];
  // FAQ personalizadas del rifero; si no ha guardado las suyas, las de fábrica.
  const faqs =
    rifero.faqs && rifero.faqs.length > 0 ? rifero.faqs : locale === 'en' ? DEFAULT_FAQS_EN : DEFAULT_FAQS;

  // WhatsApp de contacto: lada según el país del número (México/USA) y saludo
  // personalizado si el rifero dijo quién atiende ("¡Hola, Karen!").
  const waDial = dialCodeForCountry(rifero.whatsappCountry);
  const waMessage = rifero.whatsappName
    ? `¡Hola, *${rifero.whatsappName}*! 👋\n\nVi la página de *${rifero.publicName}* y tengo una pregunta. 🎟️`
    : `¡Hola *${rifero.publicName}*! 👋\n\nVi tu página de rifas y tengo una pregunta. 🎟️`;

  return (
    <RiferoTheme primaryColor={rifero.primaryColor} secondaryColor={rifero.secondaryColor} metallic={rifero.brandMetallic}>
      {/* Fondo OPACO: RiferoTheme pinta <html>/<body> con el color del rifero
          (franja de estado del teléfono); un fondo translúcido lo dejaría ver. */}
      <div ref={fxRef} className="min-h-screen bg-background">
        {/* Hilo de progreso de lectura (solo con efectos activos). */}
        {!previewData && <div aria-hidden data-scroll-progress className="fx-progress" style={{ background: BRAND_FILL }} />}

        {/* ── Portada (banner) ── Al deslizar se queda atrás (parallax) y al
            cargar entra enfocándose, como una cámara. */}
        <div className="relative h-44 w-full overflow-hidden sm:h-56 lg:h-64">
          <div data-parallax="0.4" className="absolute inset-0">
            <div data-reveal="cover" className="h-full w-full">
              {cover ? (
                <LazyImage src={cover} alt="" className="h-full w-full" loading="eager" />
              ) : (
                <div
                  className="relative h-full w-full"
                  style={{ background: 'linear-gradient(135deg, var(--rifero-primary), var(--rifero-secondary))' }}
                >
                  {/* Textura para que la portada sin imagen no se vea vacía */}
                  <div className="grain absolute inset-0 opacity-25" />
                  <div
                    className="absolute inset-0 opacity-[0.12]"
                    style={{
                      backgroundImage: 'radial-gradient(circle, #fff 1.2px, transparent 1.2px)',
                      backgroundSize: '26px 26px',
                    }}
                  />
                  <div className="absolute -top-24 left-1/2 h-80 w-[44rem] -translate-x-1/2 rounded-full bg-white/15 blur-[110px]" />
                </div>
              )}
            </div>
          </div>
          <div className="absolute inset-0 bg-gradient-to-t from-black/45 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 h-1.5" style={{ background: BRAND_FILL }} />
        </div>

        <div className="mx-auto max-w-2xl px-4 pb-14 lg:max-w-5xl">
          {/* ── Encabezado de perfil: centrado en móvil, tarjeta horizontal en desktop ── */}
          {/* relative z-10: la tarjeta sube sobre la portada y debe pintar encima de sus overlays absolutos */}
          <div className="relative z-10 lg:-mt-12 lg:rounded-3xl lg:border lg:bg-card lg:px-8 lg:pb-6 lg:shadow-xl">
            <div className="flex flex-col items-center lg:flex-row lg:items-end lg:gap-6">
              {/* Foto de perfil (sobre la portada / sobre la tarjeta) */}
              <div
                className="flex shrink-0 justify-center"
                style={{ ['--av-mt' as string]: `${-photoPx / 2}px` }}
              >
                <div data-reveal="pop" className="relative mt-[var(--av-mt)] lg:mt-[var(--av-mt)]">
                  <div
                    className="overflow-hidden rounded-full border-4 border-background bg-card shadow-xl"
                    style={{
                      height: photoPx,
                      width: photoPx,
                      boxShadow: rifero.logoGlow
                        ? '0 0 0 4px hsl(var(--background)), 0 0 0 7px color-mix(in srgb, var(--rifero-primary) 70%, transparent), 0 0 30px 8px color-mix(in srgb, var(--rifero-primary) 60%, transparent), 0 12px 28px rgba(0,0,0,0.25)'
                        : undefined,
                    }}
                  >
                    {logo ? (
                      <img src={logo} alt={rifero.publicName} className="h-full w-full object-contain" />
                    ) : (
                      <div
                        className="grid h-full w-full place-items-center font-black text-white"
                        style={{ ...brandFill, fontSize: Math.round(photoPx * 0.38) }}
                      >
                        {rifero.publicName.charAt(0).toUpperCase()}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Nombre + bio + redes */}
              <div className="mt-3 min-w-0 flex-1 text-center lg:mt-0 lg:pb-1 lg:text-left">
                <h1 data-reveal className="flex items-center justify-center gap-1.5 font-display text-2xl font-extrabold tracking-tight sm:text-3xl lg:justify-start">
                  {rifero.publicName}
                  {rifero.verified && <VerifiedBadge size={22} />}
                </h1>
                {rifero.description && (
                  <p
                    data-reveal
                    className="mx-auto mt-2 max-w-md whitespace-pre-line text-sm leading-relaxed text-muted-foreground lg:mx-0"
                  >
                    {rifero.description}
                  </p>
                )}

                {/* Insignias del rifero (stats compactas; oculta las que van en 0) */}
                {(() => {
                  const chips = [
                    {
                      value: active.length,
                      label: tr(active.length === 1 ? 'profile.available' : 'profile.availablePlural'),
                    },
                    {
                      value: finished.length,
                      label: tr(finished.length === 1 ? 'profile.drawDone' : 'profile.drawsDone'),
                    },
                    { value: winners.length, label: tr(winners.length === 1 ? 'profile.winner' : 'profile.winners') },
                  ].filter((c) => c.value > 0);
                  if (chips.length === 0) return null;
                  return (
                    <div className="mt-2.5 flex flex-wrap items-center justify-center gap-1.5 lg:justify-start">
                      {chips.map((c) => (
                        <span
                          key={c.label}
                          data-reveal="zoom"
                          className="inline-flex items-center gap-1 rounded-full border bg-card px-2.5 py-1 text-[11px] font-semibold text-muted-foreground shadow-sm"
                        >
                          <strong className="font-ticket text-xs font-bold" style={{ color: BRAND_INK }}>
                            {c.value}
                          </strong>
                          {c.label}
                        </span>
                      ))}
                    </div>
                  );
                })()}

                {/* Redes (logos oficiales) */}
                <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2.5 lg:justify-start">
                  {rifero.facebook && (
                    <a
                      href={rifero.facebook}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label="Facebook"
                      data-reveal="zoom"
                      className="grid h-11 w-11 place-items-center rounded-full border bg-card text-[#1877F2] shadow-sm transition-transform hover:-translate-y-0.5"
                    >
                      <FacebookIcon className="h-[22px] w-[22px]" />
                    </a>
                  )}
                  {rifero.instagram && (
                    <a
                      href={rifero.instagram}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label="Instagram"
                      data-reveal="zoom"
                      className="grid h-11 w-11 place-items-center rounded-full border bg-card shadow-sm transition-transform hover:-translate-y-0.5"
                    >
                      <InstagramIcon className="h-[22px] w-[22px]" />
                    </a>
                  )}
                  {rifero.tiktok && (
                    <a
                      href={rifero.tiktok}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label="TikTok"
                      data-reveal="zoom"
                      className="grid h-11 w-11 place-items-center rounded-full border bg-card text-foreground shadow-sm transition-transform hover:-translate-y-0.5"
                    >
                      <TiktokIcon className="h-[21px] w-[21px]" />
                    </a>
                  )}
                  {rifero.whatsapp && (
                    <a
                      href={buildWhatsappLink(rifero.whatsapp, waMessage, waDial)}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-reveal="zoom"
                      className="inline-flex h-11 items-center gap-2 rounded-full bg-[#25D366] px-4 font-bold text-white shadow-sm transition-transform hover:-translate-y-0.5 lg:hidden"
                    >
                      <WhatsappIcon className="h-5 w-5" />
                      {rifero.whatsappName ? `WhatsApp · ${rifero.whatsappName}` : 'WhatsApp'}
                    </a>
                  )}
                </div>
              </div>

              {/* Acciones (solo desktop): CTA primario + WhatsApp */}
              <div data-reveal="right" className="hidden shrink-0 flex-col items-stretch gap-2.5 lg:flex lg:pb-1">
                {active.length > 0 && (
                  <Button
                    asChild
                    size="lg"
                    className="rounded-full font-display font-extrabold uppercase tracking-wide text-white"
                    style={brandFill}
                  >
                    <a
                      href="#rifas"
                      onClick={(e) => {
                        // Bajada suave hasta las rifas (sin brinco), salvo con "reducir movimiento".
                        const target = document.getElementById('rifas');
                        if (!target) return;
                        e.preventDefault();
                        const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
                        target.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
                      }}
                    >
                      {tr('profile.seeRaffles')} <ChevronDown className="h-4 w-4" />
                    </a>
                  </Button>
                )}
                {rifero.whatsapp && (
                  <a
                    href={buildWhatsappLink(rifero.whatsapp, waMessage, waDial)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-[#25D366] px-5 font-bold text-white shadow-sm transition-transform hover:-translate-y-0.5"
                  >
                    <WhatsappIcon className="h-5 w-5" />
                    {rifero.whatsappName ? `WhatsApp · ${rifero.whatsappName}` : 'WhatsApp'}
                  </a>
                )}
              </div>
            </div>

          </div>

          {/* ── Rifas disponibles (feed) ── Sin título visible: la página ya
              dice de qué es; el título queda solo para lectores de pantalla. */}
          <section id="rifas" aria-labelledby="rifas-title" className="mt-8 scroll-mt-6 lg:mt-12">
            <h2 id="rifas-title" className="sr-only">
              {tr('profile.availableRaffles')}
            </h2>
            {active.length > 0 ? (
              <div className={active.length > 1 ? 'grid gap-4 lg:grid-cols-2 lg:gap-5' : 'mx-auto grid max-w-xl gap-4'}>
                {active.map((r) => (
                  <RafflePost key={r.id} raffle={r} basePath={basePath} slug={slug} />
                ))}
              </div>
            ) : (
              <div data-reveal>
                <EmptyState
                  icon={<Ticket className="h-10 w-10" />}
                  title={tr('profile.emptyTitle')}
                  description={tr('profile.emptyDesc')}
                />
              </div>
            )}
          </section>

          {/* ── Artículos a la venta (regalan boletos para una rifa abierta) ── */}
          {articles.length > 0 && (
            <section id="articulos" aria-labelledby="articulos-title" className="mt-10 scroll-mt-6 lg:mt-14">
              <h2 id="articulos-title" className="sr-only">
                {tr('articles.title')}
              </h2>
              <ArticlesGrid articles={articles} raffles={active} />
            </section>
          )}

          {/* ── Próximamente (anunciadas, todavía sin venta) ── */}
          {comingSoon.length > 0 && (
            <section className="mt-10 lg:mt-14">
              <SectionTitle>{tr('profile.comingSoonSection')}</SectionTitle>
              <div className={comingSoon.length > 1 ? 'grid gap-4 lg:grid-cols-2 lg:gap-5' : 'mx-auto grid max-w-xl gap-4'}>
                {comingSoon.map((r) => (
                  <RafflePost key={r.id} raffle={r} basePath={basePath} slug={slug} />
                ))}
              </div>
            </section>
          )}

          {/* ── Sorteos realizados (rifas finalizadas: ver resultado) ── */}
          {finished.length > 0 && (
            <section className="mt-10 lg:mt-14">
              <SectionTitle>{tr('profile.pastRaffles')}</SectionTitle>
              <div className={finished.length > 1 ? 'grid gap-4 lg:grid-cols-2 lg:gap-5' : 'mx-auto grid max-w-xl gap-4'}>
                {finished.map((r) => (
                  <RafflePost key={r.id} raffle={r} basePath={basePath} slug={slug} />
                ))}
              </div>
            </section>
          )}

          {/* ── Ganadores ── */}
          {winners.length > 0 && (
            <section className="mt-10 lg:mt-14">
              <SectionTitle>{tr('profile.winnersTitle')}</SectionTitle>
              <div className={winners.length > 1 ? 'grid gap-3 lg:grid-cols-2' : 'mx-auto grid max-w-xl gap-3'}>
                {winners.map((w) => (
                  <WinnerCard key={w.id} w={w} />
                ))}
              </div>
            </section>
          )}

          {/* ── Preguntas frecuentes (personalizables desde el admin) ── */}
          {faqs.length > 0 && (
            <section className="mx-auto mt-10 max-w-3xl lg:mt-14">
              <SectionTitle>{tr('profile.faq')}</SectionTitle>
              <div className="grid gap-2.5">
                {faqs.map((f, i) => (
                  <Faq key={`${i}-${f.q}`} n={i + 1} q={f.q}>
                    {linkifyAnswer(f.a, verificarHref)}
                  </Faq>
                ))}
              </div>
            </section>
          )}

          {/* ── Cierre de confianza ── */}
          <footer className="mx-auto mt-14 max-w-3xl">
            <div
              data-reveal="zoom"
              className="relative overflow-hidden rounded-2xl border bg-card px-6 py-7 text-center shadow-sm sm:px-10"
            >
              {/* Hairline superior en el color del rifero (mismo lenguaje que los títulos de sección) */}
              <span
                aria-hidden
                className="absolute inset-x-0 top-0 h-[3px]"
                style={{
                  background:
                    'linear-gradient(90deg, transparent, color-mix(in srgb, var(--rifero-primary) 70%, transparent), transparent)',
                }}
              />

              <div
                className="mx-auto grid h-12 w-12 place-items-center rounded-xl"
                style={{ background: BRAND_SOFT, color: BRAND_INK }}
              >
                <QrCode className="h-6 w-6" />
              </div>

              <h2 className="mt-3 font-display text-lg font-extrabold tracking-[-0.02em] sm:text-xl">
                {tr('profile.trustTitle')}
                <span className="text-[var(--rifero-ink)]">.</span>
              </h2>
              <p className="mx-auto mt-1 max-w-md text-sm leading-relaxed text-muted-foreground">
                {tr('profile.trustDesc')}
              </p>

              <Button
                asChild
                size="lg"
                className="mt-4 rounded-full font-display font-extrabold uppercase tracking-wide text-white"
                style={brandFill}
              >
                <Link to={verificarHref}>
                  {tr('profile.verifyTickets')} <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>

              {rifero.verified && (
                <p className="mt-4 flex items-center justify-center gap-1.5 text-xs font-bold" style={{ color: BRAND_INK }}>
                  <VerifiedBadge size={15} /> {tr('profile.verifiedOrganizer')}
                </p>
              )}
            </div>
          </footer>
        </div>

        {/* ── Cierre de marca: banda a todo el ancho que desconecta de la rifa ── */}
        <div data-reveal="fade">
          <BismarkCta />
        </div>
      </div>
      <SafeSeal />
    </RiferoTheme>
  );
}

