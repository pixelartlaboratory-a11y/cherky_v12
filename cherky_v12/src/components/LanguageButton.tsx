import { LANG_NAMES, cycleLang, t, useLang } from "../lib/i18n";
import LanguageIcon from "./LanguageIcon";

/**
 * The language button of the main menu: a small round button that shows the language in use ("EN"). A tap changes the language of the
 * app to the next one (English, Farsi, Spanish, German, French, Arabic, and round again) — nothing opens.
 */
export default function LanguageButton({ compact }: { compact: boolean }) {
  const lang = useLang();
  const name = `${t("Language")}: ${LANG_NAMES[lang]}`;
  return (
    <button type="button" data-language-button className={`mp-utility ${compact ? "h-7 w-7" : "h-8 w-8"}`} aria-label={name} title={name} onClick={cycleLang}>
      <LanguageIcon language={lang} size={compact ? 22 : 24} />
    </button>
  );
}
