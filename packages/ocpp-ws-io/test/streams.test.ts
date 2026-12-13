import { describe, test, expect, afterAll, beforeAll } from "vitest";
import RedisMock from "ioredis-mock";
// @ts-ignore
import Redis from "ioredis";
import { RedisAdapter } from "../src/adapters/redis";

// Mock the Redis class for the tests
const RedisConstructor = RedisMock as unknown as typeof Redis;

describe("Redis Streams delivery", () => {
  let pub: Redis;
  let sub: Redis;
  let blocking: Redis;
  let sender: Redis;

  beforeAll(() => {
    pub = new RedisConstructor();
    sub = new RedisConstructor();
    blocking = new RedisConstructor();
    sender = new RedisConstructor();
  });

  afterAll(async () => {
    // Adapter disconnects pub/sub/blocking.
    // We only need to cleanup sender or check if others are open.
    if (sender.status === "ready") await sender.quit();
    // Ensure others are closed if test failed before adapter.disconnect
    try {
      if (pub.status === "ready") await pub.quit();
    } catch {}
    try {
      if (sub.status === "ready") await sub.quit();
    } catch {}
    try {
      if (blocking.status === "ready") await blocking.quit();
    } catch {}
  });

  // A new reader starts after the newest entry, so entries written before a
  // node subscribes are not delivered (report H2; tested with Redis stream
  // semantics in audit-3-1-2.test.ts). ioredis-mock's XREAD also returns the
  // entry at the ID it is given, which Redis does not, so this test checks
  // live delivery through the ioredis driver only.
  test("delivers entries written after the node subscribes", async () => {
    const nodeId = "node-persistent-1";
    const streamKey = `ocpp-ws-io:ocpp:node:${nodeId}`;

    await sender.del(streamKey);
    await sender.xadd(
      streamKey,
      "*",
      "message",
      JSON.stringify({ type: "test", data: "before" }),
    );

    const adapter = new RedisAdapter({
      pubClient: pub,
      subClient: sub,
      blockingClient: blocking,
      prefix: "ocpp-ws-io:",
    });

    const receivedMessages: unknown[] = [];
    await adapter.subscribe(`ocpp:node:${nodeId}`, (data) => {
      receivedMessages.push(data);
    });

    await new Promise((resolve) => setTimeout(resolve, 2000));
    await sender.xadd(
      streamKey,
      "*",
      "message",
      JSON.stringify({ type: "test", data: "hello-live" }),
    );
    await new Promise((resolve) => setTimeout(resolve, 1000));

    const liveMsg = receivedMessages.find((m: any) => m.data === "hello-live");
    expect(liveMsg).toBeDefined();

    await adapter.disconnect();
  }, 10000);
});
