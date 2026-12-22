import { forwardRef } from 'react';
import { Link, useHref, useNavigate, type LinkProps } from 'react-router-dom';
import { navigateSmooth } from '@/lib/pageTransition';

// <Link> con transición fluida entre páginas (lib/pageTransition.ts). `onIntent`
// se llama cuando el visitante muestra intención de entrar (pasa el cursor, toca
// o enfoca el enlace): ahí se precarga la página de destino.
// Clic con Ctrl/⌘/Shift, botón del medio o target=_blank: comportamiento normal.
export const SmoothLink = forwardRef<HTMLAnchorElement, LinkProps & { onIntent?: () => void }>(
  function SmoothLink({ to, onClick, onIntent, ...rest }, ref) {
    const navigate = useNavigate();
    const href = useHref(to);
    return (
      <Link
        ref={ref}
        to={to}
        onPointerEnter={onIntent}
        onTouchStart={onIntent}
        onFocus={onIntent}
        {...rest}
        onClick={(e) => {
          onClick?.(e);
          if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
          if (rest.target && rest.target !== '_self') return;
          e.preventDefault();
          navigateSmooth(navigate, typeof to === 'string' ? to : href);
        }}
      />
    );
  },
);
