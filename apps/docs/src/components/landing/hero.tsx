import { ArrowRight, Star } from "lucide-react";
import Link from "next/link";
import { getGithubStars, STAR_COUNT_FORMAT } from "@/lib/github-stars";
import { highlightCode } from "@/lib/highlight-code";
import { gitConfig } from "@/lib/layout.shared";
import { GithubIcon } from "../brand-icons";
import { SquareGrid } from "../square-grid";
import { CopyCommand } from "./copy-command";
import { HeroPanel, type RenderedVersion } from "./hero-panel";
import { HERO_VERSIONS } from "./hero-samples";

async function renderVersions(): Promise<RenderedVersion[]> {
  return Promise.all(
    HERO_VERSIONS.map(async (version) => ({
      protocol: version.protocol,
      label: version.label,
      note: version.note,
      ...(version.noAnswer ? { noAnswer: version.noAnswer } : {}),
      handler: await highlightCode(version.handler, "ts"),
      frames: await Promise.all(
        version.frames.map(async (frame) => ({
          direction: frame.direction,
          kind: frame.kind,
          code: await highlightCode(frame.json, "json"),
        })),
      ),
    })),
  );
}

export async function Hero() {
  const [versions, stars] = await Promise.all([
    renderVersions(),
    getGithubStars(),
  ]);

  return (
    <section className="relative isolate overflow-hidden border-b border-fd-border">
      <SquareGrid className="[mask-image:radial-gradient(ellipse_80%_75%_at_50%_0%,black_25%,transparent_75%)]" />
      <div className="mx-auto grid max-w-6xl gap-12 px-6 pt-16 pb-20 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-center lg:pt-24 lg:pb-28">
        <div>
          <h1 className="text-4xl font-bold leading-[1.1] tracking-tight text-fd-foreground sm:text-5xl">
            Build OCPP backends and chargers in TypeScript
          </h1>
          <p className="mt-6 max-w-[34rem] text-lg leading-relaxed text-fd-muted-foreground">
            ocpp-ws-io is a client and server for OCPP 1.6, 2.0.1 and 2.1. It
            takes care of framing, validation, security profiles and reconnects,
            so you write the handlers.
          </p>

          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              href="/docs/ocpp-ws-io/quick-start"
              className="group inline-flex h-11 items-center gap-2 rounded-lg bg-fd-primary px-5 text-sm font-semibold text-fd-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fd-primary"
            >
              Read the quick start
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
            </Link>
            <Link
              href={`https://github.com/${gitConfig.user}/${gitConfig.repo}`}
              className="group inline-flex h-11 items-stretch overflow-hidden rounded-lg border border-fd-border text-sm font-medium text-fd-foreground transition-colors hover:border-fd-primary/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fd-primary"
            >
              <span className="inline-flex items-center gap-2 px-4 transition-colors group-hover:bg-fd-accent">
                <GithubIcon className="h-4 w-4" />
                Star on GitHub
              </span>
              {stars === null ? null : (
                <span className="inline-flex items-center gap-1.5 border-s border-fd-border bg-fd-muted/50 px-3 tabular-nums text-fd-muted-foreground">
                  <Star
                    aria-hidden
                    className="h-3.5 w-3.5 fill-current text-fd-primary"
                  />
                  {STAR_COUNT_FORMAT.format(stars)}
                  <span className="sr-only"> stars</span>
                </span>
              )}
            </Link>
          </div>

          <div className="mt-8">
            <CopyCommand command="npm install ocpp-ws-io" />
          </div>
          <p className="mt-4 text-sm text-fd-muted-foreground">
            MIT licensed. Runs on Node.js 22.12 or later, Bun and Deno.
          </p>
        </div>

        <HeroPanel versions={versions} />
      </div>
    </section>
  );
}
