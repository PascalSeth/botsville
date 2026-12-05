This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## Match screenshot entry

Open **Dashboard → Matches → Player stats**, choose a game, and select a PNG, JPG or WebP scoreboard screenshot (up to 15 MB). The MLBB full-result layout reads both teams, including the mirrored K/D/A columns on the right. Select which team is on the left, then read the screenshot directly into the editable draft. Scanned K/D/A stays visible even when a name needs matching. Use Undo scan to restore the previous draft, or Swap screenshot teams to correct the mapping without changing the numbers.

Player choices come only from the competing teams’ captain-managed rosters, including starters and substitutes. Unique exact names can match automatically, with squad tags ignored; fuzzy or ambiguous names require a selection. This screen does not create players or change the captain’s lineup. Compare the original row previews and team totals, review MVPs, names and K/D/A, select the game winner, confirm review, and save. Hero selection is excluded from this K/D/A workflow; existing manual hero picks are preserved. Finalize the completed match to refresh player statistics.

OCR runs in the browser with Tesseract.js and locally served English language data. Screenshots are not uploaded or stored by the reader. No API key or external OCR service is needed. Stylized names, hero portraits and unusual layouts still need manual review; the importer never saves automatically. Other text scoreboard layouts are available in the layout selector.

`npm install`, `npm run dev` and `npm run build` prepare the runtime under `public/ocr` using `scripts/prepare-ocr-assets.mjs`. These generated assets are ignored by Git; custom build commands must run `npm run prepare:ocr` before packaging the site. Run the validation and parsing tests with `npm run test:match-stats`.

## Fixture flyers

Open **Dashboard → Fixtures** to choose a tournament, match day and group. Assigned broadcasts are featured automatically; up to two matches can be spotlighted without changing the schedule. Other fixtures remain in the graphic. The compact dark preview and PNG export use the same artwork, with red or gold accents, an optional event logo and broadcast channel. Times use Ghana time (GMT).

The flyer uses fixed portrait A4 pages (210 × 297 mm), exported at 2480 × 3508 pixels with 300-DPI PNG metadata. Its black torn-paper background, distressed MATCHDAY headline, red metallic ribbons, two stacked player matchups and silver VS fixture rows follow the esports reference. Long names wrap; extra fixtures continue onto additional A4 pages without dropping matches. Use the preview page arrows to review each page. Single-page export downloads a PNG; multiple pages download together in a ZIP of numbered PNGs. The backdrop, generation prompt, locally bundled fonts and official MLBB emblem source are documented in `public/fixtures/A4-ARTWORK.md`.

Under **Poster style → Botsville logo**, use **Replace Botsville logo** to select a PNG, JPG or WebP up to 8 MB. The thumbnail and filename identify the current selection, which replaces the upper-left event logo on every preview and exported page. Transparent PNGs work best. **Reset to default logo** restores the built-in Botsville mark; unreadable files leave the current logo in place.

Featured player choices come from the teams’ saved roster photos, including linked user photos. Background removal runs locally in a browser worker using MODNet and ONNX Runtime Web. Only transparent cutouts appear on the flyer; original team photos are never changed. Choose another player, retry, or continue without a player if a photo cannot be processed. Export waits until selected cutouts are ready. The first use loads the model; subsequent uses cache it in the browser.

The install, development and build scripts run `prepare:portraits`, which copies the WASM runtime and downloads a pinned, SHA-256-verified 26 MB model into the ignored `public/portrait-runtime` directory. A fresh build needs network access to prepare these assets; custom packaging commands must run `npm run prepare:portraits` and include that directory. Runtime and model licenses are included there. No background-removal API key is required. Run fixture logic checks with `npm run test:fixtures`.
