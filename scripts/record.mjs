// Enregistrement vidéo d'un site qui défile tout seul, pour les assets (showcase, réseaux…).
//
// Usage :
//   npm run record -- https://dev2.cedricstoecklin.com/
//   npm run record -- kanso vulliet               (slugs connus, voir SITES)
//   npm run record -- tous                        (tous les sites de SITES)
//   npm run record -- kanso --vitesse 800 --pause 2000 --largeur 1920 --hauteur 1080
//
// Options :
//   --vitesse  px/s du défilement (600)
//   --pause    ms d'arrêt quand la page se cale toute seule sur une section (1500)
//   --attente  ms d'attente après le chargement, avant de filmer (loader, intro) (4000)
//   --debut    ms filmées immobiles avant de commencer à défiler (1200)
//   --fin      ms filmées immobiles en bas de page (1500)
//   --largeur / --hauteur  taille de l'écran filmé (2560 × 1440)
//   --dpr      densité de pixels (1) ; 2 = rendu « Retina », vidéo deux fois plus grande
//   --max      durée maximale en secondes (120)
//
// Sortie : assets-video/<site>-<date>.mp4 (H.264, 60 i/s, haute qualité, sans son)
//
// Principe : un Chrome sans fenêtre, à la taille voulue ; défilement par vrais événements de
// molette (marche avec ou sans Lenis) ; les survols sont neutralisés (la souris ne déclenche
// rien) ; les images viennent directement de Chrome (screencast), assemblées par ffmpeg.

import { chromium } from 'playwright';
import ffmpegPath from 'ffmpeg-static';
import { spawnSync } from 'node:child_process';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

const SITES = {
  vulliet: 'https://dev.cedricstoecklin.com/',
  kanso: 'https://dev2.cedricstoecklin.com/',
  architypes: 'https://architypes.cedricstoecklin.com/',
  cedricstoecklin: 'https://cedricstoecklin.com/',
  'urban-yellow': 'https://uy.cedricstoecklin.com/',
};

// ---- Arguments --------------------------------------------------------------
const args = process.argv.slice(2);
const opts = { vitesse: 600, pause: 1500, attente: 4000, debut: 1200, fin: 1500, largeur: 2560, hauteur: 1440, dpr: 1, max: 120 };
const targets = [];
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a.startsWith('--')) {
    const key = a.slice(2);
    if (!(key in opts)) throw new Error(`Option inconnue : ${a}`);
    opts[key] = Number(args[++i]);
  } else if (a === 'tous') {
    targets.push(...Object.entries(SITES));
  } else if (SITES[a]) {
    targets.push([a, SITES[a]]);
  } else if (/^https?:\/\//.test(a)) {
    targets.push([new URL(a).hostname.replace(/^www\./, ''), a]);
  } else {
    throw new Error(`Site inconnu : ${a} (URL complète ou slug parmi : ${Object.keys(SITES).join(', ')})`);
  }
}
if (!targets.length) {
  console.log('Usage : npm run record -- <url | slug | tous> [--vitesse 600] [--pause 1500] …');
  process.exit(1);
}

const OUT = path.resolve('assets-video');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Avant tout script du site : barres de défilement et curseur masqués, et événements de
// souris (survol) stoppés à la source, pour qu'aucun effet de survol ne se déclenche. La
// molette, elle, passe normalement.
const INIT = () => {
  const stop = (e) => e.stopImmediatePropagation();
  for (const type of ['mouseover', 'mouseout', 'mouseenter', 'mouseleave', 'mousemove', 'pointerover', 'pointerout', 'pointerenter', 'pointerleave', 'pointermove']) {
    window.addEventListener(type, stop, true);
  }
  const css = 'html{scrollbar-width:none!important}::-webkit-scrollbar{display:none!important}*{cursor:none!important}';
  const add = () => {
    const s = document.createElement('style');
    s.textContent = css;
    document.head.appendChild(s);
  };
  if (document.head) add();
  else document.addEventListener('DOMContentLoaded', add);
};

async function record(browser, name, url) {
  const { largeur: width, hauteur: height, dpr } = opts;
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  const tmp = path.resolve('.capture-tmp', `rec-${name}`);
  await rm(tmp, { recursive: true, force: true });
  await mkdir(tmp, { recursive: true });
  await mkdir(OUT, { recursive: true });

  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: dpr });
  await context.addInitScript(INIT);
  const page = await context.newPage();
  console.log(`\n▶ ${name} — ${url}`);
  await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 }).catch(() => {});
  // La souris au centre (la molette agit là où elle se trouve) ; ses survols sont neutralisés
  await page.mouse.move(width / 2, height / 2);
  await sleep(opts.attente);

  // ---- Capture des images (screencast de Chrome) ----
  const client = await context.newCDPSession(page);
  const frames = []; // { file, t }
  const writes = [];
  client.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
    const file = path.join(tmp, `f${String(frames.length).padStart(6, '0')}.jpg`);
    frames.push({ file, t: metadata.timestamp });
    writes.push(writeFile(file, Buffer.from(data, 'base64')));
    client.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
  });
  await client.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: width * dpr, maxHeight: height * dpr, everyNthFrame: 1 });

  await sleep(opts.debut);

  // ---- Défilement ----
  const y = () => page.evaluate(() => window.scrollY);
  const atBottom = () => page.evaluate(() => window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2);
  const start = Date.now();
  let last = Date.now();
  let lastY = await y();
  let movedAt = Date.now();
  const RAMP = 600; // mise en vitesse (ms)
  while (Date.now() - start < opts.max * 1000) {
    const now = Date.now();
    const dt = Math.min(50, now - last);
    last = now;
    if (await atBottom()) {
      // bas de page : on attend que tout se pose, puis on filme la fin immobile
      await sleep(opts.fin);
      break;
    }
    const k = Math.min(1, (now - start) / RAMP);
    await page.mouse.wheel(0, ((opts.vitesse * dt) / 1000) * k * k * (3 - 2 * k));
    const cy = await y();
    if (Math.abs(cy - lastY) > 0.5) {
      lastY = cy;
      movedAt = now;
    } else if (now - movedAt > 250 && now - start > RAMP + 500) {
      // la page ne bouge plus alors qu'on défile : elle s'est calée sur une section ;
      // on s'arrête (sans molette) le temps de la montrer, puis on repart
      process.stdout.write('  ⏸ section calée\n');
      await sleep(opts.pause);
      movedAt = Date.now();
      last = Date.now();
    }
    await sleep(16);
  }

  await client.send('Page.stopScreencast').catch(() => {});
  await Promise.all(writes);
  await context.close();

  if (frames.length < 2) {
    console.log('  ✗ aucune image capturée');
    return;
  }

  // ---- Assemblage : chaque image dure jusqu'à la suivante (pauses comprises) ----
  const list = [];
  for (let i = 0; i < frames.length; i++) {
    const d = i < frames.length - 1 ? frames[i + 1].t - frames[i].t : 0.5;
    list.push(`file '${frames[i].file.replace(/'/g, "'\\''")}'`, `duration ${Math.max(0.001, d).toFixed(4)}`);
  }
  list.push(`file '${frames[frames.length - 1].file}'`);
  const listFile = path.join(tmp, 'list.txt');
  await writeFile(listFile, list.join('\n'));

  const out = path.join(OUT, `${name}-${stamp}.mp4`);
  const r = spawnSync(
    ffmpegPath,
    ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', listFile,
      '-vf', 'fps=60,format=yuv420p', '-c:v', 'libx264', '-preset', 'slow', '-crf', '16', '-movflags', '+faststart', out],
    { stdio: 'inherit' },
  );
  await rm(tmp, { recursive: true, force: true });
  if (r.status === 0) {
    const secs = (frames[frames.length - 1].t - frames[0].t).toFixed(1);
    console.log(`  ✓ ${path.relative(process.cwd(), out)} (${secs} s, ${frames.length} images)`);
  } else {
    console.log('  ✗ échec de ffmpeg');
  }
}

// CHROME_PATH : utiliser un Chrome installé plutôt que celui de Playwright (facultatif)
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
try {
  for (const [name, url] of targets) await record(browser, name, url);
} finally {
  await browser.close();
}
