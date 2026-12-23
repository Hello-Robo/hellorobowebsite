/**
 * /sitemap.xml — every public page, for search engines. Projects, episodes and positions come
 * from the CMS, by the same rules as their pages (a project under NDA has none). A new page
 * outside those has to be added to PAGES.
 */
import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';
import { pageUrl } from '../data/address';

const PAGES = ['/', '/work', '/services', '/robo-radio', '/team', '/careers', '/contact', '/privacy-policy', '/terms-of-use'];

export const GET: APIRoute = async () => {
  const projects = await getCollection('projects', (p) => !p.data.nda);
  const episodes = await getCollection('episodes');
  const positions = await getCollection('positions');
  const paths = [
    ...PAGES,
    ...projects.map((p) => `/work/${p.id}`),
    ...episodes.map((e) => `/robo-radio/${e.id}`),
    ...positions.map((p) => `/careers/${p.id}`),
  ];
  const urls = paths.map((path) => `  <url><loc>${pageUrl(path)}</loc></url>`).join('\n');
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`,
    { headers: { 'Content-Type': 'application/xml; charset=utf-8' } },
  );
};
