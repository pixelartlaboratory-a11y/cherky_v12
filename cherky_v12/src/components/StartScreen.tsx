import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { boardTexts, type BoardMeta } from "../lib/boards";
import { alphaGroups, searchBoards, searchCards, type CardEntry, type Indexed } from "../lib/boardSearch";
import { HOLD_MS } from "../lib/engine";
import { haptic } from "../lib/haptics";
import { dirOf, isArabicScript, t, useLang, type UiLang } from "../lib/i18n";
import { copyText } from "../lib/clipboard";
import { formatBoards } from "../lib/copy";
import { mailHref, shareBoards, telegramHref, type ShareItem } from "../lib/share";
import { useCompact } from "../lib/ui";
import { when } from "../lib/when";
import LanguageButton from "./LanguageButton";
import Marked from "./Marked";

interface Props {
  /** an empty board, with touch and mouse (the main menu only) */
  onNew?: () => void;
  /** the floating page where the storage folder is linked (the main menu only) */
  onManageFolders?: () => void;
  /** a saved board, with touch and mouse */
  onLoad: (id: string) => void;
  boards: () => BoardMeta[];
  /** a board got a new name: the app's copy, and the file on the device it was opened from (resolves when that is done too) */
  onRename: (id: string, name: string) => Promise<void> | void;
  /** boards that were picked are thrown away (the app's copies only: a file on the device is not touched) */
  onRemove: (ids: string[]) => void;
  /** a saved board as the text of its .md file (for sending it on) */
  fileOf: (id: string) => ShareItem | null;
  /** the text of every card of a saved board, in reading order (for copying) */
  textsOf: (id: string) => string[];
  /** the cards of the board that is open (the search panel can look through them) */
  cardsOf?: () => CardEntry[];
  /** a card that the search found was chosen: go to it */
  onGoCard?: (id: string) => void;
  /**
   * The search panel of an open board: the same page as the main menu, without its name, its language button and its New board /
   * Manage folders buttons, and without the description at the end. A tap beside the list, Esc or the × closes it (`onDismiss`).
   */
  panel?: boolean;
  /** a board is already open and this is only a short visit: a click on any empty place of the menu goes back to that board */
  onDismiss?: () => void;
}

const ico = (children: ReactNode, size = 19, sw = 1.8) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {children}
  </svg>
);

const ICON = {
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4.5 4.5" />
    </>
  ),
  trash: <path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 10v6M14 10v6" />,
  // send: an arrow going up and to the right
  share: <path d="M7 17L17 7M8.5 7H17v8.5" />,
  // copy: a square with round corners, and a second one behind it
  copy: (
    <>
      <rect x="8.5" y="8.5" width="11.5" height="11.5" rx="3" />
      <path d="M15.5 8.5V7a3 3 0 0 0-3-3H7a3 3 0 0 0-3 3v5.5a3 3 0 0 0 3 3h1.5" />
    </>
  ),
  yes: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  no: <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />,
  mail: (
    <>
      <rect x="3" y="5.5" width="18" height="13" rx="2.5" />
      <path d="M3.8 7.5L12 13l8.2-5.5" />
    </>
  ),
  plane: <path d="M21 3.5L10.2 14M21 3.5l-6.6 17-4.2-6.5L3.5 9.8z" />,
  // the filters: three lines, each shorter than the one above it (an upside-down triangle)
  filter: <path d="M3.5 7h17M6.5 12h11M10 17h4" />,
};

const cardsOf = (m: BoardMeta) => (m.cards === 1 ? t("1 card") : t("{n} cards", { n: m.cards }));

/* ---------------------------------------------------------------------------------------------------------------------------
 * one board of the list
 *   · one tap opens it            · a hold picks it (then a tap picks / lets go of more)
 *   · a double tap on its title renames it
 * ------------------------------------------------------------------------------------------------------------------------- */

interface RowProps {
  meta: BoardMeta;
  /** its title as it is shown (a board that was never named shows "Untitled" in the language of the interface) */
  name: string;
  lang: UiLang;
  selected: boolean;
  /** some board is picked: a tap picks instead of opening */
  selecting: boolean;
  editing: boolean;
  terms?: string[];
  /** under the date: the line of text that matched the search */
  extra?: ReactNode;
  onOpen: (id: string) => void;
  onToggle: (id: string) => void;
  onEdit: (id: string) => void;
  onCommit: (id: string, text: string) => void;
  onCancel: () => void;
}

/** how long a first tap on a title waits for a second one (ms) before it opens the board */
const DOUBLE_TAP_MS = 260;

function Row({ meta, name, lang, selected, selecting, editing, terms = [], extra, onOpen, onToggle, onEdit, onCommit, onCancel }: RowProps) {
  const press = useRef<{ x: number; y: number; timer: number; held: boolean; moved: boolean } | null>(null);
  const openTimer = useRef(0);
  const skipBlur = useRef(false);
  const [draft, setDraft] = useState(name);

  useEffect(() => {
    if (editing) {
      skipBlur.current = false;
      setDraft(name);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing]);
  useEffect(
    () => () => {
      window.clearTimeout(openTimer.current);
      window.clearTimeout(press.current?.timer);
    },
    [],
  );

  const stopHold = () => window.clearTimeout(press.current?.timer);

  return (
    <div
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      data-row={meta.id}
      className={`mp-row relative -mx-3 block cursor-pointer rounded-[18px] px-3 py-2.5 text-start focus-visible:outline-none ${selected ? "sel" : ""}`}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        if (editing || (e.pointerType === "mouse" && e.button !== 0)) return;
        stopHold();
        const p = { x: e.clientX, y: e.clientY, timer: 0, held: false, moved: false };
        // (a hold that is not let go of picks the board — the same hold that picks a card)
        p.timer = window.setTimeout(() => {
          p.held = true;
          haptic(14);
          onToggle(meta.id);
        }, HOLD_MS);
        press.current = p;
      }}
      onPointerMove={(e) => {
        const p = press.current;
        if (p && !p.moved && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 9) {
          p.moved = true;
          window.clearTimeout(p.timer);
        }
      }}
      onPointerUp={stopHold}
      onPointerLeave={stopHold}
      onPointerCancel={() => {
        stopHold();
        if (press.current) press.current.moved = true; // (the finger started to scroll the page)
      }}
      onClick={(e) => {
        e.stopPropagation(); // (a click on a board is not a click on the empty page behind it)
        if (editing) return;
        const p = press.current;
        press.current = null;
        if (p?.held || p?.moved) return; // (the hold has done its work / it was a scroll)
        if (e.shiftKey || e.ctrlKey || e.metaKey || selecting) {
          onToggle(meta.id);
          return;
        }
        if ((e.target as HTMLElement).closest("[data-title]")) {
          // a tap on the title waits a moment for a second one: two taps rename, one opens
          if (openTimer.current) {
            window.clearTimeout(openTimer.current);
            openTimer.current = 0;
            onEdit(meta.id);
            return;
          }
          openTimer.current = window.setTimeout(() => {
            openTimer.current = 0;
            onOpen(meta.id);
          }, DOUBLE_TAP_MS);
        } else onOpen(meta.id);
      }}
      onKeyDown={(e) => {
        if (editing) return;
        if (e.key === "Enter") {
          e.preventDefault();
          if (selecting) onToggle(meta.id);
          else onOpen(meta.id);
        } else if (e.key === " ") {
          e.preventDefault();
          onToggle(meta.id);
        }
      }}
    >
      {selected && (
        <span aria-hidden className="mp-tick pointer-events-none absolute flex h-6 w-6 items-center justify-center rounded-full" style={{ insetInlineStart: -8, top: -8 }}>
          {ico(ICON.yes, 12, 3.4)}
        </span>
      )}
      {editing ? (
        <input
          autoFocus
          value={draft}
          maxLength={60}
          placeholder={name}
          dir="auto"
          spellCheck={false}
          aria-label={t("Rename")}
          onChange={(e) => setDraft(e.target.value)}
          onFocus={(e) => e.currentTarget.select()}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          onBlur={() => {
            if (!skipBlur.current) onCommit(meta.id, draft);
          }}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Enter") e.currentTarget.blur();
            else if (e.key === "Escape") {
              skipBlur.current = true;
              onCancel();
            }
          }}
          className="h-7 w-full rounded-full border-[1.5px] border-current bg-transparent px-3 text-[12px] font-semibold text-umber outline-none"
        />
      ) : (
        <div data-title className="truncate text-[12px] font-semibold text-umber">
          <Marked text={name} terms={terms} />
        </div>
      )}
      <div className="mt-0.5 truncate text-[10.5px] text-umber opacity-70">
        {when(meta.updated, lang)} · {cardsOf(meta)}
      </div>
      {extra}
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------------------------------------
 * the main menu
 * ------------------------------------------------------------------------------------------------------------------------- */

/**
 * The main menu: one white page that scrolls — the language, the name, New board / Manage folders, a search bar, and every board there has
 * been. (`panel`: the same page for the search button of an open board — see Props.)
 */
export default function StartScreen({ onNew, onManageFolders, onLoad, boards, onRename, onRemove, fileOf, textsOf, cardsOf: cardsOfBoard, onGoCard, onDismiss, panel = false }: Props) {
  const lang = useLang();
  const fa = isArabicScript(lang);
  const compact = useCompact();
  /** the name every new board starts with is shown in the language of the interface (it is stored as "Untitled") */
  const shown = (m: BoardMeta) => (m.name === "Untitled" ? t("Untitled") : m.name);

  const [list, setList] = useState<BoardMeta[]>(() => boards());
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<"date" | "alpha">("date");
  const [sel, setSel] = useState<Set<string>>(() => new Set());
  const [mode, setMode] = useState<"idle" | "delete" | "share">("idle");
  const [editing, setEditing] = useState<string | null>(null);
  /** the search panel: look through the cards of the open board instead of through the boards */
  const [inBoard, setInBoard] = useState(false);
  /** the filters drop-down is open */
  const [filterOpen, setFilterOpen] = useState(false);
  /** a short word that is shown over the button bar ("Copied") */
  const [flash, setFlash] = useState<string | null>(null);
  const flashTimer = useRef(0);
  // (a phone: the keyboard does not pop up by itself when the search panel opens)
  const [coarse] = useState(() => typeof window !== "undefined" && !!window.matchMedia?.("(pointer: coarse)").matches);
  const qRef = useRef(q);
  qRef.current = q;
  useEffect(() => () => window.clearTimeout(flashTimer.current), []);
  const say = (text: string) => {
    setFlash(text);
    window.clearTimeout(flashTimer.current);
    flashTimer.current = window.setTimeout(() => setFlash(null), 2000);
  };

  const refresh = () => setList(boards());
  // boards were loaded from a folder: the list reads them again
  useEffect(() => {
    const again = () => setList(boards());
    window.addEventListener("cherky:boards", again);
    return () => window.removeEventListener("cherky:boards", again);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const selected = useMemo(() => list.filter((b) => sel.has(b.id)).map((b) => b.id), [list, sel]);
  const selecting = selected.length > 0;

  const clearSel = () => {
    setSel(new Set());
    setMode("idle");
  };
  const toggle = (id: string) => {
    setMode("idle");
    setEditing(null);
    setFilterOpen(false);
    setSel((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  };
  const onQuery = (v: string) => {
    setQ(v);
    clearSel(); // (a board that the search hides must not stay picked, to be deleted unseen)
  };

  // Esc lets go of what is picked; Delete asks about throwing it away (and Enter then says yes)
  const doDeleteRef = useRef<() => void>(() => {});
  useEffect(() => {
    if (!selecting) return;
    const k = (e: KeyboardEvent) => {
      const f = document.activeElement as HTMLElement | null;
      if (f && (f.tagName === "INPUT" || f.tagName === "TEXTAREA")) return;
      if (e.key === "Escape") {
        e.stopPropagation();
        clearSel();
      } else if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        setMode("delete");
      } else if (e.key === "Enter" && mode === "delete") {
        e.preventDefault();
        doDeleteRef.current();
      }
    };
    window.addEventListener("keydown", k, true);
    return () => window.removeEventListener("keydown", k, true);
  }, [selecting, mode]);

  // the search panel: Esc clears the search first, then closes the panel
  useEffect(() => {
    if (!panel || selecting || filterOpen || !onDismiss) return;
    const k = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      if (qRef.current) onQuery("");
      else onDismiss();
    };
    window.addEventListener("keydown", k, true);
    return () => window.removeEventListener("keydown", k, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panel, selecting, filterOpen, onDismiss]);

  // Esc closes the filters drop-down
  useEffect(() => {
    if (!filterOpen) return;
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setFilterOpen(false);
      }
    };
    window.addEventListener("keydown", k, true);
    return () => window.removeEventListener("keydown", k, true);
  }, [filterOpen]);

  /* the search: the names of the boards first, what is written inside them after — or, in the panel with the box ticked, the cards of the open board */
  const needle = q.trim();
  const index = useMemo<Indexed[] | null>(() => (needle && !inBoard ? list.map((meta) => ({ meta, texts: boardTexts(meta.id) })) : null), [list, !!needle, inBoard]); // eslint-disable-line react-hooks/exhaustive-deps
  const found = useMemo(() => (index ? searchBoards(index, q, shown) : null), [index, q, lang]); // eslint-disable-line react-hooks/exhaustive-deps
  const cardHits = useMemo(() => (panel && inBoard && cardsOfBoard ? searchCards(cardsOfBoard(), q) : null), [panel, inBoard, q]); // eslint-disable-line react-hooks/exhaustive-deps
  const groups = useMemo(() => (sort === "alpha" ? alphaGroups(list, shown, fa) : []), [list, sort, lang]); // eslint-disable-line react-hooks/exhaustive-deps

  const commit = async (id: string, text: string) => {
    setEditing(null);
    const meta = list.find((b) => b.id === id);
    const name = text.trim();
    if (!meta || !name || name === shown(meta)) return;
    await onRename(id, name);
    refresh();
  };

  const doDelete = () => {
    onRemove(selected);
    clearSel();
    refresh();
  };

  doDeleteRef.current = doDelete;

  const items = () => selected.map((id) => fileOf(id)).filter((x): x is ShareItem => !!x);
  /** Send: the phone's own share sheet pops up with the boards' .md files (mail, Telegram … whatever is installed). Only a device that has no share sheet gets the mail and Telegram links. */
  const share = async () => {
    const its = items();
    if (!its.length) return;
    if (!(await shareBoards(its))) setMode("share");
  };
  /** Copy: only what is written on the cards, board by board — each board's name as a header, an empty line, a line and an empty line between the cards */
  const copy = async () => {
    const text = formatBoards(
      list
        .filter((b) => sel.has(b.id))
        .map((b) => ({ name: shown(b), texts: textsOf(b.id) })),
    );
    if (!text) {
      say(t("Nothing to copy"));
      return;
    }
    say((await copyText(text)) ? t("Copied") : t("Could not copy"));
  };

  /** one board, and under it the thinnest line there can be (`divider`: it is left out where another line follows) */
  const row = (m: BoardMeta, extra?: ReactNode, divider = true) => (
    <Fragment key={m.id}>
      <Row
        meta={m}
        name={shown(m)}
        lang={lang}
        selected={sel.has(m.id)}
        selecting={selecting}
        editing={editing === m.id}
        terms={found?.terms}
        extra={extra}
        onOpen={onLoad}
        onToggle={toggle}
        onEdit={setEditing}
        onCommit={commit}
        onCancel={() => setEditing(null)}
      />
      {divider && <div aria-hidden className="mp-hair mp-gap" />}
    </Fragment>
  );

  const label = "text-[11.5px] font-semibold text-umber opacity-60";
  const firstFound = found ? (found.names[0]?.id ?? found.contents[0]?.meta.id) : undefined;
  const side = `max(${compact ? 16 : 24}px, env(safe-area-inset-left))`;
  const sideR = `max(${compact ? 16 : 24}px, env(safe-area-inset-right))`;
  const btnH = compact ? "h-11 text-[13px]" : "h-12 text-[14px]";
  const fieldH = compact ? "h-11" : "h-12";
  const frameW = "clamp(200px, 67vw, 420px)";
  const iconSize = compact ? 16 : 18;
  const actionSize = compact ? 36 : 40;
  const actionStyle = { width: actionSize, height: actionSize };
  const utilityClass = `mp-utility ${compact ? "h-7 w-7" : "h-8 w-8"}`;

  const selectionActions = (
    <div
      role="toolbar"
      aria-label={t("Board actions")}
      dir="ltr"
      className="mp-board-toolbar"
      style={{ marginLeft: -(actionSize - iconSize) / 2 }}
      onClick={(e) => e.stopPropagation()}
    >
      {mode === "idle" && (
        <>
          <button type="button" className="mp-action" style={actionStyle} aria-label={t("Delete")} title={t("Delete")} onClick={() => setMode("delete")}>
            {ico(ICON.trash, iconSize)}
          </button>
          <button type="button" className="mp-action" style={actionStyle} aria-label={t("Share")} title={t("Share")} onClick={share}>
            {ico(ICON.share, iconSize)}
          </button>
          <button type="button" className="mp-action" style={actionStyle} aria-label={t("Copy")} title={t("Copy")} onClick={copy}>
            {ico(ICON.copy, iconSize)}
          </button>
          {flash && <span role="status" dir={dirOf(lang)} className="mp-action-note">{flash}</span>}
        </>
      )}
      {mode === "delete" && (
        <>
          <button type="button" className="mp-action" style={actionStyle} aria-label={t("Cancel")} title={t("Cancel")} onClick={() => setMode("idle")}>
            {ico(ICON.no, iconSize, 2.2)}
          </button>
          <button type="button" className="mp-action" style={actionStyle} aria-label={t("Confirm delete")} title={t("Confirm delete")} onClick={doDelete}>
            {ico(ICON.yes, iconSize, 2.2)}
          </button>
          <span role="alert" dir={dirOf(lang)} className="mp-action-note">
            {selected.length === 1 ? t("Delete this board?") : t("Delete {n} boards?", { n: selected.length })}
          </span>
        </>
      )}
      {mode === "share" && (
        <>
          <a className="mp-action" style={actionStyle} href={mailHref(items())} aria-label={t("Email")} title={t("Email")} onClick={() => void window.setTimeout(clearSel, 300)}>
            {ico(ICON.mail, iconSize)}
          </a>
          <a className="mp-action" style={actionStyle} href={telegramHref(items())} target="_blank" rel="noopener noreferrer" aria-label="Telegram" title="Telegram" onClick={() => void window.setTimeout(clearSel, 300)}>
            {ico(ICON.plane, iconSize)}
          </a>
          <button type="button" className="mp-action" style={actionStyle} aria-label={t("Cancel")} title={t("Cancel")} onClick={() => setMode("idle")}>
            {ico(ICON.no, iconSize, 2.2)}
          </button>
        </>
      )}
    </div>
  );

  return (
    <div data-ui dir={dirOf(lang)} className="menu-backdrop menu-page fixed inset-0 z-[60] bg-white/95 backdrop-blur-md">
      <div
        className="no-scrollbar absolute inset-0 overflow-y-auto overscroll-contain"
        // (a board is open and the menu was only visited for a moment: a click on empty space goes back to it — or, while boards are picked, lets go of them)
        onClick={() => (selecting ? clearSel() : onDismiss?.())}
        style={{
          paddingLeft: side,
          paddingRight: sideR,
        }}
      >
        <div
          className="mx-auto flex flex-col"
          // (everything of the menu sits in one narrow frame in the middle: about two thirds of the screen — and never wider than 420 px)
          style={{
            width: frameW,
            paddingTop: `calc(max(${compact ? 16 : 28}px, env(safe-area-inset-top)) + clamp(0px, 5vh, 48px))`,
            paddingBottom: `max(${compact ? 20 : 28}px, env(safe-area-inset-bottom))`,
          }}
          onClick={(e) => {
            e.stopPropagation();
            if (selecting) clearSel();
          }}
        >
          {/* the language (at the left, whatever the language reads) — the search panel has only its × */}
          <div dir="ltr" className="relative flex items-start justify-between" style={{ height: compact ? 28 : 32 }} onClick={(e) => e.stopPropagation()}>
            {panel ? <span /> : <LanguageButton compact={compact} />}
            {/* the search panel is closed with a × (as well as with Esc, or a tap beside the list) */}
            {panel && onDismiss && (
              <button type="button" onClick={onDismiss} aria-label={t("Close")} title={t("Close")} className={utilityClass}>
                {ico(ICON.no, 13, 2)}
              </button>
            )}
          </div>

          {/* the name and the slogan */}
          {!panel && (
            <div className="mt-6 text-center">
              <div dir="ltr" className={`keep-latin keep-latin-tight inline-block font-semibold tracking-tight text-umber ${compact ? "text-[26px]" : "text-[30px]"}`}>
                cherky
              </div>
              {/* (the slogan stays English, in the same font and size, in every language) */}
              <div dir="ltr" className={`keep-latin mt-1 text-umber ${compact ? "text-[12px]" : "text-[13px]"}`}>
                Watch your mind
              </div>
            </div>
          )}

          {/* New board, Manage folders and the search bar: three buttons of one kind, one under the other */}
          <div className={`flex flex-col gap-3 ${panel ? (compact ? "mt-6" : "mt-8") : compact ? "mt-9" : "mt-12"}`}>
            {!panel && (
              <>
                <button type="button" onClick={onNew} className={`mp-btn fill ${btnH}`}>
                  {t("New board")}
                </button>
                <button type="button" onClick={onManageFolders} className={`mp-btn line ${btnH}`}>
                  {t("Manage folders")}
                </button>
              </>
            )}

            {/* the search bar: the names of the boards in the app, and what is written inside them */}
            <label className={`mp-field flex items-center gap-2.5 rounded-full px-5 text-umber ${fieldH}`}>
              <span className="shrink-0 opacity-70">{ico(ICON.search, 16, 1.9)}</span>
              <input
                autoFocus={panel && !coarse}
                value={q}
                onChange={(e) => onQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    const card = inBoard ? cardHits?.hits[0] : undefined;
                    if (card) {
                      e.preventDefault();
                      onGoCard?.(card.id);
                    } else if (!inBoard && firstFound) {
                      e.preventDefault();
                      onLoad(firstFound);
                    }
                  } else if (e.key === "Escape" && q) {
                    e.stopPropagation();
                    onQuery("");
                  }
                }}
                enterKeyHint="search"
                spellCheck={false}
                autoComplete="off"
                // (what is typed finds its own direction; the words that are there before it is typed read the way the interface does)
                dir={q ? "auto" : dirOf(lang)}
                aria-label={inBoard ? t("Search this board") : t("Search the boards")}
                placeholder={inBoard ? t("Search this board") : t("Search boards")}
                className="min-w-0 flex-1 border-0 bg-transparent p-0 text-[13px] font-normal text-umber outline-none placeholder:text-[12px] placeholder:font-light placeholder:text-current placeholder:opacity-70"
              />
              {q && (
                <button type="button" aria-label={t("Clear")} title={t("Clear")} onClick={() => onQuery("")} className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[16px] leading-none text-umber hover:bg-umber/10">
                  ×
                </button>
              )}
            </label>

            {/* the search panel: a tick looks through the cards of the board that is open instead of through the boards */}
            {panel && cardsOfBoard && (
              <label className="flex cursor-pointer select-none items-center gap-2.5 px-2 text-[12px] font-light text-umber">
                {/* (the real checkbox lies, unseen, over the little box that is drawn — so it can be pressed, and read, like any other) */}
                <span className="relative flex h-[18px] w-[18px] shrink-0">
                  <input
                    type="checkbox"
                    checked={inBoard}
                    onChange={(e) => {
                      setInBoard(e.target.checked);
                      clearSel();
                    }}
                    className="peer absolute inset-0 m-0 h-full w-full cursor-pointer opacity-0"
                  />
                  <span aria-hidden className="pointer-events-none flex h-full w-full items-center justify-center rounded-[6px] border-[1.5px] border-current peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2">
                    {inBoard && ico(ICON.yes, 12, 3)}
                  </span>
                </span>
                {t("Only in this board")}
              </label>
            )}
          </div>

          {/* every board there has been */}
          {!found && !inBoard && (
            <>
              <div className="mp-list-heading mt-10 flex items-center justify-between gap-3" data-selecting={selecting} dir={selecting ? "ltr" : undefined} style={{ height: actionSize }} onClick={(e) => e.stopPropagation()}>
                {selecting ? selectionActions : (
                  <>
                    <h2 className="text-[13px] font-semibold tracking-tight text-umber">{t("Boards")}</h2>
                    <div className="relative">
                      {/* the filters: a funnel; it is there before the first board too — but it cannot be pressed until there is a list to put in order */}
                      <button
                        type="button"
                        aria-label={t("Filters")}
                        title={t("Filters")}
                        aria-haspopup="menu"
                        aria-expanded={filterOpen}
                        disabled={list.length === 0}
                        onClick={() => setFilterOpen((o) => !o)}
                        className="relative -me-2 flex h-8 w-8 items-center justify-center rounded-full text-umber transition hover:bg-umber/10 active:scale-95 disabled:pointer-events-none disabled:opacity-35"
                      >
                        {ico(ICON.filter, 17)}
                        {sort !== "date" && <span aria-hidden className="absolute h-1.5 w-1.5 rounded-full bg-current" style={{ top: 5, insetInlineEnd: 5 }} />}
                      </button>
                      {filterOpen && (
                        <>
                          <div aria-hidden className="fixed inset-0 z-10" onClick={() => setFilterOpen(false)} />
                          <div role="menu" className="mp-pill absolute z-20 mt-1 min-w-[176px] overflow-hidden rounded-2xl py-1" style={{ top: "100%", insetInlineEnd: 0 }}>
                            {(
                              [
                                ["date", t("Last modified")],
                                ["alpha", t("Alphabet")],
                              ] as const
                            ).map(([key, text]) => (
                              <button
                                key={key}
                                type="button"
                                role="menuitemradio"
                                aria-checked={sort === key}
                                onClick={() => {
                                  setSort(key);
                                  setFilterOpen(false);
                                }}
                                className="flex w-full items-center justify-between gap-6 px-4 py-2.5 text-start text-[13px] font-medium text-umber transition hover:bg-umber/10"
                              >
                                {text}
                                <span className="flex h-4 w-4 items-center justify-center">{sort === key && ico(ICON.yes, 15, 2.2)}</span>
                              </button>
                            ))}
                          </div>
                        </>
                      )}
                    </div>
                  </>
                )}
              </div>
              {/* the thin line under the heading: it is there whether or not there are boards */}
              <div aria-hidden data-heading-line className="mp-hair" style={{ marginBottom: 8 }} />
              {list.length === 0 && <div className="px-3 py-8 text-center text-[12.5px] text-umber opacity-70">{t("No saved boards yet.")}</div>}
              {sort === "date" && list.map((m) => row(m))}
              {sort === "alpha" &&
                groups.map((g) => (
                  <div key={g.script}>
                    {/* (Farsi and English titles are kept apart; with only one of them there is nothing to tell apart) */}
                    {groups.length > 1 && <div className={`${label} mb-1 mt-4 opacity-45`}>{g.script === "fa" ? (lang === "ar" ? t("Arabic") : t("Farsi")) : t("English")}</div>}
                    {g.items.map((m) => row(m))}
                  </div>
                ))}
            </>
          )}

          {found && (
            <div className="mt-7">
              {selecting && (
                <div className="mp-list-heading mb-3" data-selecting="true" style={{ height: actionSize }}>
                  {selectionActions}
                </div>
              )}
              {found.names.length === 0 && found.contents.length === 0 && <div className="px-3 py-8 text-center text-[12.5px] text-umber opacity-70">{t("Nothing matches “{q}”.", { q: needle })}</div>}
              {found.names.length > 0 && (
                <section>
                  <h2 className={`${label} mb-1.5`}>{t("File names")}</h2>
                  {found.names.map((m, i) => row(m, undefined, !(found.contents.length > 0 && i === found.names.length - 1)))}
                </section>
              )}
              {/* the line between the two lists */}
              {found.names.length > 0 && found.contents.length > 0 && <div role="separator" className="mp-hair my-4" />}
              {found.contents.length > 0 && (
                <section>
                  <h2 className={`${label} mb-1.5`}>{t("Inside the files")}</h2>
                  {found.contents.map((h) =>
                    row(
                      h.meta,
                      <div className="mt-1 line-clamp-2 text-[12px] leading-snug text-umber" dir="auto">
                        {h.cutBefore && "… "}
                        <Marked text={h.snippet} terms={found.terms} />
                        {h.cutAfter && " …"}
                        {h.more > 0 && <span className="opacity-60"> · {t("and {n} more", { n: h.more })}</span>}
                      </div>,
                    ),
                  )}
                </section>
              )}
            </div>
          )}

          {/* the cards of the open board that the search found: a tap goes to the card */}
          {inBoard && (
            <div className="mt-7" data-card-results>
              {!cardHits && <div className="px-3 py-8 text-center text-[12.5px] text-umber opacity-70">{t("Type to find a card on this board.")}</div>}
              {cardHits && cardHits.hits.length === 0 && <div className="px-3 py-8 text-center text-[12.5px] text-umber opacity-70">{t("Nothing in this board matches “{q}”.", { q: needle })}</div>}
              {cardHits?.hits.map((h) => (
                <Fragment key={h.id}>
                  <button
                    type="button"
                    data-card-hit={h.id}
                    onClick={() => onGoCard?.(h.id)}
                    className="mp-row relative -mx-3 block w-[calc(100%+1.5rem)] cursor-pointer rounded-[18px] px-3 py-2.5 text-start focus-visible:outline-none"
                  >
                    {h.group && (
                      <div className="mb-0.5 truncate text-[10.5px] font-semibold text-umber opacity-60" dir="auto">
                        {h.group}
                      </div>
                    )}
                    <div className="line-clamp-2 text-[12px] leading-snug text-umber" dir="auto">
                      {h.cutBefore && "… "}
                      <Marked text={h.snippet} terms={cardHits.terms} />
                      {h.cutAfter && " …"}
                    </div>
                  </button>
                  <div aria-hidden className="mp-hair mp-gap" />
                </Fragment>
              ))}
            </div>
          )}

          {/* the whole idea, at the end of the list */}
          {!panel && (
            <p className="mx-auto mt-10 max-w-[320px] px-2 text-center text-[11px] leading-[1.7] text-umber opacity-55">
              {t("Your boards are plain Markdown files that live on your device — no account, no cloud, no platform between you and your thoughts, inspired by Obsidian.")}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
