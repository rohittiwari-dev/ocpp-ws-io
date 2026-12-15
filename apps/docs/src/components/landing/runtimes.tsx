import Link from "next/link";
import { NodeDots } from "./backdrops";

const TARGETS = [
  { name: "Express", href: "/docs/ocpp-ws-io/frameworks/express" },
  { name: "Fastify", href: "/docs/ocpp-ws-io/frameworks/fastify" },
  { name: "NestJS", href: "/docs/ocpp-ws-io/frameworks/nestjs" },
  { name: "Hono", href: "/docs/ocpp-ws-io/frameworks/hono" },
  { name: "Bun and Deno", href: "/docs/ocpp-ws-io/frameworks/bun-deno" },
  { name: "Redis clustering", href: "/docs/ocpp-ws-io/clustering" },
  { name: "Browser client", href: "/docs/ocpp-ws-io/browser-client" },
] as const;

export function Runtimes() {
  return (
    <section className="relative isolate overflow-hidden border-b border-fd-border">
      <NodeDots />
      <div className="mx-auto max-w-6xl px-6 py-16">
        <h2 className="text-2xl font-semibold tracking-tight text-fd-foreground">
          Runs in the server you already have
        </h2>
        <p className="mt-3 max-w-2xl leading-relaxed text-fd-muted-foreground">
          Attach it to your framework or to a plain <code>node:http</code>{" "}
          server. Add the Redis adapter to run several nodes behind a load
          balancer, and a call still reaches its charger on whichever node holds
          it.
        </p>
        <ul className="mt-8 flex flex-wrap gap-2">
          {TARGETS.map((target) => (
            <li key={target.name}>
              <Link
                href={target.href}
                className="inline-flex rounded-lg border border-fd-border bg-fd-background px-4 py-2 text-sm font-medium text-fd-foreground transition-colors hover:border-fd-primary hover:text-fd-primary focus-visible:outline-2 focus-visible:outline-fd-primary"
              >
                {target.name}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
