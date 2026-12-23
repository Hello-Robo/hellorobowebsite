// @ts-check
import { defineConfig, envField } from 'astro/config';
import vercel from '@astrojs/vercel';

export default defineConfig({
  // Site pages are prerendered (static). Only the CMS under /admin and the contact form's
  // /api/contact render on demand, as Vercel functions (each sets `prerender = false`).
  output: 'static',
  adapter: vercel(),
  // The old (Webflow) site's addresses, so links and search results out there keep working.
  // The rest of /projects and /thoughts goes to /work and /robo-radio: src/pages/projects, thoughts.
  redirects: {
    '/projects/cosmic-robotics': '/work/cosmic-robotics',
    '/projects/surfair-flight-ops': '/work/surf-air-flight-ops',
    '/projects/transitive-robotics': '/work/transitive-robotics',
    '/projects/turing-robotic-industries': '/work/turing-robotic-industries',
    '/projects/weekly-robotics': '/work/weekly-robotics',
    '/thoughts/robo-radio-10-jason-kline': '/robo-radio/10-jason-kline',
    '/thoughts/robo-radio-11-andrea-piccinno': '/robo-radio/11-andrea-piccinno',
    '/thoughts/robo-radio-12-brian-ringley': '/robo-radio/12-brian-ringley',
    '/thoughts/robo-radio-13-jason-j-snell': '/robo-radio/13-jason-j-snell',
    '/thoughts/robo-radio-14-alejandro-otalora': '/robo-radio/14-alejandro-otalora',
    '/approach': '/services',
    '/careers/ai-project-coordinator': '/careers',
  },
  devToolbar: { enabled: false },
  security: {
    // Hosts the server trusts in the Host header. The CMS checks that form posts come
    // from the same origin, so the live domain has to be listed here.
    allowedDomains: [
      { hostname: 'hellorobo.co', protocol: 'https' },
      { hostname: 'www.hellorobo.co', protocol: 'https' },
      // the Vercel project and its preview deployments
      { hostname: '*.vercel.app', protocol: 'https' },
      { hostname: 'localhost' },
      { hostname: '127.0.0.1' },
    ],
  },
  env: {
    schema: {
      // CMS login. Both live in the git-ignored .env (locally) or the host's env vars.
      // `npm run cms:user` manages them — see README "CMS".
      CMS_USERS: envField.string({ context: 'server', access: 'secret', optional: true }),
      CMS_SESSION_SECRET: envField.string({ context: 'server', access: 'secret', optional: true }),
      // On Vercel: the CMS saves by committing to the repo (src/cms/repo.ts). A fine-grained
      // token with Contents read/write on this repo only. Unset locally: saves go to disk.
      GITHUB_TOKEN: envField.string({ context: 'server', access: 'secret', optional: true }),
      // Optional overrides: "owner/name" and the branch (default: the deployment's own)
      GITHUB_REPO: envField.string({ context: 'server', access: 'secret', optional: true }),
      CMS_BRANCH: envField.string({ context: 'server', access: 'secret', optional: true }),
    },
  },
});
