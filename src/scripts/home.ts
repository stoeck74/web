/**
 * Accueil : trois temps, en défilement libre (Lenis).
 *
 *   Introduction   la baseline (lignes + frappe), le paragraphe, l'indication vers les projets
 *   Compétences    en très gros, elles s'empilent au rythme du défilement ; vidéo au survol
 *   Projets        deux projets mis en avant, côte à côte sur tout l'écran : ils montent
 *                  par-dessus les compétences (collées en haut) en s'ouvrant ensemble depuis
 *                  le bas, et réagissent au survol ; chacun mène à sa page
 */
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { MotionPathPlugin } from 'gsap/MotionPathPlugin';
import { getLenis, jumpToY, lockScroll, unlockScroll } from './scroll';

gsap.registerPlugin(ScrollTrigger, MotionPathPlugin);

const backEase = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2); // power3.inOut

export function initHome(root: HTMLElement) {
  const hero = root.querySelector<HTMLElement>('[data-hero]');
  if (!hero) return;
  const featured = root.querySelector<HTMLElement>('[data-featured]');

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let setDelayRef: () => void = () => {};
  const linkTriggers: ScrollTrigger[] = [];
  let blockTl: gsap.core.Timeline | null = null;

  /* Après un passage d'un seul mouvement (projets, contact), on ne rend la main au défilement
     qu'une fois l'élan du geste épuisé : tant que des crans de molette ou de trackpad arrivent
     (inertie), on attend. Sinon l'élan restant relance la page au-delà de l'arrivée. */
  let lastInput = 0;
  const onUserInput = () => (lastInput = performance.now());
  window.addEventListener('wheel', onUserInput, { passive: true });
  window.addEventListener('touchmove', onUserInput, { passive: true });
  const IDLE_MS = 180;
  const whenIdle = (cb: () => void, setTimer: (id: number) => void) => {
    const check = () => {
      if (performance.now() - lastInput > IDLE_MS) cb();
      else setTimer(window.setTimeout(check, 50));
    };
    setTimer(window.setTimeout(check, 120));
  };

  /* ---------- Compétences : elles s'empilent au rythme du défilement ----------
     La pile se forme pendant que la section monte dans l'écran (pas d'épinglage). Chaque compétence apparaît lettre par lettre,
     sans masque (fondu, flou qui se dissipe, petite montée), en arrivant fine (Archivo variable :
     graisse 200), puis s'épaissit jusqu'au gras (700), toujours en étroit. Son petit texte
     suit. Lié au scroll (scrub) : on remonte, ça se défait. */
  /* Déclencheur de chaque compétence : son animation va du moment où le haut de sa ligne
     est entièrement à l'écran (bas de la ligne à SKILL_START de la hauteur) jusqu'à ce que le haut
     de la ligne atteigne SKILL_END (suit le scroll). Ainsi chaque mot part de rien sous les yeux,
     au lieu d'être déjà à moitié formé quand il entre dans l'écran. */
  const SKILL_START = '97%';
  const SKILL_END = '45%';
  const SKILL_FROM = { stretch: 75, weight: 200 };
  const SKILL_TO = { stretch: 75, weight: 700 };
  const skills = root.querySelector<HTMLElement>('[data-skills]');
  // Les compétences sont collées (sticky) : les déclencheurs se mesurent sur la scène, qui
  // reste dans le flux, avec la position de chaque ligne dans la section
  const stage = root.querySelector<HTMLElement>('[data-stage]') ?? skills;
  const skillWords = skills ? [...skills.querySelectorAll<HTMLElement>('[data-skill]')] : [];
  const skillTexts = skills ? [...skills.querySelectorAll<HTMLElement>('[data-skill-text]')] : [];
  const skillTls: gsap.core.Timeline[] = [];
  let onSkillPointer: ((e: PointerEvent) => void) | null = null;
  let onSkillScroll: (() => void) | null = null;
  let skillsVideosOn: ScrollTrigger | null = null;
  let skillFrame: HTMLElement | null = null;
  if (skills && skillWords.length && !reduced) {
    // Position de la ligne dans la section (le décalage du sticky s'annule)
    const rowOffset = (row: HTMLElement) => row.getBoundingClientRect().top - skills.getBoundingClientRect().top;
    // Décalage (px) : les compétences attendent que le fond soit passé au noir (fondu depuis
    // l'accueil) ; le temps d'arrêt avant les projets est allongé d'autant (spacer)
    const firstRow = skillWords[0].closest('li') as HTMLElement;
    const delayPx = () => Math.max(180, window.innerHeight * 0.97 + 120 - (rowOffset(firstRow) + firstRow.offsetHeight));
    let SKILL_DELAY = delayPx();
    const spacer = root.querySelector<HTMLElement>('[data-skill-spacer]');
    const setDelay = () => {
      SKILL_DELAY = delayPx();
      if (spacer) spacer.style.height = `calc(45svh + ${Math.round(SKILL_DELAY)}px)`;
    };
    setDelay();
    ScrollTrigger.addEventListener('refreshInit', setDelay);
    setDelayRef = setDelay;
    skillWords.forEach((word, i) => {
      const chars = word.querySelectorAll<HTMLElement>('[data-skill-char]');
      // Chaque compétence a son propre déclencheur : elle s'anime quand sa ligne entre dans
      // l'écran (haut de la ligne à SKILL_START de la hauteur), quelle que soit la taille d'écran
      const row = word.closest('li') as HTMLElement;
      const tl = gsap.timeline({
        scrollTrigger: {
          trigger: stage,
          start: () => `top+=${rowOffset(row) + row.offsetHeight + SKILL_DELAY} ${SKILL_START}`,
          end: () => `top+=${rowOffset(row) + SKILL_DELAY} ${SKILL_END}`,
          scrub: 0.6, // start/end sont recalculés à chaque refresh ; pas d'invalidateOnRefresh (casse les from)
        },
      });
      skillTls.push(tl);
      // Largeur et graisse : un seul réglage pour tout le mot (le crénage reste juste)
      const shape = { t: 0 };
      const setShape = () => {
        word.style.fontStretch = `${gsap.utils.interpolate(SKILL_FROM.stretch, SKILL_TO.stretch, shape.t)}%`;
        word.style.fontWeight = String(Math.round(gsap.utils.interpolate(SKILL_FROM.weight, SKILL_TO.weight, shape.t)));
      };
      setShape();
      tl.from(chars, { yPercent: 35, autoAlpha: 0, filter: 'blur(12px)', duration: 0.7, ease: 'power3.out', stagger: 0.025 }, 0)
        .to(shape, { t: 1, duration: 1.1, ease: 'expo.inOut', onUpdate: setShape }, 0.1)
        .from(skillTexts[i] ?? [], { autoAlpha: 0, y: 12, duration: 0.6, ease: 'power2.out' }, 0.6);
    });

    // Vidéo au survol, au format écran, à côté du curseur : elle suit la souris avec un léger retard, apparaît
    // et disparaît en fondu avec un petit zoom, et passe d'une compétence à l'autre en fondu.
    // Toutes les vidéos tournent en boucle, seule la bonne est visible. La ligne survolée est
    // calculée depuis la position du curseur, aussi quand c'est la pile qui bouge sous un curseur
    // immobile. Seules les compétences déjà apparues comptent.
    const frame = skills.querySelector<HTMLElement>('[data-skill-frame]');
    const videos = [...skills.querySelectorAll<HTMLVideoElement>('[data-skill-video]')];
    const rows = skillWords.map((w) => w.closest('li') as HTMLElement);
    // Le cadre est placé au niveau de la page (position fixe, indépendante du défilement)
    if (frame) {
      document.body.appendChild(frame);
      skillFrame = frame;
      gsap.set(frame, { yPercent: -50, scale: 0.85, transformOrigin: '0% 50%' });
    }
    const followX = frame ? gsap.quickTo(frame, 'x', { duration: 0.6, ease: 'power3.out' }) : null;
    // À côté du curseur, à droite ; à gauche s'il n'y a plus la place avant le bord de l'écran
    const SIDE_GAP = 28;
    const frameX = (px: number) => {
      const w = frame?.offsetWidth ?? 0;
      const right = px + SIDE_GAP + w <= window.innerWidth - 16;
      if (frame) frame.style.transformOrigin = right ? '0% 50%' : '100% 50%';
      return right ? px + SIDE_GAP : px - SIDE_GAP - w;
    };
    const followY = frame ? gsap.quickTo(frame, 'y', { duration: 0.6, ease: 'power3.out' }) : null;
    let activeSkill = -2;
    const showSkill = (i: number) => {
      if (!frame || i === activeSkill) return;
      const wasHidden = activeSkill < 0;
      activeSkill = i;
      if (i < 0) {
        gsap.to(frame, { autoAlpha: 0, scale: 0.9, duration: 0.35, ease: 'power2.in', overwrite: 'auto' });
        return;
      }
      videos.forEach((v, n) => (v.style.opacity = n === i ? '1' : '0'));
      if (wasHidden) {
        // Apparition sur place, sans glisser depuis l'ancienne position
        gsap.set(frame, { x: frameX(pointerX), y: pointerY });
        followX?.(frameX(pointerX), frameX(pointerX));
        followY?.(pointerY, pointerY);
        gsap.fromTo(frame, { scale: 0.85 }, { autoAlpha: 1, scale: 1, duration: 0.6, ease: 'expo.out', overwrite: 'auto' });
      }
    };
    let pointerX = -1;
    let pointerY = -1;
    const hovered = () => {
      if (pointerX < 0) return -1;
      // Rien quand les projets passent par-dessus
      if (!skills.contains(document.elementFromPoint(pointerX, pointerY))) return -1;
      // Seules les compétences déjà bien formées comptent
      return rows.findIndex((row, i) => {
        if ((skillTls[i]?.progress() ?? 0) < 0.4) return false;
        // Le mot lui-même et son annotation, pas toute la largeur de la ligne
        const r = skillWords[i].getBoundingClientRect();
        const rowRect = row.getBoundingClientRect();
        const right = Math.max(r.right, (skillTexts[i]?.getBoundingClientRect().right ?? 0));
        return pointerY >= rowRect.top && pointerY < rowRect.bottom && pointerX >= r.left && pointerX <= right;
      });
    };
    const checkHover = () => showSkill(hovered());
    // Les vidéos tournent en boucle tant que la section est à l'écran (au survol, elles arrivent
    // déjà en mouvement), et s'arrêtent ailleurs pour ne pas consommer pour rien
    skillsVideosOn = ScrollTrigger.create({
      trigger: stage,
      start: 'top bottom',
      endTrigger: featured ?? stage,
      end: featured ? 'top top' : 'bottom top',
      onToggle: (self) => videos.forEach((v) => (self.isActive ? v.play().catch(() => {}) : v.pause())),
    });
    onSkillPointer = (e: PointerEvent) => {
      pointerX = e.clientX;
      pointerY = e.clientY;
      followX?.(frameX(pointerX));
      followY?.(pointerY);
      checkHover();
    };
    window.addEventListener('pointermove', onSkillPointer);
    skillTls.forEach((tl) => tl.eventCallback('onUpdate', checkHover));
    // La page défile sous un curseur immobile : on revérifie à chaque défilement
    onSkillScroll = checkHover;
    window.addEventListener('scroll', onSkillScroll, { passive: true });
  }

  /* ---------- Introduction : la baseline monte, puis la frappe ; le reste arrive pendant ---------- */
  const lines = hero.querySelectorAll<HTMLElement>('[data-hero-line]');
  const typed = hero.querySelector<HTMLElement>('[data-typed]');
  const words: string[] = typed ? JSON.parse(typed.dataset.words ?? '[]') : [];
  const cue = hero.querySelector<HTMLElement>('[data-hero-cue]');
  const sentences = hero.querySelectorAll<HTMLElement>('[data-hero-text]');
  const caret = hero.querySelector<HTMLElement>('[data-caret]');

  const TYPE_TICK = 0.028; // une lettre tapée
  const ERASE_TICK = 0.016; // une lettre effacée
  const HOLD = 0.45; // pause sur chaque mot

  /** Curseur : clignote pendant les pauses, reste fixe pendant la frappe */
  const blink = (on: boolean) => () => {
    if (!caret) return;
    caret.style.opacity = '1';
    caret.classList.toggle('animate-caret', on);
  };

  /* Fin de la frappe : le curseur part en courbe se poser au-dessus du paragraphe, calé à
     droite (à la hauteur d'une ligne de texte), s'étire vers la gauche sur toute la largeur du
     paragraphe, puis vers le bas jusqu'à la dernière ligne ; le paragraphe apparaît alors en
     blanc dans ce bloc noir. À la fin, le bloc devient le fond du paragraphe lui-même (fond +
     ombre pleine pour la marge) : il suit le paragraphe si la fenêtre change de taille. */
  const para = hero.querySelector<HTMLElement>('[data-hero-para]');
  let caretTl: gsap.core.Timeline | null = null;
  let caretBlock: HTMLElement | null = null;
  // marge intérieure du bloc, généreuse pour garder le côté aéré
  const boxPad = () => parseFloat(getComputedStyle(document.documentElement).fontSize) * (window.innerWidth >= 768 ? 2.75 : 1.5);
  // Bloc noir final : de la marge au-dessus du paragraphe jusqu'en bas de l'écran d'accueil,
  // sur la largeur du paragraphe (+ marge) ; recalé si la fenêtre change de taille
  // (mesures prises sur la place normale du paragraphe, sticky retiré le temps de mesurer)
  // Mesuré page en haut (le paragraphe est alors à sa place) puis gardé en mémoire : plus loin
  // dans la page, le paragraphe collé (sticky) fausserait la mesure
  let rectCache: { left: number; top: number; right: number; bottom: number; textLeft: number; textBottom: number; line: number } | null = null;
  const blockRect = () => {
    if (!rectCache || window.scrollY < 2) {
      const hr = hero.getBoundingClientRect();
      const pr = para!.getBoundingClientRect();
      const pad = boxPad();
      rectCache = {
        left: pr.left - hr.left - pad,
        top: pr.top - hr.top - pad,
        right: pr.right - hr.left + pad,
        bottom: hero.clientHeight,
        // repères du texte (pour le tiret : en bas à gauche du paragraphe)
        textLeft: pr.left - hr.left,
        textBottom: pr.bottom - hr.top,
        line: parseFloat(getComputedStyle(para!).lineHeight) || 28,
      };
    }
    return rectCache;
  };
  const onResizeRect = () => (rectCache = null);
  window.addEventListener('resize', onResizeRect);

  /* Le texte défile normalement jusqu'à ce que son haut touche le haut de l'écran (à la marge
     près) ; il y reste alors collé (sticky) pendant que le bloc continue de monter, et
     s'arrête en bas du bloc noir (moins la marge) */
  const stickParagraph = () => {
    if (!para) return;
    const pad = boxPad();
    para.style.position = 'sticky';
    para.style.top = `${pad}px`; // collé en haut de l'écran, avec la marge du bloc
  };
  const placeBlock = () => {
    if (!caretBlock || !para) return;
    const b = blockRect();
    gsap.set(caretBlock, { x: b.left, y: b.top, width: b.right - b.left, height: b.bottom - b.top });
    if (para.style.position === 'sticky') stickParagraph();
  };
  const ensureBlock = () => {
    if (!caretBlock) {
      caretBlock = document.createElement('div');
      caretBlock.setAttribute('aria-hidden', 'true');
      caretBlock.className = 'pointer-events-none absolute top-0 left-0 bg-ink';
      hero.appendChild(caretBlock);
    }
    return caretBlock;
  };
  /* Après l'intro : le bloc noir n'est qu'un moment, pour amener le regard sur le paragraphe.
     1. dès qu'on défile (minuté, réversible) : le noir du bloc s'efface, le texte repasse en noir ;
     2. au défilement : fondu au noir de toute la page (accueil et compétences ensemble), sans
        aucune frontière ; la baseline et le paragraphe passent en blanc à mi-chemin ; les
        compétences s'écrivent ensuite en blanc sur le noir. Réversible en remontant. */
  const linkToSkills = () => {
    const skillsEl = root.querySelector<HTMLElement>('[data-skills]');
    const stageEl = root.querySelector<HTMLElement>('[data-stage]');
    const title = hero.querySelector<HTMLElement>('h1');
    if (linkTriggers.length || !skillsEl || !stageEl || !caretBlock || !para) return;
    skillsEl.style.color = 'var(--color-paper)';
    const css = getComputedStyle(document.documentElement);
    const paper = css.getPropertyValue('--color-paper').trim() || '#f4f5f5';
    const ink = css.getPropertyValue('--color-ink').trim() || '#0e0f10';
    const mix = gsap.utils.interpolate(paper, ink);
    const ease = gsap.parseEase('power2.inOut');
    const fadeTargets = [hero, stageEl];
    let dark = 0;

    // 1. le noir du bloc s'efface
    blockTl = gsap
      .timeline({ paused: true })
      .to(caretBlock, { autoAlpha: 0, duration: 0.7, ease: 'power2.inOut' }, 0)
      // le texte bascule en noir quand le bloc est à moitié effacé (jamais gris sur gris)
      .to(para, { color: () => (dark > 0.5 ? paper : ink), duration: 0.2, ease: 'none' }, 0.3);

    // 2. le fondu au noir
    const update = (progress: number) => {
      dark = ease(Math.min(1, progress / 0.65)); // complet aux deux tiers du chemin
      gsap.set(fadeTargets, { backgroundColor: dark <= 0 ? '' : mix(dark) });
      const light = dark > 0.5;
      if (title) title.style.color = light ? 'var(--color-paper)' : '';
      if (blockTl && blockTl.progress() === 1) para.style.color = light ? paper : ink;
    };

    linkTriggers.push(
      ScrollTrigger.create({
        trigger: hero,
        start: 'bottom 98%',
        onEnter: () => blockTl?.invalidate().play(),
        onLeaveBack: () => blockTl?.reverse(),
      }),
      ScrollTrigger.create({
        trigger: hero,
        start: 'top top',
        endTrigger: stageEl,
        end: 'top top',
        onUpdate: (self) => update(self.progress),
        onLeave: () => update(1),
        onLeaveBack: () => update(0),
        onRefresh: (self) => update(self.progress),
      }),
    );
  };

  const boxParagraph = () => {
    if (!para) return;
    ensureBlock();
    placeBlock();
    stickParagraph();
    para.style.color = 'var(--color-paper)';
    window.addEventListener('resize', placeBlock);
    linkToSkills();
  };

  const caretToParagraph = () => {
    if (!caret || !para) {
      gsap.to(sentences, { autoAlpha: 1, duration: 0.8 });
      return;
    }
    const hr = hero.getBoundingClientRect();
    const cr = caret.getBoundingClientRect();
    const pr = para.getBoundingClientRect();
    const pad = boxPad();
    const line = parseFloat(getComputedStyle(para).lineHeight) || 28;
    const box = blockRect();
    const thin = Math.max(2, Math.min(cr.width, 4));

    ensureBlock();
    gsap.set(caretBlock, { x: cr.left - hr.left, y: cr.top - hr.top, width: cr.width, height: cr.height });
    caret.style.visibility = 'hidden';

    // Trajet en courbe : le curseur s'oriente dans le sens du déplacement, le haut devant (comme
    // piloté par l'avant), avec un léger élan ; à l'arrivée il se redresse avec un rebond
    const x0 = cr.left - hr.left;
    const y0 = cr.top - hr.top;
    const tx = box.right - thin;
    const ty = box.top;
    // Trajet dans un seul sens de mouvement (comme une voiture vue du dessus), orienté selon la
    // trajectoire ; il arrive couché à l'horizontale en haut à droite du paragraphe et, sans
    // s'arrêter, continue vers la gauche en s'allongeant, puis tombe jusqu'en bas.
    const LEN = Math.min(80, (box.right - box.left) * 0.25); // longueur couché, à l'arrivée
    const TRAVEL = 0.8;
    // Fin du trajet : l'élément (pivoté d'un quart de tour) a son bout droit sur le bord droit
    // du bloc et repose sur son bord haut
    const endX = box.right - LEN / 2 - thin / 2;
    const endY = box.top + thin / 2 - LEN / 2;
    // Une grande boucle d'environ trois quarts de tour, dans le sens des aiguilles d'une montre,
    // volontairement irrégulière (pas un cercle parfait) : il monte, passe au-dessus, redescend
    // loin à droite, puis revient vers la gauche en bas de boucle, couché, sur le haut du bloc
    const roomRight = window.innerWidth - hr.left - x0 - 24;
    const R = Math.max(140, Math.min(320, roomRight / 2.15, (endY - 40) / 1.95));
    const cx = x0 + R;
    const cy = endY - R * 0.9;
    const loop = [
      { x: x0, y: y0 },
      { x: cx - R * 0.95, y: cy - R * 0.4 },
      { x: cx - R * 0.2, y: cy - R * 1.05 },
      { x: cx + R * 0.8, y: cy - R * 0.62 },
      { x: cx + R * 1.1, y: cy + R * 0.22 },
      { x: Math.max(cx + R * 0.5, endX + R * 0.6), y: endY - R * 0.06 },
      { x: endX + R * 0.25, y: endY },
      { x: endX, y: endY },
    ];
    caretTl = gsap
      .timeline()
      .set(caretBlock, { transformOrigin: '50% 50%' })
      .to(
        caretBlock,
        {
          motionPath: {
            path: loop,
            curviness: 1.2,
            autoRotate: 90,
          },
          duration: TRAVEL,
          // départ turbo (comme un coup de plume qui trace une virgule), puis il garde de la
          // vitesse jusqu'au bout (pas d'arrêt) : l'allongement prend le relais lancé
          ease: (t: number) => 0.55 * (1 - Math.pow(1 - t, 3)) + 0.45 * t,
        },
        0,
      )
      .to(caretBlock, { width: thin, height: LEN, duration: TRAVEL * 0.4, ease: 'power2.out' }, TRAVEL * 0.15)
      // couché : même trait, sans rotation (bout droit sur le bord droit du bloc)
      .set(caretBlock, { rotation: 0, width: LEN, height: thin, x: box.right - LEN, y: box.top })
      // il continue vers la gauche en s'allongeant…
      .to(caretBlock, { x: box.left, width: box.right - box.left, duration: 0.6, ease: 'power3.out' })
      // …puis tombe jusqu'en bas de l'écran
      .to(caretBlock, { height: box.bottom - box.top, duration: 0.7, ease: 'power2.inOut' }, '-=0.3')
      .call(boxParagraph)
      .to(sentences, { autoAlpha: 1, duration: 0.8, ease: 'power2.out', stagger: 0.12 });
  };

  /* Vidéo derrière la baseline : elle se dévoile de gauche à droite avec l'arrivée de la
     baseline, puis tourne en boucle */
  const heroMedia = hero.querySelector<HTMLElement>('[data-hero-media-item]');
  const showHeroMedia = () => {
    if (!heroMedia) return;
    gsap.fromTo(heroMedia, { clipPath: 'inset(0% 100% 0% 0%)' }, { clipPath: 'inset(0% 0% 0% 0%)', duration: 1, ease: 'expo.inOut' });
    gsap.fromTo(heroMedia, { scale: 1.15 }, { scale: 1, duration: 1.6, ease: 'expo.out' });
  };

  const intro = gsap.timeline();
  if (!reduced && typed && words.length) {
    // Le premier mot est déjà écrit à l'arrivée (rien à attendre) : la frappe enchaîne
    // directement en l'effaçant pour taper le suivant
    typed.textContent = words[0];
    gsap.set(sentences, { autoAlpha: 0 });
    gsap.set(cue, { autoAlpha: 0, y: 10 });
    intro
      .from(lines, { yPercent: 105, duration: 0.8, ease: 'expo.out', stagger: 0.06 })
      .call(blink(true), [], 0.15)
      .to(cue, { autoAlpha: 1, y: 0, duration: 0.8, ease: 'expo.out' }, 0.7);

    words.forEach((word, w) => {
      if (w === 0) intro.call(showHeroMedia, [], 0);
      if (w > 0) {
        intro.call(blink(false));
        for (let n = 1; n <= word.length; n++) {
          intro.call(() => (typed.textContent = word.slice(0, n)), [], n === 1 ? undefined : `+=${TYPE_TICK}`);
        }
      }
      if (w === words.length - 1) {
        // Le dernier mot reste ; le curseur clignote trois fois puis part vers le paragraphe
        intro.call(blink(false));
        for (let k = 0; k < 3; k++) {
          intro.set(caret, { opacity: 0 }, '+=0.2').set(caret, { opacity: 1 }, '+=0.2');
        }
        intro.call(caretToParagraph, [], '+=0.15');
        return;
      }
      intro.call(blink(true), [], w === 0 ? 0.15 : undefined);
      // le premier mot, déjà affiché, reste juste le temps que la baseline se pose
      intro.call(blink(false), [], w === 0 ? 0.5 : `+=${HOLD}`);
      for (let n = word.length - 1; n >= 0; n--) {
        intro.call(() => (typed.textContent = word.slice(0, n)), [], `+=${ERASE_TICK}`);
      }
      intro.call(blink(true)).to({}, { duration: 0.08 }); // courte respiration avant le mot suivant
    });
  } else {
    // Sans animation : le paragraphe est directement dans son bloc noir
    boxParagraph();
  }

  /* ---------- Projets mis en avant ----------
     Deux colonnes sur tout l'écran, une par projet. Elles montent par-dessus les compétences
     et s'ouvrent ensemble depuis le bas (le cadre s'élargit et monte, l'image se pose), en un
     seul mouvement : dès qu'elles entrent, le défilement est confisqué et la page file d'un coup
     jusqu'aux images en plein écran ; idem au retour vers les compétences. Les titres suivent.
     Au survol : l'image se recadre franchement et découvre les infos posées tout autour sur le
     papier, calées sur le nouveau cadre (numéro, « Voir le projet », interventions, titre). */
  const features = featured ? [...featured.querySelectorAll<HTMLElement>('[data-feature]')] : [];
  const featureTls: gsap.core.Timeline[] = [];
  const featureHandlers: [HTMLElement, () => void, () => void][] = [];
  let featuredExpand: gsap.core.Timeline | null = null;
  let featuredSnap: ScrollTrigger | null = null;
  let featuredBackSnap: ScrollTrigger | null = null;
  let snapTimer = 0;
  if (featured && features.length && !reduced) {
    const medias = features.map((f) => f.querySelector<HTMLElement>('[data-feature-media]'));
    const imgs = features.map((f) => f.querySelector<HTMLElement>('[data-feature-img]'));
    gsap.set(medias, { clipPath: 'inset(0% 0% 0% 0%)' }); // point de départ du resserrement au survol
    // Ouverture liée au défilement, sur la colonne entière (le survol joue sur l'image dedans)
    featuredExpand = gsap
      .timeline({ scrollTrigger: { trigger: featured, start: 'top bottom', end: 'top top', scrub: 0.2 } })
      .fromTo(features, { clipPath: 'inset(55% 8% 0% 8%)' }, { clipPath: 'inset(0% 0% 0% 0%)', ease: 'power2.inOut' }, 0)
      .fromTo(imgs, { scale: 1.3 }, { scale: 1.08, ease: 'power2.out' }, 0);
    // Un seul mouvement entre les compétences et les projets : pas d'arrêt entre les deux
    const SNAP_DURATION = 1.15;
    // Défilement laissé libre (en px) entre la fin de la pile et le départ vers les projets
    const SNAP_LEAD = 150;
    // Part tout de suite et se pose en douceur (pas de démarrage lent, qui se lit comme une pause)
    const snapEase = (t: number) => 1 - Math.pow(1 - t, 4); // quart.out
    let snapping = false;
    const snapTo = (y: number) => {
      if (snapping) return;
      snapping = true;
      lockScroll();
      const done = () =>
        whenIdle(
          () => {
            unlockScroll();
            snapping = false;
          },
          (id) => (snapTimer = id),
        );
      const lenis = getLenis();
      if (lenis) lenis.scrollTo(y, { duration: SNAP_DURATION, easing: snapEase, force: true, lock: true, onComplete: done });
      else {
        window.scrollTo({ top: y, behavior: 'smooth' });
        snapTimer = window.setTimeout(done, SNAP_DURATION * 1000);
      }
    };
    const featuredTop = () => featured.getBoundingClientRect().top + window.scrollY;
    // Départ avant même la fin de la pile : pas de défilement « à vide » entre les compétences
    // et les projets (sans compétences animées : quand les projets entrent)
    const lastSkill = skillTls[skillTls.length - 1]?.scrollTrigger;
    featuredSnap = ScrollTrigger.create({
      trigger: featured,
      // Motion entièrement formé, puis un petit temps de défilement (SNAP_LEAD) avant de partir
      start: () => (lastSkill ? lastSkill.end + SNAP_LEAD : featuredTop() - window.innerHeight),
      end: 'top top',
      onEnter: () => snapTo(featuredTop()), // on descend : jusqu'aux images en plein écran
      onEnterBack: (self) => snapTo(self.start - 2), // on remonte : retour à la pile complète
    });
    // En remontant depuis le manifeste : on se pose d'abord pile sur les deux images en plein
    // écran (sinon on traverserait les projets d'un coup jusqu'aux compétences)
    featuredBackSnap = ScrollTrigger.create({
      trigger: featured,
      start: () => featuredTop() + 2,
      end: () => featuredTop() + window.innerHeight * 0.9,
      onEnterBack: () => snapTo(featuredTop()),
    });


    /* Recadrage au survol : l'image se replie largement dans la colonne (20 % de chaque côté)
       et recule un peu ; c'est le grand blanc autour qui fait l'effet. Il découvre les infos
       posées dessous, calées sur ce cadre (numéro et « Voir le projet » au-dessus, interventions
       et titre en dessous), qui glissent légèrement vers lui. */
    const FULL = 'inset(0% 0% 0% 0%)';
    const CROP = 'inset(20% 20% 20% 20%)';
    gsap.set(medias, { clipPath: FULL });

    const canHover = window.matchMedia('(hover: hover)').matches;
    if (!canHover) {
      // Écran tactile : pas de survol, les images restent recadrées et les infos visibles
      gsap.set(medias, { clipPath: CROP });
    } else features.forEach((f, i) => {
      const num = f.querySelector('[data-feature-num]');
      const services = f.querySelector('[data-feature-services]');
      const title = f.querySelector('[data-feature-title]');
      const tl = gsap
        .timeline({ paused: true, defaults: { duration: 1.1, ease: 'power2.inOut' } })
        .to(medias[i], { clipPath: CROP }, 0)
        .fromTo(imgs[i], { scale: 1.08 }, { scale: 0.95 }, 0)
        .fromTo(services, { y: -16 }, { y: 0 }, 0.1)
        .fromTo(num, { yPercent: 70 }, { yPercent: 0, duration: 1 }, 0.25)
        .fromTo(title, { yPercent: -40 }, { yPercent: 0, duration: 1 }, 0.15);
      featureTls.push(tl);
      const enter = () => tl.timeScale(1).play();
      const leave = () => tl.timeScale(1.2).reverse();
      f.addEventListener('mouseenter', enter);
      f.addEventListener('mouseleave', leave);
      featureHandlers.push([f, enter, leave]);
    });
  }

  /* ---------- Manifeste ----------
     Entrée : chaque mot se remplit à son tour, en balayage continu au défilement. Lié au scroll : on remonte, ça se défait. Survol (ou focus clavier) d'un groupe souligné : il passe en noir, son grand
     chiffre se dévoile en fond caractère par caractère, sa note monte à droite. En tactile, le
     groupe actif suit le défilement (celui qui passe au milieu de l'écran). */
  const manifesteEl = root.querySelector<HTMLElement>('[data-manifeste]');
  let manifesteTl: gsap.core.Timeline | null = null;
  const manifesteTriggers: ScrollTrigger[] = [];
  const manifesteHandlers: [HTMLElement, string, () => void][] = [];
  if (manifesteEl) {
    const text = manifesteEl.querySelector<HTMLElement>('[data-mf-text]');
    const mWords = [...manifesteEl.querySelectorAll<HTMLElement>('[data-mf-word]')];
    const keys = [...manifesteEl.querySelectorAll<HTMLElement>('[data-mf-key]')];
    const bigs = [...manifesteEl.querySelectorAll<HTMLElement>('[data-mf-big]')];
    const notes = [...manifesteEl.querySelectorAll<HTMLElement>('[data-mf-note]')];

    if (!reduced && text) {
      // Balayage continu : chaque mot se remplit à son tour, de façon linéaire, sur une longue
      // course de défilement (pas de changement de graisse : il élargirait les mots et ferait
      // sauter les lignes)
      manifesteTl = gsap
        .timeline({ scrollTrigger: {
            trigger: text,
            start: 'top 85%',
            // fin quand le bas du texte atteint 75 % de l'écran, et en tout cas avant que l'appel
            // au contact n'arrive (ni au-delà du bas de la page)
            end: () => {
              const y = window.scrollY;
              const next = root.querySelector<HTMLElement>('[data-cta]');
              const beforeNext = next ? next.getBoundingClientRect().top + y - window.innerHeight - 10 : Infinity;
              return Math.min(text.getBoundingClientRect().bottom + y - window.innerHeight * 0.75, beforeNext, ScrollTrigger.maxScroll(window) - 10);
            },
            scrub: 0.8,
          } })
        .from(mWords, { opacity: 0.12, filter: 'blur(6px)', duration: 1, ease: 'none', stagger: 0.18 });
    }


    let activeKey = -1;
    const activate = (i: number) => {
      if (i === activeKey) return;
      const prev = activeKey;
      activeKey = i;
      keys.forEach((k, n) => k.toggleAttribute('data-active', n === i));
      // Tous les autres groupes sont masqués (y compris des apparitions encore en cours), pas
      // seulement le précédent : en tactile, un défilement rapide en traverse plusieurs d'un coup
      bigs.forEach((big, n) => {
        if (n === i) return;
        const chars = big.querySelectorAll('[data-mf-big-char]');
        const lines = notes[n].querySelectorAll('[data-mf-note-line]');
        // overwrite: true coupe toute animation en cours sur ces éléments (apparition comprise)
        gsap.to(chars, { autoAlpha: 0, filter: 'blur(14px)', duration: n === prev ? 0.35 : 0, ease: 'power2.in', overwrite: true });
        gsap.to(lines, { autoAlpha: 0, duration: n === prev ? 0.3 : 0, ease: 'power2.in', overwrite: true });
      });
      if (i < 0) return;
      const chars = bigs[i].querySelectorAll('[data-mf-big-char]');
      const lines = notes[i].querySelectorAll('[data-mf-note-line]');
      // Le texte d'abord (la note, sur place : fondu et netteté), le chiffre ensuite
      gsap.set(lines, { autoAlpha: 0, filter: 'blur(6px)' });
      gsap.to(lines, { autoAlpha: 1, filter: 'blur(0px)', duration: reduced ? 0 : 0.6, ease: 'power2.out', stagger: 0.08, overwrite: true });
      // Le chiffre glisse depuis la droite
      gsap.set(chars, { autoAlpha: 0, xPercent: 40, filter: 'blur(18px)' });
      gsap.to(chars, { autoAlpha: 1, xPercent: 0, filter: 'blur(0px)', duration: reduced ? 0 : 1.1, ease: 'expo.out', stagger: 0.07, delay: reduced ? 0 : 0.3, overwrite: true });
    };

    if (window.matchMedia('(hover: hover)').matches) {
      keys.forEach((k, i) => {
        const on = () => activate(i);
        k.addEventListener('mouseenter', on);
        k.addEventListener('focus', on);
        manifesteHandlers.push([k, 'mouseenter', on], [k, 'focus', on]);
      });
      if (text) {
        const off = () => activate(-1);
        text.addEventListener('mouseleave', off);
        manifesteHandlers.push([text, 'mouseleave', off]);
      }
    } else {
      // Tactile : le groupe le plus proche du milieu de l'écran est actif (dans une bande
      // centrale), recalculé à chaque défilement dans la section
      const pick = () => {
        const mid = window.innerHeight / 2;
        let best = -1;
        let dist = window.innerHeight * 0.2;
        keys.forEach((k, n) => {
          const r = k.getBoundingClientRect();
          const d = Math.abs(r.top + r.height / 2 - mid);
          if (d < dist) {
            dist = d;
            best = n;
          }
        });
        activate(best);
      };
      manifesteTriggers.push(
        ScrollTrigger.create({ trigger: manifesteEl, start: 'top bottom', end: 'bottom top', onUpdate: pick, onLeave: () => activate(-1), onLeaveBack: () => activate(-1) }),
      );
    }
  }

  /* ---------- Contact, en tranches ----------
     Transition de section façon « slices » : l'écran est découpé en colonnes verticales étroites
     (environ 120 px : 12 sur un écran de 1440, 3 ou 4 sur téléphone). Chaque colonne porte sa part de l'écran actuel et de l'écran suivant,
     l'un au-dessus de l'autre ; elles glissent l'une après l'autre, de gauche à droite, et le
     contact pousse le manifeste hors de l'écran. Au retour, l'inverse (de droite à gauche, vers
     le bas). Pendant le mouvement le défilement est confisqué ; à la fin, la page est posée
     sans animation sur la section d'arrivée et les tranches disparaissent. */
  const cta = root.querySelector<HTMLElement>('[data-cta]');
  let ctaSnap: ScrollTrigger | null = null;
  let ctaTimer = 0;
  let ctaOverlay: HTMLElement | null = null;
  const ctaForm = cta?.querySelector<HTMLFormElement>('[data-cta-form]');
  // Envoi en arrière-plan vers public/contact.php ; le message d'état remplace l'attente.
  // (Sans JavaScript, le formulaire s'envoie normalement et le PHP renvoie vers l'accueil.)
  const ctaStatus = cta?.querySelector<HTMLElement>('[data-cta-status]');
  const ctaSubmit = cta?.querySelector<HTMLButtonElement>('[data-cta-submit]');
  const ctaTime = cta?.querySelector<HTMLInputElement>('[data-cta-time]');
  if (ctaTime) ctaTime.value = String(Date.now());
  const CTA_MESSAGES = {
    sending: 'Envoi…',
    ok: 'Message envoyé.',
    error: 'L’envoi n’a pas abouti. Réessayez dans un instant.',
    invalid: 'Il manque votre nom ou une adresse e-mail valide.',
  };
  // ⚠️ PROVISOIRE — À REMETTRE À false AVANT LA MISE EN LIGNE ⚠️
  // true : l'envoi est simulé (aucune requête, succès affiché), pour travailler en local où
  // PHP ne tourne pas. false : envoi réel vers public/contact.php (Infomaniak).
  const CTA_FAKE_SUCCESS = true;
  const onCtaSubmit = async (e: SubmitEvent) => {
    e.preventDefault();
    if (!ctaForm || !ctaStatus || !ctaSubmit) return;
    if (!ctaForm.reportValidity()) return;
    ctaSubmit.disabled = true;
    ctaStatus.textContent = CTA_MESSAGES.sending;
    try {
      const res = CTA_FAKE_SUCCESS
        ? (await new Promise((r) => setTimeout(r, 700)), new Response('{"ok":true}', { status: 200 }))
        : await fetch(ctaForm.action, { method: 'POST', body: new FormData(ctaForm), headers: { Accept: 'application/json' } });
      if (CTA_FAKE_SUCCESS) console.warn('[contact] Envoi simulé (CTA_FAKE_SUCCESS = true dans src/scripts/home.ts) : à désactiver avant la mise en ligne.');
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (res.ok && data.ok) {
        // La phrase s'efface, la réponse s'écrit à sa place (comme une réponse à un mail)
        const nom = String(new FormData(ctaForm).get('nom') ?? '').trim();
        const body = cta?.querySelector<HTMLElement>('[data-cta-body]');
        const reply = cta?.querySelector<HTMLElement>('[data-cta-reply]');
        const name = reply?.querySelector<HTMLElement>('[data-cta-reply-name]');
        if (name) name.textContent = nom;
        ctaStatus.textContent = CTA_MESSAGES.ok;
        if (body && reply) {
          reply.removeAttribute('aria-hidden');
          // Le titre change aussi (« Discutons-en : » → « Bien reçu. », voir data-success)
          const title = cta?.querySelector<HTMLElement>('[data-cta-title]');
          gsap
            .timeline()
            .to([body, title].filter(Boolean), { autoAlpha: 0, filter: 'blur(8px)', duration: reduced ? 0 : 0.6, ease: 'power2.in' })
            .call(() => {
              if (title?.dataset.success) title.textContent = title.dataset.success;
            })
            .to(title ?? [], { autoAlpha: 1, filter: 'blur(0px)', duration: reduced ? 0 : 0.8, ease: 'power2.out' })
            .fromTo(
              reply.children,
              { autoAlpha: 0, filter: 'blur(8px)' },
              { autoAlpha: 1, filter: 'blur(0px)', duration: reduced ? 0 : 0.8, ease: 'power2.out', stagger: 0.25 },
              '<0.15',
            )
            .set(reply, { autoAlpha: 1 }, '<');
          gsap.set(reply, { autoAlpha: 1 });
        }
        return;
      }
      ctaStatus.textContent = data.error === 'champs' ? CTA_MESSAGES.invalid : CTA_MESSAGES.error;
    } catch {
      ctaStatus.textContent = CTA_MESSAGES.error;
    }
    ctaSubmit.disabled = false;
  };
  ctaForm?.addEventListener('submit', onCtaSubmit);
  // Les champs s'allongent avec ce qui est vraiment saisi (ou rempli automatiquement), jamais
  // pendant l'aperçu du navigateur : mesure du texte dans la police du champ
  const ctaFields = cta ? [...cta.querySelectorAll<HTMLInputElement>('[data-cta-field]')] : [];
  // Mesure : un élément invisible glissé dans la phrase, qui a donc exactement sa police
  const measure = document.createElement('span');
  measure.setAttribute('aria-hidden', 'true');
  measure.style.cssText = 'position:absolute;visibility:hidden;white-space:pre;left:-9999px;top:0';
  const fitField = (input: HTMLInputElement) => {
    const min = Number(input.dataset.min) || 10;
    if (!input.value) {
      input.style.width = `${min}ch`;
      return;
    }
    input.parentElement?.appendChild(measure);
    measure.textContent = input.value;
    const w = measure.getBoundingClientRect().width + parseFloat(getComputedStyle(input).fontSize) * 0.4;
    measure.remove();
    input.style.width = `max(${min}ch, ${Math.ceil(w)}px)`;
  };
  const onFieldInput = (e: Event) => fitField(e.target as HTMLInputElement);
  ctaFields.forEach((f) => {
    f.addEventListener('input', onFieldInput);
    f.addEventListener('change', onFieldInput);
  });

  if (cta && manifesteEl && !reduced) {
    const SLICE_DURATION = 1.1;
    const SLICE_STAGGER = 0.035;
    let sliding = false;

    // Copie figée d'une section, placée comme elle apparaît à l'écran (top : sa position dans
    // l'écran), dans un panneau de la taille de l'écran
    const panel = (section: HTMLElement, top: number) => {
      const box = document.createElement('div');
      box.className = 'relative h-svh w-full shrink-0 overflow-hidden bg-paper';
      const copy = section.cloneNode(true) as HTMLElement;
      copy.removeAttribute('id');
      copy.style.position = 'absolute';
      copy.style.left = '0';
      copy.style.right = '0';
      copy.style.top = `${top}px`;
      copy.style.margin = '0';
      // Copie allégée : sans les filtres (flou à zéro) laissés par les animations, qui feraient
      // des milliers de calques à recalculer et font clignoter l'affichage ; sans les grands
      // chiffres ni les notes du survol
      copy.querySelectorAll<HTMLElement>('[style]').forEach((el) => {
        el.style.filter = '';
        el.style.willChange = '';
      });
      copy.querySelectorAll('[data-mf-big], [data-mf-note]').forEach((el) => el.remove());
      // les champs gardent ce qui a été saisi
      const src = section.querySelectorAll<HTMLInputElement>('input');
      copy.querySelectorAll<HTMLInputElement>('input').forEach((input, i) => (input.value = src[i]?.value ?? ''));
      box.appendChild(copy);
      return box;
    };

    const slide = (forward: boolean) => {
      if (sliding) return;
      sliding = true;
      lockScroll();
      const y = window.scrollY;
      const vh = window.innerHeight;
      const ctaTop = cta.getBoundingClientRect().top + y;
      const targetY = forward ? ctaTop : ctaTop - vh;
      // Écran actuel et écran d'arrivée, tels qu'ils apparaissent
      const fromTop = (el: HTMLElement) => el.getBoundingClientRect().top;
      const toTop = (el: HTMLElement) => el.getBoundingClientRect().top + y - targetY;
      const current = forward ? panel(manifesteEl, fromTop(manifesteEl)) : panel(cta, fromTop(cta));
      const next = forward ? panel(cta, toTop(cta)) : panel(manifesteEl, toTop(manifesteEl));

      // Colonnes étroites (environ 120 px) : le texte, calé à gauche, en traverse plusieurs
      const n = Math.max(4, Math.round(window.innerWidth / 120));
      ctaOverlay = document.createElement('div');
      ctaOverlay.className = 'fixed inset-0 z-40 flex overflow-hidden bg-paper';
      ctaOverlay.setAttribute('aria-hidden', 'true');
      const strips: HTMLElement[] = [];
      for (let k = 0; k < n; k++) {
        const col = document.createElement('div');
        col.className = 'relative h-full overflow-hidden';
        col.style.width = `${100 / n}%`;
        col.style.contain = 'strict';
        // Dans chaque colonne : les deux écrans empilés (l'actuel au-dessus en descendant,
        // en dessous en remontant), décalés pour ne montrer que la part de la colonne
        const strip = document.createElement('div');
        strip.className = 'absolute top-0 flex flex-col';
        strip.style.width = `${n * 100}%`;
        strip.style.left = `${-k * 100}%`;
        strip.style.willChange = 'transform';
        strip.style.backfaceVisibility = 'hidden';
        const a = (forward ? current : next).cloneNode(true) as HTMLElement;
        const b = (forward ? next : current).cloneNode(true) as HTMLElement;
        strip.append(a, b);
        col.appendChild(strip);
        ctaOverlay.appendChild(col);
        strips.push(strip);
      }
      document.body.appendChild(ctaOverlay);

      gsap.fromTo(
        strips,
        { y: forward ? 0 : -vh },
        {
          y: forward ? -vh : 0,
          duration: SLICE_DURATION,
          ease: 'expo.inOut',
          stagger: { each: SLICE_STAGGER, from: forward ? 'start' : 'end' },
          onComplete: () => {
            jumpToY(targetY);
            // deux images d'attente : la page est posée avant qu'on retire les tranches
            requestAnimationFrame(() =>
              requestAnimationFrame(() => {
                ctaOverlay?.remove();
                ctaOverlay = null;
              }),
            );
            whenIdle(
              () => {
                unlockScroll();
                sliding = false;
              },
              (id) => (ctaTimer = id),
            );
          },
        },
      );
    };

    ctaSnap = ScrollTrigger.create({
      trigger: cta,
      // un petit temps de défilement après la fin du manifeste avant de partir (150 px)
      start: 'top bottom-=150',
      end: 'top top',
      onEnter: () => slide(true),
      onEnterBack: () => slide(false),
    });
  }

  // Indication « Projets ↓ » : descend jusqu'aux projets
  const onCue = () => {
    if (!featured) return;
    const lenis = getLenis();
    if (lenis) lenis.scrollTo(featured, { duration: 1.6, easing: backEase });
    else featured.scrollIntoView({ behavior: 'smooth' });
  };
  cue?.addEventListener('click', onCue);

  return () => {
    intro.kill();
    caretTl?.kill();
    linkTriggers.forEach((t) => t.kill());
    blockTl?.kill();
    ScrollTrigger.removeEventListener('refreshInit', setDelayRef);
    gsap.set([hero, root.querySelector('[data-stage]')].filter(Boolean), { clearProps: 'backgroundColor' });
    const h1 = hero.querySelector<HTMLElement>('h1');
    if (h1) h1.style.color = '';
    caretBlock?.remove();
    window.removeEventListener('resize', placeBlock);
    window.removeEventListener('resize', onResizeRect);
    window.removeEventListener('wheel', onUserInput);
    window.removeEventListener('touchmove', onUserInput);
    featuredExpand?.scrollTrigger?.kill();
    featuredExpand?.kill();
    featuredSnap?.kill();
    featuredBackSnap?.kill();
    window.clearTimeout(snapTimer);
    unlockScroll();
    featureTls.forEach((tl) => tl.kill());
    featureHandlers.forEach(([f, enter, leave]) => {
      f.removeEventListener('mouseenter', enter);
      f.removeEventListener('mouseleave', leave);
    });
    skillTls.forEach((tl) => {
      tl.scrollTrigger?.kill();
      tl.kill();
    });
    if (onSkillPointer) window.removeEventListener('pointermove', onSkillPointer);
    if (onSkillScroll) window.removeEventListener('scroll', onSkillScroll);
    skillsVideosOn?.kill();
    skillFrame?.remove();
    skills?.querySelectorAll<HTMLVideoElement>('[data-skill-video]').forEach((v) => v.pause());
    cue?.removeEventListener('click', onCue);
    ctaSnap?.kill();
    window.clearTimeout(ctaTimer);
    ctaOverlay?.remove();
    ctaForm?.removeEventListener('submit', onCtaSubmit);
    ctaFields.forEach((f) => {
      f.removeEventListener('input', onFieldInput);
      f.removeEventListener('change', onFieldInput);
    });
    manifesteTl?.scrollTrigger?.kill();
    manifesteTl?.kill();
    manifesteTriggers.forEach((t) => t.kill());
    manifesteHandlers.forEach(([el, type, fn]) => el.removeEventListener(type, fn));
  };
}
