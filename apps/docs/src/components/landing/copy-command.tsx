"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";

const COPIED_RESET_MS = 2000;

export function CopyCommand({ command }: { command: string }) {
  const [copied, setCopied] = useState(false);

  const onCopy = async () => {
    await navigator.clipboard.writeText(command);
    setCopied(true);
    setTimeout(() => setCopied(false), COPIED_RESET_MS);
  };

  return (
    <div className="inline-flex items-center gap-3 rounded-lg border border-fd-border bg-fd-card px-4 py-2.5 font-mono text-sm">
      <span className="select-none text-fd-muted-foreground">$</span>
      <span>{command}</span>
      <button
        type="button"
        onClick={onCopy}
        className="ml-2 rounded text-fd-muted-foreground transition-colors hover:text-fd-foreground focus-visible:outline-2 focus-visible:outline-fd-primary"
        aria-label={copied ? "Copied" : `Copy ${command}`}
      >
        {copied ? (
          <Check className="h-4 w-4 text-emerald-500" />
        ) : (
          <Copy className="h-4 w-4" />
        )}
      </button>
    </div>
  );
}
