import { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, Info, Plus, Trash2, Upload } from 'lucide-react';
import {
  paymentMethodSchema,
  PHONE_COUNTRIES,
  CARD_NETWORKS,
  PAY_BADGES,
  type CardNetwork,
  type PayBadge,
  type PaymentMethodInput,
} from '@bismark/shared';
import { riferoService } from '@/services/riferos';
import { ApiError } from '@/lib/api';
import { PanelIntro, PANEL_CARD, StickyBar } from '@/components/owner/PanelKit';
import { ListGroup, ToggleRow } from '@/components/owner/List';
import { Input, Textarea } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { PageLoader, ErrorState } from '@/components/ui/misc';
import { BankCard } from '@/components/public/BankCard';
import { BankPlate, BadgePlate } from '@/components/public/PayLogo';
import { BANKS, CARD_NETWORK_LOGOS, detectBank, isCardNetwork, isPayBadge } from '@/lib/banks';
import { cn } from '@/lib/cn';
import { toast } from 'sonner';

const MAX_METHODS = 6;

// '' = sin red (la tarjeta no muestra logo de Visa/Mastercard…).
const NETWORK_OPTIONS: (CardNetwork | '')[] = ['', ...CARD_NETWORKS];

const emptyMethod = (): PaymentMethodInput => ({
  id: (crypto.randomUUID?.() ?? `m${Date.now()}`).slice(0, 13),
  bank: '',
  holderName: '',
  clabe: '',
  cardNumber: '',
  handle: '',
  cardNetwork: '',
  concept: '',
  instructions: '',
});

// Editor de UN método: vista previa en vivo de la tarjeta del banco + campos.
function MethodEditor({
  method,
  index,
  onChange,
  onRemove,
}: {
  method: PaymentMethodInput;
  index: number;
  onChange: (m: PaymentMethodInput) => void;
  onRemove: () => void;
}) {
  const set = (k: keyof PaymentMethodInput) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    onChange({ ...method, [k]: e.target.value });

  // Los monederos de EE. UU. (Zelle, Cash App, Venmo, PayPal) no cobran a una
  // CLABE ni a una tarjeta, sino a un usuario: el editor cambia los campos según
  // el método que escriba el rifero.
  const theme = detectBank(method.bank);
  const wallet = theme.handleLabel;
  const id = (k: string) => `${k}-${method.id}`;
  const typed = method.bank.trim() !== '';
  const recognized = typed && theme.id !== 'generic';
  const bankHint = !typed
    ? 'La tarjeta toma el logo y los colores del banco automáticamente.'
    : recognized
      ? `Reconocido: ${theme.name}. La tarjeta usa su logo y sus colores.`
      : 'No lo reconocimos: se verá una tarjeta genérica con este nombre.';

  return (
    <section className={cn(PANEL_CARD, 'p-4 sm:p-5')} aria-label={`Método de pago ${index + 1}`}>
      <div className="mb-4 flex items-center justify-between">
        <p className="text-callout font-semibold text-rf-secondary">Método {index + 1}</p>
        <button
          type="button"
          onClick={onRemove}
          className="-mr-2 inline-flex h-11 items-center gap-1.5 rounded-full px-3 text-callout font-semibold text-rf-danger outline-none transition-opacity active:opacity-50 focus-visible:ring-2 focus-visible:ring-rf-accent/45"
        >
          <Trash2 className="h-4 w-4" /> Quitar
        </button>
      </div>

      {/* Vista previa en vivo */}
      <div className="mx-auto mb-5 max-w-sm">
        <BankCard
          method={{
            ...method,
            bank: method.bank || 'Tu banco',
            holderName: method.holderName || 'NOMBRE DEL TITULAR',
            instructions: null, // las instrucciones van abajo, no en la preview
          }}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor={id('bank')}>Banco o método</Label>
          {/* Texto libre; junto al campo aparece el logo que se detectó. */}
          <div className="flex items-center gap-2">
            <Input
              id={id('bank')}
              className="min-w-0 flex-1"
              placeholder="BBVA, Banorte, OXXO, Nu…"
              list="bismark-banks"
              value={method.bank}
              onChange={set('bank')}
              autoComplete="off"
              enterKeyHint="next"
              aria-describedby={id('bank-hint')}
            />
            {recognized && <BankPlate theme={theme} size="sm" className="max-w-[48%]" />}
          </div>
          <p id={id('bank-hint')} className="mt-1.5 text-caption text-rf-secondary">
            {bankHint}
          </p>
        </div>
        <div>
          <Label htmlFor={id('holder')}>Titular de la cuenta</Label>
          <Input
            id={id('holder')}
            placeholder="José Pérez García"
            value={method.holderName ?? ''}
            onChange={set('holderName')}
            autoComplete="off"
            autoCapitalize="words"
            enterKeyHint="next"
          />
        </div>
        {wallet ? (
          <div className="sm:col-span-2">
            <Label htmlFor={id('handle')}>{wallet.es}</Label>
            <Input
              id={id('handle')}
              placeholder={theme.handlePlaceholder}
              value={method.handle ?? ''}
              onChange={set('handle')}
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="next"
            />
            <p className="mt-1.5 text-caption text-rf-secondary">Es a donde te van a enviar el dinero en {theme.name}.</p>
          </div>
        ) : (
          <>
            <div>
              <Label htmlFor={id('clabe')}>CLABE interbancaria</Label>
              <Input
                id={id('clabe')}
                inputMode="numeric"
                placeholder="18 dígitos"
                value={method.clabe ?? ''}
                onChange={set('clabe')}
                autoComplete="off"
                enterKeyHint="next"
              />
            </div>
            <div>
              <Label htmlFor={id('card')}>Número de tarjeta</Label>
              <Input
                id={id('card')}
                inputMode="numeric"
                placeholder="16 dígitos"
                value={method.cardNumber ?? ''}
                onChange={set('cardNumber')}
                autoComplete="off"
                enterKeyHint="next"
              />
            </div>
            {/* Red de la tarjeta: la elige el rifero (no se adivina por el número). */}
            <fieldset className="sm:col-span-2">
              <legend className="mb-2 block text-callout font-medium text-rf-label">Red de la tarjeta</legend>
              <div className="flex flex-wrap gap-2">
                {NETWORK_OPTIONS.map((opt) => {
                  const active = (method.cardNetwork ?? '') === opt;
                  const net = opt ? CARD_NETWORK_LOGOS[opt] : null;
                  return (
                    <button
                      key={opt || 'none'}
                      type="button"
                      aria-pressed={active}
                      aria-label={net ? net.name : 'Sin red'}
                      onClick={() => onChange({ ...method, cardNetwork: opt })}
                      className={cn(
                        'inline-flex h-11 min-w-[68px] items-center justify-center rounded-xl bg-white px-3 text-callout font-semibold text-rf-secondary shadow-[inset_0_0_0_1px_rgba(0,0,0,0.1)] outline-none transition-transform active:scale-95 focus-visible:ring-2 focus-visible:ring-rf-accent/45',
                        active && 'shadow-none ring-2 ring-rf-accent',
                      )}
                    >
                      {net?.src ? (
                        <img
                          src={net.src}
                          alt=""
                          className="w-auto max-w-[64px] object-contain"
                          style={{ height: Math.round(18 * (net.boost ?? 1)) }}
                          draggable={false}
                        />
                      ) : (
                        'Ninguna'
                      )}
                    </button>
                  );
                })}
              </div>
              <p className="mt-1.5 text-caption text-rf-secondary">Su logo aparece abajo a la derecha de la tarjeta.</p>
            </fieldset>
          </>
        )}
        <div>
          <Label htmlFor={id('concept')}>Concepto / referencia</Label>
          <Input
            id={id('concept')}
            placeholder="Ej. Rifa + tu folio"
            value={method.concept ?? ''}
            onChange={set('concept')}
            autoComplete="off"
            enterKeyHint="next"
          />
        </div>
        <div>
          <Label htmlFor={id('instr')}>Nota de este método (opcional)</Label>
          <Input
            id={id('instr')}
            placeholder="Ej. Solo depósitos en efectivo"
            value={method.instructions ?? ''}
            onChange={set('instructions')}
            autoComplete="off"
            enterKeyHint="done"
          />
        </div>
      </div>
    </section>
  );
}

export default function Payments() {
  const queryClient = useQueryClient();

  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ['rifero', 'me'],
    queryFn: () => riferoService.me(),
  });
  const profile = data?.profile;
  const planAllowsProof = profile?.activePlan?.allowProofUpload ?? false;

  const [methods, setMethods] = useState<PaymentMethodInput[]>([]);
  const [payBadges, setPayBadges] = useState<PayBadge[]>([]);
  const [payWhatsapp, setPayWhatsapp] = useState('');
  const [payWhatsappCountry, setPayWhatsappCountry] = useState<'MX' | 'US'>('MX');
  const [payWhatsappName, setPayWhatsappName] = useState('');
  const [payInstructions, setPayInstructions] = useState('');
  const [allowProofUpload, setAllowProofUpload] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!profile || loaded) return;
    // paymentMethods ya viene con el fallback legado sintetizado por el backend.
    setMethods(
      (profile.paymentMethods ?? []).map((m) => ({
        id: m.id === 'legacy' ? emptyMethod().id : m.id,
        bank: m.bank ?? '',
        holderName: m.holderName ?? '',
        clabe: m.clabe ?? '',
        cardNumber: m.cardNumber ?? '',
        handle: m.handle ?? '',
        cardNetwork: isCardNetwork(m.cardNetwork) ? m.cardNetwork : '',
        concept: m.concept ?? '',
        instructions: m.instructions ?? '',
      })),
    );
    setPayBadges((profile.payBadges ?? []).filter(isPayBadge));
    setPayWhatsapp(profile.payWhatsapp ?? '');
    setPayWhatsappCountry(profile.payWhatsappCountry === 'US' ? 'US' : 'MX');
    setPayWhatsappName(profile.payWhatsappName ?? '');
    setPayInstructions(profile.payInstructions ?? '');
    setAllowProofUpload(planAllowsProof ? profile.allowProofUpload : false);
    setLoaded(true);
  }, [profile, planAllowsProof, loaded]);

  const touch = () => setDirty(true);

  const mutation = useMutation({
    mutationFn: () => {
      const first = methods[0];
      return riferoService.update({
        paymentMethods: methods,
        payBadges,
        payWhatsapp,
        payWhatsappCountry,
        payWhatsappName,
        payInstructions,
        ...(planAllowsProof ? { allowProofUpload } : {}),
        // Espejo del primer método en los campos legados (compatibilidad).
        payBank: first?.bank ?? '',
        payHolderName: first?.holderName ?? '',
        payClabe: first?.clabe ?? '',
        payCardNumber: first?.cardNumber ?? '',
        payConcept: first?.concept ?? '',
      });
    },
    onSuccess: (res) => {
      toast.success('Datos de pago guardados');
      queryClient.setQueryData(['rifero', 'me'], res);
      void queryClient.invalidateQueries({ queryKey: ['rifero', 'me'] });
      setDirty(false);
    },
    onError: (e) => {
      toast.error(e instanceof ApiError ? e.message : 'Algo salió mal');
    },
  });

  const save = () => {
    for (let i = 0; i < methods.length; i++) {
      const r = paymentMethodSchema.safeParse(methods[i]);
      if (!r.success) {
        toast.error(`Método ${i + 1}: ${r.error.issues[0]?.message ?? 'datos inválidos'}`);
        return;
      }
    }
    mutation.mutate();
  };

  if (isLoading) return <PageLoader label="Cargando tus datos de pago..." />;
  if (isError && !profile) {
    return (
      <ErrorState title="No pudimos cargar tus datos de pago" onRetry={() => void refetch()} retrying={isFetching} />
    );
  }

  return (
    <div>
      <PanelIntro description="Configura cómo te van a pagar tus compradores." />

      {/* Sugerencias de bancos para el autocompletado */}
      <datalist id="bismark-banks">
        {BANKS.map((b) => (
          <option key={b.id} value={b.name} />
        ))}
      </datalist>

      <div className={cn(PANEL_CARD, 'mb-6 flex gap-3 p-4')}>
        <Info className="mt-0.5 h-5 w-5 shrink-0 text-rf-accent" />
        <div>
          <p className="text-body font-semibold text-rf-label">El pago es directo a ti</p>
          <p className="mt-0.5 text-callout text-rf-secondary">
            El comprador te paga directamente con estos datos. Bismark no cobra ni procesa el dinero en esta versión: tú
            recibes el pago y confirmas la orden.
          </p>
        </div>
      </div>

      {/* ── Métodos de pago (tarjetas) ── */}
      <h2 className="mb-2 px-4 text-caption font-medium uppercase tracking-[0.02em] text-rf-secondary">Métodos de pago</h2>
      <div className="space-y-3">
        {methods.map((m, i) => (
          <MethodEditor
            key={m.id}
            method={m}
            index={i}
            onChange={(next) => {
              setMethods((arr) => arr.map((x) => (x.id === m.id ? next : x)));
              touch();
            }}
            onRemove={() => {
              setMethods((arr) => arr.filter((x) => x.id !== m.id));
              touch();
            }}
          />
        ))}

        {methods.length < MAX_METHODS && (
          <Button
            variant="secondary"
            className="w-full"
            onClick={() => {
              setMethods((arr) => [...arr, emptyMethod()]);
              touch();
            }}
          >
            <Plus className="h-5 w-5" />
            {methods.length === 0 ? 'Agregar mi primer método de pago' : 'Agregar otro método'}
          </Button>
        )}
      </div>

      {/* ── Insignias «Aceptamos» (pasarelas; solo informativas) ── */}
      <ListGroup
        header="Insignias «Aceptamos»"
        footer="Marca solo las que de verdad aceptas. Bismark no cobra con ellas: aparecen debajo de tus métodos y el comprador te escribe por WhatsApp para pagar así."
      >
        <div className="grid grid-cols-2 gap-2 p-4 sm:grid-cols-3">
          {PAY_BADGES.map((b) => {
            const on = payBadges.includes(b);
            return (
              <button
                key={b}
                type="button"
                aria-pressed={on}
                onClick={() => {
                  setPayBadges((arr) => (on ? arr.filter((x) => x !== b) : PAY_BADGES.filter((x) => x === b || arr.includes(x))));
                  touch();
                }}
                className={cn(
                  'relative flex h-14 items-center justify-center rounded-xl bg-rf-fill outline-none transition-transform active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-rf-accent/45',
                  on && 'bg-rf-accent/10 ring-2 ring-rf-accent',
                )}
              >
                <BadgePlate badge={b} className={cn('transition-[filter,opacity]', !on && 'opacity-60 grayscale')} />
                {on && (
                  <span className="absolute right-1.5 top-1.5 grid h-5 w-5 place-items-center rounded-full bg-rf-accent text-white">
                    <Check className="h-3 w-3" strokeWidth={3} aria-hidden />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </ListGroup>

      {/* ── Generales ── */}
      <ListGroup header="Para todos los métodos" footer="Estos datos aplican sin importar a qué cuenta te paguen.">
        <div className="space-y-5 px-4 py-4">
          <div>
            <Label htmlFor="payWhatsapp">WhatsApp para enviar comprobantes</Label>
            {/* País + número: la bandera define la lada (+52/+1) del enlace de WhatsApp. */}
            <div className="flex gap-2">
              <div className="w-[124px] shrink-0">
                <Select
                  aria-label="País del número"
                  value={payWhatsappCountry}
                  onChange={(e) => {
                    setPayWhatsappCountry(e.target.value === 'US' ? 'US' : 'MX');
                    touch();
                  }}
                >
                  {PHONE_COUNTRIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.flag} +{c.dialCode}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="flex-1">
                <Input
                  id="payWhatsapp"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel-national"
                  placeholder="55 1234 5678"
                  enterKeyHint="next"
                  value={payWhatsapp}
                  onChange={(e) => {
                    setPayWhatsapp(e.target.value);
                    touch();
                  }}
                />
              </div>
            </div>
            <p className="mt-1.5 text-caption text-rf-secondary">Si lo dejas vacío, se usa tu WhatsApp de contacto (Perfil).</p>
          </div>
          <div>
            <Label htmlFor="payWhatsappName">
              ¿Quién recibe los comprobantes? <span className="font-normal text-rf-secondary">(opcional)</span>
            </Label>
            <Input
              id="payWhatsappName"
              maxLength={60}
              placeholder="Ej. Karen"
              autoComplete="off"
              autoCapitalize="words"
              enterKeyHint="next"
              value={payWhatsappName}
              onChange={(e) => {
                setPayWhatsappName(e.target.value);
                touch();
              }}
            />
            <p className="mt-1.5 text-caption text-rf-secondary">El comprador verá a quién le está escribiendo al enviar su pago.</p>
          </div>
          <div>
            <Label htmlFor="payInstructions">Instrucciones generales de pago</Label>
            <Textarea
              id="payInstructions"
              rows={3}
              placeholder="Ej. Realiza tu transferencia y envíame el comprobante por WhatsApp para confirmar tus boletos."
              value={payInstructions}
              onChange={(e) => {
                setPayInstructions(e.target.value);
                touch();
              }}
            />
          </div>
        </div>
      </ListGroup>

      {/* Comprobantes en la plataforma */}
      <ListGroup
        header="Comprobantes en la plataforma"
        footer={!planAllowsProof ? 'Mejora tu plan para que tus compradores suban su comprobante en la plataforma.' : undefined}
      >
        <ToggleRow
          id="allowProofUploadPay"
          icon={Upload}
          title="Subir comprobante en su orden"
          description={
            planAllowsProof
              ? 'Si lo activas, el comprador podrá adjuntar la foto de su pago.'
              : 'Tu plan actual no incluye esta función.'
          }
          checked={allowProofUpload}
          onCheckedChange={(v) => {
            setAllowProofUpload(v);
            touch();
          }}
          disabled={!planAllowsProof}
          switchLabel="Permitir subir comprobante"
        />
      </ListGroup>

      {/* Barra de guardar fija, pegada al fondo del área de scroll del panel. */}
      <StickyBar dirty={dirty}>
        <Button
          type="button"
          className="w-full"
          loading={mutation.isPending}
          loadingText="Guardando…"
          disabled={!dirty || mutation.isPending}
          onClick={save}
        >
          Guardar datos de pago
        </Button>
      </StickyBar>
    </div>
  );
}
