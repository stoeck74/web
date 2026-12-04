/**
 * Page Projets : une ligne par projet (vidéo 70 % + nom et interventions sur le blanc, côté
 * alterné, vidéo à 50 % au survol, géré en CSS).
 *
 *   En-tête    les lettres du mot arrivent par la droite en cascade, la phrase se dévoile mot à
 *              mot ; au défilement, le mot glisse doucement vers la gauche.
 *   Lignes     à l'arrivée, la vidéo se découvre depuis leur bord extérieur (jamais
 *              depuis le bas), le nom du projet est tapé (sans curseur), effacé si l'on remonte.
 *   Vidéos     ne tournent que pendant que leur ligne est visible.
 */
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

export function initProjects(root: HTMLElement) {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const triggers: ScrollTrigger[] = [];
  const tweens: (gsap.core.Tween | gsap.core.Timeline)[] = [];

  // ── En-tête ────────────────────────────────────────────────────────────────────────────────
  const head = root.querySelector<HTMLElement>('[data-proj-head]');
  const headTitle = head?.querySelector<HTMLElement>('[data-head-title]');
  const headBases = [...(head?.querySelectorAll<HTMLElement>('[data-head-base]') ?? [])];
  if (head && headTitle && headBases.length) {
    // découpe des phrases en mots (le texte reste lisible tel quel pour les lecteurs d'écran) ;
    // les espaces insécables (devant « ! », « : »…) restent collés au mot
    const wordEls = headBases.flatMap((el) => {
      const words = el.textContent!.trim().split(/[ \t\n\r]+/);
      el.setAttribute('aria-label', words.join(' '));
      el.innerHTML = words.map((w) => `<span aria-hidden="true" class="inline-block">${w}</span>`).join(' ');
      return [...el.children] as HTMLElement[];
    });
    const letters = [...headTitle.children] as HTMLElement[];
    if (!reduced) {
      const intro = gsap.timeline({ delay: 0.15 });
      intro
        .from(letters, { xPercent: 140, opacity: 0, duration: 1, ease: 'expo.out', stagger: 0.045 })
        .from(wordEls, { opacity: 0, filter: 'blur(8px)', duration: 0.7, ease: 'power2.out', stagger: 0.025 }, 0.35);
      tweens.push(intro);
      tweens.push(
        gsap.to(headTitle, {
          xPercent: -6,
          ease: 'none',
          scrollTrigger: { trigger: head, start: 'top top', end: 'bottom top', scrub: true },
        }),
      );
    }
  }

  // ── Lignes de projets ──────────────────────────────────────────────────────────────────────
  root.querySelectorAll<HTMLElement>('[data-row]').forEach((row) => {
    const flip = row.hasAttribute('data-flip');
    const main = row.querySelector<HTMLElement>('[data-main]');

    // Découverte de la vidéo depuis son bord extérieur
    if (!reduced && main) {
      const fromOuter = (left: boolean) => (left ? 'inset(0 100% 0 0)' : 'inset(0 0 0 100%)');
      const tl = gsap.timeline({ paused: true });
      tl.fromTo(main, { clipPath: fromOuter(!flip) }, { clipPath: 'inset(0 0% 0 0%)', duration: 1.1, ease: 'expo.inOut' });
      const rule = row.parentElement?.querySelector<HTMLElement>('[data-rule]');
      if (rule) tl.fromTo(rule, { scaleX: 0 }, { scaleX: 1, duration: 1.2, ease: 'expo.inOut' }, 0);
      tweens.push(tl);
      triggers.push(ScrollTrigger.create({ trigger: row.parentElement ?? row, start: 'top 85%', once: true, onEnter: () => tl.play() }));
    }

    // Nom tapé à l'arrivée (sans curseur), effacé si l'on remonte
    const title = row.querySelector<HTMLElement>('[data-row-title]');
    if (title && !reduced) {
      const text = title.dataset.text ?? title.textContent ?? '';
      title.textContent = '';
      const state = { n: 0 };
      const render = () => (title.textContent = text.slice(0, Math.round(state.n)));
      const type = (show: boolean) =>
        gsap.to(state, {
          n: show ? text.length : 0,
          duration: show ? text.length * 0.04 : text.length * 0.02,
          ease: 'none',
          overwrite: true,
          onUpdate: render,
        });
      triggers.push(
        ScrollTrigger.create({
          trigger: row,
          start: 'top 70%',
          onEnter: () => type(true),
          onLeaveBack: () => type(false),
        }),
      );
    }

    // Vidéo : seulement quand la ligne est visible
    const video = row.querySelector<HTMLVideoElement>('video');
    if (video) {
      triggers.push(
        ScrollTrigger.create({
          trigger: row,
          start: 'top bottom',
          end: 'bottom top',
          onToggle: (self) => (self.isActive ? video.play().catch(() => {}) : video.pause()),
        }),
      );
    }
  });

  // ── Boutons magnétiques (d'après les Magnetic Buttons de Codrops) ──────────────────────────
  // Quand la souris approche (1,5 × la largeur du bouton), le bouton glisse vers elle (30 % de
  // l'écart), son texte un peu à contre-sens, et l'encre monte en le remplissant ; elle ressort
  // par le haut quand la souris s'éloigne. Positions mesurées à chaque image : la ligne change de
  // largeur au survol (70/50), le bouton bouge avec elle.
  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  const magnets = finePointer && !reduced ? [...root.querySelectorAll<HTMLElement>('[data-magnet]')] : [];
  const mouse = { x: -9999, y: -9999 };
  const onMove = (e: MouseEvent) => {
    mouse.x = e.clientX;
    mouse.y = e.clientY;
  };
  const css = getComputedStyle(document.documentElement);
  const INK = css.getPropertyValue('--color-ink').trim() || '#0e0f10';
  const PAPER = css.getPropertyValue('--color-paper').trim() || '#f4f5f5';
  const mags = magnets.map((el) => ({
    el,
    deco: el.querySelector<HTMLElement>('[data-magnet-deco]')!,
    fill: el.querySelector<HTMLElement>('[data-magnet-fill]')!,
    text: el.querySelector<HTMLElement>('[data-magnet-text]')!,
    label: el.querySelector<HTMLElement>('[data-magnet-label]')!,
    tx: 0,
    ty: 0,
    s: 1,
    hover: false,
  }));
  const tick = () => {
    for (const m of mags) {
      // position sans le décalage magnétique en cours
      const r = m.el.getBoundingClientRect();
      const cx = r.left + r.width / 2 - m.tx;
      const cy = r.top + r.height / 2 - m.ty;
      if (cy < -r.height * 2 || cy > window.innerHeight + r.height * 2) continue; // hors écran
      const dx = mouse.x - cx;
      const dy = mouse.y - cy;
      const near = Math.hypot(dx, dy) < r.width * 1.5;
      if (near !== m.hover) {
        m.hover = near;
        gsap.killTweensOf([m.fill, m.label]);
        if (near) {
          gsap.fromTo(m.fill, { yPercent: 75 }, { yPercent: 0, duration: 0.5, ease: 'power3.out' });
          gsap.to(m.label, { scale: 0.85, color: PAPER, duration: 0.4, ease: 'expo.out' });
        } else {
          gsap.to(m.fill, { yPercent: -75, duration: 0.4, ease: 'power3.out' });
          gsap.to(m.label, { scale: 1, color: INK, duration: 0.4, ease: 'expo.out' });
        }
      }
      const ease = 0.1;
      m.tx += ((near ? dx * 0.3 : 0) - m.tx) * ease;
      m.ty += ((near ? dy * 0.3 : 0) - m.ty) * ease;
      m.s += ((near ? 1.25 : 1) - m.s) * 0.2;
      m.el.style.transform = `translate3d(${m.tx}px, ${m.ty}px, 0)`;
      m.text.style.transform = `translate3d(${-m.tx * 0.2}px, ${-m.ty * 0.2}px, 0)`;
      m.deco.style.transform = `scale(${m.s})`;
    }
  };
  mags.forEach((m) => gsap.set(m.fill, { yPercent: 75 })); // encre au repos, sous le bouton
  if (mags.length) {
    window.addEventListener('mousemove', onMove, { passive: true });
    gsap.ticker.add(tick);
  }

  return () => {
    window.removeEventListener('mousemove', onMove);
    gsap.ticker.remove(tick);
    triggers.forEach((t) => t.kill());
    tweens.forEach((t) => {
      (t as gsap.core.Tween).scrollTrigger?.kill();
      t.kill();
    });
  };
}
