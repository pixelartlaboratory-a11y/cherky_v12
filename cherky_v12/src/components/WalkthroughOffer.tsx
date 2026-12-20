import { t, useLang } from "../lib/i18n";
import { useCompact } from "../lib/ui";
import PopupPage from "./PopupPage";

interface Props {
  onStart: () => void;
  onSkip: () => void;
}

const PLAY_ICON = (
  <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <circle cx="12" cy="12" r="9" />
    <path d="M10.4 8.7l4.6 3.3-4.6 3.3z" />
  </svg>
);

/**
 * The first time cherky is opened it offers a walkthrough of the controls, in the middle of the screen. It can be skipped or closed at once
 * (Esc skips it too). It is the same floating page the storage folder is linked on — see PopupPage.
 */
export default function WalkthroughOffer({ onStart, onSkip }: Props) {
  useLang();
  const compact = useCompact();
  const btnH = compact ? "h-11 text-[13px]" : "h-12 text-[14px]";

  return (
    <PopupPage z="z-[65]" title={t("New here?")} text={t("Take a short, animated walkthrough of the controls.")} icon={PLAY_ICON} onClose={onSkip}>
      <div className="mt-5 flex flex-col gap-3">
        <button type="button" data-primary className={`mp-btn fill ${btnH}`} onClick={onStart}>
          {t("Start walkthrough")}
        </button>
        <button type="button" className={`mp-btn line ${btnH}`} onClick={onSkip}>
          {t("Skip")}
        </button>
      </div>
    </PopupPage>
  );
}
