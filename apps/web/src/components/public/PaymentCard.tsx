import type { PaymentMethodDTO } from '@bismark/shared';
import { BankCard } from '@/components/public/BankCard';
import { BadgePlate } from '@/components/public/PayLogo';
import { isPayBadge } from '@/lib/banks';
import { useT } from '@/store/site';

// Datos de pago del rifero (mismo shape en lookup, en la rifa y en el boleto).
export interface PaymentInfo {
  holderName: string | null;
  bank: string | null;
  clabe: string | null;
  cardNumber: string | null;
  concept: string | null;
  instructions: string | null;
  whatsapp: string | null;
  /** Varios métodos (tarjetas por banco). Si falta, se sintetiza uno con los campos planos. */
  methods?: PaymentMethodDTO[];
  /** Insignias «Aceptamos» (Stripe, Klarna…): solo informan, no cobran. */
  badges?: string[];
}

const badgesOf = (p: PaymentInfo) => (p.badges ?? []).filter(isPayBadge);

export const paymentHasData = (p: PaymentInfo): boolean =>
  !!(
    p.methods?.length ||
    p.holderName ||
    p.bank ||
    p.clabe ||
    p.cardNumber ||
    p.concept ||
    p.instructions ||
    badgesOf(p).length
  );

// Lista de métodos a mostrar: los del rifero o, como compatibilidad, uno armado
// con los campos planos legados.
function methodsOf(p: PaymentInfo): PaymentMethodDTO[] {
  if (p.methods && p.methods.length > 0) return p.methods;
  if (p.holderName || p.bank || p.clabe || p.cardNumber) {
    return [
      {
        id: 'flat',
        bank: p.bank ?? 'Transferencia',
        holderName: p.holderName,
        clabe: p.clabe,
        cardNumber: p.cardNumber,
        concept: p.concept,
        instructions: null,
      },
    ];
  }
  return [];
}

// Métodos de pago del rifero como tarjetas bancarias (tematizadas por banco) y,
// debajo, las insignias «Aceptamos» que haya marcado.
export function PaymentCard({ pay }: { pay: PaymentInfo }) {
  const tr = useT();
  if (!paymentHasData(pay)) return null;
  const methods = methodsOf(pay);
  const badges = badgesOf(pay);

  return (
    <div className="space-y-3.5">
      {methods.map((m) => (
        <BankCard key={m.id} method={m} />
      ))}

      {badges.length > 0 && (
        <div className="rounded-xl bg-muted/50 px-4 py-3">
          <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            {tr(methods.length > 0 ? 'pay.accepts' : 'pay.acceptsOnly')}
          </p>
          <ul className="mt-2 flex flex-wrap gap-2">
            {badges.map((b) => (
              <li key={b}>
                <BadgePlate badge={b} />
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{tr('pay.acceptsHint')}</p>
        </div>
      )}

      {pay.instructions && (
        <p className="whitespace-pre-line rounded-xl bg-muted/50 px-4 py-3 text-xs leading-relaxed text-muted-foreground">
          {pay.instructions}
        </p>
      )}
    </div>
  );
}
