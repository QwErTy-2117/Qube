import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { WebSocketServer, type WebSocket } from "ws";

const waitFor = async <T>(find: () => T | undefined, timeoutMs = 3000): Promise<T> => {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const found = find();
    if (found !== undefined) return found;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error("timed out waiting for the expected CDP message");
};

/**
 * Regression test for the live browser mirror stalling after one frame.
 *
 * Page.screencastFrame carries the frame's `sessionId` inside `params`, and
 * Page.screencastFrameAck must echo it inside `params` too. The old code read
 * `msg.sessionId` at the top level and sent an empty ack, so Chrome sent one
 * frame and waited for an acknowledgement that never came.
 *
 * This runs the real screencast client against a fake CDP target, so a
 * regression in the message shape fails here instead of only showing up as a
 * frozen panel.
 */
describe("browser screencast: CDP frame acknowledgement", () => {
  it("acks the frame with the sessionId from params, not the top level", async () => {
    const http = createServer((req, res) => {
      if (req.url?.startsWith("/json/list")) {
        const { port } = http.address() as AddressInfo;
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify([
            {
              id: "page-1",
              type: "page",
              url: "https://example.com/",
              webSocketDebuggerUrl: `ws://127.0.0.1:${port}/devtools/page/page-1`,
            },
          ])
        );
        return;
      }
      res.writeHead(404);
      res.end();
    });
    const wss = new WebSocketServer({ server: http, path: "/devtools/page/page-1" });

    const messages: Array<Record<string, any>> = [];
    let socket: WebSocket | undefined;
    const connected = new Promise<void>((resolve) => {
      wss.on("connection", (client) => {
        socket = client;
        client.on("message", (raw) => {
          try {
            messages.push(JSON.parse(raw.toString()));
          } catch {}
        });
        resolve();
      });
    });

    http.listen(0, "127.0.0.1");
    await once(http, "listening");
    const { port } = http.address() as AddressInfo;
    process.env.BROWSER_CDP_ENDPOINT = `http://127.0.0.1:${port}`;

    const { subscribeFrames } = await import("../lib/browser/screencast");
    const unsubscribe = subscribeFrames(() => {});
    try {
      await connected;
      // The client must start the screencast before any frame can arrive.
      await waitFor(() => messages.find((m) => m.method === "Page.startScreencast"));

      socket?.send(
        JSON.stringify({
          method: "Page.screencastFrame",
          params: {
            data: "not-a-real-jpeg",
            sessionId: 7,
            metadata: { deviceWidth: 1280, deviceHeight: 757 },
          },
        })
      );

      const ack = await waitFor(() => messages.find((m) => m.method === "Page.screencastFrameAck"));
      assert.deepEqual(ack.params, { sessionId: 7 });
      assert.equal(ack.sessionId, undefined, "the ack must not use a top-level sessionId");
    } finally {
      unsubscribe();
      for (const client of wss.clients) client.terminate();
      await new Promise<void>((resolve) => wss.close(() => resolve()));
      await new Promise<void>((resolve) => http.close(() => resolve()));
      delete process.env.BROWSER_CDP_ENDPOINT;
    }
  });
});
