export const webEnv = {
  apiUrl: (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') || '/api',
  brandName: (import.meta.env.VITE_BRAND_NAME as string | undefined) || 'Bismark',
  // WhatsApp de Bismark (el desarrollador del sitio). Lo enlazan el pie de
  // página "Desarrollado por Bismark", el inicio de sesión y la Asistencia del
  // panel. Número con código de país, sin "+".
  bismarkWhatsapp: (import.meta.env.VITE_BISMARK_WHATSAPP as string | undefined)?.trim() || '',
  // Sitio web de Bismark para el enlace «Conoce Bismark» del pie de página.
  // URL completa (https://…). Vacío = sin enlace.
  bismarkSite: (import.meta.env.VITE_BISMARK_SITE as string | undefined)?.trim() || '',
  // Chat de atención 24 h del administrador (burbuja «Asistencia»). URL de la
  // ventana de chat que se abre dentro del panel. Vacío = se ofrece WhatsApp.
  supportChatUrl: (import.meta.env.VITE_SUPPORT_CHAT_URL as string | undefined)?.trim() || '',
  // Monitoreo de errores (Sentry) y analítica (PostHog). Vacío = desactivado.
  sentryDsn: (import.meta.env.VITE_SENTRY_DSN as string | undefined) || '',
  posthogKey: (import.meta.env.VITE_POSTHOG_KEY as string | undefined) || '',
  posthogHost: (import.meta.env.VITE_POSTHOG_HOST as string | undefined) || 'https://us.i.posthog.com',
  prod: import.meta.env.PROD,
};
