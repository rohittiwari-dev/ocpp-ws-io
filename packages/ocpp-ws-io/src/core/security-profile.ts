import { SecurityProfile } from "../types/protocol.js";

const PROFILES: ReadonlySet<number> = new Set([
  SecurityProfile.NONE,
  SecurityProfile.BASIC_AUTH,
  SecurityProfile.TLS_BASIC_AUTH,
  SecurityProfile.TLS_CLIENT_CERT,
]);

/**
 * Refuse a `securityProfile` that is not one of the four (report L3). From an
 * environment variable it can arrive as the string "3", which skipped the
 * profile 3 certificate check; 4 or 2.5 fell through to no TLS at all.
 */
export function assertSecurityProfileValue(
  profile: SecurityProfile | undefined,
): void {
  if (profile === undefined || PROFILES.has(profile)) return;
  const shown =
    typeof profile === "number" ? String(profile) : JSON.stringify(profile);
  throw new Error(
    `securityProfile must be 0, 1, 2 or 3 (SecurityProfile), got ${shown}`,
  );
}
