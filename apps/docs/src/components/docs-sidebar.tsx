"use client";

import type * as PageTree from "fumadocs-core/page-tree";
import {
  SidebarItem,
  SidebarSeparator,
  useFolderDepth,
} from "fumadocs-ui/components/sidebar/base";
import { usePathname, useRouter } from "next/navigation";
import { cn } from "@/lib/cn";

// The same offsets fumadocs-ui uses, so folders and these items line up.
const ITEM_BASE_OFFSET = 2;
const ITEM_DEPTH_STEP = 3;

function itemOffset(depth: number) {
  return `calc(${ITEM_BASE_OFFSET + ITEM_DEPTH_STEP * depth} * var(--spacing))`;
}

function withoutTrailingSlash(url: string) {
  return url.length > 1 && url.endsWith("/") ? url.slice(0, -1) : url;
}

/**
 * The docs sidebar link, as fumadocs-ui draws it, with two changes:
 * pages directly under a category label sit one step in with a guide line, so labels and links do not look alike;
 * and a link prefetches its page's content only when the reader points at it or focuses it.
 * In view, a link prefetches the docs route's App Shell, which every docs link shares (Partial Prefetching),
 * so a click shows the frame at once. Prefetching every visible page in full fetched about 0.9 MB on each docs page.
 */
export function DocsSidebarItem({ item }: { item: PageTree.Item }) {
  const depth = useFolderDepth();
  const pathname = usePathname();
  const router = useRouter();
  const underCategory = depth === 0;
  const active =
    withoutTrailingSlash(item.url) === withoutTrailingSlash(pathname);

  const prefetchOnIntent = () => {
    if (!item.external) router.prefetch(item.url, { kind: "prefetch" });
  };

  return (
    <SidebarItem
      href={item.url}
      external={item.external}
      active={active}
      icon={item.icon}
      onPointerEnter={prefetchOnIntent}
      onFocus={prefetchOnIntent}
      className={cn(
        "relative flex flex-row items-center gap-2 rounded-lg p-2 text-start text-[0.8125rem] text-fd-muted-foreground wrap-anywhere transition-colors hover:bg-fd-accent/50 hover:text-fd-accent-foreground/80 hover:transition-none data-[active=true]:bg-fd-primary/10 data-[active=true]:text-fd-primary [&_svg]:size-4 [&_svg]:shrink-0",
        underCategory
          ? "before:absolute before:inset-y-0 before:start-2.5 before:w-px before:bg-fd-border before:content-[''] data-[active=true]:before:bg-fd-primary"
          : "data-[active=true]:before:absolute data-[active=true]:before:inset-y-2.5 data-[active=true]:before:start-2.5 data-[active=true]:before:w-px data-[active=true]:before:bg-fd-primary data-[active=true]:before:content-['']",
      )}
      style={{ paddingInlineStart: itemOffset(underCategory ? 1 : depth) }}
    >
      {item.name}
    </SidebarItem>
  );
}

/** A category label: full-strength text, so it reads as a heading over the links below it. */
export function DocsSidebarSeparator({ item }: { item: PageTree.Separator }) {
  const depth = useFolderDepth();

  return (
    <SidebarSeparator
      className={cn(
        "mt-6 mb-1 inline-flex items-center gap-2 px-2 font-semibold text-fd-foreground empty:mb-0 [&_svg]:size-4 [&_svg]:shrink-0",
        depth === 0 && "first:mt-0",
      )}
      style={{ paddingInlineStart: itemOffset(depth) }}
    >
      {item.icon}
      {item.name}
    </SidebarSeparator>
  );
}
