/**
 * Page À propos.
 *
 *   Titre      les lettres arrivent par la droite en cascade (comme Projets), puis la phrase de
 *              présentation se dévoile mot à mot.
 *   Photo      le salut (tête baissée) se dévoile par-dessus le portrait de face, du haut vers le
 *              bas, au rythme de la lecture de la bio (ordinateur : photo collée à gauche pendant
 *              qu'on lit ; mobile : pendant que la photo traverse l'écran).
 *   Bio        chaque paragraphe sort d'un léger flou en arrivant.
 */
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

export function initAbout(root: HTMLElement) {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const tweens: (gsap.core.Tween | gsap.core.Timeline)[] = [];
  const triggers: ScrollTrigger[] = [];

  const title = root.querySelector<HTMLElement>('[data-about-title]');
  const lead = root.querySelector<HTMLElement>('[data-about-lead]');
  const salut = root.querySelector<HTMLElement>('[data-about-salut]');
  const photo = root.querySelector<HTMLElement>('[data-about-photo]');
  const bio = root.querySelector<HTMLElement>('[data-about-bio]');

  if (reduced) {
    if (salut) gsap.set(salut, { clipPath: 'inset(0 0 0% 0)' });
    return () => {};
  }

  // ── Titre et phrase de présentation ───────────────────────────────────────────────────────
  if (title && lead) {
    const words = lead.textContent!.trim().split(/[ \t\n\r]+/);
    lead.setAttribute('aria-label', words.join(' '));
    lead.innerHTML = words.map((w) => `<span aria-hidden="true" class="inline-block">${w}</span>`).join(' ');
    const intro = gsap.timeline({ delay: 0.15 });
    intro
      .from(title.children, { xPercent: 140, opacity: 0, duration: 1, ease: 'expo.out', stagger: 0.045 })
      .from(lead.children, { opacity: 0, filter: 'blur(8px)', duration: 0.7, ease: 'power2.out', stagger: 0.03 }, 0.35);
    tweens.push(intro);
  }

  // ── Photo : du portrait au salut ──────────────────────────────────────────────────────────
  if (salut && photo && bio) {
    const desktop = window.matchMedia('(min-width: 768px)').matches;
    tweens.push(
      gsap.fromTo(
        salut,
        { clipPath: 'inset(0 0 100% 0)' },
        {
          clipPath: 'inset(0 0 0% 0)',
          ease: 'none',
          scrollTrigger: desktop
            ? { trigger: bio, start: 'top 40%', end: 'max', scrub: 0.6 } // fini tout en bas de la page, quel que soit l'écran
            : { trigger: photo, start: 'top 60%', end: 'bottom 20%', scrub: 0.6 },
        },
      ),
    );
  }

  // ── Bio : les paragraphes sortent du flou ─────────────────────────────────────────────────
  root.querySelectorAll<HTMLElement>('[data-about-p]').forEach((p) => {
    const tw = gsap.from(p, {
      opacity: 0,
      filter: 'blur(8px)',
      duration: 0.8,
      ease: 'power2.out',
      paused: true,
    });
    tweens.push(tw);
    triggers.push(ScrollTrigger.create({ trigger: p, start: 'top 88%', once: true, onEnter: () => tw.play() }));
  });

  return () => {
    triggers.forEach((t) => t.kill());
    tweens.forEach((t) => {
      (t as gsap.core.Tween).scrollTrigger?.kill();
      t.kill();
    });
  };
}
