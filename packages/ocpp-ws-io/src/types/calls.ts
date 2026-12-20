/** Options of calls and of closing a connection. */

// ─── Call Options ────────────────────────────────────────────────

export interface CallOptions {
  /** Timeout in milliseconds for this specific call */
  timeoutMs?: number | undefined;
  /** Abort signal */
  signal?: AbortSignal | undefined;
  /**
   * Max retry attempts on TimeoutError (default: 0 = no retry).
   * Uses Full Jitter exponential backoff between retries.
   */
  retries?: number | undefined;
  /** Base delay in ms for exponential backoff between retries (default: 1000) */
  retryDelayMs?: number | undefined;
  /** Max delay cap in ms to prevent unbounded backoff (default: 30000) */
  retryMaxDelayMs?: number | undefined;
  /**
   * Idempotency key for deduplication. If provided, this value is used
   * as the OCPP messageId instead of generating a new random one.
   * Consumers can use the same key to guarantee exactly-once semantics
   * when retrying calls across reconnections.
   */
  idempotencyKey?: string | undefined;
}
/**
 * Options for `call()` with `noReply: true`: the CALL is
 * sent and the call resolves with `undefined` once the frame is written,
 * without waiting for the answer. The peer still answers, as OCPP-J requires;
 * that answer is dropped quietly while it can still arrive (`timeoutMs`,
 * default `callTimeoutMs`). The call waits its turn in the `callConcurrency`
 * queue and then frees it at once, so the next CALL can go out before this
 * one is answered, which OCPP-J §4.1.1 does not allow: use it only with peers
 * known to cope. No retries: there is no answer to retry on. For an OCPP 2.1
 * message defined as unconfirmed, use `send()` instead.
 */
export interface NoReplyCallOptions
  extends Omit<CallOptions, "retries" | "retryDelayMs" | "retryMaxDelayMs"> {
  noReply: true;
}
// ─── Close Options ───────────────────────────────────────────────

export interface CloseOptions {
  /**
   * WebSocket close code (default: 1000). A code the socket refuses becomes
   * 1000; in `BrowserOCPPClient` that is anything but 1000 and 3000-4999.
   */
  code?: number | undefined;
  /** Close reason. Past 123 UTF-8 bytes it is cut at a character boundary. */
  reason?: string | undefined;
  /**
   * Before closing, wait for this side's calls to be answered, and for the
   * answers to the peer's calls that handlers are working on to go out. The
   * second wait lasts at most `callTimeoutMs`; a handler still running then
   * has its `signal` aborted when the connection closes. A call that arrives
   * once `close()` has begun is not handled. A call that times out or is
   * aborted during the wait counts as answered. (default: true)
   */
  awaitPending?: boolean | undefined;
  /**
   * Drop the connection without waiting. Also ends a `close()` already in
   * progress: it stops that close waiting for pending calls, and both
   * promises resolve once the socket is gone.
   */
  force?: boolean | undefined;
  /**
   * A deadline for the close, in ms. Past it, what is still open is dropped
   * as `force` drops it: the wait for pending calls ends, and a socket still
   * waiting for the peer's close frame is terminated. On the server it drops
   * every connection; plugin hooks keep their own bound,
   * `pluginShutdownTimeoutMs`. A browser closes its socket when it completes
   * the close handshake, which a page cannot cut short.
   */
  timeoutMs?: number | undefined;
}

/**
 * How `server.disconnectClient()` closes a charger's connection, on this node
 * or on the node that holds it. Each field means what it means for
 * `close()`.
 */
export type DisconnectClientOptions = Pick<
  CloseOptions,
  "code" | "reason" | "awaitPending" | "force" | "timeoutMs"
>;
