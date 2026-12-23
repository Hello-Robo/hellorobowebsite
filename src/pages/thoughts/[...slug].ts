/**
 * The old site's /thoughts/… : any article without its own redirect in astro.config.mjs goes
 * to Robo Radio.
 */
import type { APIRoute } from 'astro';

export const prerender = false;

export const GET: APIRoute = ({ redirect }) => redirect('/robo-radio', 301);
