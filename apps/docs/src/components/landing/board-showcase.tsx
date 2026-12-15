"use client";

import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useState } from "react";

const SCREENS = [
  {
    key: "overview",
    label: "Overview",
    src: "/images/board-ui/overview.png",
    caption: "Connected stations, message rates and the latest traffic.",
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
      "Each connected charger with its details, and commands you can send it.",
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

type ScreenKey = (typeof SCREENS)[number]["key"];

const RISE_OFFSET_PX = 16;
const SWAP_FADE_S = 0.2;

const REVEAL = {
  initial: { opacity: 0, y: RISE_OFFSET_PX },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true },
} as const;

const FACTS = [
  "Attach it with server.plugin(), next to your own handlers.",
  "Protect it with a token, a password or your own check.",
  "Mount it on Express, Hono or NestJS, or serve it on its own port.",
] as const;

const SNIPPET = `import { expressAdapter } from "ocpp-ws-board";

const { handler, plugin } = expressAdapter({
  basePath: "/board",
  auth: { mode: "token", token: process.env.BOARD_TOKEN! },
});

server.plugin(plugin);
app.use("/board", handler);`;

export function BoardShowcase() {
  const [active, setActive] = useState<ScreenKey>("overview");
  const screen = SCREENS.find((s) => s.key === active) ?? SCREENS[0];

  return (
    <section className="relative py-28 overflow-hidden border-t border-fd-border/50">
      <div className="container max-w-7xl mx-auto px-4 relative z-10">
        <div className="text-center mb-12">
          <motion.div
            {...REVEAL}
            className="mb-4 inline-flex items-center gap-2 rounded-full border border-blue-500/20 bg-blue-500/8 px-4 py-1.5 text-xs font-semibold text-blue-400"
          >
            ocpp-ws-board
          </motion.div>
          <motion.h2
            {...REVEAL}
            className="text-4xl font-extrabold tracking-tight text-fd-foreground sm:text-5xl mb-4"
          >
            See what your chargers are doing
          </motion.h2>
          <motion.p
            {...REVEAL}
            className="mx-auto max-w-2xl text-lg text-fd-muted-foreground"
          >
            The monitoring board plugs into your OCPPServer. It shows live
            connections, messages, telemetry and security events, with no extra
            service to run.
          </motion.p>
        </div>

        <div
          role="tablist"
          aria-label="Board screens"
          className="mb-6 flex flex-wrap justify-center gap-2"
        >
          {SCREENS.map((s) => {
            const selected = s.key === active;
            return (
              <button
                key={s.key}
                type="button"
                role="tab"
                id={`board-tab-${s.key}`}
                aria-selected={selected}
                aria-controls="board-screen"
                onClick={() => setActive(s.key)}
                className={`rounded-full border px-4 py-1.5 text-sm font-medium transition-colors ${
                  selected
                    ? "border-blue-500/40 bg-blue-500/10 text-blue-400"
                    : "border-fd-border bg-fd-card text-fd-muted-foreground hover:text-fd-foreground"
                }`}
              >
                {s.label}
              </button>
            );
          })}
        </div>

        <div
          id="board-screen"
          role="tabpanel"
          aria-labelledby={`board-tab-${screen.key}`}
          className="overflow-hidden rounded-2xl border border-fd-border bg-fd-card shadow-2xl shadow-blue-500/5"
        >
          <div className="flex items-center gap-2 border-b border-fd-border px-4 py-2.5">
            <span className="h-2.5 w-2.5 rounded-full bg-red-400/60" />
            <span className="h-2.5 w-2.5 rounded-full bg-yellow-400/60" />
            <span className="h-2.5 w-2.5 rounded-full bg-green-400/60" />
            <span className="ml-3 font-mono text-xs text-fd-muted-foreground">
              localhost:9000/board
            </span>
          </div>
          <AnimatePresence mode="wait">
            <motion.div
              key={screen.key}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: SWAP_FADE_S }}
            >
              <div className="relative aspect-[1917/918] w-full">
                <Image
                  src={screen.src}
                  alt={`ocpp-ws-board ${screen.label} screen`}
                  fill
                  sizes="(min-width: 1280px) 1216px, 100vw"
                  className="object-cover object-top"
                  priority={screen.key === "overview"}
                />
              </div>
            </motion.div>
          </AnimatePresence>
        </div>
        <p className="mt-4 text-center text-sm text-fd-muted-foreground">
          {screen.caption}
        </p>

        <div className="mt-14 grid gap-8 lg:grid-cols-2 lg:items-center">
          <div>
            <ul className="space-y-3">
              {FACTS.map((fact) => (
                <li
                  key={fact}
                  className="flex gap-3 text-fd-muted-foreground leading-relaxed"
                >
                  <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-blue-400" />
                  {fact}
                </li>
              ))}
            </ul>
            <Link
              href="/docs/ocpp-ws-board"
              className="group mt-8 inline-flex h-11 items-center gap-2 rounded-full bg-fd-foreground px-6 text-sm font-semibold text-fd-background transition-opacity hover:opacity-90"
            >
              Set up the board
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </Link>
          </div>
          <pre className="overflow-x-auto rounded-2xl border border-fd-border bg-[#0d1117] p-6 font-mono text-[13px] leading-6 text-[#e6edf3]">
            {SNIPPET}
          </pre>
        </div>
      </div>
    </section>
  );
}
