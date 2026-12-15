import { highlight } from "fumadocs-core/highlight";
import type { ReactNode } from "react";

export type CodeLang = "ts" | "json" | "bash";

/** Highlights code at build time with the docs' own themes, so the home page matches the code blocks in the docs. */
export function highlightCode(
  code: string,
  lang: CodeLang,
): Promise<ReactNode> {
  return highlight(code, {
    lang,
    themes: { light: "github-light", dark: "github-dark" },
    defaultColor: false,
  });
}
