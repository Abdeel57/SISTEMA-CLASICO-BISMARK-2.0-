import { cn } from '@/lib/cn';
import { LogoMark } from './LogoMark';
import logoDarkUrl from '@/assets/bismark-logo-dark.svg';
import logoLightUrl from '@/assets/bismark-logo-light.svg';

// Logotipo horizontal de Bismark (monograma + BISMARK + "MARKETING DIGITAL" en
// curvas). El alto lo da `className` (h-8 por defecto); el ancho se ajusta solo
// a la proporción.
//   tone="dark"  → monograma y nombre en negro (superficies claras).
//   tone="light" → monograma y nombre en blanco (superficies oscuras).
//   tone="auto"  → negro en tema claro, blanco en tema oscuro.
// withText=false deja solo el monograma.
export function Logo({
  className,
  withText = true,
  tone = 'auto',
}: {
  className?: string;
  withText?: boolean;
  tone?: 'dark' | 'light' | 'auto';
}) {
  if (!withText) {
    return <LogoMark variant={tone === 'light' ? 'white' : tone} className={cn('h-8 w-8', className)} />;
  }

  const img = (src: string, extra?: string) => (
    <img src={src} alt="Bismark" draggable={false} className={cn('block h-full w-auto select-none', extra)} />
  );

  return (
    <span className={cn('inline-flex h-8 shrink-0 items-center', className)}>
      {tone === 'dark' && img(logoDarkUrl)}
      {tone === 'light' && img(logoLightUrl)}
      {tone === 'auto' && (
        <>
          {img(logoDarkUrl, 'dark:hidden')}
          {img(logoLightUrl, 'hidden dark:block')}
        </>
      )}
    </span>
  );
}
