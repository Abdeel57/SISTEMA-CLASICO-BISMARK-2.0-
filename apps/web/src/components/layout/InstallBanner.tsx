import { useLocation } from 'react-router-dom';
import { Download, X } from 'lucide-react';
import { BRAND } from '@bismark/shared';
import { useInstallPrompt } from '@/lib/pwa/useInstallPrompt';
import { useT } from '@/store/site';
import { Button } from '@/components/ui/button';
import { LogoMark } from '@/components/brand/LogoMark';

/**
 * Banner "Instala Bismark" descartable (A2HS). Aparece abajo, al alcance del
 * pulgar, solo cuando el navegador ofrece la instalación y el usuario no la ha
 * descartado antes. El descarte se recuerda en localStorage (ver useInstallPrompt).
 */
export function InstallBanner() {
  const tr = useT();
  const { pathname } = useLocation();
  const { canInstall, promptInstall, dismiss } = useInstallPrompt();
  // El administrador tiene su propia invitación (tarjeta en Inicio y fila en
  // Más) que no tapa la barra de pestañas; aquí solo páginas públicas.
  const isAdmin = pathname === '/login' || pathname === '/admin' || pathname.startsWith('/admin/');
  if (!canInstall || isAdmin) return null;

  return (
    <div className="fixed inset-x-0 bottom-0 z-50 flex justify-center px-3 pb-3 safe-bottom">
      <div className="flex w-full max-w-md items-center gap-3 rounded-2xl border bg-card p-3 shadow-2xl">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-[#1B1C20] to-brand-ink ring-1 ring-inset ring-white/10">
          <LogoMark variant="white" className="h-6 w-6" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold leading-tight">{tr('install.title', { name: BRAND.name })}</p>
          <p className="truncate text-xs text-muted-foreground">{tr('install.body')}</p>
        </div>
        <Button size="sm" onClick={() => void promptInstall()}>
          <Download className="h-4 w-4" />
          {tr('install.cta')}
        </Button>
        <button
          onClick={dismiss}
          aria-label={tr('common.close')}
          className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
