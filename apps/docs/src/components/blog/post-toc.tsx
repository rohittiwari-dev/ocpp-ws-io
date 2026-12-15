"use client";

import type { TableOfContents } from "fumadocs-core/toc";
import {
  TOCProvider,
  TOCScrollArea,
  useTOCItems,
} from "fumadocs-ui/components/toc";
import { TOCItem, TOCItems } from "fumadocs-ui/components/toc/clerk";
import { TextAlignStart } from "lucide-react";

function Items() {
  // The clerk items look up their neighbours in this list, so render from it, not from the raw toc.
  const items = useTOCItems();
  return (
    <TOCItems>
      {items.map((item) => (
        <TOCItem key={item.url} item={item} />
      ))}
    </TOCItems>
  );
}

/** The docs "On this page" list, for a blog post: the same line, steps and moving highlight. */
export function PostToc({ toc }: { toc: TableOfContents }) {
  return (
    <TOCProvider toc={toc}>
      <nav
        aria-labelledby="post-toc-title"
        className="sticky top-28 flex max-h-[calc(100vh-8rem)] flex-col pb-8"
      >
        <h2
          id="post-toc-title"
          className="inline-flex items-center gap-1.5 text-sm text-fd-muted-foreground"
        >
          <TextAlignStart className="size-4" />
          On this page
        </h2>
        <TOCScrollArea>
          <Items />
        </TOCScrollArea>
      </nav>
    </TOCProvider>
  );
}
