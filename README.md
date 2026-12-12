# thewebdorks.com

Static replacement for the old Joomla site. It's built with Astro and React islands, and has no server
runtime, database or admin login.

## Stack

- **Astro** (static output). Pages ship as plain HTML, and JavaScript loads only for the small interactive islands.
- **Tailwind CSS 4** for styling. Fonts are self-hosted via Fontsource, so no third-party font calls.
- **Effects** follow the React Bits component style and are built on `ogl` (WebGL) and `motion`:
  - `src/components/react/Aurora.tsx`: hero WebGL aurora. It pauses off-screen and falls back to a CSS gradient.
  - `RotatingText`, `Magnet`, `ClickSpark` and `CountUp`: small React islands.
  - `SplitHeading.astro`, gradient and shine text, the marquee and scroll reveal are pure CSS, with no JS.
  - Every effect honours `prefers-reduced-motion`.

## Commands

| Command | What it does |
|---|---|
| `npm ci` | Install the exact pinned dependencies |
| `npm run dev` | Local dev server |
| `npm run build` | Build to `dist/`, then run `scripts/csp.mjs` |
| `npm run preview` | Serve the built site locally |

## Security model

- **Headers:** `public/_headers` sets CSP, HSTS, `frame-ancestors 'none'`, nosniff, Referrer-Policy, Permissions-Policy
  and COOP/CORP, in Netlify / Cloudflare Pages format.
- **CSP enforcement at build:** `scripts/csp.mjs` fails the build if any page has an inline event handler or a
  `style=""` attribute. It hashes Astro's own inline scripts and styles into the CSP. There's no `'unsafe-inline'` anywhere.
- **No egress:** there are no forms and no third-party requests at runtime. Contact is a `mailto:` link (`src/site.config.ts`).
  Adding a form service or analytics is a new data path and needs an explicit decision first.
- **Old URLs:** `public/_redirects` maps the old Joomla URLs to the new sections with 301s.

## Before launch

- [ ] Confirm the public contact email in `src/site.config.ts`
- [ ] Choose a host (the `_headers` and `_redirects` formats suit Netlify or Cloudflare Pages)
- [ ] Decide on analytics: none, or a privacy-first, cookieless option
- [ ] Retire the old Joomla install as described in the security review
