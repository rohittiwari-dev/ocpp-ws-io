import { once } from "node:events";
import type { ServerResponse } from "node:http";
import type { BoardIncomingMessage } from "../../types/operations.js";
import { createBoard, normalizeBasePath } from "../board.js";
import type { BoardOptions } from "../types.js";

/**
 * The URL as the board's routes see it, without `basePath`. Express removes
 * the path a handler is mounted at and keeps it in `req.baseUrl`, so only the
 * part of `basePath` after that is removed here. A `node:http` server passes
 * the whole URL.
 */
function boardUrl(req: BoardIncomingMessage, basePath: string): string {
  const url = req.url ?? "/";
  const mount = req.baseUrl ?? "";
  const prefix = basePath.startsWith(mount) ? basePath.slice(mount.length) : "";
  if (!prefix.startsWith("/") || !url.startsWith(prefix)) return url;
  const rest = url.slice(prefix.length);
  // "/board", "/board?x" and "/board/x" are under "/board"; "/boardroom" is not.
  if (rest === "" || rest.startsWith("?")) return `/${rest}`;
  return rest.startsWith("/") ? rest : url;
}

/**
 * Express middleware, or a `node:http` request handler. Set `basePath` to
 * the path the board is served under; the handler works whether Express
 * mounts it there (`app.use(basePath, handler)`) or it gets the whole URL.
 */
export function expressAdapter(options: BoardOptions) {
  const board = createBoard(options);
  const basePath = normalizeBasePath(options.basePath);
  const handler = async (req: BoardIncomingMessage, res: ServerResponse) => {
    try {
      const headers = new Headers();
      for (const [name, value] of Object.entries(req.headers)) {
        if (Array.isArray(value))
          for (const item of value) headers.append(name, item);
        else if (value !== undefined) headers.set(name, value);
      }
      const origin = `${"encrypted" in req.socket && req.socket.encrypted ? "https" : "http"}://${req.headers.host ?? "localhost"}`;
      let body: string | undefined;
      if (req.method !== "GET" && req.method !== "HEAD") {
        if (req.body !== undefined) {
          const encoded = JSON.stringify(req.body);
          if (Buffer.byteLength(encoded) > 1048576) {
            res.statusCode = 413;
            res.end("Request body too large");
            return;
          }
          body = encoded;
        } else {
          const chunks: Buffer[] = [];
          let length = 0;
          for await (const chunk of req) {
            const buffer = Buffer.isBuffer(chunk)
              ? chunk
              : Buffer.from(String(chunk));
            length += buffer.length;
            if (length > 1048576) {
              res.statusCode = 413;
              res.end("Request body too large");
              return;
            }
            chunks.push(buffer);
          }
          body = Buffer.concat(chunks).toString("utf-8");
        }
      }
      const request = new Request(new URL(boardUrl(req, basePath), origin), {
        method: req.method,
        headers,
        body,
      });
      const response = await board.app.fetch(request);
      res.statusCode = response.status;
      response.headers.forEach((value, name) => res.setHeader(name, value));
      if (!response.body) {
        res.end();
        return;
      }
      const reader = response.body.getReader();
      const abort = () => {
        void reader.cancel().catch(() => {});
      };
      res.once("close", abort);
      try {
        while (!res.destroyed) {
          const { done, value } = await reader.read();
          if (done) break;
          if (!res.write(value)) {
            const abortWait = new AbortController();
            try {
              await Promise.race([
                once(res, "drain", { signal: abortWait.signal }),
                once(res, "close", { signal: abortWait.signal }),
              ]);
            } finally {
              abortWait.abort();
            }
          }
        }
      } finally {
        res.off("close", abort);
        await reader.cancel().catch(() => {});
      }
      res.end();
    } catch {
      if (!res.headersSent) res.statusCode = 500;
      res.end();
    }
  };
  return { ...board, handler };
}
