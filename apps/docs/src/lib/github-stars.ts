import { cacheLife } from "next/cache";
import { gitConfig } from "./layout.shared";

/** The one field read from GitHub's repository response. */
interface RepoStars {
  stargazers_count?: number;
}

/**
 * The repository's star count, or null when GitHub does not answer (offline build, rate limit).
 * Cached for an hour, so a build makes one request and a running server refreshes it hourly.
 */
export async function getGithubStars(): Promise<number | null> {
  "use cache";
  cacheLife("hours");
  try {
    const response = await fetch(
      `https://api.github.com/repos/${gitConfig.user}/${gitConfig.repo}`,
      { headers: { Accept: "application/vnd.github+json" } },
    );
    if (!response.ok) return null;
    const repo: RepoStars = await response.json();
    return typeof repo.stargazers_count === "number"
      ? repo.stargazers_count
      : null;
  } catch {
    return null;
  }
}

export const STAR_COUNT_FORMAT = new Intl.NumberFormat("en", {
  notation: "compact",
});
