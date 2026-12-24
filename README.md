# Zenvora

A mobile-first private tour website built with React, TypeScript, Vite, Tailwind CSS, Lucide icons, Motion and React Router. Includes the Zenvora badge, three tour experiences, dedicated tour detail pages, destination/category filters, a shared trip enquiry and direct WhatsApp booking enquiries. There is no fleet section.

## Run locally

```sh
npm install
npm run dev
```

Open the development server address. If another site is already using `localhost:5173`, use `http://127.0.0.1:5173` for this project, or pass `-- --port 5174`.

```sh
npm run build       # TypeScript checks + production build in dist/
npm run preview     # Preview the production build
npm run test:e2e    # Browser checks; start the dev server on port 5173 first
```

Browser checks run against `127.0.0.1:5173` using locally installed Google Chrome at 375px, 768px and 1440px. Change `channel` in `playwright.config.ts` if you use another browser. Run `npx playwright install chromium` and remove `channel` to use Playwright's bundled Chromium instead.

## Update business details

- `src/config/site.ts`: brand, contact information, image paths and your real GetYourGuide profile URL.
- `src/data/tours.ts`: tour copy, stop-by-stop itineraries, pickup options, starting prices, inclusions and exclusions. An individual `getYourGuideUrl` can be added to each tour.
- `src/data/faqs.ts`: frequently asked questions.
- `public/images/`: optimised production photos and logo.
- `assets/source/`: original downloaded photos and the web-ready badge adaptation.

The email is the supplied editable placeholder. River safari prices and the Colombo–Ella rate are intentionally `null`, showing a quote request. Ella's supplied starting rates do not specify a pricing unit, so the website asks you to confirm the group total rather than assuming a per-person or per-vehicle price. Confirm your real pricing units in the tour data when ready.

Kandy transport-only and inclusive prices are per person, with two participants minimum. Optional stops and costs are stated separately. The all-inclusive ticket list should be confirmed against the actual package before publishing.

Until a real GetYourGuide URL is configured, the secondary booking action asks Zenvora for the relevant listing on WhatsApp. It never links to another operator or invents a listing.

All enquiry links encode the selected tour, pickup/option, date, guest count and any name/hotel notes. A visitor still needs to send the message in WhatsApp; the website does not process payments, make reservations or store personal information on a server.

## Images and branding

The supplied badge was prepared as a web asset using the built-in imagegen tool, then resized/compressed with Sharp. The output is a reference-based adaptation. To use an exact original export, replace `assets/source/zenvora-badge.png` with your original badge and regenerate the optimised logo/favicon, or set `site.logo` directly to your asset.

Photo credits and the badge preparation prompt are in [ASSETS.md](./ASSETS.md). Stock photos can be replaced with your own photographs by keeping their filenames. The river image is a Sri Lankan mangrove landscape used as a placeholder, not a photograph claimed to document this exact safari.

The original JPG/PNG files in `public/images/` are retained alongside optimised WebP derivatives; the website loads the smaller WebP files. Hero images use responsive sources and other photos load lazily. Tour pages load as a separate JavaScript chunk.

## Publishing

Deploy the contents of `dist/` to any static hosting service. Before publishing:

1. Replace the placeholder email and confirm current tour rates, duration, package details and your actual booking terms.
2. Set the real GetYourGuide profile or individual listing links when available.
3. Set `VITE_SITE_URL` to your final HTTPS origin, then build. This adds absolute social image, Open Graph URL and canonical metadata. See `.env.example`.

No website has been deployed automatically.

## Motion and accessibility

Scroll-triggered reveals, a restrained hero image entrance, animated category filtering, image hovers, mobile navigation, FAQ expansion and tour page entrances use Motion and CSS. Animations respect the operating system's reduced-motion preference. Tour pages have a clear heading, a back-to-experiences link, section navigation and an accessible booking panel. Navigation and accordions expose their expanded state.

Implementation references: [Motion scroll animations](https://motion.dev/docs/react-scroll-animations), [Motion accessibility](https://motion.dev/docs/react-accessibility), [MDN reduced motion](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/%40media/prefers-reduced-motion). Tour information is organised into overview, itinerary, inclusions and preparation sections inspired by GetYourGuide's activity-page hierarchy, with original Zenvora copy and branding.

## Tour pages and direct links

Each tour has its own URL:

- `/tours/kandy`
- `/tours/ella`
- `/tours/bentota`

The image, title and View tour action on every card are real links, so they also support opening in a new tab. Browser Back/Forward navigation works, and the shared in-memory enquiry keeps the chosen date, group size and applicable option during navigation. Refreshing loads the same tour page; enquiry fields reset on a full page reload.

Tour detail pages display the title first, then an interactive destination photo gallery. The category, description and trip facts sit below the gallery. Thumbnail buttons change the main photo; selecting the main photo or **All photos** opens a full-screen viewer that shows the entire image without cropping. The viewer supports previous/next controls, keyboard arrow navigation and Escape to close. It restores focus and page scrolling when closed. Each tour’s gallery is defined in `src/data/tours.ts`; stock photo sources are listed in `ASSETS.md`.

The production build generates a separate `index.html` under each `dist/tours/<id>/` directory. These files carry the correct tour title, description and Open Graph image before JavaScript runs. Each loads the React app and the matching tour content. Set `VITE_SITE_URL` before building to generate absolute production canonical and Open Graph URLs.

Known tour paths therefore have physical HTML entry files for direct links on static hosting. The supplied `public/_redirects` adds an application fallback for Netlify-compatible hosts. If your host uses different rewrite settings, route unknown application URLs to `index.html` while continuing to serve existing files normally. Unknown tour IDs show a helpful page with a link back to the experiences.

To run tests against a production preview:

```sh
npm run build
npm run preview -- --port 4173
# In another terminal:
PLAYWRIGHT_BASE_URL=http://127.0.0.1:4173 npm run test:e2e
```

## Scroll animations across the homepage

The hero cycles through Ella, Kandy, Bentota River and the south coast every 6.5 seconds, with a soft crossfade and slow camera movement. Arrows and labelled photo selectors also allow manual selection. The location caption follows the selected photograph. Autoplay waits for loaded images and pauses while the controls are hovered or focused, the hero is off screen, the browser tab is hidden, or motion is paused. Reduced-motion visitors can still change photographs manually.

The homepage keeps its normal section order and height. The animation is applied to the actual page content:

- Tour cards enter with staggered perspective motion; their images wipe into view and card details follow one by one.
- Headings reveal word by word through text masks.
- The emerald benefits section unfolds as its leading edge enters the viewport.
- The story photograph reveals horizontally, with a gentle parallax move and independently appearing paragraphs.
- The existing island quote reveals word by word in response to scroll position.
- The booking section opens with a curtain transition and the form unfolds from the side.
- FAQ rows appear in sequence as the visitor scrolls to them.

`src/components/ScrollSection.tsx`, `TextReveal.tsx`, `ImageReveal.tsx`, `ScrollQuote.tsx` and `Reveal.tsx` hold the reusable effects. `src/scroll-effects.css` controls the presentation. The hero retains its layered camera movement and animated scroll cue, which now links straight to the actual tour experiences.

The **Pause motion** control and the operating system's reduced-motion preference both present the content without transforms or image masks. Keyboard focus also reveals a section fully. Scrolling remains native; no separate film stage or long pinned slideshow is inserted between the content sections.

Manrope and the Playfair wordmark font are served locally from `public/fonts/` (with Latin and extended Latin subsets). Their Open Font Licences are included beside the font files. The page no longer waits for Google Fonts requests to render its typography.
