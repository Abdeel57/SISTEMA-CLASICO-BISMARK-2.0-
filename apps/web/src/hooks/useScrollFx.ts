import { useLayoutEffect, type RefObject } from 'react';
import { isIntroCovering } from '@/lib/intro';

// Efectos al deslizar de las páginas públicas (estilos en index.css, sección
// "Efectos al deslizar"). Todo dentro de `root`:
//   1. Lo que se ve al abrir la página ENTRA con una presentación escalonada
//      (data-revealed="in"), mientras la intro de Bismark se desvanece encima
//      (fundido cruzado: la pantalla nunca queda vacía).
//   2. Todo lo demás SIGUE AL DEDO (data-revealed="scrub"): cada [data-reveal]
//      sube, crece o gira según qué tanto se ha deslizado, y regresa si se
//      sube. Al irse por arriba, los elementos medianos se alejan un poco. Las
//      fotos (.rv-media) se mueven más lento que su tarjeta: capas de
//      profundidad. Lo que entró al abrir también sigue al dedo después.
//      Variantes en el valor: "" (subir), "zoom", "pop", "left", "right",
//      "fade", "tilt" (se levanta en 3D) y "cover" (solo presentación).
//   3. Parallax de la portada ([data-parallax]) y barra de progreso: con
//      animaciones ligadas al scroll del navegador (corren fuera del hilo
//      principal); en navegadores sin ellas, desde aquí.
//
// Rendimiento (teléfonos): el JS escribe directamente opacity/translate/scale/
// rotate de cada elemento —propiedades que el navegador mueve sin volver a
// pintar— y solo si cambiaron. Nada de variables CSS heredadas (obligarían a
// recalcular los estilos de todo lo que hay dentro en cada cuadro). Solo lo
// que está cerca de la pantalla se prepara en su propia capa (will-change):
// pocas capas, poca memoria. El alto de pantalla es el estable (sin contar la
// barra de direcciones del teléfono, que aparece y desaparece al deslizar).
// Las posiciones se miden de la maqueta (offsetTop), no de lo que se ve, para
// que la animación no se persiga a sí misma, y se vuelven a medir cuando algo
// cambia de tamaño (imágenes, preguntas abiertas, cuadrícula).
// Con "reducir movimiento" no se oculta ni se mueve nada.
const STEP_MS = 65; // separación entre elementos que se presentan juntos
const MAX_STEPS = 6; // tope del escalonado (~0.4 s)
const LONGEST_MS = 1700; // duración de la presentación más larga (portada)
const INTRO_MAX_MS = 9500; // la red de seguridad de index.html quita la intro a los 9 s
const ENTRY = 0.6; // fracción del alto de pantalla que recorre un elemento para entrar del todo
const EXIT_MAX_H = 0.6; // más altos que esto no se alejan al salir (texto largo que se está leyendo)
const SMOOTH_MS = 70; // inercia: sigue al dedo, pero sin tirones
const ZONE = 0.6; // margen (en pantallas) arriba y abajo donde los elementos ya tienen su capa

// De dónde viene cada variante (lo mismo que antes hacía el CSS con calc()).
interface Variant {
  tx: number; // px
  ty: number; // px
  s: number;
  r: number; // grados
  x: boolean; // gira sobre el eje X (3D) en vez del Z
}
const BASE: Variant = { tx: 0, ty: 90, s: 0.86, r: 0, x: false };
const VARIANTS: Record<string, Variant> = {
  zoom: { tx: 0, ty: 0, s: 0.7, r: 0, x: false },
  left: { tx: -110, ty: 0, s: 0.94, r: 0, x: false },
  right: { tx: 110, ty: 0, s: 0.94, r: 0, x: false },
  fade: { tx: 0, ty: 28, s: 1, r: 0, x: false },
  pop: { tx: 0, ty: 0, s: 0.5, r: -12, x: false },
  tilt: { tx: 0, ty: 96, s: 0.9, r: 38, x: true },
};

interface Item {
  el: HTMLElement;
  v: Variant;
  media: HTMLElement[]; // .rv-media propias (no las de un [data-reveal] anidado)
  lines: HTMLElement[]; // .rv-line-l / .rv-line-r propias
  intro: boolean; // en presentación con tiempo: el CSS mueve el elemento; aquí solo la foto
  top: number; // posición en la página (maqueta, sin transformaciones)
  h: number;
  travel: number; // cuánto debe subir su borde superior para quedar entrado
  exit: boolean;
  hidden: boolean;
  lock: boolean; // entró al abrir: se queda entero hasta que el dedo "lo alcance"
  near: boolean; // cerca de la pantalla: tiene su propia capa
  p: number;
  q: number;
  d: number;
  w: string; // lo último escrito (no se toca el DOM si no cambió)
  wd: string; // lo último escrito en la profundidad de las fotos
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const clamp1 = (v: number) => (v < -1 ? -1 : v > 1 ? 1 : v);
const ease = (raw: number) => 1 - (1 - raw) * (1 - raw);

function docTop(el: HTMLElement): number {
  let t = 0;
  for (let n: HTMLElement | null = el; n; n = n.offsetParent as HTMLElement | null) t += n.offsetTop;
  return t;
}

// Alto de pantalla estable: el de la ventana sin la barra de direcciones
// oculta. innerHeight cambia a media deslizada en el teléfono y haría saltar
// todos los efectos a la vez.
const viewportH = () => document.documentElement.clientHeight || window.innerHeight;

const STYLE_PROPS = ['opacity', 'translate', 'scale', 'rotate', 'will-change'] as const;
function clearStyles(n: HTMLElement) {
  for (const prop of STYLE_PROPS) n.style.removeProperty(prop);
}

const CSS_SCROLL =
  typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && CSS.supports('animation-timeline: scroll()');

export function useScrollFx(root: RefObject<HTMLElement>, enabled: boolean) {
  useLayoutEffect(() => {
    const el = root.current;
    if (!enabled || !el) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

    el.setAttribute('data-fx', '');
    const items: Item[] = [];
    const touched = new Set<HTMLElement>();
    const stages = new Set<HTMLElement>(); // contenedores con perspectiva (tarjetas en 3D)
    const timers = new Set<number>();
    let raf = 0;
    let last = 0;
    let measureQueued = 0;
    let scanQueued = 0;
    let watchRaf = 0;
    let parallax: HTMLElement[] = [];
    let progress: HTMLElement[] = [];
    let vh = viewportH();
    let vw = window.innerWidth;

    const maxScroll = () => Math.max(0, document.documentElement.scrollHeight - vh);

    const own = (t: HTMLElement, selector: string) =>
      [...t.querySelectorAll<HTMLElement>(selector)].filter((n) => n.parentElement?.closest('[data-reveal]') === t);

    const measureItem = (it: Item, max: number) => {
      const e = it.el;
      it.hidden = e.offsetParent === null;
      it.h = Math.max(1, e.offsetHeight);
      it.top = docTop(e);
      it.exit = it.h < vh * EXIT_MAX_H;
      // Al final de la página no hay más recorrido: lo que esté abajo del todo
      // debe poder terminar de entrar con lo que queda por deslizar.
      const room = vh - (it.top - max);
      it.travel = Math.max(40, Math.min(vh * ENTRY, room * 0.92));
    };

    // Metas según el desplazamiento actual.
    const targets = (it: Item, y: number) => {
      if (it.hidden) return { tp: 1, tq: 0, td: 0 };
      const top = it.top - y;
      let tp = ease(clamp01((vh - top) / it.travel));
      if (it.lock) {
        if (tp >= 0.999 || tp <= 0.001) it.lock = false;
        else tp = 1;
      }
      return {
        tp,
        tq: it.exit ? clamp01(-top / it.h) : 0,
        td: clamp1((top + it.h / 2 - vh / 2) / vh),
      };
    };

    // Capa propia solo cerca de la pantalla (antes de que llegue, para que no
    // tenga que pintarse justo cuando empieza a moverse).
    const isNear = (it: Item, y: number) =>
      !it.hidden && it.top < y + vh * (1 + ZONE) && it.top + it.h > y - vh * ZONE;
    const applyNear = (it: Item, near: boolean) => {
      it.near = near;
      // En la presentación, la capa del elemento la pone el CSS.
      if (!it.intro) it.el.style.setProperty('will-change', near ? 'transform, opacity' : '');
      for (const m of it.media) m.style.setProperty('will-change', near ? 'transform' : '');
      for (const l of it.lines) l.style.setProperty('will-change', near ? 'transform' : '');
    };
    const setNear = (it: Item, y: number) => {
      const near = isNear(it, y);
      if (near !== it.near) applyNear(it, near);
    };

    const writeDepth = (it: Item) => {
      const d = (it.d * -4).toFixed(2);
      if (d === it.wd) return;
      it.wd = d;
      for (const m of it.media) m.style.setProperty('translate', `0 ${d}%`);
    };

    const write = (it: Item) => {
      writeDepth(it);
      if (it.intro) return;
      const { p, q, v } = it;
      const key = `${p.toFixed(3)}|${q.toFixed(3)}`;
      if (key === it.w) return;
      it.w = key;
      const s = it.el.style;
      if (p >= 1 && q <= 0) {
        // En su lugar: sin nada encima (como si no hubiera efecto).
        s.removeProperty('opacity');
        s.removeProperty('translate');
        s.removeProperty('scale');
        s.removeProperty('rotate');
      } else {
        const a = 1 - p;
        s.setProperty('opacity', (p * (1 - q * 0.55)).toFixed(3));
        s.setProperty('translate', `${(a * v.tx).toFixed(1)}px ${(a * v.ty - q * 40).toFixed(1)}px`);
        s.setProperty('scale', (v.s + (1 - v.s) * p - q * 0.08).toFixed(4));
        const r = a * v.r;
        if (r) s.setProperty('rotate', v.x ? `x ${r.toFixed(2)}deg` : `${r.toFixed(2)}deg`);
        else s.removeProperty('rotate');
      }
      const ms = p >= 1 ? '' : (1.1 + (1 - p) * 0.18).toFixed(4);
      for (const m of it.media) {
        if (ms) m.style.setProperty('scale', ms);
        else m.style.removeProperty('scale');
      }
      for (const l of it.lines) {
        if (p >= 1) l.style.removeProperty('scale');
        else l.style.setProperty('scale', `${p.toFixed(4)} 1`);
      }
    };

    // Solo para navegadores sin animaciones ligadas al scroll.
    const fallbackScroll = (y: number) => {
      if (y <= vh * 1.5) {
        for (const p of parallax) {
          const f = parseFloat(p.dataset.parallax || '0.3');
          const z = 1 + Math.min(y / vh, 1.5) * 0.12;
          p.style.transform = `translate3d(0, ${(y * f).toFixed(1)}px, 0) scale(${z.toFixed(4)})`;
        }
      }
      const max = maxScroll();
      const ratio = max > 0 ? Math.min(1, y / max) : 0;
      for (const b of progress) b.style.transform = `scaleX(${ratio.toFixed(4)})`;
    };

    // Un cuadro: metas según el desplazamiento y acercamiento suave hacia ellas.
    const tick = (now: number) => {
      raf = 0;
      const dt = last ? Math.min(64, now - last) : 16;
      last = now;
      const k = 1 - Math.exp(-dt / SMOOTH_MS);
      const y = Math.max(0, window.scrollY);
      let moving = false;

      for (const it of items) {
        const { tp, tq, td } = targets(it, y);
        it.p += (tp - it.p) * k;
        it.q += (tq - it.q) * k;
        it.d += (td - it.d) * k;
        if (Math.abs(tp - it.p) < 0.001 && Math.abs(tq - it.q) < 0.001 && Math.abs(td - it.d) < 0.001) {
          it.p = tp;
          it.q = tq;
          it.d = td;
        } else {
          moving = true;
        }
        setNear(it, y);
        write(it);
      }
      if (!CSS_SCROLL) fallbackScroll(y);

      if (moving) raf = requestAnimationFrame(tick);
      else last = 0;
    };
    const kick = () => {
      if (!raf) raf = requestAnimationFrame(tick);
    };

    const measure = () => {
      measureQueued = 0;
      const max = maxScroll();
      for (let i = items.length - 1; i >= 0; i--) {
        if (items[i].el.isConnected) measureItem(items[i], max);
        else items.splice(i, 1);
      }
      parallax = [...el.querySelectorAll<HTMLElement>('[data-parallax]')];
      progress = [...el.querySelectorAll<HTMLElement>('[data-scroll-progress]')];
      for (const p of parallax) p.style.setProperty('--px', p.dataset.parallax || '0.3');
      kick();
    };
    const queueMeasure = () => {
      if (!measureQueued) measureQueued = requestAnimationFrame(measure);
    };
    // La barra de direcciones del teléfono cambia el alto de la ventana a media
    // deslizada: eso no mueve nada de la página, así que no se vuelve a medir.
    const onResize = () => {
      const h = viewportH();
      if (window.innerWidth === vw && Math.abs(h - vh) < 1) return;
      vw = window.innerWidth;
      vh = h;
      queueMeasure();
    };

    const makeItem = (t: HTMLElement, intro: boolean): Item => {
      const it: Item = {
        el: t,
        v: VARIANTS[t.dataset.reveal || ''] ?? BASE,
        media: own(t, '.rv-media'),
        lines: own(t, '.rv-line-l, .rv-line-r'),
        intro,
        top: 0,
        h: 1,
        travel: 1,
        exit: false,
        hidden: false,
        lock: intro,
        near: false,
        p: 1,
        q: 0,
        d: 0,
        w: '',
        wd: '',
      };
      // Las tarjetas que se levantan en 3D necesitan perspectiva en su
      // contenedor (se pone una vez aquí: un selector :has() en el CSS haría
      // revisar toda la página con cada cambio).
      const stage = it.v.x ? t.parentElement : null;
      if (stage && !stages.has(stage) && !stage.style.perspective) {
        stage.style.perspective = '1100px';
        stages.add(stage);
      }
      measureItem(it, maxScroll());
      const y = Math.max(0, window.scrollY);
      const { tp, tq, td } = targets(it, y);
      // La profundidad de las fotos arranca ya en su sitio (sin deslizarse
      // después); si viene de la presentación, el elemento arranca entero.
      it.d = td;
      if (!intro) {
        it.p = tp;
        it.q = tq;
      }
      setNear(it, y);
      write(it);
      items.push(it);
      return it;
    };

    // Pasa un elemento a "seguir al dedo".
    const addScrub = (t: HTMLElement) => {
      makeItem(t, false);
      t.dataset.revealed = 'scrub';
      kick();
    };

    // Presentación con tiempo (lo visible al abrir). Al terminar, sigue al dedo
    // desde donde quedó (entero y quieto: sin salto).
    const reveal = (t: HTMLElement, delay: number) => {
      t.style.setProperty('--rv-delay', `${delay}ms`);
      const it = t.dataset.reveal === 'cover' ? null : makeItem(t, true);
      t.dataset.revealed = 'in';
      const id = window.setTimeout(() => {
        timers.delete(id);
        if (!t.isConnected) return;
        if (!it) {
          t.dataset.revealed = 'done';
          return;
        }
        // El JS toma el control: capa propia ya puesta antes de quitar la del
        // CSS (sin volver a pintar) y, si se deslizó durante la presentación,
        // se aleja suave en vez de saltar.
        it.intro = false;
        applyNear(it, isNear(it, Math.max(0, window.scrollY)));
        it.p = 1;
        it.q = 0;
        it.w = '';
        write(it);
        t.dataset.revealed = 'scrub';
        kick();
      }, delay + LONGEST_MS);
      timers.add(id);
    };

    const scan = () => {
      scanQueued = 0;
      const fresh = [...el.querySelectorAll<HTMLElement>('[data-reveal]:not([data-revealed])')];
      if (!fresh.length) return;
      const shots: { t: HTMLElement; top: number; left: number }[] = [];
      for (const t of fresh) {
        touched.add(t);
        const r = t.getBoundingClientRect();
        const visible = t.offsetParent !== null && r.bottom > 0 && r.top < vh;
        if (visible || t.dataset.reveal === 'cover') shots.push({ t, top: r.top, left: r.left });
        else addScrub(t);
      }
      shots
        .sort((a, b) => a.top - b.top || a.left - b.left)
        .forEach((s, i) => reveal(s.t, Math.min(i, MAX_STEPS) * STEP_MS));
      queueMeasure();
    };
    const mo = new MutationObserver(() => {
      if (!scanQueued) scanQueued = requestAnimationFrame(scan);
    });
    // Imágenes que cargan, preguntas que se abren, la cuadrícula que aparece:
    // todo lo que cambie el alto de la página mueve las posiciones.
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(queueMeasure) : null;

    // La presentación empieza en cuanto la intro de Bismark EMPIEZA a irse: el
    // contenido entra mientras ella se desvanece encima (si esperara a que
    // terminara, por un instante se vería la página vacía: el parpadeo). Tope
    // de seguridad por si la intro nunca avisa (la red de index.html la quita
    // sin evento): el contenido no se queda oculto.
    let started = false;
    const start = () => {
      if (started) return;
      started = true;
      document.removeEventListener('bismark-intro:done', start);
      window.clearTimeout(fallback);
      cancelAnimationFrame(watchRaf);
      scan();
      mo.observe(el, { childList: true, subtree: true });
      ro?.observe(el);
      document.fonts?.ready.then(queueMeasure, () => {});
    };
    const watchIntro = () => {
      watchRaf = 0;
      if (!isIntroCovering()) start();
      else watchRaf = requestAnimationFrame(watchIntro);
    };
    const fallback = window.setTimeout(start, INTRO_MAX_MS);
    if (isIntroCovering()) {
      document.addEventListener('bismark-intro:done', start);
      watchRaf = requestAnimationFrame(watchIntro);
    } else start();

    measure();
    window.addEventListener('scroll', kick, { passive: true });
    window.addEventListener('resize', onResize);

    return () => {
      document.removeEventListener('bismark-intro:done', start);
      window.clearTimeout(fallback);
      mo.disconnect();
      ro?.disconnect();
      timers.forEach((id) => window.clearTimeout(id));
      cancelAnimationFrame(raf);
      cancelAnimationFrame(measureQueued);
      cancelAnimationFrame(scanQueued);
      cancelAnimationFrame(watchRaf);
      window.removeEventListener('scroll', kick);
      window.removeEventListener('resize', onResize);
      // Todo vuelve a su estado natural (y un nuevo arranque empieza de cero).
      for (const it of items) {
        it.media.forEach(clearStyles);
        it.lines.forEach(clearStyles);
      }
      touched.forEach((t) => {
        delete t.dataset.revealed;
        clearStyles(t);
        t.style.removeProperty('--rv-delay');
      });
      stages.forEach((s) => s.style.removeProperty('perspective'));
      for (const p of parallax) {
        p.style.removeProperty('--px');
        p.style.removeProperty('transform');
      }
      for (const b of progress) b.style.removeProperty('transform');
      el.removeAttribute('data-fx');
    };
  }, [root, enabled]);
}
