import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Upload, Clock, CheckCircle2, Loader2, WifiOff } from 'lucide-react';
import {
  timeRemaining,
  waReserveMessage,
  waProofMessage,
  dialCodeForCountry,
  articleWaLines,
  type DigitalTicketDTO,
} from '@bismark/shared';
import { useT, useMoney, useLocale } from '@/store/site';
import { prepareProofFile, isValidProof, PROOF_ACCEPT } from '@/lib/proofFile';
import { ApiError } from '@/lib/api';
import { publicService } from '@/services/publicSite';
import { WhatsAppButton } from '@/components/brand/WhatsAppButton';
import { PaymentCard, paymentHasData } from '@/components/public/PaymentCard';
import { toast } from 'sonner';

// Sección de pago bajo el boleto: resumen (cuánto pagar), datos del rifero y
// subir comprobante. Pensada para personas mayores: texto y botones grandes.
// `methodsId` / `uploadId` permiten anclar los botones "MÉTODOS DE PAGO" y
// "SUBE TU PAGO AQUÍ" de la barra superior a sus secciones.
export function PaymentSection({
  ticket,
  offline,
  methodsId = 'metodos-de-pago',
  uploadId = 'sube-tu-pago',
}: {
  ticket: DigitalTicketDTO;
  offline: boolean;
  methodsId?: string;
  uploadId?: string;
}) {
  const tr = useT();
  const fmt = useMoney();
  const locale = useLocale();
  // Boletos digitales viejos en caché podrían no traer los campos de pago.
  if (!ticket.orderCode) return null;

  const count = ticket.ticketNumbers.length;
  const pay = ticket.paymentProfile;

  if (ticket.status === 'PAID') {
    return (
      <div className="mt-5 flex items-center gap-3 rounded-3xl border-2 border-emerald-300 bg-emerald-50 p-5 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
        <CheckCircle2 className="h-9 w-9 shrink-0" />
        <div>
          <p className="text-lg font-extrabold leading-tight">{tr('ticket.paidTitle')}</p>
          <p className="text-base">{tr('ticket.paidBody')}</p>
        </div>
      </div>
    );
  }
  if (ticket.status === 'CANCELLED' || ticket.status === 'REJECTED' || ticket.status === 'EXPIRED') {
    return (
      <div className="mt-5 rounded-3xl border bg-muted/40 p-5 text-center text-base font-semibold text-muted-foreground">
        {tr('ticket.inactive')}
      </div>
    );
  }

  const remaining = timeRemaining(ticket.expiresAt);
  const hasPayData = !!pay && paymentHasData(pay);

  return (
    <section className="mt-5 space-y-4">
      {/* Resumen: cuánto pagar */}
      <div className="rounded-3xl bg-card p-5 shadow-sm ring-1 ring-border">
        <h2 className="text-xl font-extrabold">{tr('ticket.howToPay')}</h2>
        <div className="mt-3 flex items-end justify-between gap-4 rounded-2xl bg-muted/50 p-4">
          <div>
            <p className="text-lg font-bold">
              {count} {tr(count === 1 ? 'common.ticket' : 'common.tickets')}
            </p>
            <p className="text-base text-muted-foreground">{tr('ticket.each', { price: fmt(ticket.ticketPrice) })}</p>
          </div>
          <div className="text-right">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {tr('receipt.totalToPay')}
            </p>
            <p className="text-3xl font-extrabold text-[var(--rifero-ink)]">{fmt(ticket.totalAmount)}</p>
          </div>
        </div>
        {remaining && (
          <div className="mt-3 flex items-center gap-2 rounded-2xl border-2 border-amber-300 bg-amber-50 p-3 text-base font-semibold text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
            <Clock className="h-6 w-6 shrink-0" />
            <span>{tr('ticket.payWithin', { time: remaining })}</span>
          </div>
        )}
      </div>

      {/* MÉTODOS DE PAGO — las mismas tarjetas con logo que en la rifa, con
          TODOS los métodos permitidos para esta orden. */}
      {hasPayData && (
        <div id={methodsId} className="scroll-mt-24 rounded-3xl bg-card p-5 shadow-sm ring-1 ring-border">
          <h3 className="mb-4 text-lg font-extrabold uppercase tracking-wide">{tr('pay.title')}</h3>
          <PaymentCard pay={pay} />
        </div>
      )}

      {/* SUBE TU PAGO AQUÍ — WhatsApp + subir comprobante */}
      <div id={uploadId} className="scroll-mt-24 space-y-3">
        {ticket.riferoWhatsapp && (
          <WhatsAppButton
            phone={ticket.riferoWhatsapp}
            dialCode={dialCodeForCountry(pay?.whatsappCountry)}
            size="lg"
            label={
              pay?.whatsappName ? tr('receipt.sendProofTo', { name: pay.whatsappName }) : tr('receipt.sendProof')
            }
            message={waReserveMessage({
              ...articleWaLines(ticket.article, locale),
              raffleName: ticket.raffleTitle,
              ticketNumbers: ticket.ticketNumbers.join(', '),
              total: fmt(ticket.totalAmount),
              orderCode: ticket.orderCode,
              buyerState: ticket.buyerState,
              locale,
            })}
          />
        )}

        {ticket.allowProofUpload &&
          (offline ? (
            <div className="flex items-center gap-3 rounded-3xl border bg-muted/40 p-4 text-base text-muted-foreground">
              <WifiOff className="h-6 w-6 shrink-0" />
              <span>{tr('proof.offline')}</span>
            </div>
          ) : (
            <ProofUpload ticket={ticket} />
          ))}
      </div>
    </section>
  );
}

// Subida del comprobante de pago por el comprador (foto, máx. 5 MB).
function ProofUpload({ ticket }: { ticket: DigitalTicketDTO }) {
  const tr = useT();
  const fmt = useMoney();
  const locale = useLocale();
  const [done, setDone] = useState(false);
  const mutation = useMutation({
    // Se comprime/convierte antes de subir: ver lib/proofFile.ts (fotos de 12 MB,
    // HEIC de iPhone y subidas lentas por datos móviles).
    mutationFn: async (file: File) =>
      publicService.uploadProof(ticket.orderCode, await prepareProofFile(file)),
    onSuccess: () => {
      setDone(true);
      toast.success(tr('proof.sentToast'));
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : tr('proof.failed')),
  });

  if (done) {
    return (
      <div className="space-y-3">
        <div className="flex items-center gap-3 rounded-3xl border-2 border-emerald-300 bg-emerald-50 p-5 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
          <CheckCircle2 className="h-9 w-9 shrink-0" />
          <div>
            <p className="text-lg font-extrabold leading-tight">{tr('proof.sentTitle')}</p>
            <p className="text-base">{tr('proof.sentBody')}</p>
          </div>
        </div>
        {/* Avisa al organizador por WhatsApp que ya se realizó el pago. */}
        {ticket.riferoWhatsapp && (
          <WhatsAppButton
            phone={ticket.riferoWhatsapp}
            dialCode={dialCodeForCountry(ticket.paymentProfile?.whatsappCountry)}
            size="lg"
            className="w-full"
            label={
              ticket.paymentProfile?.whatsappName
                ? tr('verify.notifyTo', { name: ticket.paymentProfile.whatsappName })
                : tr('verify.notify')
            }
            message={waProofMessage({
              ...articleWaLines(ticket.article, locale),
              raffleName: ticket.raffleTitle,
              ticketNumbers: ticket.ticketNumbers.join(', '),
              total: fmt(ticket.totalAmount),
              orderCode: ticket.orderCode,
              buyerState: ticket.buyerState,
              locale,
            })}
          />
        )}
      </div>
    );
  }

  return (
    <div>
      <label
        className={`flex w-full cursor-pointer items-center justify-center gap-3 rf-on-brand rounded-2xl px-5 py-4 text-lg font-extrabold shadow-lg transition active:scale-[0.98] ${
          mutation.isPending ? 'pointer-events-none opacity-70' : ''
        }`}
      >
        {mutation.isPending ? <Loader2 className="h-6 w-6 animate-spin" /> : <Upload className="h-6 w-6" />}
        {mutation.isPending ? tr('proof.uploading') : tr('proof.uploadBig')}
        <input
          type="file"
          accept={PROOF_ACCEPT}
          className="sr-only"
          disabled={mutation.isPending}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = ''; // permite volver a elegir el mismo archivo
            if (!file) return;
            if (!isValidProof(file)) {
              toast.error(tr('proof.badFile'));
              return;
            }
            mutation.mutate(file);
          }}
        />
      </label>
      <p className="mt-2 text-center text-sm text-muted-foreground">{tr('proof.hint')}</p>
    </div>
  );
}
