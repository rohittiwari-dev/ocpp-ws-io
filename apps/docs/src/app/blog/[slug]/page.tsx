import { DocsBody } from "fumadocs-ui/layouts/docs/page";
import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { LLMCopyButton, ViewOptions } from "@/components/ai/page-actions";
import { POST_DATE_FORMAT } from "@/components/blog/post-list";
import { PostToc } from "@/components/blog/post-toc";
import { Footer } from "@/components/landing/footer";
import { blogSource, getRelatedDocs, getRelatedPosts } from "@/lib/blog";
import {
  createBlogPostingJsonLd,
  createBreadcrumbJsonLd,
  serializeJsonLd,
} from "@/lib/json-ld";
import { gitConfig } from "@/lib/layout.shared";
import { getMDXComponents } from "@/mdx-components";

const AVATAR_PX = 40;
export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const page = blogSource.getPage([slug]);

  if (!page) notFound();

  return {
    title: page.title,
    description: page.description,
    keywords: page.tags,
    alternates: {
      canonical: `https://ocpp-ws-io.rohittiwari.me${page.url}`,
    },
    openGraph: {
      title: page.title,
      description: page.description,
      type: "article",
      url: `https://ocpp-ws-io.rohittiwari.me${page.url}`,
      images: page.image ? [page.image] : undefined,
      publishedTime: new Date(page.date).toISOString(),
      authors: [page.author.name],
    },
    twitter: {
      card: "summary_large_image",
      title: page.title,
      description: page.description,
      images: page.image ? [page.image] : undefined,
      creator: page.author.twitter
        ? `@${page.author.twitter.split("/").pop()}`
        : undefined,
    },
  };
}

export function generateStaticParams() {
  return blogSource.generateParams();
}

type PostParams = Promise<{ slug: string }>;

/** The post reads its slug inside Suspense, so a click on any post link shows the page frame at once. */
export default function BlogPostPage({ params }: { params: PostParams }) {
  return (
    <Suspense fallback={<PostFallback />}>
      <Post params={params} />
    </Suspense>
  );
}

function PostFallback() {
  return (
    <main
      aria-hidden
      className="mx-auto flex max-w-6xl flex-col gap-4 px-6 pt-32 pb-20 lg:pt-36"
    >
      <div className="h-4 w-24 rounded bg-fd-muted/60" />
      <div className="mt-6 h-12 w-full max-w-2xl rounded-md bg-fd-muted" />
      <div className="h-6 w-full max-w-xl rounded-md bg-fd-muted/60" />
      <div className="mt-10 h-4 w-full max-w-3xl rounded bg-fd-muted/40" />
      <div className="h-4 w-full max-w-2xl rounded bg-fd-muted/40" />
    </main>
  );
}

async function Post({ params }: { params: PostParams }) {
  const { slug } = await params;
  const page = blogSource.getPage([slug]);

  if (!page) {
    notFound();
  }

  const MDX = page.body;
  const relatedPosts = getRelatedPosts(page.slug, page.tags);
  const relatedDocs = getRelatedDocs(page.tags);
  const published = new Date(page.date);
  const markdownUrl = `/llms.mdx${page.url}`;
  const githubUrl = `https://github.com/${gitConfig.user}/${gitConfig.repo}/blob/${gitConfig.branch}/apps/docs/content/blog/${page.info.path}`;

  const breadcrumbItems = [
    { name: "Blog", url: "/blog" },
    { name: page.title, url: page.url },
  ];

  const blogPostingJsonLd = createBlogPostingJsonLd({
    title: page.title,
    description: page.description,
    url: page.url,
    image: page.image,
    datePublished: new Date(page.date).toISOString(),
    dateModified: page.lastModified?.toISOString(),
    author: {
      name: page.author.name,
      url: page.author.twitter,
    },
    tags: page.tags,
    breadcrumbs: breadcrumbItems,
  });

  const breadcrumbsJsonLd = createBreadcrumbJsonLd(breadcrumbItems);

  return (
    <>
      <script
        type="application/ld+json"
        // biome-ignore lint/security/noDangerouslySetInnerHtml: structured data is serialized with HTML delimiters escaped
        dangerouslySetInnerHTML={{
          __html: serializeJsonLd([blogPostingJsonLd, breadcrumbsJsonLd]),
        }}
      />
      <main className="mx-auto w-full max-w-6xl px-6 pt-32 pb-20 lg:pt-36">
        <div className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_14rem] xl:gap-20">
          <article className="min-w-0 max-w-3xl">
            <Link
              href="/blog"
              className="inline-flex items-center gap-1.5 text-sm text-fd-muted-foreground transition-colors hover:text-fd-foreground"
            >
              <ArrowLeft className="size-4" aria-hidden />
              All posts
            </Link>

            <div className="mt-8 border-b border-fd-border pb-8">
              <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-fd-muted-foreground">
                <time dateTime={published.toISOString()}>
                  {POST_DATE_FORMAT.format(published)}
                </time>
                {page.tags.length > 0 ? (
                  <span>{page.tags.join(", ")}</span>
                ) : null}
              </p>
              <h1 className="mt-3 text-4xl font-semibold tracking-tight text-balance text-fd-foreground sm:text-5xl">
                {page.title}
              </h1>
              <p className="mt-4 text-lg leading-relaxed text-pretty text-fd-muted-foreground">
                {page.description}
              </p>
              <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <Image
                    src={page.author.avatar}
                    alt=""
                    width={AVATAR_PX}
                    height={AVATAR_PX}
                    className="size-10 rounded-full border border-fd-border object-cover"
                  />
                  <div className="text-sm">
                    <p className="font-medium text-fd-foreground">
                      {page.author.name}
                    </p>
                    {page.author.twitter ? (
                      <a
                        href={page.author.twitter}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-fd-muted-foreground hover:text-fd-primary"
                      >
                        @{page.author.twitter.split("/").pop()}
                      </a>
                    ) : null}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <LLMCopyButton markdownUrl={markdownUrl} />
                  <ViewOptions
                    markdownUrl={markdownUrl}
                    githubUrl={githubUrl}
                  />
                </div>
              </div>
            </div>

            <DocsBody className="mt-10">
              <MDX components={getMDXComponents()} />
            </DocsBody>

            {relatedPosts.length > 0 || relatedDocs.length > 0 ? (
              <div className="mt-16 grid gap-10 border-t border-fd-border pt-10 md:grid-cols-2">
                {relatedPosts.length > 0 ? (
                  <section aria-labelledby="more-posts">
                    <h2
                      id="more-posts"
                      className="text-sm font-semibold text-fd-foreground"
                    >
                      More posts
                    </h2>
                    <ul className="mt-4 space-y-4">
                      {relatedPosts.map((post) => (
                        <li key={post.url}>
                          <Link href={post.url} className="group block">
                            <span className="font-medium text-fd-foreground group-hover:text-fd-primary">
                              {post.title}
                            </span>
                            <time
                              dateTime={new Date(post.date).toISOString()}
                              className="mt-1 block text-sm text-fd-muted-foreground"
                            >
                              {POST_DATE_FORMAT.format(new Date(post.date))}
                            </time>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </section>
                ) : null}
                {relatedDocs.length > 0 ? (
                  <section aria-labelledby="related-docs">
                    <h2
                      id="related-docs"
                      className="text-sm font-semibold text-fd-foreground"
                    >
                      Related docs
                    </h2>
                    <ul className="mt-4 space-y-4">
                      {relatedDocs.map((doc) => (
                        <li key={doc.url}>
                          <Link href={doc.url} className="group block">
                            <span className="font-medium text-fd-foreground group-hover:text-fd-primary">
                              {doc.title}
                            </span>
                            {doc.description ? (
                              <span className="mt-1 block text-sm leading-relaxed text-fd-muted-foreground">
                                {doc.description}
                              </span>
                            ) : null}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </section>
                ) : null}
              </div>
            ) : null}
          </article>

          {page.toc.length > 0 ? (
            <div className="hidden lg:block">
              <PostToc toc={page.toc} />
            </div>
          ) : null}
        </div>
      </main>
      <Footer />
    </>
  );
}
