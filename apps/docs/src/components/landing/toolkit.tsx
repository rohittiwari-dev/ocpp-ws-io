import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { type CodeLang, highlightCode } from "@/lib/highlight-code";
import { LoadBars } from "./backdrops";

interface Tool {
  problem: string;
  answer: string;
  link: { label: string; href: string };
  code?: { lang: CodeLang; source: string };
}

const TOOLS: Tool[] = [
  {
    problem: "Some chargers only speak 1.6",
    answer:
      "Put the protocol proxy in front of them. It translates calls, answers and errors between 1.6 and your 2.1 CSMS, and keeps transactions across reconnects.",
    link: { label: "Protocol proxy", href: "/docs/protocol-proxy" },
    code: {
      lang: "ts",
      source: `import { OCPPProtocolProxy, OcppWsIoAdapter, presets } from "ocpp-ws-io/proxy";

const proxy = new OCPPProtocolProxy({
  upstreamEndpoint: "wss://csms.example.com/ocpp",
  upstreamProtocol: "ocpp2.1",
});
proxy.translate(presets.ocpp16_to_ocpp21);
await proxy.listenOnAdapter(
  new OcppWsIoAdapter({ port: 9001, protocols: ["ocpp1.6"] }),
);`,
    },
  },
  {
    problem: "One grid connection, many chargers",
    answer:
      "The smart charge engine splits the site's limit across active sessions, by equal share, priority or time of use. You send each charger its profile.",
    link: { label: "Smart charging", href: "/docs/smart-charge-engine" },
    code: {
      lang: "ts",
      source: `import { SmartChargingEngine, Strategies } from "ocpp-ws-io/smart-charge";
import { buildOcpp16Profile } from "ocpp-ws-io/smart-charge/builders";

const engine = new SmartChargingEngine({
  siteId: "depot-1",
  maxGridPowerKw: 150,
  algorithm: Strategies.EQUAL_SHARE,
  dispatcher: async ({ clientId, connectorId, sessionProfile }) => {
    await sendProfile(clientId, connectorId, buildOcpp16Profile(sessionProfile));
  },
});`,
    },
  },
  {
    problem: "No charger on your desk",
    answer:
      "The ocpp CLI simulates chargers, load-tests and benchmarks your server, fuzzes it with bad frames and runs protocol checks.",
    link: { label: "The ocpp CLI", href: "/docs/cli" },
    code: {
      lang: "bash",
      source: `# One charger that connects to your CSMS
npx ocpp-ws-io simulate --identity CP-001 --endpoint ws://localhost:3000/ocpp

# A thousand of them
npx ocpp-ws-io load-test --clients 1000 --ramp-up 20 --endpoint ws://localhost:3000/ocpp

# Protocol checks, written up as Markdown
npx ocpp-ws-io test --endpoint ws://localhost:3000/ocpp --suite rpc --report md`,
    },
  },
  {
    problem: "Try it before you write code",
    answer:
      "The simulator is a charge point in your browser. Point it at any CSMS, run a charging session and read every frame.",
    link: { label: "Open the simulator", href: "https://ocpp.rohittiwari.me" },
  },
];

const CODE_CLASS =
  "overflow-x-auto rounded-xl border border-fd-border bg-fd-card px-5 py-4 font-mono text-[12.5px] leading-6 [&_pre]:bg-transparent! [&_.shiki]:[--padding-left:0px] [&_.shiki]:[--padding-right:0px]";

function SimulatorShot() {
  return (
    <div className="relative aspect-[1908/904] overflow-hidden rounded-xl border border-fd-border bg-fd-card">
      <Image
        src="/images/simulator-ui.png"
        alt="The OCPP simulator running a charging session in the browser"
        fill
        sizes="(min-width: 1152px) 728px, 100vw"
        className="object-cover object-top"
      />
    </div>
  );
}

export async function Toolkit() {
  const rendered: { tool: Tool; visual: ReactNode }[] = await Promise.all(
    TOOLS.map(async (tool) => ({
      tool,
      visual: tool.code ? (
        <div className={CODE_CLASS}>
          {await highlightCode(tool.code.source, tool.code.lang)}
        </div>
      ) : (
        <SimulatorShot />
      ),
    })),
  );

  return (
    <section className="relative isolate border-b border-fd-border">
      <div className="relative mx-auto max-w-6xl px-6 py-20 lg:py-28">
        <LoadBars />
        <div className="max-w-2xl">
          <h2 className="text-3xl font-semibold tracking-tight text-fd-foreground sm:text-4xl">
            The rest of the toolkit
          </h2>
          <p className="mt-4 leading-relaxed text-fd-muted-foreground">
            The proxy, smart charging and the CLI ship inside ocpp-ws-io. Each
            one works on its own.
          </p>
        </div>

        <div className="mt-12 space-y-16">
          {rendered.map(({ tool, visual }) => (
            <article
              key={tool.problem}
              className="grid gap-6 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] lg:gap-12"
            >
              <div>
                <h3 className="text-xl font-semibold text-fd-foreground">
                  {tool.problem}
                </h3>
                <p className="mt-3 leading-relaxed text-fd-muted-foreground">
                  {tool.answer}
                </p>
                <Link
                  href={tool.link.href}
                  className="mt-4 inline-block text-sm font-medium text-fd-primary underline-offset-4 hover:underline"
                >
                  {tool.link.label}
                </Link>
              </div>
              <div className="min-w-0">{visual}</div>
            </article>
          ))}
        </div>

        <p className="mt-16 text-sm text-fd-muted-foreground">
          The logs come from{" "}
          <Link
            href="/docs/voltlog-io"
            className="font-medium text-fd-foreground underline underline-offset-4"
          >
            voltlog-io
          </Link>
          , which you can use in your own code too.{" "}
          <Link
            href="/docs/packages"
            className="font-medium text-fd-foreground underline underline-offset-4"
          >
            See every package
          </Link>
          .
        </p>
      </div>
    </section>
  );
}
