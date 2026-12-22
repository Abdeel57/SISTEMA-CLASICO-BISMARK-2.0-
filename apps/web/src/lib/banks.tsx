import type { CSSProperties } from 'react';
import { CARD_NETWORKS, PAY_BADGES, type CardNetwork, type PayBadge } from '@bismark/shared';

// Identidad visual por banco/método de pago. La tarjeta del método se tematiza
// sola a partir del texto que el rifero escribe en "Banco" (detección por
// palabras clave, sin acentos). El logo es un WebP a color de
// assets/pay-logos (de la carpeta «logos de metodos de pago») y siempre va
// sobre una placa blanca: así se lee igual sobre cualquier degradado.

const LOGOS = import.meta.glob<string>('../assets/pay-logos/*.webp', { eager: true, import: 'default' });
const logo = (file: string): string | undefined => {
  const url = LOGOS[`../assets/pay-logos/${file}.webp`];
  if (!url && import.meta.env.DEV) console.warn(`[banks] Falta el logo assets/pay-logos/${file}.webp`);
  return url;
};

export interface BankTheme {
  id: string;
  name: string;
  /** Fondo de la tarjeta (gradiente CSS). */
  bg: string;
  /** Color del texto principal sobre el fondo. */
  fg: string;
  /** Color suave para etiquetas secundarias. */
  fgSoft: string;
  /** Logo a color (URL del WebP). Sin logo, la placa muestra el nombre escrito. */
  logoSrc?: string;
  /** 'symbol' = el logo es solo el símbolo (sin nombre): la placa añade el nombre. */
  logoKind?: 'wordmark' | 'symbol';
  /** Agranda logos con mucho detalle o casi cuadrados (Azteca, Wells Fargo…). */
  logoBoost?: number;
  /** Nombre escrito en la placa (si difiere de `name`). */
  word?: string;
  /** Color del nombre escrito en la placa blanca. */
  ink: string;
  /** Tipografía aproximada de la marca para el nombre escrito. */
  wordStyle?: CSSProperties;
  keywords: string[];
  /**
   * Etiqueta del "usuario" del método, para los que no usan CLABE ni número de
   * tarjeta: Cash App cobra a un $cashtag, Venmo a un @usuario, Zelle a un
   * correo o teléfono, las remesas a una ciudad de cobro y Bitcoin a una
   * dirección. Vacío = método bancario clásico.
   */
  handleLabel?: { es: string; en: string };
  /** Ejemplo que se muestra como placeholder en el panel. */
  handlePlaceholder?: string;
}

// Remesas (Western Union, MoneyGram): el comprador envía al nombre del titular
// y lo cobra en una ciudad; no hay cuenta ni tarjeta.
const REMITTANCE = {
  handleLabel: { es: 'Ciudad y país de cobro', en: 'Pickup city & country' },
  handlePlaceholder: 'Monterrey, N.L., México',
};

export const BANKS: BankTheme[] = [
  // ── México ──────────────────────────────────────────────────────────────
  {
    id: 'bbva',
    name: 'BBVA',
    bg: 'linear-gradient(135deg, #0b3a75 0%, #004481 45%, #062a52 100%)',
    fg: '#ffffff',
    fgSoft: 'rgba(255,255,255,0.65)',
    logoSrc: logo('bbva'),
    ink: '#004481',
    keywords: ['bbva', 'bancomer'],
  },
  {
    id: 'banorte',
    name: 'Banorte',
    bg: 'linear-gradient(135deg, #c41524 0%, #eb0029 50%, #8f0e1c 100%)',
    fg: '#ffffff',
    fgSoft: 'rgba(255,255,255,0.7)',
    logoSrc: logo('banorte'),
    ink: '#eb0029',
    keywords: ['banorte'],
  },
  {
    id: 'santander',
    name: 'Santander',
    bg: 'linear-gradient(135deg, #d40000 0%, #ec0000 50%, #9e0000 100%)',
    fg: '#ffffff',
    fgSoft: 'rgba(255,255,255,0.7)',
    logoSrc: logo('santander'),
    ink: '#ec0000',
    keywords: ['santander'],
  },
  {
    id: 'banamex',
    name: 'Banamex',
    bg: 'linear-gradient(135deg, #00477d 0%, #00558c 55%, #012f52 100%)',
    fg: '#ffffff',
    fgSoft: 'rgba(255,255,255,0.65)',
    logoSrc: logo('banamex'),
    ink: '#00558c',
    // «Citi» a secas es Citi de EE. UU. (más abajo); Citibanamex cae aquí primero.
    keywords: ['banamex', 'citibanamex'],
  },
  {
    id: 'hsbc',
    name: 'HSBC',
    bg: 'linear-gradient(135deg, #262626 0%, #111111 60%, #000000 100%)',
    fg: '#ffffff',
    fgSoft: 'rgba(255,255,255,0.6)',
    logoSrc: logo('hsbc'),
    logoKind: 'symbol',
    ink: '#111111',
    wordStyle: { letterSpacing: '0.04em' },
    keywords: ['hsbc'],
  },
  {
    id: 'scotiabank',
    name: 'Scotiabank',
    bg: 'linear-gradient(135deg, #c8102e 0%, #ec111a 55%, #8e0c1f 100%)',
    fg: '#ffffff',
    fgSoft: 'rgba(255,255,255,0.7)',
    logoSrc: logo('scotiabank'),
    ink: '#ec111a',
    keywords: ['scotia'],
  },
  {
    id: 'azteca',
    name: 'Banco Azteca',
    bg: 'linear-gradient(135deg, #00744a 0%, #006341 55%, #003d28 100%)',
    fg: '#ffffff',
    fgSoft: 'rgba(255,255,255,0.7)',
    logoSrc: logo('banco-azteca'),
    logoBoost: 1.35,
    ink: '#006341',
    keywords: ['azteca'],
  },
  {
    id: 'bancoppel',
    name: 'BanCoppel',
    bg: 'linear-gradient(135deg, #0a55a8 0%, #0057b8 55%, #003a7a 100%)',
    fg: '#ffe600',
    fgSoft: 'rgba(255,255,255,0.75)',
    logoSrc: logo('bancoppel'),
    ink: '#0057b8',
    keywords: ['coppel', 'bancoppel'],
  },
  {
    id: 'inbursa',
    name: 'Inbursa',
    bg: 'linear-gradient(135deg, #074a86 0%, #003865 55%, #01233f 100%)',
    fg: '#ffffff',
    fgSoft: 'rgba(255,255,255,0.65)',
    word: 'INBURSA',
    ink: '#003865',
    wordStyle: { letterSpacing: '0.08em', fontWeight: 700 },
    keywords: ['inbursa'],
  },
  {
    id: 'banregio',
    name: 'Banregio',
    bg: 'linear-gradient(135deg, #ff7a1a 0%, #ff6a14 55%, #c44e0a 100%)',
    fg: '#ffffff',
    fgSoft: 'rgba(255,255,255,0.75)',
    word: 'banregio',
    ink: '#e85d0c',
    keywords: ['banregio'],
  },
  {
    id: 'nu',
    name: 'Nu',
    bg: 'linear-gradient(135deg, #9929ea 0%, #820ad1 55%, #5a0691 100%)',
    fg: '#ffffff',
    fgSoft: 'rgba(255,255,255,0.7)',
    logoSrc: logo('nu'),
    ink: '#820ad1',
    keywords: ['nu ', 'nubank', 'nu mexico', 'nu méxico'],
  },
  {
    id: 'hey',
    name: 'Hey Banco',
    bg: 'linear-gradient(135deg, #16181d 0%, #0b0c0f 60%, #000 100%)',
    fg: '#2ee6a8',
    fgSoft: 'rgba(255,255,255,0.6)',
    word: 'hey',
    ink: '#0b0c0f',
    wordStyle: { fontSize: '1.15em' },
    keywords: ['hey'],
  },
  {
    id: 'klar',
    name: 'Klar',
    bg: 'linear-gradient(135deg, #1f1f23 0%, #0f0f12 60%, #000 100%)',
    fg: '#ffffff',
    fgSoft: 'rgba(255,255,255,0.6)',
    word: 'klar',
    ink: '#0f0f12',
    keywords: ['klar'],
  },
  {
    id: 'mercadopago',
    name: 'Mercado Pago',
    bg: 'linear-gradient(135deg, #00a6e8 0%, #009ee3 55%, #0070a8 100%)',
    fg: '#ffffff',
    fgSoft: 'rgba(255,255,255,0.75)',
    logoSrc: logo('mercado-pago'),
    logoKind: 'symbol',
    ink: '#2d3277',
    keywords: ['mercado pago', 'mercadopago'],
  },
  {
    // Antes que OXXO: «Spin by OXXO» también contiene «oxxo».
    id: 'spin',
    name: 'Spin by OXXO',
    bg: 'linear-gradient(135deg, #7a3bd6 0%, #5b21b6 55%, #3b0f80 100%)',
    fg: '#ffffff',
    fgSoft: 'rgba(255,255,255,0.72)',
    logoSrc: logo('spin-by-oxxo'),
    logoBoost: 1.35,
    ink: '#5b21b6',
    keywords: ['spin'],
  },
  {
    id: 'oxxo',
    name: 'OXXO',
    bg: 'linear-gradient(135deg, #ffd100 0%, #ffd100 100%)',
    fg: '#e10718',
    fgSoft: 'rgba(0,0,0,0.55)',
    logoSrc: logo('oxxo'),
    logoBoost: 1.2,
    ink: '#e10718',
    keywords: ['oxxo', 'deposito en tienda', 'depósito en tienda'],
  },
  {
    id: 'bienestar',
    name: 'Banco del Bienestar',
    bg: 'linear-gradient(135deg, #ab2a4d 0%, #9f2241 55%, #6d1730 100%)',
    fg: '#ffffff',
    fgSoft: 'rgba(255,255,255,0.7)',
    ink: '#9f2241',
    wordStyle: { fontWeight: 700 },
    keywords: ['bienestar'],
  },
  {
    id: 'spei',
    name: 'Transferencia SPEI',
    bg: 'linear-gradient(135deg, #283447 0%, #1b2436 55%, #10182a 100%)',
    fg: '#ffffff',
    fgSoft: 'rgba(255,255,255,0.6)',
    logoSrc: logo('spei'),
    ink: '#1b2436',
    keywords: ['spei', 'transferencia'],
  },

  // ── Estados Unidos ("Modo USA") ─────────────────────────────────────────
  // Igual que los mexicanos, el pago sigue siendo manual: el comprador envía y
  // sube su comprobante.
  {
    id: 'zelle',
    name: 'Zelle',
    bg: 'linear-gradient(135deg, #6d1ed4 0%, #6001d2 50%, #40018c 100%)',
    fg: '#ffffff',
    fgSoft: 'rgba(255,255,255,0.7)',
    logoSrc: logo('zelle'),
    logoKind: 'symbol',
    ink: '#6001d2',
    keywords: ['zelle'],
    handleLabel: { es: 'Correo o teléfono', en: 'Email or phone' },
    handlePlaceholder: 'nombre@correo.com',
  },
  {
    id: 'cashapp',
    name: 'Cash App',
    bg: 'linear-gradient(135deg, #00d54b 0%, #00c244 50%, #018f33 100%)',
    fg: '#ffffff',
    fgSoft: 'rgba(255,255,255,0.75)',
    logoSrc: logo('cash-app'),
    logoKind: 'symbol',
    ink: '#111111',
    keywords: ['cash app', 'cashapp', 'cashtag'],
    handleLabel: { es: 'Cashtag', en: 'Cashtag' },
    handlePlaceholder: '$turifa',
  },
  {
    id: 'venmo',
    name: 'Venmo',
    bg: 'linear-gradient(135deg, #3d95ce 0%, #008cff 50%, #0064b8 100%)',
    fg: '#ffffff',
    fgSoft: 'rgba(255,255,255,0.72)',
    logoSrc: logo('venmo'),
    ink: '#008cff',
    keywords: ['venmo'],
    handleLabel: { es: 'Usuario', en: 'Username' },
    handlePlaceholder: '@turifa',
  },
  {
    id: 'paypal',
    name: 'PayPal',
    bg: 'linear-gradient(135deg, #009cde 0%, #0070ba 45%, #003087 100%)',
    fg: '#ffffff',
    fgSoft: 'rgba(255,255,255,0.7)',
    logoSrc: logo('paypal'),
    logoKind: 'symbol',
    ink: '#003087',
    keywords: ['paypal', 'pay pal'],
    handleLabel: { es: 'Correo de PayPal', en: 'PayPal email' },
    handlePlaceholder: 'nombre@correo.com',
  },
  {
    id: 'applepay',
    name: 'Apple Pay',
    bg: 'linear-gradient(135deg, #2e2e2e 0%, #1a1a1a 55%, #000000 100%)',
    fg: '#ffffff',
    fgSoft: 'rgba(255,255,255,0.6)',
    logoSrc: logo('apple-pay'),
    logoBoost: 1.2,
    ink: '#000000',
    keywords: ['apple pay', 'applepay'],
  },
  {
    id: 'chase',
    name: 'Chase',
    bg: 'linear-gradient(135deg, #1a7fd0 0%, #117aca 40%, #0a4f8f 100%)',
    fg: '#ffffff',
    fgSoft: 'rgba(255,255,255,0.7)',
    logoSrc: logo('chase'),
    ink: '#117aca',
    keywords: ['chase'],
  },
  {
    id: 'bofa',
    name: 'Bank of America',
    bg: 'linear-gradient(135deg, #0a2f7e 0%, #012169 55%, #00133d 100%)',
    fg: '#ffffff',
    fgSoft: 'rgba(255,255,255,0.65)',
    logoSrc: logo('bank-of-america'),
    logoKind: 'symbol',
    ink: '#012169',
    keywords: ['bank of america', 'bofa'],
  },
  {
    id: 'wellsfargo',
    name: 'Wells Fargo',
    bg: 'linear-gradient(135deg, #e0222c 0%, #d71e28 50%, #9b1218 100%)',
    fg: '#ffffff',
    fgSoft: 'rgba(255,255,255,0.72)',
    logoSrc: logo('wells-fargo'),
    logoBoost: 1.35,
    ink: '#d71e28',
    keywords: ['wells fargo', 'wellsfargo'],
  },
  {
    id: 'citi',
    name: 'Citi',
    bg: 'linear-gradient(135deg, #0a76bd 0%, #056dae 45%, #003b70 100%)',
    fg: '#ffffff',
    fgSoft: 'rgba(255,255,255,0.7)',
    logoSrc: logo('citi'),
    ink: '#056dae',
    keywords: ['citibank', 'citi '],
  },
  {
    id: 'usbank',
    name: 'U.S. Bank',
    bg: 'linear-gradient(135deg, #1a2c8a 0%, #0c2074 55%, #07134a 100%)',
    fg: '#ffffff',
    fgSoft: 'rgba(255,255,255,0.65)',
    logoSrc: logo('us-bank'),
    ink: '#0c2074',
    keywords: [' us bank', 'u.s. bank', 'usbank'],
  },
  {
    id: 'capitalone',
    name: 'Capital One',
    bg: 'linear-gradient(135deg, #00598f 0%, #004977 55%, #00243b 100%)',
    fg: '#ffffff',
    fgSoft: 'rgba(255,255,255,0.65)',
    logoSrc: logo('capital-one'),
    logoBoost: 1.25,
    ink: '#004977',
    keywords: ['capital one', 'capitalone'],
  },
  {
    id: 'pnc',
    name: 'PNC',
    bg: 'linear-gradient(135deg, #f58025 0%, #ef7622 45%, #b8530c 100%)',
    fg: '#ffffff',
    fgSoft: 'rgba(255,255,255,0.75)',
    logoSrc: logo('pnc'),
    ink: '#4d4d4f',
    keywords: ['pnc'],
  },
  {
    id: 'chime',
    name: 'Chime',
    bg: 'linear-gradient(135deg, #1ec677 0%, #0fae66 55%, #087a47 100%)',
    fg: '#ffffff',
    fgSoft: 'rgba(255,255,255,0.72)',
    word: 'chime',
    ink: '#0b8a4f',
    keywords: ['chime'],
  },
  {
    id: 'ach',
    name: 'Bank transfer (ACH)',
    bg: 'linear-gradient(135deg, #1f3a5f 0%, #16293f 55%, #0d1728 100%)',
    fg: '#ffffff',
    fgSoft: 'rgba(255,255,255,0.62)',
    word: 'ACH Transfer',
    ink: '#1f3a5f',
    wordStyle: { fontWeight: 700 },
    keywords: ['ach', 'wire', 'routing', 'bank transfer'],
  },

  // ── Remesas, transferencias internacionales y cripto ────────────────────
  {
    id: 'westernunion',
    name: 'Western Union',
    bg: 'linear-gradient(135deg, #ffe033 0%, #ffdd00 55%, #f2c500 100%)',
    fg: '#111111',
    fgSoft: 'rgba(0,0,0,0.6)',
    logoSrc: logo('western-union'),
    logoKind: 'symbol',
    ink: '#111111',
    keywords: ['western union', 'westernunion'],
    ...REMITTANCE,
  },
  {
    id: 'moneygram',
    name: 'MoneyGram',
    bg: 'linear-gradient(135deg, #e8402f 0%, #da291c 50%, #9e1b10 100%)',
    fg: '#ffffff',
    fgSoft: 'rgba(255,255,255,0.72)',
    logoSrc: logo('moneygram'),
    logoKind: 'symbol',
    ink: '#da291c',
    keywords: ['moneygram', 'money gram'],
    ...REMITTANCE,
  },
  {
    id: 'wise',
    name: 'Wise',
    bg: 'linear-gradient(135deg, #b4f08c 0%, #9fe870 50%, #6cc644 100%)',
    fg: '#163300',
    fgSoft: 'rgba(22,51,0,0.65)',
    logoSrc: logo('wise'),
    logoKind: 'symbol',
    ink: '#163300',
    keywords: ['wise', 'transferwise'],
    handleLabel: { es: 'Correo o @Wisetag', en: 'Email or @Wisetag' },
    handlePlaceholder: '@turifa',
  },
  {
    id: 'bitcoin',
    name: 'Bitcoin',
    bg: 'linear-gradient(135deg, #f7931a 0%, #e07f0c 45%, #a35a04 100%)',
    fg: '#ffffff',
    fgSoft: 'rgba(255,255,255,0.75)',
    logoSrc: logo('bitcoin'),
    logoKind: 'symbol',
    ink: '#4d4d4d',
    keywords: ['bitcoin', 'btc'],
    handleLabel: { es: 'Dirección de wallet (red Bitcoin)', en: 'Wallet address (Bitcoin network)' },
    handlePlaceholder: 'bc1q…',
  },
];

// Tema genérico (banco no reconocido): tarjeta oscura premium neutra.
export const GENERIC_BANK: BankTheme = {
  id: 'generic',
  name: 'Cuenta bancaria',
  bg: 'linear-gradient(135deg, #2a2f3a 0%, #171b24 55%, #0c0f16 100%)',
  fg: '#ffffff',
  fgSoft: 'rgba(255,255,255,0.6)',
  ink: '#1b2230',
  wordStyle: { fontWeight: 700 },
  keywords: [],
};

const normalize = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');

/** Detecta el tema del banco a partir del texto libre que escribió el rifero. */
export function detectBank(bankText: string | null | undefined): BankTheme {
  if (!bankText) return GENERIC_BANK;
  const t = ` ${normalize(bankText)} `;
  for (const b of BANKS) {
    if (b.keywords.some((k) => t.includes(normalize(k)))) return b;
  }
  return { ...GENERIC_BANK, name: bankText.trim() };
}

// ── Red de la tarjeta (la elige el rifero) ─────────────────────────────────
// `boost`: los logos cuadrados (Amex, los círculos de Mastercard) se ven
// diminutos a la altura de un logo ancho como VISA; se agrandan un poco.
export const CARD_NETWORK_LOGOS: Record<CardNetwork, { name: string; src?: string; boost?: number }> = {
  visa: { name: 'Visa', src: logo('visa') },
  mastercard: { name: 'Mastercard', src: logo('mastercard'), boost: 1.25 },
  amex: { name: 'American Express', src: logo('american-express'), boost: 1.5 },
  discover: { name: 'Discover', src: logo('discover') },
};

export const isCardNetwork = (v: unknown): v is CardNetwork =>
  typeof v === 'string' && (CARD_NETWORKS as readonly string[]).includes(v);

// ── Insignias «Aceptamos» (pasarelas; solo informativas) ───────────────────
export interface PayBadgeLogo {
  name: string;
  src?: string;
  /** 'symbol' = el logo es solo el símbolo: se acompaña del nombre. */
  kind: 'wordmark' | 'symbol';
  ink: string;
  /** Texto antes del logo (Amazon Pay: «amazon» + el «pay» con la sonrisa). */
  before?: string;
}

export const PAY_BADGE_LOGOS: Record<PayBadge, PayBadgeLogo> = {
  stripe: { name: 'Stripe', src: logo('stripe'), kind: 'symbol', ink: '#635bff' },
  klarna: { name: 'Klarna', src: logo('klarna'), kind: 'symbol', ink: '#0b051d' },
  afterpay: { name: 'Afterpay', src: logo('afterpay'), kind: 'symbol', ink: '#000000' },
  amazonpay: { name: 'Amazon Pay', src: logo('amazon-pay'), kind: 'wordmark', ink: '#232f3e', before: 'amazon' },
  googlepay: { name: 'Google Pay', src: logo('google-pay'), kind: 'wordmark', ink: '#3c4043' },
  samsungpay: { name: 'Samsung Pay', src: logo('samsung-pay'), kind: 'wordmark', ink: '#1428a0' },
};

export const isPayBadge = (v: unknown): v is PayBadge =>
  typeof v === 'string' && (PAY_BADGES as readonly string[]).includes(v);
