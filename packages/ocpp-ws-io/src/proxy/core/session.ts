import type { ProxyValue } from "./types.js";

/**
 * A generic interface for storing session state per connection/identity
 * across asynchronous OCPP messages.
 * E.g., mapping a numeric 1.6 transactionId to a 2.1 UUID string.
 */
export interface ISessionStore {
  /**
   * Set a key-value pair tied to a specific identity's session.
   */
  set(identity: string, key: string, value: ProxyValue): Promise<void>;

  /**
   * Retrieve a value tied to a specific identity's session.
   */
  get<T extends ProxyValue = ProxyValue>(
    identity: string,
    key: string,
  ): Promise<T | undefined>;

  /**
   * Delete a key tied to a specific identity's session.
   */
  delete(identity: string, key: string): Promise<void>;

  /**
   * Clear all session data for a specific identity (e.g. on disconnect).
   */
  clear(identity: string): Promise<void>;

  /**
   * Optional. The next 1.6 transaction id to give this charger. A store that
   * outlives the proxy (Redis INCR, a database sequence) keeps a restarted
   * proxy from giving a charger an id it already used. Without it, the core
   * preset counts up from the seconds since 2020-01-01 at start-up.
   */
  nextTransactionId?(identity: string): Promise<number>;
}

export class InMemorySessionStore implements ISessionStore {
  // Map<identity, Map<key, value>>
  private store: Map<string, Map<string, ProxyValue>> = new Map();

  public async set(
    identity: string,
    key: string,
    value: ProxyValue,
  ): Promise<void> {
    if (!this.store.has(identity)) {
      this.store.set(identity, new Map());
    }
    this.store.get(identity)!.set(key, value);
  }

  public async get<T extends ProxyValue = ProxyValue>(
    identity: string,
    key: string,
  ): Promise<T | undefined> {
    const session = this.store.get(identity);
    return session ? (session.get(key) as T) : undefined;
  }

  public async delete(identity: string, key: string): Promise<void> {
    const session = this.store.get(identity);
    if (session) {
      session.delete(key);
    }
  }

  public async clear(identity: string): Promise<void> {
    this.store.delete(identity);
  }
}
