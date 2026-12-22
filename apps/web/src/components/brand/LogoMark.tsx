import { cn } from '@/lib/cn';
import markUrl from '@/assets/bismark-mark.svg';

// Monograma oficial de Bismark: cuadro redondeado con la B calada (negro
// #0A0A0A sobre transparente).
//   variant="auto"  → negro en tema claro, blanco en tema oscuro (default).
//   variant="dark"  → siempre negro (superficies claras).
//   variant="white" → siempre blanco (fondos oscuros, azules o fotos).
export function LogoMark({
  className,
  variant = 'auto',
}: {
  className?: string;
  variant?: 'auto' | 'dark' | 'white';
}) {
  return (
    <img
      src={markUrl}
      alt="Bismark"
      draggable={false}
      className={cn(
        'block h-8 w-8 select-none object-contain',
        variant === 'white' && 'brightness-0 invert',
        variant === 'auto' && 'dark:brightness-0 dark:invert',
        className,
      )}
    />
  );
}
