/**
 * The old site's /projects/… : any case study without its own redirect in astro.config.mjs
 * (now under NDA, or not on this site) goes to the work page.
 */
import type { APIRoute } from 'astro';

export const prerender = false;

export const GET: APIRoute = ({ redirect }) => redirect('/work', 301);
