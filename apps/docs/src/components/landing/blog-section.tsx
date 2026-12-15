import Link from "next/link";
import { PostList, type PostSummary } from "@/components/blog/post-list";

export function BlogSection({ posts }: { posts: PostSummary[] }) {
  if (posts.length === 0) return null;

  return (
    <section>
      <div className="mx-auto max-w-6xl px-6 py-20">
        <div className="mb-8 flex flex-wrap items-baseline justify-between gap-4">
          <h2 className="text-2xl font-semibold tracking-tight text-fd-foreground">
            From the blog
          </h2>
          <Link
            href="/blog"
            className="text-sm font-medium text-fd-primary underline-offset-4 hover:underline"
          >
            All posts
          </Link>
        </div>
        <PostList posts={posts} />
      </div>
    </section>
  );
}
