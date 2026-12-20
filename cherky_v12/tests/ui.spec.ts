import { expect, test, type Locator, type Page } from "@playwright/test";

/** the page is opened by someone who has already answered the folder question (it is only asked once) */
async function skipFolderIntro(page: Page) {
  await page.addInitScript(() => localStorage.setItem("cherky:folder:asked", "1"));
}

async function seedBoards(page: Page, count = 4, asked = true, walkSeen = true) {
  const viewport = page.viewportSize()!;
  await page.addInitScript(({ total, width, height, skip, walk }) => {
    Object.defineProperty(navigator, "share", { value: undefined, configurable: true });
    if (skip) localStorage.setItem("cherky:folder:asked", "1");
    if (localStorage.getItem("test:seeded")) return;
    const names = ["Design notes", "Little things", "Reading list", "A new idea"];
    const boards = Array.from({ length: total }, (_, index) => ({
      id: `board-${index}`,
      name: names[index] ?? `Board ${index + 1}`,
      updated: Date.now() - index * 86_400_000,
      cards: 2,
    }));
    localStorage.setItem("cholo:boards", JSON.stringify(boards));
    localStorage.setItem("cholo:last", "board-0");
        if (walk) localStorage.setItem("cholo:walkthrough", "seen");
    for (const board of boards) {
      localStorage.setItem(`cholo:board:${board.id}`, JSON.stringify({
        ver: 2,
        cards: [0, 1].map((index) => ({
          id: `${board.id}-card-${index}`,
          x: width * (index ? 0.7 : 0.3),
          y: height * 0.43,
          w: Math.min(210, width * 0.34),
          h: 110,
          text: index ? "Leave room for a little possibility." : "Make space for the ideas worth keeping.",
          fontSize: 17,
          layer: "fg",
          color: "#D8D5CC",
          groupId: null,
          stack: 0,
          z: index + 1,
          marks: [],
        })),
        names: {},
        view: { zoom: 1, panX: 0, panY: 0 },
        zc: 3,
      }));
    }
    localStorage.setItem("test:seeded", "true");
  }, { total: count, width: viewport.width, height: viewport.height, skip: asked, walk: walkSeen });
}

/** a folder on the "device": an in-memory directory with the parts of the File System Access API the app uses */
async function fakeFolder(page: Page) {
  await page.addInitScript(() => {
    const files = new Map<string, string>();
    const handle = (name: string) => ({
      kind: "file",
      name,
      async getFile() { return new File([files.get(name) ?? ""], name); },
      async createWritable() {
        let buf = "";
        return { async write(d: string) { buf += d; }, async close() { files.set(name, buf); } };
      },
    });
    const dir: Record<string, unknown> = {
      kind: "directory",
      name: "My Boards",
      async getFileHandle(name: string, o?: { create?: boolean }) {
        if (!files.has(name)) {
          if (!o?.create) throw new DOMException("not found", "NotFoundError");
          files.set(name, "");
        }
        return handle(name);
      },
      async removeEntry(name: string) { files.delete(name); },
      async *values() {
        for (const name of [...files.keys()]) yield { kind: "file", name, getFile: async () => new File([files.get(name) ?? ""], name) };
      },
      async isSameEntry(other: unknown) { return other === dir; },
      async queryPermission() { return "granted"; },
      async requestPermission() { return "granted"; },
    };
    Object.defineProperty(window, "__folder", { value: files, configurable: true });
    Object.defineProperty(window, "showDirectoryPicker", { value: async () => dir, configurable: true, writable: true });
  });
}

async function expectCenteredGlyph(button: Locator) {
  await button.page().evaluate(() => document.fonts.ready);
  await expect.poll(async () => button.evaluate((element) => {
    const circle = element.getBoundingClientRect();
    const glyph = element.querySelector("text")!.getBoundingClientRect();
    return Math.max(
      Math.abs(glyph.x + glyph.width / 2 - circle.x - circle.width / 2),
      Math.abs(glyph.y + glyph.height / 2 - circle.y - circle.height / 2),
    );
  })).toBeLessThan(0.6);
}

async function holdBoard(page: Page, id = "board-0") {
  const box = await page.locator(`[data-row="${id}"]`).boundingBox();
  if (!box) throw new Error("Board row is not visible");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(440);
  await page.mouse.up();
}

test("main menu: New board, Manage folders and a button-like search bar, with no Open boards and no dark-mode button", async ({ page }, info) => {
  await skipFolderIntro(page);
  await page.goto("/");
  const newBoard = page.getByRole("button", { name: "New board", exact: true });
  const manage = page.getByRole("button", { name: "Manage folders", exact: true });
  const search = page.getByRole("textbox", { name: "Search the boards", exact: true });
  await expect(newBoard).toBeVisible();
  await expect(manage).toBeVisible();
  await expect(search).toBeVisible();
  await expect(page.getByRole("button", { name: "Open boards" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /dark mode|light mode/i })).toHaveCount(0);

  // one under the other: New board, Manage folders, the search bar
  const [a, b, c] = [await newBoard.boundingBox(), await manage.boundingBox(), await page.locator(".mp-field").boundingBox()];
  expect(b!.y).toBeGreaterThan(a!.y + a!.height - 1);
  expect(c!.y).toBeGreaterThan(b!.y + b!.height - 1);
  expect(c!.y).toBeLessThan(b!.y + b!.height + 40); // (close under it, not far below)

  // the search bar has the line, the height and the width of the outlined button
  expect(c!.height).toBe(b!.height);
  expect(c!.width).toBe(b!.width);
  const line = (locator: Locator) => locator.evaluate((el) => {
    const s = getComputedStyle(el);
    // (both are pills: a radius of 9999px and "infinity" are the same round end)
    return [s.borderTopWidth, s.borderTopStyle, s.borderTopColor, parseFloat(s.borderRadius) >= el.getBoundingClientRect().height / 2, s.backgroundColor];
  });
  expect(await line(page.locator(".mp-field"))).toEqual(await line(manage));

  // the text that is there before anything is typed: smaller and thinner than the button's, and no "…"
  await expect(search).toHaveAttribute("placeholder", "Search boards");
  const hint = await search.evaluate((el) => {
    const s = getComputedStyle(el, "::placeholder");
    return { size: parseFloat(s.fontSize), weight: Number(s.fontWeight) };
  });
  const label = await manage.evaluate((el) => ({ size: parseFloat(getComputedStyle(el).fontSize), weight: Number(getComputedStyle(el).fontWeight) }));
  expect(hint.size).toBeLessThan(label.size);
  expect(hint.weight).toBeLessThan(label.weight);
  expect(hint.weight).toBeLessThanOrEqual(300);

  // the filters and the thin line under "Boards" are there before the first board — the funnel cannot be pressed
  const filters = page.getByRole("button", { name: "Filters", exact: true });
  await expect(page.getByRole("heading", { name: "Boards", exact: true })).toBeVisible();
  await expect(filters).toBeVisible();
  await expect(filters).toBeDisabled();
  const heading = (await page.locator(".mp-list-heading").boundingBox())!;
  const rule = (await page.locator("[data-heading-line]").boundingBox())!;
  expect(rule.y).toBeGreaterThanOrEqual(heading.y + heading.height - 1);
  expect(await page.locator("[data-heading-line]").evaluate((el) => parseFloat(getComputedStyle(el).borderTopWidth))).toBeGreaterThan(0);
  await expect(page.getByText("No saved boards yet.")).toBeVisible();
  await page.screenshot({ path: info.outputPath("main-menu.png") });
});

test("filters are pressable once there are boards, and the line sits under the heading", async ({ page }) => {
  await seedBoards(page);
  await page.goto("/");
  const filters = page.getByRole("button", { name: "Filters", exact: true });
  await expect(filters).toBeEnabled();
  await filters.click();
  await expect(page.getByRole("menuitemradio", { name: "Alphabet" })).toBeVisible();
  await page.keyboard.press("Escape");
  const heading = (await page.locator(".mp-list-heading").boundingBox())!;
  const rule = (await page.locator("[data-heading-line]").boundingBox())!;
  const firstRow = (await page.locator('[data-row="board-0"]').boundingBox())!;
  expect(rule.y).toBeGreaterThanOrEqual(heading.y + heading.height - 1);
  expect(firstRow.y).toBeGreaterThan(rule.y);
});

test("language: English first; the button shows the current language and a tap changes it — nothing opens", async ({ page, browser }, info) => {
  // a browser that speaks French still gets English on the first visit
  const french = await browser.newContext({ locale: "fr-FR" });
  const first = await french.newPage();
  await first.addInitScript(() => localStorage.setItem("cherky:folder:asked", "1"));
  await first.goto("http://127.0.0.1:5173/");
  await expect(first.getByRole("button", { name: "New board", exact: true })).toBeVisible();
  await expect(first.locator("html")).toHaveAttribute("lang", "en");
  await french.close();

  await skipFolderIntro(page);
  await page.goto("/");
  const button = page.locator("[data-language-button]");
  const newBoard = page.locator(".menu-page .mp-btn.fill");
  await expect(button).toHaveCount(1);
  await expect(button).toHaveText("EN");
  await expect(button).toHaveAttribute("aria-label", "Language: English");
  await expectCenteredGlyph(button);
  await page.screenshot({ path: info.outputPath("language-en.png") });

  // every tap is the next language; no row of circles opens
  const steps: [string, string, string | null][] = [
    ["فا", "fa", null],
    ["ES", "es", "Nuevo tablero"],
    ["DE", "de", "Neues Board"],
    ["FR", "fr", "Nouveau tableau"],
    ["عر", "ar", "لوحة جديدة"],
    ["EN", "en", "New board"],
  ];
  for (const [label, code, newText] of steps) {
    await button.click();
    await expect(page.locator("html")).toHaveAttribute("lang", code);
    await expect(button).toHaveText(label);
    if (newText) await expect(newBoard).toHaveText(newText);
    else await expect(newBoard).not.toHaveText("New board");
    await expect(page.locator(".menu-page")).toHaveAttribute("dir", code === "fa" || code === "ar" ? "rtl" : "ltr");
    await expectCenteredGlyph(button);
    await expect(page.locator(".menu-page .mp-utility")).toHaveCount(1);
    await expect(button).not.toHaveAttribute("aria-haspopup");
    await expect(button).not.toHaveAttribute("aria-expanded");
  }

  // the choice is kept, and the keyboard changes the language too
  await button.click();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "fa");
  await expect(button).toHaveText("فا");
  for (let i = 0; i < 5; i++) await button.click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await button.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("html")).toHaveAttribute("lang", "fa");
});

test("board selection instantly replaces the heading with unframed, aligned actions", async ({ page }, info) => {
  await seedBoards(page);
  await page.goto("/");
  const first = page.locator('[data-row="board-0"]');
  const initialRowBox = (await first.boundingBox())!;
  const headingBox = (await page.locator(".mp-list-heading").boundingBox())!;
  await holdBoard(page);
  const toolbar = page.getByRole("toolbar", { name: "Board actions" });
  await expect(toolbar).toBeVisible();
  await expect(page.getByRole("heading", { name: "Boards", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Filters", exact: true })).toHaveCount(0);
  await expect(first).toHaveAttribute("aria-pressed", "true");
  await expect.poll(async () => Math.abs((await first.boundingBox())!.y - initialRowBox.y)).toBeLessThan(0.1);
  expect((await toolbar.boundingBox())!.y).toBe(headingBox.y);
  await expect(toolbar.getByRole("button")).toHaveCount(3);
  const actionStyle = await toolbar.getByRole("button").first().evaluate((button) => {
    const style = getComputedStyle(button);
    return [style.borderWidth, style.borderRadius, style.boxShadow, style.backgroundColor];
  });
  expect(actionStyle).toEqual(["0px", "0px", "none", "rgba(0, 0, 0, 0)"]);
  const iconBox = (await toolbar.locator("svg").first().boundingBox())!;
  const nameBox = (await first.locator("[data-title]").boundingBox())!;
  expect(Math.abs(iconBox.x - nameBox.x)).toBeLessThan(1);
  await page.locator('[data-row="board-1"]').click();
  await expect(page.locator('.mp-row[aria-pressed="true"]')).toHaveCount(2);
  await page.screenshot({ path: info.outputPath("board-selection.png") });
  await toolbar.getByRole("button", { name: "Copy", exact: true }).click();
  await expect(toolbar.getByRole("status")).toHaveText("Copied");
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain("Design notes");
  expect(copied).toContain("Little things");
  await page.keyboard.press("Escape");
  await expect(toolbar).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Boards", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Filters", exact: true })).toBeVisible();
});

test("board actions retain share fallback and safe delete confirmation", async ({ page }) => {
  await seedBoards(page);
  await page.goto("/");
  await holdBoard(page);
  const toolbar = page.getByRole("toolbar");
  await toolbar.getByRole("button", { name: "Share", exact: true }).click();
  await expect(toolbar.getByRole("link", { name: "Email", exact: true })).toHaveAttribute("href", /^mailto:/);
  await expect(toolbar.getByRole("link", { name: "Telegram", exact: true })).toHaveAttribute("href", /^https:\/\/t.me\/share\/url/);
  await toolbar.getByRole("button", { name: "Cancel", exact: true }).click();
  await toolbar.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(toolbar.getByRole("alert")).toHaveText("Delete this board?");
  await expect(page.locator(".mp-row")).toHaveCount(4);
  await toolbar.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(page.locator(".mp-row")).toHaveCount(4);
  await page.locator('[data-row="board-1"]').click();
  await toolbar.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(toolbar.getByRole("alert")).toHaveText("Delete 2 boards?");
  await toolbar.getByRole("button", { name: "Confirm delete", exact: true }).click();
  await expect(page.locator(".mp-row")).toHaveCount(2);
  await expect(toolbar).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Boards", exact: true })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("cholo:board:board-0"))).toBeNull();
});

test("the selected-board action row stays fixed at the top while scrolling", async ({ page }) => {
  await seedBoards(page, 24);
  await page.goto("/");
  await holdBoard(page);
  await page.locator(".menu-page > .no-scrollbar").evaluate((element) => { element.scrollTop = 850; });
  await expect.poll(async () => (await page.getByRole("toolbar").boundingBox())!.y).toBeLessThan(1);
  await expect(page.getByRole("toolbar").getByRole("button", { name: "Copy", exact: true })).toBeVisible();
});

test("dark mode lives inside settings only", async ({ page }, info) => {
  await seedBoards(page);
  await page.goto("/");
  await page.locator('[data-row="board-0"]').click();
  const settings = page.getByRole("button", { name: "Settings", exact: true });
  await expect(settings).toBeVisible();
  await expect(page.getByRole("button", { name: "Dark mode", exact: true })).toHaveCount(0);
  await settings.click();
  const dark = page.getByRole("menuitemcheckbox", { name: "Dark mode", exact: true });
  await expect(dark).toBeVisible();
  await dark.click();
  await expect(page.locator("html")).toHaveClass(/dark-ui/);
  await expect(page.getByRole("menuitemcheckbox", { name: "Light mode", exact: true })).toBeChecked();
  await expect(page.locator("#root > div")).toHaveCSS("background-color", "rgb(23, 23, 25)");
  await page.screenshot({ path: info.outputPath("settings-dark.png") });
  await settings.click();
  await page.getByRole("button", { name: "Main menu", exact: true }).click();
  // (the main menu has no theme button of its own, in the dark either)
  await expect(page.getByRole("button", { name: "Manage folders", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /dark mode|light mode/i })).toHaveCount(0);
  await page.screenshot({ path: info.outputPath("menu-dark.png") });
});

test("multi-card controls stand alone and use the new proportionate group icon", async ({ page }, info) => {
  await seedBoards(page);
  await page.goto("/");
  await page.locator('[data-row="board-0"]').click();
  await expect(page.getByRole("button", { name: "Settings", exact: true })).toBeVisible();
  await page.locator('[data-card="board-0-card-0"]').click({ modifiers: ["Shift"] });
  await page.locator('[data-card="board-0-card-1"]').click();
  const group = page.getByRole("button", { name: "Make a group of the selected cards", exact: true });
  await expect(group).toBeEnabled();
  await expect(group.locator("svg rect")).toHaveCount(2);
  const rectangles = await group.locator("svg rect").evaluateAll((elements) => elements.map((element) => ({
    width: Number(element.getAttribute("width")),
    height: Number(element.getAttribute("height")),
    radius: Number(element.getAttribute("rx")),
  })));
  for (const rectangle of rectangles) {
    expect(rectangle.width).toBeGreaterThan(rectangle.height);
    expect(rectangle.radius).toBeGreaterThan(0);
  }
  const groupSvg = (await group.locator("svg").boundingBox())!;
  const copySvg = (await page.locator('[data-card-action="copy"] svg').boundingBox())!;
  expect(groupSvg.width).toBe(copySvg.width);
  expect(groupSvg.height).toBe(copySvg.height);
  await expect(page.locator('[data-ui].z-\\[54\\]')).toHaveCount(0);
  const radius = await group.evaluate((button) => getComputedStyle(button).borderRadius);
  expect(radius).not.toBe("0px");
  await page.screenshot({ path: info.outputPath("multi-card-selection.png") });
  await group.click();
  await expect(page.getByRole("textbox", { name: "Group name", exact: true })).toBeVisible();
  await page.getByRole("textbox", { name: "Group name", exact: true }).fill("Ideas to keep");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Ideas to keep", { exact: true })).toBeVisible();
});

test("search panel: no language, theme, name or slogan; same boards section; a tick searches the cards of the open board", async ({ page }, info) => {
  await seedBoards(page);
  await page.goto("/");
  await page.locator('[data-row="board-0"]').click();
  await page.getByRole("button", { name: "Search", exact: true }).click();
  const panel = page.locator(".menu-page");
  await expect(panel).toBeVisible();
  await expect(panel.getByText("Watch your mind")).toHaveCount(0);
  await expect(panel.getByText("cherky", { exact: true })).toHaveCount(0);
  await expect(panel.getByRole("button", { name: /language|idioma/i })).toHaveCount(0);
  await expect(panel.getByRole("button", { name: /dark mode|light mode/i })).toHaveCount(0);
  await expect(panel.getByRole("button", { name: "New board" })).toHaveCount(0);
  await expect(panel.getByRole("button", { name: "Manage folders" })).toHaveCount(0);
  // the boards and the filters, as on the main menu
  await expect(panel.getByRole("heading", { name: "Boards", exact: true })).toBeVisible();
  await expect(panel.getByRole("button", { name: "Filters", exact: true })).toBeEnabled();
  await expect(panel.locator("[data-heading-line]")).toBeAttached();
  const field = (await panel.locator(".mp-field").boundingBox())!;
  expect(field.height).toBeGreaterThanOrEqual(44);

  // by default the boards are searched
    const search = panel.getByRole("textbox", { name: "Search the boards", exact: true });
  await expect(search).toHaveAttribute("placeholder", "Search boards");
  await search.fill("Design");
  await expect(panel.locator('[data-row="board-0"]')).toBeVisible();
  await search.fill("");

  // ticked: the cards of the open board
  const tick = panel.getByRole("checkbox", { name: "Only in this board", exact: true });
  await expect(tick).not.toBeChecked();
  await tick.check();
  await expect(panel.getByRole("heading", { name: "Boards", exact: true })).toHaveCount(0);
  const cards = panel.getByRole("textbox", { name: "Search this board", exact: true });
  await expect(cards).toHaveAttribute("placeholder", "Search this board");
  await cards.fill("zzz nothing");
  await expect(panel.getByText("Nothing in this board matches “zzz nothing”.")).toBeVisible();
  await cards.fill("possibility");
  const hit = panel.locator("[data-card-hit]");
  await expect(hit).toHaveCount(1);
  await expect(hit).toContainText("Leave room for a little");
  await page.screenshot({ path: info.outputPath("panel-cards.png") });
  await hit.click();

  // the panel closes and the card that was found is in the middle of the screen
  await expect(panel).toHaveCount(0);
  const view = page.viewportSize()!;
  await expect.poll(async () => {
    const box = (await page.locator('[data-card="board-0-card-1"]').boundingBox())!;
    return Math.abs(box.x + box.width / 2 - view.width / 2) + Math.abs(box.y + box.height / 2 - view.height / 2);
  }, { timeout: 6000 }).toBeLessThan(8);
  await page.screenshot({ path: info.outputPath("panel-went-to-card.png") });

  // Enter goes to the first card found, too
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await panel.getByRole("checkbox", { name: "Only in this board", exact: true }).check();
  await panel.getByRole("textbox", { name: "Search this board", exact: true }).fill("ideas worth");
  await page.keyboard.press("Enter");
  await expect(panel).toHaveCount(0);
  await expect.poll(async () => {
    const box = (await page.locator('[data-card="board-0-card-0"]').boundingBox())!;
    return Math.abs(box.x + box.width / 2 - view.width / 2);
  }, { timeout: 6000 }).toBeLessThan(8);
});

test("first opening: a floating page links a storage folder, and Manage folders brings it back", async ({ page }, info) => {
  await seedBoards(page, 4, false);
  await fakeFolder(page);
  await page.goto("/");
  const dialog = page.getByRole("dialog", { name: "Where should your boards live?" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Choose a folder", exact: true })).toBeEnabled();
  await expect(dialog.getByRole("button", { name: "Link an existing folder", exact: true })).toBeEnabled();
  await expect(dialog.locator("[data-folder-name]")).toHaveText("No folder linked yet");
  await page.screenshot({ path: info.outputPath("folder-first-run.png") });

  // it is asked once: "Not now" closes it for good
  await dialog.getByRole("button", { name: "Not now", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("button", { name: "Manage folders", exact: true })).toBeVisible();
  await expect(dialog).toHaveCount(0);

  // Manage folders brings it back (Esc closes it, too)
  await page.getByRole("button", { name: "Manage folders", exact: true }).click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await page.getByRole("button", { name: "Manage folders", exact: true }).click();

  // choose a folder: every board becomes a .md file in it
  await dialog.getByRole("button", { name: "Choose a folder", exact: true }).click();
  await expect(dialog.getByRole("status")).toHaveText("Folder linked — your boards are saved there.");
  await expect(dialog.locator("[data-folder-name]")).toHaveText("My Boards");
  const names = await page.evaluate(() => [...(window as unknown as { __folder: Map<string, string> }).__folder.keys()].sort());
  expect(names).toEqual(["A new idea.md", "Design notes.md", "Little things.md", "Reading list.md"]);
  const text = await page.evaluate(() => (window as unknown as { __folder: Map<string, string> }).__folder.get("Design notes.md"));
  expect(text).toContain('title: "Design notes"');
  expect(text).toContain("Make space for the ideas worth keeping.");
  await page.screenshot({ path: info.outputPath("folder-linked.png") });
  await dialog.getByRole("button", { name: "Done", exact: true }).click();
  await expect(dialog).toHaveCount(0);

  // throw two boards away: their files stay in the folder ...
  await holdBoard(page);
  await page.locator('[data-row="board-1"]').click();
  const toolbar = page.getByRole("toolbar");
  await toolbar.getByRole("button", { name: "Delete", exact: true }).click();
  await toolbar.getByRole("button", { name: "Confirm delete", exact: true }).click();
  await expect(page.locator(".mp-row")).toHaveCount(2);
  expect(await page.evaluate(() => (window as unknown as { __folder: Map<string, string> }).__folder.size)).toBe(4);

  // ... and linking the folder that already holds boards loads them again
  await page.getByRole("button", { name: "Manage folders", exact: true }).click();
  await dialog.getByRole("button", { name: "Link an existing folder", exact: true }).click();
  await expect(dialog.getByRole("status")).toHaveText("Loaded 2 boards from the folder.");
  await dialog.getByRole("button", { name: "Done", exact: true }).click();
  await expect(page.locator(".mp-row")).toHaveCount(4);
  await expect(page.locator('[data-title]', { hasText: "Design notes" })).toBeVisible();

  // unlink: the boards stay, the files stay
  await page.getByRole("button", { name: "Manage folders", exact: true }).click();
  await dialog.getByRole("button", { name: "Unlink folder", exact: true }).click();
  await expect(dialog.getByRole("status")).toHaveText("Folder unlinked — your boards stay in this browser.");
  await expect(dialog.locator("[data-folder-name]")).toHaveText("No folder linked yet");
  expect(await page.evaluate(() => (window as unknown as { __folder: Map<string, string> }).__folder.size)).toBe(4);
});

test("a board that is edited is written to the linked folder again", async ({ page }) => {
  await seedBoards(page);
  await fakeFolder(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Manage folders", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Choose a folder", exact: true }).click();
  await expect(dialog.locator("[data-folder-name]")).toHaveText("My Boards");
  await dialog.getByRole("button", { name: "Done", exact: true }).click();
  await page.locator('[data-row="board-0"]').click();
  const title = page.getByRole("textbox", { name: "Board title" });
  await title.fill("Renamed board");
  await title.press("Enter");
  await expect.poll(
    () => page.evaluate(() => [...(window as unknown as { __folder: Map<string, string> }).__folder.keys()].sort()),
    { timeout: 8000 },
  ).toEqual(["A new idea.md", "Little things.md", "Reading list.md", "Renamed board.md"]);
});

test("a browser that cannot keep a folder says so, and the first page still works", async ({ page }) => {
  await seedBoards(page, 4, false);
  await page.addInitScript(() => Object.defineProperty(window, "showDirectoryPicker", { value: undefined, configurable: true }));
  await page.goto("/");
  const dialog = page.getByRole("dialog", { name: "Where should your boards live?" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Choose a folder", exact: true })).toBeDisabled();
  await expect(dialog.getByRole("button", { name: "Link an existing folder", exact: true })).toBeEnabled();
  await expect(dialog.getByText("Your browser can't keep a folder linked — try Chrome or Edge on a computer.")).toBeVisible();
  await dialog.getByRole("button", { name: "Not now", exact: true }).click();
  await expect(dialog).toHaveCount(0);
});

test("the folder page and the walkthrough offer are one kind of page: the same width, the same look", async ({ page }, info) => {
  await seedBoards(page, 4, false, false);
  await page.goto("/");
  const look = (d: Locator) => d.evaluate((el) => {
    const s = getComputedStyle(el);
    const h = getComputedStyle(el.querySelector("h2")!);
    const b = getComputedStyle(el.querySelector(".mp-btn")!);
    return {
      width: el.getBoundingClientRect().width,
      radius: s.borderRadius,
      background: s.backgroundColor,
      shadow: s.boxShadow,
      padding: [s.paddingTop, s.paddingRight, s.paddingBottom, s.paddingLeft].join(" "),
      title: h.fontSize + " " + h.fontWeight,
      button: b.height + " " + b.borderRadius + " " + b.fontWeight + " " + b.backgroundColor,
    };
  });
  const folder = page.getByRole("dialog", { name: "Where should your boards live?" });
  await expect(folder).toBeVisible();
  const a = await look(folder);
  expect(a.width).toBe(320);
  await page.screenshot({ path: info.outputPath("popup-folder.png") });
  await folder.getByRole("button", { name: "Not now", exact: true }).click();

  await page.locator('[data-row="board-0"]').click();
  const offer = page.getByRole("dialog", { name: "New here?" });
  await expect(offer).toBeVisible();
  expect(await look(offer)).toEqual(a);
  await expect(offer.getByRole("button", { name: "Start walkthrough", exact: true })).toBeFocused();
  await page.screenshot({ path: info.outputPath("popup-offer.png") });
  await offer.getByRole("button", { name: "Skip", exact: true }).click();
  await expect(offer).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("cholo:walkthrough"))).toBe("seen");
});

test("the walkthrough offer still starts the tour; Esc and the × skip it", async ({ page }) => {
  await seedBoards(page, 4, true, false);
  await page.goto("/");
  await page.locator('[data-row="board-0"]').click();
  const offer = page.getByRole("dialog", { name: "New here?" });
  await offer.getByRole("button", { name: "Start walkthrough", exact: true }).click();
  await expect(offer).toHaveCount(0);
  await page.getByRole("button", { name: "Close walkthrough" }).click();
  await expect(page.getByRole("button", { name: "Close walkthrough" })).toHaveCount(0);

  // Esc skips it
  await page.evaluate(() => localStorage.removeItem("cholo:walkthrough"));
  await page.reload();
  await page.locator('[data-row="board-0"]').click();
  await expect(offer).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(offer).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("cholo:walkthrough"))).toBe("seen");

  // the × skips it too
  await page.evaluate(() => localStorage.removeItem("cholo:walkthrough"));
  await page.reload();
  await page.locator('[data-row="board-0"]').click();
  await offer.getByRole("button", { name: "Close", exact: true }).click();
  await expect(offer).toHaveCount(0);
});
