import type {
  AuthResult,
  BoardAuthConfig,
  BoardUser,
  LoginCredentials,
  SessionInfo,
} from "./types.js";

const DEFAULT_TTL = 24 * 60 * 60 * 1000; // 24 hours

export function createAuthLayer(config: BoardAuthConfig) {
  const sessions = new Map<string, SessionInfo>();
  const ttl = config.mode !== "none" ? (config.sessionTtlMs ?? DEFAULT_TTL) : 0;

  async function check(creds: LoginCredentials): Promise<AuthResult> {
    switch (config.mode) {
      case "token":
        return creds.token === config.token ? { name: "Admin" } : false;

      case "credentials":
        return creds.username === config.username &&
          creds.password === config.password
          ? { name: creds.username }
          : false;

      case "custom":
        return config.validate(creds);

      case "none":
        return { name: "dev" };
    }
  }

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
    for (const [key, session] of sessions)
      if (session.expiresAt <= Date.now()) sessions.delete(key);
    if (sessions.size >= 10000)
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
