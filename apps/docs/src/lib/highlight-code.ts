import { highlight } from "fumadocs-core/highlight";
import { cacheLife } from "next/cache";
import type { ReactNode } from "react";

export type CodeLang = "ts" | "json" | "bash";

/**
 * Highlights code at build time with the docs' own themes, so the home page matches the code blocks in the docs.
 * Cached: Shiki reads the clock to bound tokenizing time, which a prerendered page may only do inside a cache.
 */
export async function highlightCode(
  code: string,
  lang: CodeLang,
): Promise<ReactNode> {
  "use cache";
  cacheLife("max");
  return highlight(code, {
    lang,
    themes: { light: "github-light", dark: "github-dark" },
    defaultColor: false,
  });
}
