# cherky

A local-first canvas for your thoughts, based on
[pixelartlaboratory-a11y/cherky_v11](https://github.com/pixelartlaboratory-a11y/cherky_v11)
at commit `b728139`.

## Run

- `npm install`
- `npm run dev`
- `npm run build` for a production build in `dist/`.

## Main menu

Top to bottom: the language button, the name, **New board**, **Manage folders**, the search bar, and the boards.

- **Language** — English on the first visit, whatever the browser speaks. The button shows the current language ("EN"); a tap changes the
  language to the next one (English → فارسی → Español → Deutsch → Français → العربية → English) — nothing opens. Farsi and Arabic read
  right to left. The settings gear has a button that does the same.
  - Menus, boards, search, folders, buttons and toasts are translated into every language. The long texts of the Guide and the
    walkthrough are translated into Farsi only; in the others they stay English (any text without a translation falls back to English).
    Dictionaries are in `src/lib/locales/`.
- **Search bar** — the same line, height and width as the outlined buttons. Its hint is smaller and thinner ("Search boards").
- **Boards** — a funnel (filters) and a thin line under the heading, also when there are no boards yet (the funnel is dimmed and cannot be
  pressed then). Holding a board picks it: the heading is replaced by delete / share / copy icons, left aligned with the board names.
- The dark mode switch is only in the settings gear (inside a board).

## Storage folder

The very first time the app is opened a floating page asks where the boards should live. **Manage folders** brings it back. It is the same page layout (`src/components/PopupPage.tsx`) as the walkthrough offer: the same width and look.

- **Choose a folder** links a folder; every board is written there as a plain `.md` file and kept up to date as it changes. A renamed board
  gets a renamed file.
- **Link an existing folder** loads the boards a folder already holds (only files made by cherky, never other notes), then links it.
- **Unlink folder** lets go of it. Files are never deleted by the app, also when a board is deleted.
- The folder is remembered between visits. If the browser wants permission again, the page offers **Reconnect**.
- Linking needs the File System Access API (Chrome / Edge on a computer, on `https` or `localhost`, not inside a frame). Elsewhere the
  page says so, and *Link an existing folder* reads the folder once (no live link).

## Search panel (the magnifier inside a board)

The same page as the main menu without the language button, the name and slogan, and the New board / Manage folders buttons.
Tick **Only in this board** to search the cards of the open board; pressing a result (or Enter for the first one) goes to that card:
cards that were archived come back, a deck that holds it opens, the view centres on it and it is selected.

## Verification

- `npx tsc --noEmit`
- `npx playwright install --with-deps chromium` once, then `npx playwright test` — desktop and mobile regression tests, including the language button, the first-run folder page, linking / re-loading / renaming through an in-memory folder, and the card search.
  (The real folder chooser of the browser cannot be driven by a test, so it is replaced by an in-memory folder there.)

The application entry point is `src/App.tsx`. Main-menu controls are in `src/components/StartScreen.tsx`, the language row in
`LanguageButton.tsx`, the popup pages (folder, walkthrough offer) in `PopupPage.tsx`, the folder page in `FolderDialog.tsx` (logic in `src/lib/folder.ts`), settings in `ControlMenu.tsx`.
