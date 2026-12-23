/**
 * The address the site is served from, for everything that needs a full URL: link previews,
 * canonical tags, sitemap.xml and robots.txt.
 *
 * Vercel names the project's live domain in every build. Until hellorobo.co is added to the
 * project that is the vercel.app address (hellorobo.co is still the old site, so link previews
 * would find no picture there); from the first deploy after it's added, it's www.hellorobo.co.
 */
const live = process.env.VERCEL_PROJECT_PRODUCTION_URL ?? '';

export const SITE = /(^|\.)hellorobo\.co$/.test(live) ? 'https://www.hellorobo.co' : 'https://hellorobo-co.vercel.app';

/** The one full URL of a page: no trailing slash, as the site's own links */
export const pageUrl = (pathname: string) => new URL(pathname.replace(/(.)\/+$/, '$1'), SITE).href;
