/**
 * Projets — données provisoires du prototype.
 * Les captures de public/proto/sites sont générées par scripts/capture.mjs (npm run capture) :
 * à remplacer par des captures soignées avant la mise en ligne.
 */
/** Palette d'intervention : toujours les mêmes, dans cet ordre ; chaque projet allume les siennes */
export const SERVICES = ['Direction artistique', 'Identité visuelle', 'Développement web', 'Photographie', 'Motion'] as const;
export type Service = (typeof SERVICES)[number];

export interface Project {
  slug: string;
  title: string;
  type: string;
  year: string;
  url: string;
  /** Fond du showcase pour ce projet, en couleur pleine tirée du site. Absent = fond du site
   *  (le premier projet le garde : il prend le relais de l'introduction) */
  color?: string;
  /** Interventions sur ce projet */
  services: Service[];
  /** Mis en avant sur la page d'accueil (deux projets) */
  featured?: boolean;
  /** Image principale du projet (provisoire : capture de la page d'accueil du site) */
  cover: string;
  /** Vidéo en boucle à la place de l'image sur la home (facultatif) ; l'image sert d'affiche */
  coverVideo?: string;
  /** Captures : une vidéo de navigation, deux pages sur ordinateur, deux écrans de téléphone */
  shots: {
    video: string;
    desktop: [string, string];
    mobile: [string, string];
  };
}

const shots = (slug: string): Project['shots'] => {
  const dir = `/proto/sites/${slug}`;
  return {
    video: `${dir}/video.webm`,
    desktop: [`${dir}/desktop-1.jpg`, `${dir}/desktop-2.jpg`],
    mobile: [`${dir}/mobile-1.jpg`, `${dir}/mobile-2.jpg`],
  };
};

export const projects: Project[] = [
  {
    slug: 'atelier-vulliet',
    title: 'Atelier Vulliet',
    type: 'Photo + Web',
    year: '2026',
    url: 'https://dev.cedricstoecklin.com/',
    services: ['Direction artistique', 'Développement web', 'Photographie', 'Motion'],
    featured: true,
    shots: shots('vulliet'),
    cover: '/covers/atelier-vulliet.webp',
  },
  {
    slug: 'atelier-kanso',
    title: 'Atelier Kanso',
    type: 'Web',
    year: '2026',
    url: 'https://dev2.cedricstoecklin.com/',
    services: SERVICES.filter((s) => s !== 'Photographie'),
    featured: true,
    color: '#e2d9bc',
    shots: shots('kanso'),
    cover: '/covers/atelier-kanso.webp',
    coverVideo: '/videos/showcase/kanso-home.mp4',
  },
  {
    slug: 'architypes',
    title: 'Architypes',
    type: 'Web',
    year: '2026',
    url: 'https://architypes.cedricstoecklin.com/',
    services: SERVICES.filter((s) => s !== 'Photographie'),
    color: '#fd4e1f',
    shots: shots('architypes'),
    cover: '/proto/sites/architypes/desktop-1.jpg',
  },
  {
    slug: 'cedric-stoecklin',
    title: 'Cédric Stoecklin',
    type: 'Photo + Web',
    year: '2025',
    url: 'https://cedricstoecklin.com/',
    services: [...SERVICES],
    color: '#8a9fb6',
    shots: shots('cedricstoecklin'),
    cover: '/proto/sites/cedricstoecklin/desktop-1.jpg',
  },
  {
    slug: 'urban-yellow',
    title: 'Urban Yellow',
    type: 'Web',
    year: '2026',
    url: 'https://uy.cedricstoecklin.com/',
    services: [...SERVICES],
    color: '#f5cc00',
    shots: shots('urban-yellow'),
    cover: '/proto/sites/urban-yellow/desktop-1.jpg',
  },
];
