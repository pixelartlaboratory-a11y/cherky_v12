import { useEffect, useId, useRef, type ReactNode } from "react";
import { dirOf, t, useLang } from "../lib/i18n";

interface Props {
  title: string;
  text: string;
  /** a small icon above the title */
  icon: ReactNode;
  /** closes the page (the ×, Esc, and a tap beside it) */
  onClose: () => void;
  /** how high it stands: a Tailwind class, written out in full (z-[70]) */
  z: string;
  children: ReactNode;
}

/**
 * The floating page that the first-run questions share — the one where the storage folder is linked, and the one that offers the
 * walkthrough: the same width, the same white panel, the same title and text, the same buttons. What is in the middle is up to the
 * page; the buttons that answer it go in `children`. A button marked `data-primary` has the focus when the page opens.
 */
export default function PopupPage({ title, text, icon, onClose, z, children }: Props) {
  const lang = useLang();
  const panel = useRef<HTMLDivElement>(null);
  const id = useId();
  const close = useRef(onClose);
  close.current = onClose;

  // Esc closes the page; Tab stays inside it
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        close.current();
      } else if (e.key === "Tab" && panel.current) {
        const items = [...panel.current.querySelectorAll<HTMLElement>("button:not(:disabled)")];
        if (!items.length) return;
        const first = items[0];
        const last = items[items.length - 1];
        const at = document.activeElement;
        if (e.shiftKey && (at === first || !panel.current.contains(at))) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && (at === last || !panel.current.contains(at))) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", k, true);
    return () => window.removeEventListener("keydown", k, true);
  }, []);
  useEffect(() => {
    panel.current?.querySelector<HTMLElement>("button[data-primary]:not(:disabled)")?.focus({ preventScroll: true });
  }, []);

  return (
    <div data-ui dir={dirOf(lang)} className={`menu-backdrop fixed inset-0 ${z} flex items-center justify-center bg-white/60 p-5 backdrop-blur-[3px]`} onClick={() => close.current()}>
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        className="menu-panel menu-page no-scrollbar relative flex max-h-[92vh] w-full max-w-[320px] flex-col overflow-y-auto rounded-[28px] bg-white px-6 pb-6 pt-8"
        style={{ boxShadow: "0 2px 4px rgba(71,68,64,0.18), 0 30px 60px -20px rgba(71,68,64,0.55)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          aria-label={t("Close")}
          title={t("Close")}
          onClick={() => close.current()}
          className="absolute top-3.5 flex h-8 w-8 items-center justify-center rounded-full text-[20px] leading-none opacity-60 transition hover:opacity-100"
          style={{ insetInlineEnd: 14 }}
        >
          ×
        </button>
        {icon}
        <h2 id={id} className="mt-3 text-[18px] font-semibold tracking-tight">
          {title}
        </h2>
        <p className="mt-1.5 text-[12.5px] leading-relaxed opacity-70">{text}</p>
        {children}
      </div>
    </div>
  );
}
