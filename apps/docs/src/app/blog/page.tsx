import type { Metadata } from "next";
import { PostList } from "@/components/blog/post-list";
import { Footer } from "@/components/landing/footer";
import { SquareGrid } from "@/components/square-grid";
import { blogSource } from "@/lib/blog";

export const metadata: Metadata = {
  title: "Blog",
  description:
    "Latest updates, guides, and deep dives into OCPP and EV charging infrastructure.",
  keywords: [
    "OCPP blog",
    "EV charging tutorial",
    "CSMS guides",
    "ocpp-ws-io updates",
    "Node.js OCPP",
  ],
  openGraph: {
    title: "Blog | OCPP WS IO",
    description:
      "Latest updates, guides, and deep dives into OCPP and EV charging infrastructure.",
    url: "https://ocpp-ws-io.rohittiwari.me/blog",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Blog | OCPP WS IO",
    description:
      "Latest updates, guides, and deep dives into OCPP and EV charging infrastructure.",
  },
  alternates: {
    canonical: "/blog",
  },
};

export default function BlogPage() {
  const posts = [...blogSource.getPages()].sort(
    (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
  );

  return (
    <>
      <main>
        <section className="relative isolate overflow-hidden border-b border-fd-border">
          <SquareGrid className="[mask-image:radial-gradient(ellipse_70%_100%_at_70%_0%,black_20%,transparent_75%)]" />
          <div className="mx-auto max-w-6xl px-6 pt-32 pb-14 lg:pt-40">
            <h1 className="text-4xl font-semibold tracking-tight text-fd-foreground sm:text-5xl">
              Blog
            </h1>
            <p className="mt-4 max-w-2xl text-lg leading-relaxed text-fd-muted-foreground">
              Guides to OCPP 1.6 and 2.0.1, security profiles, and building a
              charging backend with ocpp-ws-io.
            </p>
          </div>
        </section>
        <div className="mx-auto max-w-6xl px-6 py-14">
          <PostList posts={posts} showTags />
        </div>
      </main>
      <Footer />
    </>
  );
}
