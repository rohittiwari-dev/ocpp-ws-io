import {
  Tab as BaseTab,
  Tabs as BaseTabs,
  type TabProps,
  type TabsProps,
} from "fumadocs-ui/components/tabs";
import { cn } from "@/lib/cn";

// Every panel stays mounted in one shared grid cell, so a tab group is always as tall as its tallest panel.
// Otherwise a shorter panel shrinks the page, and near the end of a page the browser scrolls up to compensate.
export function Tabs({ className, ...props }: TabsProps) {
  return <BaseTabs className={cn("grid grid-cols-1", className)} {...props} />;
}

export function Tab({ className, ...props }: TabProps) {
  return (
    <BaseTab
      forceMount
      className={cn(
        "col-start-1 row-start-2 data-[state=inactive]:block data-[state=inactive]:invisible",
        className,
      )}
      {...props}
    />
  );
}
