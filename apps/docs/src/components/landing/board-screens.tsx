"use client";

import Image from "next/image";
import { type KeyboardEvent, useRef, useState } from "react";
import { cn } from "@/lib/cn";

const SCREENS = [
  {
    key: "overview",
    label: "Overview",
    src: "/images/board-ui/overview.png",
    caption: "Connected chargers, message rates and the latest traffic.",
  },
  {
    key: "messages",
    label: "Messages",
    src: "/images/board-ui/message-view.png",
    caption:
      "Every OCPP frame as it arrives, filtered by action, direction and type.",
  },
  {
    key: "stations",
    label: "Stations",
    src: "/images/board-ui/station-connection.png",
    caption:
      "Each connected charger, its details, and commands you can send it.",
  },
  {
    key: "telemetry",
    label: "Telemetry",
    src: "/images/board-ui/telementry.png",
    caption: "Messages per second, latency and memory, charted live.",
  },
  {
    key: "security",
    label: "Security",
    src: "/images/board-ui/security.png",
    caption: "Failed logins, rate limits and policy violations as they happen.",
  },
] as const;

export function BoardScreens() {
  const [index, setIndex] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const screen = SCREENS[index] ?? SCREENS[0];

  const select = (next: number) => {
    const wrapped = (next + SCREENS.length) % SCREENS.length;
    setIndex(wrapped);
    tabs.current[wrapped]?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "ArrowRight") select(index + 1);
    if (event.key === "ArrowLeft") select(index - 1);
  };

  return (
    <div>
      <div
        role="tablist"
        aria-label="Board screens"
        className="flex flex-wrap gap-x-6 gap-y-2 border-b border-fd-border"
      >
        {SCREENS.map((s, i) => (
          <button
            key={s.key}
            ref={(node) => {
              tabs.current[i] = node;
            }}
            type="button"
            role="tab"
            id={`board-tab-${s.key}`}
            aria-selected={i === index}
            aria-controls="board-screen"
            tabIndex={i === index ? 0 : -1}
            onClick={() => setIndex(i)}
            onKeyDown={onKeyDown}
            className={cn(
              "-mb-px border-b-2 pb-3 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-fd-primary",
              i === index
                ? "border-fd-primary text-fd-foreground"
                : "border-transparent text-fd-muted-foreground hover:text-fd-foreground",
            )}
          >
            {s.label}
          </button>
        ))}
      </div>

      <figure
        id="board-screen"
        role="tabpanel"
        aria-labelledby={`board-tab-${screen.key}`}
        className="mt-6"
      >
        <div className="relative aspect-[1917/918] w-full overflow-hidden rounded-xl border border-fd-border bg-fd-card">
          <div key={screen.key} className="fade-in absolute inset-0">
            <Image
              src={screen.src}
              alt={`The ${screen.label} screen of ocpp-ws-board`}
              fill
              sizes="(min-width: 1152px) 1104px, 100vw"
              className="object-cover object-top"
            />
          </div>
        </div>
        <figcaption className="mt-3 text-sm text-fd-muted-foreground">
          {screen.caption}
        </figcaption>
      </figure>
    </div>
  );
}
