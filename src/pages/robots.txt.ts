/** /robots.txt — everything may be searched but the CMS */
import type { APIRoute } from 'astro';
import { SITE } from '../data/address';

export const GET: APIRoute = () =>
  new Response(`User-agent: *\nDisallow: /admin\n\nSitemap: ${SITE}/sitemap.xml\n`, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
