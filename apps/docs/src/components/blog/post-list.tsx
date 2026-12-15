import Link from "next/link";

export type PostSummary = {
  title: string;
  description: string;
  url: string;
  date: string | Date;
  tags?: string[];
};

export const POST_DATE_FORMAT = new Intl.DateTimeFormat("en", {
  year: "numeric",
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

export function PostList({
  posts,
  showTags = false,
}: {
  posts: PostSummary[];
  showTags?: boolean;
}) {
  return (
    <ul className="divide-y divide-fd-border border-y border-fd-border">
      {posts.map((post) => {
        const date = new Date(post.date);
        return (
          <li key={post.url}>
            <Link
              href={post.url}
              className="group grid gap-1 py-5 focus-visible:outline-2 focus-visible:outline-fd-primary sm:grid-cols-[9rem_minmax(0,1fr)] sm:gap-6"
            >
              <time
                dateTime={date.toISOString()}
                className="text-sm text-fd-muted-foreground tabular-nums"
              >
                {POST_DATE_FORMAT.format(date)}
              </time>
              <span>
                <span className="font-medium text-fd-foreground group-hover:text-fd-primary">
                  {post.title}
                </span>
                {post.description ? (
                  <span className="mt-1 block text-sm leading-relaxed text-fd-muted-foreground">
                    {post.description}
                  </span>
                ) : null}
                {showTags && post.tags && post.tags.length > 0 ? (
                  <span className="mt-2 block text-xs text-fd-muted-foreground/80">
                    {post.tags.join(", ")}
                  </span>
                ) : null}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
