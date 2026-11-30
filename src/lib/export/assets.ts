import type { Project } from '../model';

export type Asset = { name: string; base64: string };

/** Moves embedded (data URI) slide images out of the code into files, and points the slides at them. */
export function extractAssets(project: Project, folder = './assets'): { project: Project; assets: Asset[] } {
  const assets: Asset[] = [];
  const slides = project.slides.map((slide, index) => {
    const m = /^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);base64,(.+)$/.exec(slide.image);
    if (!m) return slide;
    const ext = m[1] === 'jpeg' ? 'jpg' : m[1] === 'svg+xml' ? 'svg' : m[1];
    const name = `slide-${String(index + 1).padStart(2, '0')}.${ext}`;
    assets.push({ name, base64: m[2] });
    return { ...slide, image: `${folder}/${name}` };
  });
  return { project: { ...project, slides }, assets };
}
