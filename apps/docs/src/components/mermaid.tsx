"use client";

import { useTheme } from "next-themes";
import { useEffect, useState } from "react";

// Mermaid needs a unique id that is valid in a CSS selector. The id is only passed to mermaid.render, never rendered.
let chartCount = 0;

export function Mermaid({ chart }: { chart: string }) {
  const [svg, setSvg] = useState<string>("");
  const { theme, systemTheme } = useTheme();
  const [id] = useState(() => `mermaid-${++chartCount}`);

  useEffect(() => {
    let cancelled = false;
    const currentTheme = theme === "system" ? systemTheme : theme;

    const renderChart = async () => {
      try {
        // Loaded on demand: mermaid is large, and most pages have no diagram.
        const { default: mermaid } = await import("mermaid");
        mermaid.initialize({
          startOnLoad: false,
          theme: currentTheme === "dark" ? "dark" : "default",
          securityLevel: "loose",
        });
        const result = await mermaid.render(id, chart);
        if (!cancelled) setSvg(result.svg);
      } catch (error) {
        console.error("Failed to render mermaid chart:", error);
      }
    };

    void renderChart();
    return () => {
      cancelled = true;
    };
  }, [chart, id, theme, systemTheme]);

  return (
    <div
      className="flex justify-center p-4 my-4 bg-muted/50 rounded-lg overflow-x-auto"
      // biome-ignore lint/security/noDangerouslySetInnerHtml: the SVG comes from mermaid rendering a chart in our own docs
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}
