import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { BRAND_SHEEN } from '@/lib/brand';

// Aplica los colores de marca del rifero como variables CSS en un contenedor.
// Las páginas públicas del rifero usan estos colores para sentirse "propias".
// `metallic` agrega el brillo de metal (dorado, plata) a los rellenos de marca.
export function RiferoTheme({
  primaryColor,
  secondaryColor,
  metallic = false,
  children,
}: {
  primaryColor?: string | null;
  secondaryColor?: string | null;
  metallic?: boolean | null;
  children: React.ReactNode;
}) {
  // Dentro del administrador (la página detrás del panel, la vista previa de
  // Apariencia) la franja del teléfono la pone el panel (ThemeController): aquí
  // solo se aplican las variables de color.
  const { pathname } = useLocation();
  const inAdmin = pathname === '/login' || pathname === '/admin' || pathname.startsWith('/admin/');

  useEffect(() => {
    const root = document.documentElement;
    if (primaryColor) root.style.setProperty('--rifero-primary', primaryColor);
    if (secondaryColor) root.style.setProperty('--rifero-secondary', secondaryColor);
    // También en <html>: los diálogos se montan fuera de este contenedor.
    if (metallic) root.style.setProperty('--rifero-sheen', BRAND_SHEEN);
    else root.style.removeProperty('--rifero-sheen');

    // La franja de arriba del teléfono (hora, señal, batería) la pinta el
    // NAVEGADOR, no la página. Safari en iPhone la tiñe con el color de fondo
    // del <body>; <meta theme-color> por sí solo NO basta (se comprobó en el
    // sitio en vivo: el theme-color era correcto y la franja seguía blanca).
    // Por eso se pintan los tres: la etiqueta, el <html> y el <body>.
    // El contenido va sobre un contenedor con `min-h-screen bg-background`, así
    // que este color solo asoma donde debe: detrás de la barra de estado y en el
    // "rebote" al arrastrar la página.
    const meta = document.querySelector('meta[name="theme-color"]');
    const prevTheme = meta?.getAttribute('content') ?? null;
    const prevRootBg = root.style.backgroundColor;
    const prevBodyBg = document.body.style.backgroundColor;
    if (primaryColor && !inAdmin) {
      meta?.setAttribute('content', primaryColor);
      root.style.backgroundColor = primaryColor;
      document.body.style.backgroundColor = primaryColor;
    }

    return () => {
      root.style.removeProperty('--rifero-primary');
      root.style.removeProperty('--rifero-secondary');
      root.style.removeProperty('--rifero-sheen');
      if (inAdmin) return;
      if (prevTheme !== null) meta?.setAttribute('content', prevTheme);
      root.style.backgroundColor = prevRootBg;
      document.body.style.backgroundColor = prevBodyBg;
    };
  }, [primaryColor, secondaryColor, metallic, inAdmin]);

  return (
    <div
      className="rf-theme"
      style={
        {
          '--rifero-primary': primaryColor ?? '#0066FF',
          '--rifero-secondary': secondaryColor ?? '#0A0A0A',
          ...(metallic ? { '--rifero-sheen': BRAND_SHEEN } : {}),
        } as React.CSSProperties
      }
    >
      {children}
    </div>
  );
}
