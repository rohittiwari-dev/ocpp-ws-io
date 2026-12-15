import Link from "next/link";
import { SquareGrid } from "../square-grid";

const PATHS = [
  {
    title: "Build a CSMS",
    text: "A server that accepts chargers and answers their messages, step by step.",
    href: "/docs/ocpp-ws-io/quick-start",
  },
  {
    title: "Move from another library",
    text: "Guides for ocpp-rpc, ts-ocpp and ocpp-ts that list every difference, each one checked.",
    href: "/docs/ocpp-ws-io/migrating",
  },
  {
    title: "Run the examples",
    text: "A sample CSMS with simulated 1.6, 2.0.1 and 2.1 chargers. No database or broker needed.",
    href: "/docs/ocpp-ws-io/examples",
  },
  {
    title: "Upgrade to 3.2",
    text: "What changed since 3.1, who it affects and what to do. Node.js 22.12 is now required.",
    href: "/docs/ocpp-ws-io/upgrading-to-v3-2",
  },
] as const;

export function StartHere() {
  return (
    <section className="relative isolate overflow-hidden border-b border-fd-border">
      <SquareGrid className="[mask-image:radial-gradient(ellipse_80%_90%_at_50%_100%,black_20%,transparent_70%)]" />
      <div className="mx-auto max-w-6xl px-6 py-20">
        <h2 className="text-3xl font-semibold tracking-tight text-fd-foreground sm:text-4xl">
          Where to start
        </h2>
        <ul className="mt-10 grid gap-px overflow-hidden rounded-xl border border-fd-border bg-fd-border sm:grid-cols-2 lg:grid-cols-4">
          {PATHS.map((path) => (
            <li key={path.href} className="bg-fd-background">
              <Link
                href={path.href}
                className="group flex h-full flex-col p-6 transition-colors hover:bg-fd-accent/50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-fd-primary"
              >
                <span className="font-semibold text-fd-foreground group-hover:text-fd-primary">
                  {path.title}
                </span>
                <span className="mt-2 text-sm leading-relaxed text-fd-muted-foreground">
                  {path.text}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
