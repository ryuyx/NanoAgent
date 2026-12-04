import { code } from "@streamdown/code";
import type { CodeHighlighterPlugin } from "streamdown";

const languageAliases: Record<string, string> = {
  vba: "vb",
  "visual-basic": "vb",
  visualbasic: "vb",
};

function normalizeLanguage(
  language: Parameters<typeof code.supportsLanguage>[0]
) {
  return (languageAliases[language.toLowerCase()] ??
    language) as Parameters<typeof code.supportsLanguage>[0];
}

/**
 * Keep unsupported fenced-code languages readable instead of asking Shiki to
 * load a grammar that does not exist. Streamdown already provides an unstyled
 * token result while highlighting is pending, so returning null preserves that
 * plain-text rendering permanently for unknown language identifiers.
 */
export const safeCode: CodeHighlighterPlugin = {
  ...code,
  supportsLanguage(language) {
    return code.supportsLanguage(normalizeLanguage(language));
  },
  highlight(options, callback) {
    const language = normalizeLanguage(options.language);
    if (!code.supportsLanguage(language)) {
      return null;
    }

    return code.highlight({ ...options, language }, callback);
  },
};
