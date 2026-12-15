import Link from "next/link";
import { highlightCode } from "@/lib/highlight-code";
import { TelemetryTrace } from "./backdrops";
import { BoardScreens } from "./board-screens";

const SETUP = `import { expressAdapter } from "ocpp-ws-board";

const { handler, plugin } = expressAdapter({
  basePath: "/board",
  auth: { mode: "token", token: process.env.BOARD_TOKEN! },
});

server.plugin(plugin);
app.use("/board", handler);`;

export async function BoardShowcase() {
  const setup = await highlightCode(SETUP, "ts");

  return (
    <section className="relative isolate overflow-hidden border-b border-fd-border">
      <TelemetryTrace />
      <div className="mx-auto max-w-6xl px-6 py-20 lg:py-28">
        <div className="max-w-2xl">
          <h2 className="text-3xl font-semibold tracking-tight text-fd-foreground sm:text-4xl">
            See what your chargers are doing
          </h2>
          <p className="mt-4 leading-relaxed text-fd-muted-foreground">
            ocpp-ws-board is a dashboard that plugs into your OCPPServer. It
            shows who is connected, every message, live telemetry and security
            events, without another service to run.
          </p>
        </div>

        <div className="mt-10">
          <BoardScreens />
        </div>

        <div className="mt-14 grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-start">
          <div>
            <h3 className="text-lg font-semibold text-fd-foreground">
              Add it in a few lines
            </h3>
            <p className="mt-3 leading-relaxed text-fd-muted-foreground">
              Register the board as a plugin next to your own handlers, and
              mount its page on Express, Hono or NestJS. Sign-in takes a token,
              a username and password, or your own check. Set{" "}
              <code>commandsEnabled: false</code> for a read-only board.
            </p>
            <Link
              href="/docs/ocpp-ws-board"
              className="mt-5 inline-block text-sm font-medium text-fd-primary underline-offset-4 hover:underline"
            >
              Set up the board
            </Link>
          </div>
          <div className="overflow-x-auto rounded-xl border border-fd-border bg-fd-card px-5 py-4 font-mono text-[13px] leading-6 [&_pre]:bg-transparent! [&_.shiki]:[--padding-left:0px] [&_.shiki]:[--padding-right:0px]">
            {setup}
          </div>
        </div>
      </div>
    </section>
  );
}
