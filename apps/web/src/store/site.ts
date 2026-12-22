// Idioma y moneda del sitio ("Modo USA"), disponibles en toda la app.
//
// Se inicializan de forma SÍNCRONA desde los atributos que el backend inyecta en
// el HTML (ver apps/api/src/lib/site-html.ts), igual que se hace con el tema
// oscuro: así la página pública ya se pinta en inglés en el primer render, sin
// el parpadeo de "español → inglés" al llegar la respuesta de la API.
// En desarrollo (Vite sirve el index.html tal cual) no hay atributos y se
// corrige al cargar el perfil.
//
// Idioma en páginas públicas: manda el del dispositivo del visitante si el sitio
// lo sabe mostrar (español o inglés); si no, el que configuró el rifero. La
// moneda siempre es la del rifero. El panel no detecta nada.
import { create } from 'zustand';
import { translate, isLocale, isCurrency, formatMoney, type Currency, type Locale, type MessageKey } from '@bismark/shared';

interface SiteState {
  locale: Locale;
  currency: Currency;
  setSite: (site: { locale?: Locale | null; currency?: Currency | null }) => void;
}

// Rutas del panel del rifero: ahí no se detecta el idioma del dispositivo.
export function isAdminPath(pathname: string): boolean {
  return pathname === '/login' || pathname === '/admin' || pathname.startsWith('/admin/');
}

// Idioma del dispositivo: el primero de los idiomas preferidos del visitante que
// el sitio sabe mostrar ("en-US" → en, "es-419" → es). Así alguien con el teléfono
// en francés y el inglés como segunda opción ve la página en inglés. `null` si
// ninguno sirve: entonces se queda el idioma del rifero.
export function deviceLocale(): Locale | null {
  if (typeof navigator === 'undefined') return null;
  const prefs = navigator.languages?.length ? navigator.languages : [navigator.language];
  for (const tag of prefs) {
    const base = (tag || '').toLowerCase().split('-')[0];
    if (isLocale(base)) return base;
  }
  return null;
}

function fromHtml(): { locale: Locale; currency: Currency } {
  if (typeof document === 'undefined') return { locale: 'es', currency: 'MXN' };
  const el = document.documentElement;
  const attr = el.getAttribute('data-locale');
  const currency = el.getAttribute('data-currency');
  const site: Locale = isLocale(attr) ? attr : 'es';
  // Se decide antes del primer render para que no se vea el otro idioma un instante.
  const device = isAdminPath(window.location.pathname) ? null : deviceLocale();
  const locale = device ?? site;
  if (device) el.setAttribute('lang', locale);
  return {
    locale,
    currency: isCurrency(currency) ? currency : 'MXN',
  };
}

export const useSiteStore = create<SiteState>((set) => ({
  ...fromHtml(),
  setSite: ({ locale, currency }) =>
    set((s) => ({
      locale: isLocale(locale) ? locale : s.locale,
      currency: isCurrency(currency) ? currency : s.currency,
    })),
}));

// ── Uso en componentes ──────────────────────────────────────
// `useT()` se suscribe al idioma: al cambiar, el componente se vuelve a pintar.
export function useT(): (key: MessageKey, vars?: Record<string, string | number>) => string {
  const locale = useSiteStore((s) => s.locale);
  return (key, vars) => translate(locale, key, vars);
}

export function useLocale(): Locale {
  return useSiteStore((s) => s.locale);
}

export function useCurrency(): Currency {
  return useSiteStore((s) => s.currency);
}

// Formatea dinero en la moneda del sitio y re-pinta si la moneda cambia.
export function useMoney(): (amount: number) => string {
  const currency = useSiteStore((s) => s.currency);
  return (amount) => formatMoney(amount, currency);
}

// ── Uso fuera de React (toasts, manejadores, utilidades) ────
export function t(key: MessageKey, vars?: Record<string, string | number>): string {
  return translate(useSiteStore.getState().locale, key, vars);
}

export function money(amount: number): string {
  return formatMoney(amount, useSiteStore.getState().currency);
}

export function siteLocale(): Locale {
  return useSiteStore.getState().locale;
}
