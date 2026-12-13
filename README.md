# TP Edge

TP Edge (TP = Take Profit) is a discipline-first trading journal. It is local-first. Everything is stored in your browser on your device (IndexedDB through Dexie). There is no server, no account and nothing is sent anywhere.

Stack, all free and open source: Next.js, TypeScript, Tailwind CSS, Dexie, Recharts, Konva.

## What is proven and what is not

| Part | Status |
|---|---|
| Logic in `src/core` (validation, stats, filters, loss diagnosis, assistant, review, backup, CSV, import, markdown) | **Tested.** 73 tests pass. |
| Storage contract, in-memory version | **Tested.** |
| Storage with Dexie (`src/data/dexie-repo.ts`) | **Not run yet.** Run `npm run test:dexie` after installing. |
| UI in `src/ui` and `app` | **Type-checked** against stand-in declarations for React, Next, Recharts and Konva. **Never compiled or opened in a browser.** Expect to fix some build errors on the first run. |
| Service worker, manifest, icons | Written, **not tested** on a phone. |

## Set up

You need Node.js and npm on your computer. The tests were run on Node 22.23.

```bash
npm install next react react-dom dexie recharts konva tailwindcss @tailwindcss/postcss postcss
npm install -D typescript @types/react @types/react-dom @types/node fake-indexeddb
```

Check the logic first (these two should pass before anything else):

```bash
npm test             # 47 logic tests
npm run test:dexie   # the same storage tests against real Dexie
```

Run the app:

```bash
npm run dev          # open http://localhost:3000
npm run typecheck:app   # full type check with the real library types
```

Build for use as an installable app:

```bash
npm run build        # writes plain files to ./out
npm start            # serves ./out locally
```

## If something fails

Copy the full error text. Likely first-run trouble spots:
- Tailwind setup (written for Tailwind v4: `@import "tailwindcss"` and the `@tailwindcss/postcss` plugin).
- Konva during `npm run build` (it is loaded only in the browser through `next/dynamic` with `ssr: false`, but check).
- Anything in `src/ui` that the real React types reject.

## Install on an Android phone (no computer needed)

GitHub can build and host the app for free. As far as I know this works for public repositories on a free account; check GitHub's current terms. Your trades are not in the repository: they live only in your phone's browser.

1. Make a free account at github.com and create a **public** repository (for example `trading-journal`). Tick "Add a README file".
2. In the repository choose **Add file, then Upload files**. Upload `trading-journal.zip` exactly as it is (do not unzip it). Commit.
3. Open **Settings, then Pages**. Under "Build and deployment", set **Source** to **GitHub Actions**.
4. Back in the repository choose **Add file, then Create new file**. Type the name `.github/workflows/deploy.yml` (typing the slashes creates the folders). Paste the full contents of `deploy.yml` (sent next to the zip). Commit.
5. Open the **Actions** tab and wait for the run to finish (a few minutes). A green tick means it is published. Your address is `https://YOUR-USERNAME.github.io/REPO-NAME/` (also shown in Settings, Pages).
6. Open that address in Chrome on the phone. Tap the **Install** button inside the app, or Chrome's menu and **Install app** / **Add to home screen**.

Make a backup from the Data tab right after you install, and restore it once to prove it works.

If the run shows a red cross, open it, open the red step, copy the text and send it to me. The "Test the logic" and "Test the storage layer" steps are allowed to fail without stopping the publish, but a red mark there is worth sending too.

Doing it from a computer instead: push the project folder to the repository (the workflow is already in `.github/workflows`), or run the build yourself as described above and host the `out` folder on any static host with HTTPS.

Not verified: the exact GitHub action versions in `deploy.yml`, how Chrome on your particular phone treats the install, and offline use on a real device.

## Screenshot auto-fill

When you add a trade screenshot, the app reads the text in it (Tesseract.js, free and open source, runs on the device) and fills the form.

- It fills a price only when the number sits right after a label such as Entry, SL, TP, Stop, Target or Close price. Numbers with no label are never guessed.
- It fills only fields that are still empty and that you have not touched. It never overwrites what you typed. **Undo** puts everything back.
- It shows each value with the exact text it came from, plus any warnings (conflicting values, stop or target on the wrong side, several instruments, ambiguous numbers like `1,234`).
- Times are copied as written on the screenshot, so check the time zone.
- The first read downloads the library's own files, so it needs internet once. The picture itself is not uploaded.
- It can be slow on a slow phone. Untick the option under Screenshots to turn it off, or use the **Read details** button on one screenshot instead.

Proven: the text-to-fields rules (13 tests on text I wrote). **Not proven:** how well Tesseract reads real chart screenshots. Charts with small, coloured or overlaid text are often read badly, and an order ticket or trade-history screen with plain labels works much better than a chart. Always check the filled values.

## Backups (important)

Your journal exists only in this browser on this device. Clearing site data, uninstalling the app or changing phones removes it. On the **Data** tab:
- **Download full backup (JSON)** saves strategies, trades and screenshots in one file.
- **Restore** reads that file on a new device. Merge adds what is new. Replace makes the file the whole journal.
- The app reminds you when your last backup is 7 or more days old.

Automatic cloud backup is not built. No free option was verified.

## CSV

- Export: trades and strategies as CSV (spreadsheet use).
- Import: any CSV with a header row. You map the columns yourself, so no platform layout is assumed. MT4/MT5 and TradingView files were not tested because no sample files were available.

## Layout

```
src/core   pure logic, no dependencies, fully tested
src/data   storage: interface, in-memory (tests), Dexie (app)
src/ui     React screens
app        Next.js entry, theme, layout
public     manifest, service worker, icons
test       tests
```


## The TP Edge redesign: what was checked and what was not

- **Checked:** the real screens were bundled and screenshotted in a headless browser at phone width (390 px), light and dark, with sample data and no console errors. The pure logic passes 65 tests. The UI type-checks against stand-in type stubs.
- **Not checked:** the real `next build`, because this was built where `npm install` is not possible. The first GitHub Actions build is the real test. If it fails, send me the error text.
- **Fonts:** Bricolage Grotesque and DM Sans come from `next/font/google`. They are downloaded at build time (GitHub has network) and then served from the app, so they work offline. They were not visible in my preview, which used fallback fonts, so the final type look is unseen by me.
- **Charts and screenshot tools** (Recharts, Konva, Tesseract) were stubbed in the preview, so the equity chart, annotation and OCR screens are unseen visually.
- Your existing data and backups still work: the backup format name and the database name were left unchanged on purpose.
- Theme: white by default; the moon/sun button switches to dark and remembers the choice.


## How the gate works

- Saving is never blocked by the checklist. A checklist item you leave unticked is saved as **missing**.
- Each hard rule is marked Followed or Broken. A rule left blank is saved as **not answered**.
- Missing items and broken rules appear in: the loss diagnosis, the expanded trade card, the Review screen, Insights ("What you neglect") and the Home numbers. They are also in the trades CSV (`checklistMissing`).
- A trade is **clean** when every checklist item was ticked and every rule followed. Home shows your clean streak, clean trades over 30 days and a 14-day strip. Imported trades carry no ticks, so they are never counted.
- Old trades keep working: they were saved with every item ticked, so they count as clean unless a rule was broken.
- Everything is counted from your own entries. When a loss skipped an item that you also skipped on 3 or more other trades, the diagnosis quotes those counts.
