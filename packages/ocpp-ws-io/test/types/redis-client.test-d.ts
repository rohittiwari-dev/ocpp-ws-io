import { createDriver, RedisAdapter, type RedisLikeClient } from "../../src/adapters/redis/index.js";

// RD1: RedisAdapter takes a client that has the commands it sends.

declare const pubSubOnly: {
  publish(channel: string, message: string): Promise<number>;
  subscribe(channel: string): Promise<void>;
  unsubscribe(channel: string): Promise<void>;
};

export function onlyPubSub() {
  // @ts-expect-error the adapter also sends get, set, del, xadd and pipelines
  new RedisAdapter({ pubClient: pubSubOnly, subClient: pubSubOnly });
  // @ts-expect-error the same for a driver built by hand
  createDriver(pubSubOnly, pubSubOnly);
}

export function wholeClient(client: RedisLikeClient) {
  new RedisAdapter({ pubClient: client, subClient: client, blockingClient: client });
  createDriver(client, client);
}
