# Slide Margins

Turn lecture slide PDFs into something you can actually take notes on, entirely in the browser.
No uploads, no sign-up, and it works offline after the first visit.

**Layouts**

- **Margin**: lined, grid, dot or blank space beside every slide (right, left, both, or *Outside*, which alternates for double-sided printing)
- **Cornell**: a cue column on the left and a summary strip along the bottom
- **Blank page**: a full page of note paper after every slide
- **Handout**: 1, 2, 3, 4 or 6 slides per portrait page (Letter or A4), with or without note lines. 1 per page = slide on top, notes below

**Also:** four paper colors (white, cream, yellow legal pad, dark), combine a whole course into one PDF
(with reordering and natural sorting so "Lecture 2" comes before "Lecture 10"), iPad **Send to app**
(GoodNotes/Notability), and install-as-an-app with offline support.

## Run it

```bash
npm install
npm run dev        # opens at http://localhost:5173
```

Other commands:

```bash
npm test           # layout tests (Node's built-in test runner)
npm run build      # production build into dist/ (also generates the offline service worker)
npm run preview    # serve the production build locally, with offline mode on
```

## How it works

| File | What it does |
| --- | --- |
| `src/pdf/reader-space.js` | Lets every layout draw in "what the reader sees" coordinates, so rotated pages (`/Rotate 90/180/270`) and custom crop boxes come out right without special cases. `expandPage()` grows a page without touching its content. |
| `src/pdf/paper.js` | Lined / grid / dot / blank paper in four colors. |
| `src/pdf/layouts.js` | The four layouts, combining files, and single-page previews. Built on **pdf-lib**. Slides are never rasterized: margins grow the page, handouts embed each slide as vector content, so text stays searchable everywhere. |
| `src/render.js` | Draws the preview with **pdf.js** (legacy build, so older iPads work). Lazy-loaded because it's big. |
| `src/main.js` | The UI: file list with reordering, options (remembered in localStorage), live preview with a pager over output pages, processing, Download and Send to app. |
| `src/feedback.js` | The "Want something added?" form. Sends what people type to your email through **Web3Forms** (free, 250/month). Paste your access key into `ACCESS_KEY` at the top of the file. Until then the form says feedback isn't set up yet. |
| `src/install.js` | Registers the service worker, shows the **Install app** button on Chrome/Edge and the one-time "Add to Home Screen" tip on iPhone/iPad Safari. |
| `src/inapp.js` | Spots Instagram, TikTok and other in-app browsers, where saving PDFs often fails, and tells people to open the site in their real browser. |
| `src/sample.js` | Draws the made-up lecture behind "Try a sample lecture". |
| `src/count.js`, `functions/api/made.js` | Counts people who made a PDF: one empty request per browser, ever. |
| `scripts/sw-template.js` | The offline service worker. `vite.config.js` fills in the file list and version at build time and writes `dist/sw.js`. |
| `scripts/copy-pdfjs-assets.mjs` | Copies pdf.js fonts/cmaps/wasm into `public/pdfjs/` before dev/build, so nothing loads from a CDN. |
| `public/manifest.webmanifest`, `public/icons/` | App name and icons for installing. |
| `public/_headers` | Security headers for Cloudflare Pages. `connect-src 'self'` stops the page from sending data to any other site. |
| `tests/launch.test.mjs` | Tests for the in-app notice, the sample lecture and the counter. |
| `tests/layouts.test.mjs` | Tests for every layout, page sizes on rotated pages, the Outside margin, handout sheet counts, combining, previews, and every paper style/color. |

Locked PDFs (ones with an owner or open password) are refused with a message asking the student
for an unlocked copy. The tool deliberately doesn't remove restrictions someone else set.

## Testing on your iPad

```bash
npm run dev -- --host
```

Open the "Network" address it prints (like `http://192.168.x.x:5173`) in Safari on your iPad, on the same Wi-Fi.
Two things only work once the site is deployed on HTTPS: the **Send to app** button (browsers only share
files from secure pages) and offline mode (service workers need HTTPS). Everything else works locally.

To try offline mode on your computer: `npm run build && npm run preview`, open the page, reload once,
then turn off Wi-Fi and reload again.

## Deploy (free)

**Cloudflare Pages** (current setup): live at https://slide-margins.pages.dev. The GitHub repo is connected,
so every push to `main` redeploys automatically. Build command: `npm run build`. Output folder: `dist`.

Vercel and Netlify also work: build command `npm run build`, output folder `dist` (without the people counter, which is a Cloudflare function).

### People counter

`/api/made` needs a small free database. In the Cloudflare dashboard:

1. **Storage & databases → D1**: create a database called `slide-margins`.
2. Open the slide-margins Pages project, then **Settings → Bindings → Add → D1 database**. Variable name `DB`, database `slide-margins`.
3. Redeploy.

The count is at https://slide-margins.pages.dev/api/made. Until this is set up the site works normally and just doesn't count.
Open the site once with `#dontcount` on the end in each of your own browsers so you're left out.

## Before launch

- [ ] If you buy a domain, update the canonical and og:image URLs in `index.html` (currently slide-margins.pages.dev)
- [ ] Update the footer line in `index.html`
- [ ] Try every layout with real lecture PDFs on your iPad, including a 100+ page deck
- [ ] Import outputs into GoodNotes and Notability and check search still finds slide text
- [ ] Print a 3-per-page handout and a double-sided *Outside* margin file to check them on paper
- [ ] Optional: add cookieless analytics (Cloudflare Web Analytics or Plausible). Only log events, never file names or contents, and add the analytics host to `connect-src` / `script-src` in `public/_headers`

## Ideas for later

- Drag to reorder files
- Pick which pages get note space (skip title slides)
- Android "share to" support (Web Share Target)
- More handout options (landscape sheets, slide numbers)
