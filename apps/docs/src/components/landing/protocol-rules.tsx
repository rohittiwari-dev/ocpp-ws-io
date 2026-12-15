import Link from "next/link";
import type { ReactNode } from "react";
import { FrameWire } from "./backdrops";

function Code({ children }: { children: ReactNode }) {
  return (
    <code className="rounded bg-fd-muted px-1 py-0.5 font-mono text-[0.85em] text-fd-foreground">
      {children}
    </code>
  );
}

const RULES: { rule: string; handled: ReactNode }[] = [
  {
    rule: "Message framing",
    handled: (
      <>
        CALL, CALLRESULT and CALLERROR on every version, plus SEND and
        CALLRESULTERROR on 2.1. A frame it cannot read is answered under message
        ID <Code>"-1"</Code>.
      </>
    ),
  },
  {
    rule: "One call at a time",
    handled: (
      <>
        Calls wait their turn and go out one by one, as OCPP-J expects. A call
        with no answer rejects after <Code>callTimeoutMs</Code>.
      </>
    ),
  },
  {
    rule: "Exactly one answer",
    handled: (
      <>
        A CALL that reuses the ID of one still in progress gets a CALLERROR, so
        its handler never runs twice. A handler that hangs is answered{" "}
        <Code>InternalError</Code> after <Code>handlerTimeoutMs</Code>.
      </>
    ),
  },
  {
    rule: "Schema validation",
    handled: (
      <>
        With <Code>strictMode</Code>, every message is checked against the OCA
        JSON schemas in both directions. A bad payload gets the version's own
        error code: <Code>FormationViolation</Code> on 1.6,{" "}
        <Code>FormatViolation</Code> on 2.0.1 and 2.1.
      </>
    ),
  },
  {
    rule: "Version negotiation",
    handled: (
      <>
        The server picks the first version both sides support. With none in
        common, it closes the connection with code 1002.
      </>
    ),
  },
  {
    rule: "Security profiles 0 to 3",
    handled: (
      <>
        Basic Auth, TLS and client certificates. The client refuses{" "}
        <Code>ws://</Code> for profiles 2 and 3, and the server can check that a
        client certificate belongs to the charger.
      </>
    ),
  },
  {
    rule: "Connection health",
    handled: (
      <>
        Pings every <Code>pingIntervalMs</Code> and drops a peer that stops
        answering. The client reconnects with backoff and random jitter. A
        second connection for the same charger replaces the first, or gets HTTP
        409 if you choose <Code>reject</Code>.
      </>
    ),
  },
  {
    rule: "Limits",
    handled: (
      <>
        Frames over 64 KB close the connection with code 1009. Rate limits and a
        cap on malformed messages apply per connection.
      </>
    ),
  },
];

export function ProtocolRules() {
  return (
    <section className="relative isolate overflow-hidden border-b border-fd-border">
      <FrameWire />
      <div className="mx-auto grid max-w-6xl gap-10 px-6 py-20 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] lg:py-28">
        <div className="lg:sticky lg:top-24 lg:self-start">
          <h2 className="text-3xl font-semibold tracking-tight text-fd-foreground sm:text-4xl">
            What it handles for you
          </h2>
          <p className="mt-4 leading-relaxed text-fd-muted-foreground">
            OCPP-J is a small protocol with many rules. These are the ones the
            library keeps, so your handlers only deal with charging.
          </p>
          <Link
            href="/docs/ocpp-ws-io/system-design"
            className="mt-6 inline-block text-sm font-medium text-fd-primary underline-offset-4 hover:underline"
          >
            How it works inside
          </Link>
        </div>

        <dl className="grid gap-x-10 sm:grid-cols-2">
          {RULES.map(({ rule, handled }) => (
            <div key={rule} className="border-t border-fd-border py-6">
              <dt className="font-medium text-fd-foreground">{rule}</dt>
              <dd className="mt-2 text-[0.9375rem] leading-relaxed text-fd-muted-foreground">
                {handled}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
