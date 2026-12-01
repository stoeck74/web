/**
 * Accès partagé à l'instance Lenis (créée et recréée par app.ts à chaque page)
 * pour les scripts de page qui pilotent eux-mêmes le défilement (accueil).
 * Sans Lenis (mouvements réduits), on retombe sur le scroll natif.
 */
import type Lenis from 'lenis';

let current: Lenis | null = null;

export const setLenis = (l: Lenis | null) => (current = l);
export const getLenis = () => current;

/** Bloque le défilement libre : la page ne bouge plus que par scrollToY */
export function lockScroll() {
  if (current) current.stop();
  else document.documentElement.style.overflow = 'hidden';
}

export function unlockScroll() {
  if (current) current.start();
  document.documentElement.style.overflow = '';
}

/** Défilement piloté vers une position, même quand le défilement libre est bloqué */
export function scrollToY(y: number, onComplete?: () => void) {
  if (current) {
    current.scrollTo(y, {
      force: true,
      lock: true,
      duration: 1.3,
      easing: (t) => (t === 1 ? 1 : 1 - Math.pow(2, -10 * t)), // expo.out
      onComplete: () => onComplete?.(),
    });
  } else {
    window.scrollTo({ top: y, behavior: 'auto' });
    onComplete?.();
  }
}

/** Saut immédiat, sans animation (remise à zéro d'une page pilotée) */
export function jumpToY(y: number) {
  if (current) current.scrollTo(y, { immediate: true, force: true });
  window.scrollTo(0, y);
}
