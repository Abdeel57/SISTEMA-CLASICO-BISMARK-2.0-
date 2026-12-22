// Constantes compartidas de la plataforma.

export const BRAND = {
  name: 'Bismark',
  poweredBy: 'Impulsado por Bismark',
  generatedBy: 'Generado por Bismark',
  rootDomain: 'bismark.com',
} as const;

// Palabras reservadas que NO pueden usarse como slug/subdominio de rifero.
export const RESERVED_SLUGS = [
  'admin',
  'api',
  'www',
  'app',
  'dashboard',
  'login',
  'register',
  'registro',
  'bismark',
  'soporte',
  'support',
  'help',
  'ayuda',
  'static',
  'assets',
  'public',
  'validar',
  'validate',
  'super',
  'superadmin',
  'mail',
  'ftp',
  'cdn',
  'status',
  'about',
  'planes',
  'plans',
  'terminos',
  'privacidad',
  'r', // ruta de fallback local /r/:slug
] as const;

export const PLAN_SLUGS = {
  BASIC: 'basico',
  PRO: 'pro',
  VERIFIED: 'verificado',
} as const;

// Slug regex: letras minúsculas, números y guiones. 3-32 chars. No empieza/termina en guión.
export const SLUG_REGEX = /^[a-z0-9](?:[a-z0-9-]{1,30}[a-z0-9])$/;

export const LIMITS = {
  slugMin: 3,
  slugMax: 32,
  imageMaxBytes: 5 * 1024 * 1024, // 5 MB
  // Comprobantes: la página comprime las fotos antes de subirlas, así que en la
  // práctica pesan menos de 1 MB. El tope alto es para los PDF de la banca y para
  // los casos en que el navegador no pudo comprimir (una foto suelta de 48 MP).
  proofMaxBytes: 12 * 1024 * 1024,
  videoMaxBytes: 50 * 1024 * 1024, // 50 MB (evidencia de sorteo)
  maxTicketsHardCap: 1_000_000, // tope de seguridad del sistema (boletos por rifa)
  maxTicketsPerOrderHardCap: 1000, // tope duro de boletos en una sola orden
  defaultReserveMinutes: 120,
  maxArticleQtyPerOrder: 100,
  maxArticleImages: 6,
} as const;

// Preguntas frecuentes por defecto de la página pública. Se muestran mientras
// el rifero no guarde las suyas, y precargan el editor del admin.
export const DEFAULT_FAQS = [
  {
    q: '¿Cómo participo?',
    a: 'Entra a la rifa, elige tus números disponibles, apártalos con tu nombre y teléfono, y realiza tu pago.',
  },
  {
    q: '¿Cómo pago mis boletos?',
    a: 'Haz tu transferencia o depósito a los datos del organizador (los ves en “Métodos de pago”) y sube tu comprobante. El organizador confirma tu pago.',
  },
  {
    q: '¿Dónde veo mis boletos?',
    a: 'En “Verificar mis boletos” buscas con tu teléfono tus boletos apartados o pagados, subes tu comprobante y abres tu boleto digital.',
  },
  {
    q: '¿Cuándo se realiza el sorteo?',
    a: 'En la fecha indicada en cada rifa. Tu boleto pagado es tu boleto participante.',
  },
  {
    q: '¿Es confiable?',
    a: 'Cada boleto pagado genera un boleto digital con código QR para validarlo el día del sorteo.',
  },
] as const;

export const ALLOWED_IMAGE_MIME = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
] as const;

// Comprobantes de pago: además de las imágenes, se aceptan los PDF que entrega
// la banca en línea y el HEIC del iPhone. La página los convierte a JPEG antes
// de subirlos, pero si el navegador no pudo hacerlo, el servidor no lo rechaza:
// vale más recibir el comprobante que dejar al comprador atorado.
export const ALLOWED_PROOF_MIME = [
  ...ALLOWED_IMAGE_MIME,
  'image/heic',
  'image/heif',
  'image/heic-sequence',
  'image/heif-sequence',
  'application/pdf',
] as const;

export const ALLOWED_VIDEO_MIME = [
  'video/mp4',
  'video/webm',
  'video/quicktime', // .mov (iPhone)
] as const;

// ── Países / lada telefónica ─────────────────────────────────
// Países soportados para el teléfono del comprador. La lada (dialCode) se
// antepone al número nacional para armar el enlace de WhatsApp (wa.me/52…).
// México es el predeterminado; USA permite atender clientes con número +1.
export const PHONE_COUNTRIES = [
  { code: 'MX', label: 'México', dialCode: '52', flag: '🇲🇽' },
  { code: 'US', label: 'USA', dialCode: '1', flag: '🇺🇸' },
] as const;

export type CountryCode = (typeof PHONE_COUNTRIES)[number]['code'];

export const DEFAULT_COUNTRY: CountryCode = 'MX';

// Estados de USA (para el selector cuando el comprador elige USA). DC incluido.
export const US_STATES = [
  'Alabama',
  'Alaska',
  'Arizona',
  'Arkansas',
  'California',
  'Colorado',
  'Connecticut',
  'Delaware',
  'District of Columbia',
  'Florida',
  'Georgia',
  'Hawaii',
  'Idaho',
  'Illinois',
  'Indiana',
  'Iowa',
  'Kansas',
  'Kentucky',
  'Louisiana',
  'Maine',
  'Maryland',
  'Massachusetts',
  'Michigan',
  'Minnesota',
  'Mississippi',
  'Missouri',
  'Montana',
  'Nebraska',
  'Nevada',
  'New Hampshire',
  'New Jersey',
  'New Mexico',
  'New York',
  'North Carolina',
  'North Dakota',
  'Ohio',
  'Oklahoma',
  'Oregon',
  'Pennsylvania',
  'Rhode Island',
  'South Carolina',
  'South Dakota',
  'Tennessee',
  'Texas',
  'Utah',
  'Vermont',
  'Virginia',
  'Washington',
  'West Virginia',
  'Wisconsin',
  'Wyoming',
] as const;

export const MEXICAN_STATES = [
  'Aguascalientes',
  'Baja California',
  'Baja California Sur',
  'Campeche',
  'Chiapas',
  'Chihuahua',
  'Ciudad de México',
  'Coahuila',
  'Colima',
  'Durango',
  'Estado de México',
  'Guanajuato',
  'Guerrero',
  'Hidalgo',
  'Jalisco',
  'Michoacán',
  'Morelos',
  'Nayarit',
  'Nuevo León',
  'Oaxaca',
  'Puebla',
  'Querétaro',
  'Quintana Roo',
  'San Luis Potosí',
  'Sinaloa',
  'Sonora',
  'Tabasco',
  'Tamaulipas',
  'Tlaxcala',
  'Veracruz',
  'Yucatán',
  'Zacatecas',
] as const;

// ── Logos de pago ────────────────────────────────────────────
// Red de la tarjeta que el rifero elige para un método (logo abajo a la derecha
// de la tarjeta). Vacío = sin red.
export const CARD_NETWORKS = ['visa', 'mastercard', 'amex', 'discover'] as const;
export type CardNetwork = (typeof CARD_NETWORKS)[number];

// Pasarelas que el rifero puede mostrar como insignias «Aceptamos». Bismark no
// cobra con ellas: solo avisan al comprador; el cobro se acuerda por WhatsApp.
export const PAY_BADGES = ['stripe', 'klarna', 'afterpay', 'amazonpay', 'googlepay', 'samsungpay'] as const;
export type PayBadge = (typeof PAY_BADGES)[number];
