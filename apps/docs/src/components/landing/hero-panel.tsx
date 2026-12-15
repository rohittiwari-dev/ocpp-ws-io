"use client";

import { type KeyboardEvent, type ReactNode, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import type { FrameDirection, VersionSource } from "./hero-samples";

export interface RenderedFrame {
  direction: FrameDirection;
  kind: string;
  code: ReactNode;
}

export interface RenderedVersion {
  protocol: VersionSource["protocol"];
  label: string;
  note: string;
  handler: ReactNode;
  frames: RenderedFrame[];
  noAnswer?: string;
}

const DIRECTION_TEXT: Record<FrameDirection, string> = {
  toCsms: "Charger to CSMS",
  toCharger: "CSMS to charger",
};

const KIND_CLASS: Record<string, string> = {
  CALL: "text-fd-primary",
  CALLRESULT: "text-emerald-600 dark:text-emerald-400",
  SEND: "text-amber-600 dark:text-amber-400",
};

/** Seconds between one frame appearing and the next, so the exchange reads as a request and its answer. */
const FRAME_STAGGER_S = 0.35;

const CODE_CLASS =
  "overflow-x-auto font-mono text-[13px] leading-6 [&_pre]:bg-transparent! [&_.shiki]:[--padding-left:0px] [&_.shiki]:[--padding-right:0px]";

export function HeroPanel({ versions }: { versions: RenderedVersion[] }) {
  const [index, setIndex] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const active = versions[index] ?? versions[0];
  if (!active) return null;

  const select = (next: number) => {
    const wrapped = (next + versions.length) % versions.length;
    setIndex(wrapped);
    tabs.current[wrapped]?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "ArrowRight") select(index + 1);
    if (event.key === "ArrowLeft") select(index - 1);
  };

  return (
    <div className="min-w-0">
      <div className="overflow-hidden rounded-xl border border-fd-border bg-fd-card shadow-sm">
        <div className="flex items-center justify-between gap-4 border-b border-fd-border px-4 py-2.5">
          <span className="font-mono text-xs text-fd-muted-foreground">
            csms.ts
          </span>
          <div
            role="tablist"
            aria-label="OCPP version"
            className="flex rounded-lg bg-fd-muted p-0.5"
          >
            {versions.map((version, i) => (
              <button
                key={version.protocol}
                ref={(node) => {
                  tabs.current[i] = node;
                }}
                type="button"
                role="tab"
                id={`hero-tab-${version.label}`}
                aria-selected={i === index}
                aria-controls="hero-panel"
                tabIndex={i === index ? 0 : -1}
                onClick={() => setIndex(i)}
                onKeyDown={onKeyDown}
                className={cn(
                  "rounded-md px-3 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-fd-primary",
                  i === index
                    ? "bg-fd-background text-fd-foreground shadow-sm"
                    : "text-fd-muted-foreground hover:text-fd-foreground",
                )}
              >
                OCPP {version.label}
              </button>
            ))}
          </div>
        </div>

        <div
          id="hero-panel"
          role="tabpanel"
          aria-labelledby={`hero-tab-${active.label}`}
        >
          <div className={cn(CODE_CLASS, "px-5 py-4")}>{active.handler}</div>

          <div className="border-t border-fd-border bg-fd-muted/50 px-5 py-4">
            <p className="mb-3 text-xs font-medium text-fd-muted-foreground">
              On the wire
            </p>
            <ol className="space-y-3">
              {active.frames.map((frame, i) => (
                <li
                  key={`${active.protocol}-${frame.kind}`}
                  className="fade-in"
                  style={{ animationDelay: `${i * FRAME_STAGGER_S}s` }}
                >
                  <p className="mb-1 text-xs text-fd-muted-foreground">
                    <span
                      className={cn(
                        "font-mono font-semibold",
                        KIND_CLASS[frame.kind],
                      )}
                    >
                      {frame.kind}
                    </span>{" "}
                    {DIRECTION_TEXT[frame.direction]}
                  </p>
                  <div className={CODE_CLASS}>{frame.code}</div>
                </li>
              ))}
            </ol>
            {active.noAnswer ? (
              <p className="mt-3 text-xs text-fd-muted-foreground">
                {active.noAnswer}
              </p>
            ) : null}
          </div>
        </div>
      </div>
      <p className="mt-3 text-sm text-fd-muted-foreground">{active.note}</p>
    </div>
  );
}
