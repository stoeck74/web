/**
 * Showcase de l'accueil : titres glissants + captures éparpillées + convergence « explorer ».
 *
 * Chaque projet est un site : ses captures (vidéo de navigation, pages sur ordinateur,
 * écrans de téléphone) et des fragments agrandis de ces captures flottent autour du titre.
 *
 * Principe (inspiré de la démo Codrops « Draggable Menu ») : tout dépend de quelques valeurs
 * continues, lues à chaque image :
 *
 *   pos      0 → 1 → 2 …   projet affiché, en continu. Un changement de projet le fait aller
 *                          au projet suivant sur une courbe (easeTo) ; au glisser, il suit la main
 *   lp       par tirage    sa propre position, qui suit pos avec plus ou moins de retard (traîne)
 *   e        0 → 1         0 = tirage éparpillé, 1 = rangé dans la planche « explorer »
 *
 * home.ts change de projet par setTarget (slides au défilement) ; le glisser, les flèches
 * et les clics passent par goTo.
 */
import { gsap } from 'gsap';
import { Observer } from 'gsap/Observer';

gsap.registerPlugin(Observer);

const lerp = (a: number, b: number, n: number) => a + (b - a) * n;
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const pad = (n: number) => String(n).padStart(2, '0');

/** Changement de projet (slide, flèche, clic, fin de glisser) : durée et courbe */
const SWITCH_DURATION = 1.15;
const SWITCH_EASE = 'expo.inOut';
/** Traîne : vitesse à laquelle les plans les plus proches et les plus profonds suivent */
const TRAIL_FAST = 0.16;
const TRAIL_SLOW = 0.06;
/** Amplitude de la parallaxe souris (px, multipliée par la profondeur de chaque tirage) */
const PARALLAX_X = 95;
const PARALLAX_Y = 60;

/** Mouvement continu, même sans geste ni souris :
 *  flottement — dérive lente de chaque tirage (px, multipliée par sa profondeur)
 *  pan        — l'image glisse dans son cadre, légèrement agrandie (% du cadre) */
const FLOAT_X = 16;
const FLOAT_Y = 12;
const PAN = 3.5;
const PAN_SCALE = 1.1;

type RGB = [number, number, number];
const rgb = (hex: string): RGB => {
  const n = parseInt(hex.trim().replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const mix = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const css = (c: RGB) => `rgb(${Math.round(c[0])}, ${Math.round(c[1])}, ${Math.round(c[2])})`;
/** Luminance relative (WCAG) et contraste entre deux couleurs */
const lum = (c: RGB) => {
  const [r, g, b] = c.map((v) => {
    const x = v / 255;
    return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: RGB, b: RGB) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);

/** Aléatoire reproductible : l'éparpillement est le même à chaque visite */
function seeded(seed: number) {
  let s = seed % 2147483647 || 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

type Kind = 'video' | 'desktop' | 'mobile' | 'fragment';

/** Par type de capture, en position éparpillée :
 *  s     échelle (min, max) par rapport à la cellule de la planche
 *  crop  recadrage (inset haut, droite, bas, gauche en %)
 *  zoom  agrandissement de l'image dans son cadre (les fragments le précisent dans le balisage) */
const KINDS: Record<Kind, { s: [number, number]; crop: [number, number, number, number]; zoom: number }> = {
  video: { s: [0.36, 0.42], crop: [0, 0, 0, 0], zoom: 1 },
  desktop: { s: [0.6, 0.74], crop: [0, 0, 0, 0], zoom: 1 },
  mobile: { s: [0.4, 0.46], crop: [0, 0, 0, 0], zoom: 1 },
  // Fragments : taille fixée dans le balisage ; absents de la planche « explorer »
  fragment: { s: [0.9, 1.1], crop: [0, 0, 0, 0], zoom: 1 },
};

interface Print {
  el: HTMLElement;
  kind: Kind;
  /** Image ou vidéo à l'intérieur du cadre */
  media: HTMLElement | null;
  /** Agrandissement du média en position éparpillée */
  zoom: number;
  /** Vidéo en lecture (seulement quand son projet est visible) */
  playing: boolean;
  cloud: number;
  /** Place dans l'éparpillement (permutation propre à chaque projet) */
  slot: number;
  /** Décalage cellule de grille → position éparpillée (px) */
  dx: number;
  dy: number;
  /** Échelle en position éparpillée */
  s: number;
  /** Recadrage en position éparpillée */
  crop: [number, number, number, number];
  /** Profondeur : amplitude de parallaxe et de dérive, propre à chaque tirage */
  depth: number;
  /** Vitesse de rattrapage propre à chaque tirage : un décalage naturel, sans stagger */
  amt: number;
  /** Traîne : position propre dans la liste des projets, qui rattrape pos à son rythme
   *  (les tirages profonds traînent davantage) */
  lp: number;
  /** Vitesse de lp à l'image précédente (étirement pendant le déplacement) */
  v: number;
  /** Souris lissée propre au tirage : la parallaxe arrive en décalé, plan par plan */
  mx: number;
  my: number;
  /** Degré d'exploration courant (0 éparpillé → 1 rangé) */
  e: number;
  seed: number;
  /** Masqué pendant qu'un double voyage à sa place (relais avec l'image de l'introduction) */
  hidden: boolean;
  /** Mouvement continu : fréquences (rad/s) et phases propres au tirage */
  fx: number;
  fy: number;
  ph: [number, number, number, number];
  /** 1 = panoramique au repos. Le tirage d'arrivée de l'image de l'introduction le reste
   *  pendant le voyage (pas de saut au relais), puis s'anime en douceur */
  calm: number;
}

export interface ShowcaseOptions {
  /** Un projet est demandé (glisser, flèches, clic) : home.ts fait défiler jusqu'à lui */
  onNavigate?: (index: number) => void;
  /** Entrée / sortie du mode « explorer » (home.ts bloque le défilement pendant) */
  onExplore?: (on: boolean) => void;
}

export interface Showcase {
  /** Position continue pilotée par le défilement (0 → nombre de projets − 1) */
  setTarget: (value: number) => void;
  count: number;
  index: () => number;
  exploring: () => boolean;
  /** Referme la planche « explorer » (retour en vue éclatée) */
  closeExplore: () => void;
  /** Actif = visible à l'écran : le clavier (← → Échap) ne pilote le showcase que dans ce cas */
  setActive: (on: boolean) => void;
  /** Présence du showcase (0 → 1, pendant que la section arrive à l’écran) */
  setPresence: (value: number) => void;
  /** Page d'accueil du premier projet : point d'arrivée de l'image de l'introduction */
  heroPrint: () => {
    /** Rectangle visible (recadrage compris), en coordonnées de la fenêtre */
    rect: () => DOMRect;
    setHidden: (on: boolean) => void;
  };
  destroy: () => void;
}

export function initShowcase(root: HTMLElement, options: ShowcaseOptions = {}): Showcase {
  const titlesWrap = root.querySelector<HTMLElement>('[data-titles]')!;
  const titles = [...root.querySelectorAll<HTMLElement>('[data-title]')];
  const titleChars = titles.map((t) => [...t.querySelectorAll<HTMLElement>('[data-char]')]);
  const clouds = [...root.querySelectorAll<HTMLElement>('[data-cloud]')];
  const exploreBtn = root.querySelector<HTMLElement>('[data-explore]')!;
  const backBtn = root.querySelector<HTMLElement>('[data-back]')!;
  const counter = root.querySelector<HTMLElement>('[data-counter]')!;
  const hint = root.querySelector<HTMLElement>('[data-hint]')!;
  const servicesWrap = root.querySelector<HTMLElement>('[data-services-wrap]');
  const serviceRows = [...root.querySelectorAll<HTMLElement>('[data-services]')].map((row) => ({
    row,
    items: [...row.querySelectorAll<HTMLElement>('[data-service]')].map((el) => ({ el, on: el.hasAttribute('data-on') })),
  }));
  const count = titles.length;

  // Fond de chaque projet (couleur pleine du site, ou fond du site), et texte qui contraste le mieux
  const rootStyle = getComputedStyle(document.documentElement);
  const paper = rgb(rootStyle.getPropertyValue('--color-paper') || '#f4f5f5');
  const ink = rgb(rootStyle.getPropertyValue('--color-ink') || '#0e0f10');
  const bgs: RGB[] = (JSON.parse(root.dataset.colors ?? '[]') as string[]).map((c) => (c ? rgb(c) : paper));
  while (bgs.length < count) bgs.push(paper);
  const fgs: RGB[] = bgs.map((c) => (contrast(c, ink) >= contrast(c, paper) ? ink : paper));
  let lastBg = '';
  let lastFg = '';
  let headerOn = false;

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- État ---------- */
  let target = 0; // projet visé
  let pos = 0; // projet affiché : suit target (glisser) ou une transition (changement de projet)
  let switchTween: gsap.core.Tween | null = null;

  /** Changement de projet : pos va jusqu'au projet sur une courbe, plutôt que de le rattraper */
  function easeTo(index: number) {
    switchTween?.kill();
    const proxy = { v: pos };
    switchTween = gsap.to(proxy, {
      v: index,
      duration: reduced ? 0 : SWITCH_DURATION,
      ease: SWITCH_EASE,
      onUpdate: () => (pos = proxy.v),
      onComplete: () => (switchTween = null),
    });
  }
  let exploring = false;
  let active = false;
  let explore = 0; // exploration globale (titres, barre basse)
  let presence = 0; // arrivée de la section à l’écran (les vidéos ne tournent qu’une fois là)
  const mouse = { x: 0, y: 0 }; // -1 … 1
  const mouseL = { x: 0, y: 0 }; // lissée
  let W = root.clientWidth;
  let H = root.clientHeight;
  let titleCenters: number[] = [];

  /* ---------- Tirages ---------- */
  const prints: Print[] = [];
  clouds.forEach((cloud, c) => {
    const rnd = seeded(1234 + c * 97);
    const els = [...cloud.querySelectorAll<HTMLElement>('[data-cloud-img]')];
    // Places mélangées : chaque projet a sa propre disposition
    const slots = els.map((_, i) => i).sort(() => rnd() - 0.5);
    els.forEach((el, i) => {
      const kind = (el.dataset.kind as Kind) ?? 'desktop';
      const conf = KINDS[kind];
      const media = el.querySelector<HTMLElement>('img, video');
      const zoom = Number(el.dataset.zoom ?? conf.zoom);
      if (media && zoom !== 1) media.style.transformOrigin = el.dataset.origin ?? '0 0';
      prints.push({
        el,
        kind,
        media,
        zoom,
        playing: false,
        cloud: c,
        slot: slots[i],
        dx: 0,
        dy: 0,
        s: lerp(conf.s[0], conf.s[1], rnd()),
        crop: conf.crop,
        depth: 0.5 + rnd() * 1.1,
        amt: 0.06 + rnd() * 0.05,
        lp: 0,
        v: 0,
        mx: 0,
        my: 0,
        e: 0,
        seed: Math.floor(rnd() * 1e6) + 1,
        hidden: false,
        // Boucles de 8 à 14 s, décalées : l'ensemble ne se répète jamais à l'identique
        fx: (Math.PI * 2) / (8 + rnd() * 6),
        fy: (Math.PI * 2) / (8 + rnd() * 6),
        ph: [rnd() * 6.28, rnd() * 6.28, rnd() * 6.28, rnd() * 6.28],
        calm: 0,
      });
    });
  });

  /* ---------- Mise en page ----------
     Tout est mesuré relativement à la section (offsets), jamais à la fenêtre :
     le résultat ne dépend pas de la position de défilement. */
  function layout() {
    W = root.clientWidth;
    H = root.clientHeight;
    titleCenters = titles.map((t) => t.offsetLeft + t.offsetWidth / 2);

    // Moitié des captures en haut, moitié en bas, hors de la bande centrale du titre.
    // Chaque moitié est répartie en colonnes avec beaucoup de jeu : aléatoire à l'œil,
    // mais sans empilement. La hauteur de chaque capture est prise en compte : un écran
    // de téléphone, très haut, ne déborde ni sur le titre ni hors de l'écran.
    clouds.forEach((cloud, c) => {
      const cloudPrints = prints.filter((p) => p.cloud === c);
      const perRow = Math.ceil(cloudPrints.length / 2);
      const colW = 0.88 / perRow;
      cloudPrints.forEach((p) => {
        const j = p.slot;
        const rnd = seeded(p.seed);
        const top = j % 2 === 0;
        const col = Math.floor(j / 2);
        const [ct, , cb] = p.crop;
        const h = p.el.offsetHeight * p.s * (1 - (ct + cb) / 100);
        const [min, max] = top ? [H * 0.1 + h / 2, H * 0.36 - h / 2] : [H * 0.64 + h / 2, H * 0.9 - h / 2];
        const x = W * (0.06 + (col + (top ? 0.1 : 0.55)) * colW + (rnd() - 0.5) * colW * 0.7);
        const y = max > min ? lerp(min, max, rnd()) : (min + max) / 2;
        const cellX = cloud.offsetLeft + p.el.offsetLeft + p.el.offsetWidth / 2;
        const cellY = cloud.offsetTop + p.el.offsetTop + p.el.offsetHeight / 2;
        p.dx = x - cellX;
        p.dy = y - cellY;
      });
    });
  }

  /* ---------- Navigation ---------- */
  const current = () => clamp(Math.round(target), 0, count - 1);

  const updateCounter = () => (counter.textContent = `${pad(current() + 1)} / ${pad(count)}`);

  /** Demande un projet. Depuis la planche « explorer », on la referme : le projet suivant
   *  arrive en vue éclatée. */
  function goTo(i: number) {
    const index = clamp(i, 0, count - 1);
    if (exploring) {
      if (index === current()) return;
      setExplore(false);
    }
    target = index;
    easeTo(index);
    updateCounter();
    options.onNavigate?.(index);
  }

  function setExplore(on: boolean) {
    exploring = on;
    options.onExplore?.(on);
    root.toggleAttribute('data-explore', on);
    exploreBtn.style.pointerEvents = on ? 'none' : '';
    backBtn.style.pointerEvents = on ? '' : 'none';
    (on ? backBtn : exploreBtn).focus({ preventScroll: true });
  }

  /* ---------- Glisser horizontal (souris et doigt) ---------- */
  let dragStart = 0;
  let dragMoved = 0;

  const observer = Observer.create({
    target: root,
    type: 'pointer,touch',
    dragMinimum: 3,
    lockAxis: true, // au doigt : un geste horizontal glisse, un geste vertical reste à home.ts
    onPress: () => {
      if (exploring) return;
      // Le glisser reprend là où en est l'image, même en pleine transition
      switchTween?.kill();
      switchTween = null;
      target = pos;
      dragStart = Math.round(pos);
      dragMoved = 0;
    },
    onDragStart: () => !exploring && root.setAttribute('data-dragging', ''),
    onDrag: (self) => {
      if (exploring || self.axis === 'y') return;
      dragMoved += Math.abs(self.deltaX);
      // Un demi-écran de glisser = un projet ; léger élastique au-delà des bords
      target = clamp(target - self.deltaX / (W * 0.5), -0.3, count - 0.7);
    },
    onRelease: () => {
      root.removeAttribute('data-dragging');
      if (exploring || dragMoved < 3) return;
      const delta = target - dragStart;
      // Un geste de 12 % suffit pour changer de projet, sinon retour au projet de départ
      goTo(Math.abs(delta) > 0.12 ? Math.round(dragStart + Math.sign(delta)) : Math.round(dragStart));
    },
  });

  /* ---------- Clics (distingués du glisser) ---------- */
  const titleHandlers = titles.map((t, i) => {
    const h = (ev: MouseEvent) => {
      ev.preventDefault();
      if (dragMoved > 3 || exploring) return; // c'était un glisser
      if (i === current()) setExplore(true);
      else goTo(i);
    };
    t.addEventListener('click', h);
    return h;
  });
  const onExplore = () => setExplore(true);
  const onBack = () => setExplore(false);
  exploreBtn.addEventListener('click', onExplore);
  backBtn.addEventListener('click', onBack);

  /* ---------- Clavier ---------- */
  const onKey = (ev: KeyboardEvent) => {
    // Échap ferme toujours l'exploration, où qu'on soit
    if (ev.key === 'Escape' && exploring) return setExplore(false);
    if (!active) return;
    if (ev.key === 'ArrowRight') goTo(current() + 1);
    else if (ev.key === 'ArrowLeft') goTo(current() - 1);
  };
  window.addEventListener('keydown', onKey);

  /* ---------- Souris ---------- */
  const onMouse = (ev: PointerEvent) => {
    mouse.x = (ev.clientX / window.innerWidth) * 2 - 1;
    mouse.y = (ev.clientY / window.innerHeight) * 2 - 1;
  };
  window.addEventListener('pointermove', onMouse);

  const onResize = () => layout();
  window.addEventListener('resize', onResize);

  /* ---------- Rendu ---------- */
  const k = (n: number) => (reduced ? 1 : n); // mouvements réduits : pas de lissage

  function render() {
    const t = reduced ? 0 : gsap.ticker.time;
    if (!switchTween) pos = lerp(pos, target, k(0.12)); // glisser : suivi direct du doigt
    explore = lerp(explore, exploring ? 1 : 0, k(0.08));
    if (!reduced) {
      mouseL.x = lerp(mouseL.x, mouse.x, 0.08);
      mouseL.y = lerp(mouseL.y, mouse.y, 0.08);
    }

    // Titres : la ligne se cale sur le projet courant (avec un léger suivi de la souris),
    // puis monte et rétrécit en exploration
    const i0 = clamp(Math.floor(pos), 0, count - 1);
    const i1 = clamp(i0 + 1, 0, count - 1);
    let center = lerp(titleCenters[i0], titleCenters[i1], clamp(pos - Math.floor(pos), 0, 1));
    if (pos < 0) center = titleCenters[0] + pos * (titleCenters[1] - titleCenters[0]);
    if (pos > count - 1) center = titleCenters[count - 1] + (pos - count + 1) * (titleCenters[count - 1] - titleCenters[count - 2]);
    const follow = 1 - explore;
    const tx = W / 2 - center + mouseL.x * 18 * follow;
    const ty = -explore * (H / 2 - H * 0.11) + mouseL.y * 10 * follow;
    const ts = 1 - explore * 0.62;
    titlesWrap.style.transform = `translate3d(${tx}px, ${ty}px, 0)`;
    const cur = current();
    titles.forEach((t, i) => {
      const d = i - pos; // < 0 : titre parti à gauche, > 0 : titre à droite
      const p = Math.abs(d);
      const chars = titleChars[i];
      const n = chars.length;
      // Chaque lettre s'efface sur une plage de 0,3 de progression, et les départs sont
      // étalés sur 0,3 : les lettres du bord de sortie partent en premier (à gauche si le
      // titre sort vers la gauche, à droite sinon). À l'arrivée, l'inverse : le bord
      // d'entrée apparaît en premier. Aucun masque visible, juste une onde de fondu.
      chars.forEach((ch, j) => {
        const rank = d < 0 ? j : n - 1 - j;
        const start = n > 1 ? (rank / (n - 1)) * 0.3 : 0;
        const alpha = 1 - clamp((p - start) / 0.3, 0, 1);
        const value = alpha.toFixed(3);
        if (ch.style.opacity !== value) ch.style.opacity = value;
      });
      t.style.transform = `scale(${i === cur ? ts : 1})`;
      t.style.opacity = String(i === cur ? 1 : 1 - explore);
    });

    // Couleurs : le fond passe d'un projet à l'autre au rythme de la transition, le texte aussi
    const f = clamp(pos - i0, 0, 1);
    const bg = css(mix(bgs[i0], bgs[i1], f));
    const fg = css(mix(fgs[i0], fgs[i1], f));
    if (bg !== lastBg) root.style.backgroundColor = lastBg = bg;
    if (fg !== lastFg) {
      root.style.color = lastFg = fg;
      document.documentElement.style.setProperty('--header-color', fg);
    }
    // Le header (en mode « différence » ailleurs) prend la couleur du texte quand le showcase
    // occupe l'écran : sur un fond orange, la différence donnerait du cyan
    const wantHeader = presence > 0.5;
    if (wantHeader !== headerOn) {
      headerOn = wantHeader;
      document.documentElement.toggleAttribute('data-header-color', wantHeader);
    }

    // Palette d'intervention : se place juste sous le titre réduit, puis apparaît intervention
    // par intervention pendant l'ouverture de la planche
    if (servicesWrap) {
      const titleBottom = H * 0.11 + (titles[cur].offsetHeight * ts) / 2;
      servicesWrap.style.transform = `translate3d(0, ${titleBottom + 10}px, 0)`;
      serviceRows.forEach(({ row, items }, i) => {
        const shown = i === cur ? explore : 0;
        row.style.opacity = shown > 0.001 ? '1' : '0';
        items.forEach(({ el, on }, j) => {
          const a = clamp((shown - 0.35 - j * 0.07) / 0.35, 0, 1);
          el.style.opacity = String(a * (on ? 1 : 0.3));
          el.style.transform = `translate3d(0, ${(1 - a) * 8}px, 0)`;
        });
      });
    }

    // Barre basse
    exploreBtn.style.opacity = String(1 - explore);
    backBtn.style.opacity = String(explore);
    hint.style.opacity = String((1 - explore) * 0.55); // en retrait, dans la couleur du texte (lisible sur tous les fonds)

    // Captures
    for (const p of prints) {
      const fragment = p.kind === 'fragment';
      // Les fragments ne vont pas dans la planche : ils restent éparpillés et s'effacent
      p.e = lerp(p.e, exploring && p.cloud === cur && !fragment ? 1 : 0, k(p.amt));

      // Traîne : chaque tirage rattrape le projet visé à son propre rythme. Les plans proches
      // (depth faible) partent vite, les plans profonds suivent avec du retard.
      const prev = p.lp;
      p.lp = lerp(p.lp, pos, k(TRAIL_FAST - (p.depth - 0.5) / 1.1 * (TRAIL_FAST - TRAIL_SLOW)));
      p.v = lerp(p.v, p.lp - prev, 0.3);
      // Parallaxe souris, elle aussi décalée plan par plan
      const mk = k(0.1 - (p.depth - 0.5) / 1.1 * 0.06);
      p.mx = lerp(p.mx, mouse.x, mk);
      p.my = lerp(p.my, mouse.y, mk);

      const o = clamp(p.cloud - p.lp, -1.5, 1.5); // > 0 : projet à droite
      const vis = clamp(1 - Math.abs(o) * 1.1, 0, 1);
      const scatter = 1 - p.e;

      // Dérive latérale (les projets voisins glissent hors champ, plus ou moins vite
      // selon la profondeur) + parallaxe souris, le tout annulé quand le tirage est rangé
      // + flottement continu (une petite boucle propre à chaque tirage)
      const fx = Math.sin(t * p.fx + p.ph[0]) * FLOAT_X * p.depth;
      const fy = Math.cos(t * p.fy + p.ph[1]) * FLOAT_Y * p.depth;
      const x = (p.dx + o * W * 0.6 * p.depth - p.mx * PARALLAX_X * p.depth + fx) * scatter;
      const y = (p.dy - p.my * PARALLAX_Y * p.depth + fy) * scatter;
      const s = lerp(p.s, 1, p.e);
      // Étirement dans le sens du mouvement, proportionnel à la vitesse (discret : ce sont des pages)
      const stretch = 1 + Math.min(Math.abs(p.v) * 4, 0.22) * scatter;
      const [ct, cr, cb, cl] = p.crop;

      p.el.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${s * stretch}, ${s})`;
      p.el.style.clipPath = `inset(${ct * scatter}% ${cr * scatter}% ${cb * scatter}% ${cl * scatter}%)`;
      p.el.style.opacity = p.hidden ? '0' : String(fragment ? vis * (1 - explore) : vis);
      p.el.style.zIndex = p.cloud === cur ? '2' : '1';
      // Panoramique : l'image glisse lentement dans son cadre (pas les vidéos : elles bougent déjà)
      if (p.media && p.kind !== 'video') {
        p.calm = p.hidden ? 1 : lerp(p.calm, 0, k(0.02));
        const pan = PAN * scatter * (1 - p.calm);
        const px = Math.sin(t * p.fy * 0.7 + p.ph[2]) * pan;
        const py = Math.cos(t * p.fx * 0.7 + p.ph[3]) * pan;
        const z = lerp(p.zoom * lerp(PAN_SCALE, 1, p.calm), 1, p.e);
        p.media.style.transform = `translate3d(${px.toFixed(2)}%, ${py.toFixed(2)}%, 0) scale(${z.toFixed(4)})`;
      }

      // Vidéos : lecture seulement quand le projet est à l'écran
      if (p.kind === 'video' && p.media) {
        const play = vis > 0.02 && presence > 0.02 && !document.hidden;
        if (play !== p.playing) {
          p.playing = play;
          const v = p.media as HTMLVideoElement;
          if (play) v.play().catch(() => (p.playing = false));
          else v.pause();
        }
      }
    }
  }

  layout();
  gsap.ticker.add(render);

  return {
    setTarget: (value) => {
      const next = clamp(value, 0, count - 1);
      if (exploring) {
        if (Math.round(next) === current()) return;
        setExplore(false); // la planche se referme, le projet demandé arrive en vue éclatée
      }
      target = next;
      easeTo(next);
      updateCounter();
    },
    count,
    index: current,
    exploring: () => exploring,
    closeExplore: () => exploring && setExplore(false),
    setActive: (on) => (active = on),
    setPresence: (value) => (presence = clamp(value, 0, 1)),
    heroPrint: () => {
      const p = prints.find((pr) => pr.cloud === 0 && pr.kind === 'desktop') ?? prints[0];
      return {
        rect: () => {
          const r = p.el.getBoundingClientRect();
          const k = 1 - p.e;
          const [ct, cr, cb, cl] = p.crop.map((v) => (v / 100) * k);
          return new DOMRect(r.left + r.width * cl, r.top + r.height * ct, r.width * (1 - cl - cr), r.height * (1 - ct - cb));
        },
        setHidden: (on) => (p.hidden = on),
      };
    },
    destroy: () => {
      gsap.ticker.remove(render);
      switchTween?.kill();
      document.documentElement.removeAttribute('data-header-color');
      document.documentElement.style.removeProperty('--header-color');
      observer.kill();
      prints.forEach((p) => p.kind === 'video' && (p.media as HTMLVideoElement | null)?.pause());
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointermove', onMouse);
      window.removeEventListener('resize', onResize);
      titles.forEach((t, i) => t.removeEventListener('click', titleHandlers[i]));
      exploreBtn.removeEventListener('click', onExplore);
      backBtn.removeEventListener('click', onBack);
    },
  };
}
