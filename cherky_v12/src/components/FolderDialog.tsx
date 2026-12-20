import { useState } from "react";
import type { Engine } from "../lib/engine";
import { linkFolder, loadFolderFiles, reconnectFolder, unlinkFolder, useFolder, type FolderResult } from "../lib/folder";
import { t, useLang } from "../lib/i18n";
import { useCompact } from "../lib/ui";
import PopupPage from "./PopupPage";

interface Props {
  engine: Engine;
  onClose: () => void;
}

const FOLDER_ICON = (
  <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H9l2 2.5h7.5A2.5 2.5 0 0 1 21 10v7.5a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z" />
  </svg>
);

/**
 * The floating page where the storage folder is linked — it comes up the very first time the app is opened, and again from the
 * "Manage folders" button of the main menu. Choose a folder (boards are saved there as plain .md files), or link a folder that
 * already holds boards (they are loaded), or let go of the folder that is linked. (The page itself — width, panel, title — is the
 * same one the walkthrough offer uses: see PopupPage.)
 */
export default function FolderDialog({ engine, onClose }: Props) {
  useLang();
  const compact = useCompact();
  const folder = useFolder();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<FolderResult | null>(null);
  const btnH = compact ? "h-11 text-[13px]" : "h-12 text-[14px]";
  const stale = !!folder.name && folder.needsAccess;

  const run = async (fn: () => Promise<FolderResult | null>) => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await fn();
      if (r) setMsg(r);
    } finally {
      setBusy(false);
    }
  };

  return (
    <PopupPage z="z-[70]" title={t("Where should your boards live?")} text={t("Link a folder on your device. Every board is saved there as a plain Markdown file.")} icon={FOLDER_ICON} onClose={onClose}>
      <div className="mt-5 rounded-[18px] border border-umber/30 px-4 py-3">
        <div className="text-[11px] font-semibold opacity-60">{t("Current folder")}</div>
        <div data-folder-name className="mt-0.5 truncate text-[13px] font-semibold" dir="auto">
          {folder.name ?? t("No folder linked yet")}
        </div>
        {stale && <div className="mt-1 text-[11.5px] leading-snug opacity-70">{t("Access to this folder has to be allowed again.")}</div>}
      </div>

      <div className="mt-5 flex flex-col gap-3">
        {stale && (
          <button type="button" data-primary disabled={busy} className={`mp-btn fill ${btnH}`} onClick={() => run(() => reconnectFolder(engine))}>
            {t("Reconnect")}
          </button>
        )}
        <button
          type="button"
          data-primary={stale ? undefined : ""}
          disabled={busy || !folder.supported}
          className={`mp-btn ${stale ? "line" : "fill"} ${btnH}`}
          onClick={() => run(() => linkFolder(engine, "new"))}
        >
          {t("Choose a folder")}
        </button>
        <button
          type="button"
          disabled={busy}
          className={`mp-btn line ${btnH}`}
          onClick={() => run(() => (folder.supported ? linkFolder(engine, "existing") : loadFolderFiles(engine)))}
        >
          {t("Link an existing folder")}
        </button>
      </div>

      {!folder.supported && <p className="mt-3 text-[11.5px] leading-snug opacity-70">{t("Your browser can't keep a folder linked — try Chrome or Edge on a computer.")}</p>}
      {msg && (
        <p role="status" className={`mt-3 text-[12px] leading-snug ${msg.ok ? "" : "opacity-80"}`}>
          {t(msg.key, msg.vars)}
        </p>
      )}

      <div className="mt-4 flex items-center justify-between gap-3">
        {folder.name ? (
          <button
            type="button"
            disabled={busy}
            className="text-[12.5px] font-medium opacity-60 transition hover:opacity-100 disabled:opacity-30"
            onClick={() => run(() => unlinkFolder())}
          >
            {t("Unlink folder")}
          </button>
        ) : (
          <span />
        )}
        <button type="button" className="text-[13px] font-semibold opacity-80 transition hover:opacity-100" onClick={onClose}>
          {folder.name && !stale ? t("Done") : t("Not now")}
        </button>
      </div>
    </PopupPage>
  );
}
