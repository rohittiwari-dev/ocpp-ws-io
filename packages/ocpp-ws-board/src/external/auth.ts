import { createHash, timingSafeEqual } from "node:crypto";
import type {
  AuthResult,
  BoardAuthConfig,
  BoardUser,
  LoginCredentials,
  SessionInfo,
} from "./types.js";

/** How long a board session lasts by default: 24 hours. */
const DEFAULT_TTL_MS = 86_400_000;
/** Sign-ins kept at once; past this, a new sign-in is refused. */
const MAX_SESSIONS = 10_000;

function digest(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

/**
 * Whether `given` matches `expected`, in a time that does not depend on where
 * they differ. Hashing first gives both sides 32 bytes, so the length of the
 * guess leaks nothing either. The digest is never stored, so this is not
 * password hashing and needs no slow hash.
 */
function sameSecret(given: string | undefined, expected: string): boolean {
  return timingSafeEqual(digest(given ?? ""), digest(expected));
}

/** An empty secret would let an empty login in, so the board refuses to start. */
function requireSecret(value: string, name: "token" | "password"): void {
  if (typeof value !== "string" || value === "")
    throw new TypeError(
      `auth.${name} must be a non-empty string; an empty one lets anyone sign in`,
    );
}

type Check = (creds: LoginCredentials) => AuthResult | Promise<AuthResult>;

/** How the configured mode decides a sign-in. */
function checkFor(config: BoardAuthConfig): Check {
  if (config.mode === "token") {
    requireSecret(config.token, "token");
    return (creds) =>
      sameSecret(creds.token, config.token) ? { name: "Admin" } : false;
  }
  if (config.mode === "credentials") {
    requireSecret(config.password, "password");
    // Both fields are compared on every attempt, so the time taken does not
    // tell a wrong username from a wrong password.
    return (creds) => {
      const usernameMatches = sameSecret(creds.username, config.username);
      const passwordMatches = sameSecret(creds.password, config.password);
      return usernameMatches && passwordMatches
        ? { name: config.username }
        : false;
    };
  }
  if (config.mode === "custom") return config.validate;
  return () => ({ name: "dev" });
}

export function createAuthLayer(config: BoardAuthConfig) {
  const check = checkFor(config);
  const sessions = new Map<string, SessionInfo>();
  const ttl =
    config.mode !== "none" ? (config.sessionTtlMs ?? DEFAULT_TTL_MS) : 0;

  async function authenticate(
    creds: LoginCredentials,
  ): Promise<BoardUser | false> {
    const result = await check(creds);
    if (!result) return false;
    return {
      ...(result.id === undefined ? {} : { id: result.id }),
      name: result.name,
      // `validate` is user code: an unexpected role signs in as a viewer.
      role:
        result.role === undefined || result.role === "operator"
          ? "operator"
          : "viewer",
    };
  }

  function createSession(user: BoardUser): string {
    const id = crypto.randomUUID();
    const now = Date.now();
    [...sessions]
      .filter(([, session]) => session.expiresAt <= now)
      .forEach(([key]) => sessions.delete(key));
    if (sessions.size >= MAX_SESSIONS)
      throw new Error("Board session capacity reached");
    sessions.set(id, {
      user,
      expiresAt: Date.now() + ttl,
    });
    return id;
  }

  function getSession(sessionId: string): SessionInfo | null {
    const s = sessions.get(sessionId);
    if (!s) return null;
    if (Date.now() > s.expiresAt) {
      sessions.delete(sessionId);
      return null;
    }
    return s;
  }

  function destroySession(sessionId: string): void {
    sessions.delete(sessionId);
  }

  function getAuthMode(): string {
    return config.mode === "none" ? "disabled" : config.mode;
  }

  function requiresAuth(): boolean {
    return config.mode !== "none";
  }

  return {
    cleanup: () => sessions.clear(),
    authenticate,
    createSession,
    getSession,
    destroySession,
    getAuthMode,
    requiresAuth,
  };
}

// ─── Cookie Helpers ───────────────────────────────────────────────

export function parseSessionCookie(
  cookieHeader: string | null | undefined,
): string | null {
  if (!cookieHeader) return null;
  // The board-session cookie's value. Matches "board-session=abc" and
  // "theme=dark; board-session=abc"; rejects "myboard-session=abc".
  // https://regex101.com/?regex=(%3F%3A%5E%7C%3B%5Cs*)board-session%3D(%5B%5E%3B%5D%2B)&testString=board-session%3Dabc%0Atheme%3Ddark%3B%20board-session%3Dabc%0Amyboard-session%3Dabc&flags=gm&flavor=javascript
  const match = cookieHeader.match(/(?:^|;\s*)board-session=([^;]+)/);
  return match?.[1] ?? null;
}

/** A day, in seconds: how long a board session cookie lasts. */
const SESSION_MAX_AGE_SECONDS = 86400;

/**
 * The cookie attributes. Secure when the board is served over https, so the
 * browser never sends the session over plain HTTP.
 */
function cookieAttributes(secure: boolean): string {
  return `Path=/; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;
}

export function sessionCookieHeader(
  sessionId: string,
  secure: boolean,
  maxAge = SESSION_MAX_AGE_SECONDS,
): string {
  return `board-session=${sessionId}; ${cookieAttributes(secure)}; Max-Age=${maxAge}`;
}

export function clearSessionCookieHeader(secure: boolean): string {
  return `board-session=; ${cookieAttributes(secure)}; Max-Age=0`;
}
