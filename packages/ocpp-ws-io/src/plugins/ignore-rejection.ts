/**
 * Settle what an app's broker client returned while the plugin closed it,
 * without letting a rejection out. The client may already be closed and there
 * is no one left to report to, but an unhandled rejection would reach the app.
 *
 * `returned` is whatever the app's client gave back (a trust boundary); a
 * value that is not a promise settles at once.
 */
export async function ignoreRejection(returned: unknown): Promise<void> {
  try {
    await returned;
  } catch {
    // Closing an already-closed client; nothing to do.
  }
}
