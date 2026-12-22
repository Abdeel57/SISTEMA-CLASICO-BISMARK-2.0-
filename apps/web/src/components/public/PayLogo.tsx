import type { CSSProperties } from 'react';
import { Landmark } from 'lucide-react';
import type { CardNetwork, PayBadge } from '@bismark/shared';
import { CARD_NETWORK_LOGOS, PAY_BADGE_LOGOS, type BankTheme } from '@/lib/banks';
import { cn } from '@/lib/cn';

// Placas blancas con el logo a color de cada marca. Los logos están hechos
// para fondo claro: la placa los deja legibles sobre el degradado de cualquier
// banco (y en el tema oscuro de la página).

const FONT: CSSProperties = { fontFamily: '"Plus Jakarta Sans", system-ui, sans-serif' };

const PLATE = 'inline-flex shrink-0 items-center rounded-lg bg-white shadow-[0_1px_3px_rgba(0,0,0,0.22)]';

const SIZES = {
  md: { plate: 'h-9 gap-1.5 px-2.5', img: 'h-[22px] max-w-[132px]', text: 'text-[15px]', px: 22 },
  sm: { plate: 'h-8 gap-1 px-2', img: 'h-[18px] max-w-[104px]', text: 'text-[13px]', px: 18 },
  xs: { plate: 'h-7 gap-1 px-2', img: 'h-[15px] max-w-[72px]', text: 'text-xs', px: 15 },
} as const;
type PlateSize = keyof typeof SIZES;

function Word({ text, ink, size, style }: { text: string; ink: string; size: PlateSize; style?: CSSProperties }) {
  return (
    <span
      className={cn('max-w-[11rem] truncate font-extrabold leading-none', SIZES[size].text)}
      style={{ ...FONT, color: ink, letterSpacing: '-0.02em', ...style }}
    >
      {text}
    </span>
  );
}

/** Marca del banco o método sobre placa blanca (logo y, si hace falta, su nombre). */
export function BankPlate({ theme, size = 'md', className }: { theme: BankTheme; size?: PlateSize; className?: string }) {
  const s = SIZES[size];
  const named = !theme.logoSrc || theme.logoKind === 'symbol';
  return (
    <span className={cn(PLATE, s.plate, className)} title={theme.name}>
      {theme.logoSrc ? (
        <img
          src={theme.logoSrc}
          alt={named ? '' : theme.name}
          className={cn('w-auto object-contain', s.img)}
          style={theme.logoBoost ? { height: Math.round(s.px * theme.logoBoost) } : undefined}
          draggable={false}
        />
      ) : theme.id === 'generic' ? (
        <Landmark className="h-4 w-4" style={{ color: theme.ink }} aria-hidden />
      ) : null}
      {named && <Word text={theme.word ?? theme.name} ink={theme.ink} size={size} style={theme.wordStyle} />}
    </span>
  );
}

/** Logo de la red de la tarjeta (Visa, Mastercard, Amex, Discover). */
export function NetworkPlate({ network, size = 'xs', className }: { network: CardNetwork; size?: PlateSize; className?: string }) {
  const n = CARD_NETWORK_LOGOS[network];
  return (
    <span className={cn(PLATE, SIZES[size].plate, className)} title={n.name}>
      {n.src ? (
        <img
          src={n.src}
          alt={n.name}
          className={cn('w-auto object-contain', SIZES[size].img)}
          style={n.boost ? { height: Math.round(SIZES[size].px * n.boost) } : undefined}
          draggable={false}
        />
      ) : (
        <Word text={n.name} ink="#111" size={size} />
      )}
    </span>
  );
}

/** Insignia «Aceptamos» de una pasarela (Stripe, Klarna…). */
export function BadgePlate({ badge, size = 'sm', className }: { badge: PayBadge; size?: PlateSize; className?: string }) {
  const b = PAY_BADGE_LOGOS[badge];
  const s = SIZES[size];
  const named = !b.src || b.kind === 'symbol';
  return (
    <span className={cn(PLATE, s.plate, className)} title={b.name}>
      {b.before && <Word text={b.before} ink={b.ink} size={size} style={{ fontWeight: 700, letterSpacing: '-0.03em' }} />}
      {b.src && (
        <img
          src={b.src}
          alt={named || b.before ? '' : b.name}
          className={cn('w-auto object-contain', s.img)}
          draggable={false}
        />
      )}
      {named && <Word text={b.name} ink={b.ink} size={size} />}
      {b.before && <span className="sr-only">{b.name}</span>}
    </span>
  );
}
