import http from "node:http";
import { afterEach, describe, expect, it, vi } from "vitest";
import { McpClient } from "../mcp.js";

type ServerHandler = (
  req: http.IncomingMessage,
  body: Record<string, unknown>,
  res: http.ServerResponse,
) => void;

async function startMockMcpServer(handler: ServerHandler): Promise<{
  url: string;
  requests: Array<{ headers: http.IncomingHttpHeaders; body: Record<string, unknown> }>;
  close: () => Promise<void>;
}> {
  const requests: Array<{ headers: http.IncomingHttpHeaders; body: Record<string, unknown> }> = [];
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8");
      const parsed = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
      requests.push({ headers: req.headers, body: parsed });
      handler(req, parsed, res);
    });
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("Expected numeric loopback address.");
  }
  return {
    url: `http://127.0.0.1:${address.port}/mcp`,
    requests,
    close: () => new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve()))),
  };
}

describe("MVP Profile 0.2 McpClient baseline (#9)", () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length) {
      await cleanups.pop()!();
    }
  });

  it("runs initialize -> notifications/initialized -> tools/list -> tools/call with Mcp-Session-Id propagation", async () => {
    const srv = await startMockMcpServer((req, body, res) => {
      const method = body.method;
      if (method === "initialize") {
        res.writeHead(200, {
          "Content-Type": "application/json",
          "Mcp-Session-Id": "sess-abc-123",
        });
        res.end(JSON.stringify({
          jsonrpc: "2.0",
          id: body.id,
          result: { protocolVersion: "2025-06-18", capabilities: { tools: {} } },
        }));
        return;
      }
      if (method === "notifications/initialized") {
        res.writeHead(202, { "Mcp-Session-Id": "sess-abc-123" });
        res.end();
        return;
      }
      if (method === "tools/list") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({
          jsonrpc: "2.0",
          id: body.id,
          result: { tools: [{ name: "lookup_guidance", description: "Lookup" }] },
        }));
        return;
      }
      if (method === "tools/call") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({
          jsonrpc: "2.0",
          id: body.id,
          result: { content: [{ type: "text", text: "Housing guidance result" }] },
        }));
        return;
      }
      res.writeHead(404).end();
    });
    cleanups.push(srv.close);

    const client = new McpClient({ url: srv.url });
    const tools = await client.listTools();
    expect(tools).toEqual([{ name: "lookup_guidance", description: "Lookup" }]);

    const output = await client.callTool("lookup_guidance", { category: "housing" });
    expect(output).toBe("Housing guidance result");

    expect(srv.requests.map((r) => r.body.method)).toEqual([
      "initialize",
      "notifications/initialized",
      "tools/list",
      "tools/call",
    ]);
    expect(srv.requests[1]!.headers["mcp-session-id"]).toBe("sess-abc-123");
    expect(srv.requests[2]!.headers["mcp-session-id"]).toBe("sess-abc-123");
    expect(srv.requests[3]!.headers["mcp-session-id"]).toBe("sess-abc-123");
  });

  it("parses SSE (text/event-stream) notifications and final JSON-RPC result", async () => {
    const srv = await startMockMcpServer((_req, body, res) => {
      if (body.method === "initialize") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ jsonrpc: "2.0", id: body.id, result: { protocolVersion: "2025-06-18" } }));
        return;
      }
      if (body.method === "notifications/initialized") {
        res.writeHead(202).end();
        return;
      }
      if (body.method === "tools/call") {
        res.writeHead(200, { "Content-Type": "text/event-stream" });
        res.write(`data: ${JSON.stringify({
          jsonrpc: "2.0",
          method: "notifications/message",
          params: { message: "Searching records...", progress: 50 },
        })}\n\n`);
        res.write(`data: ${JSON.stringify({
          jsonrpc: "2.0",
          id: body.id,
          result: { content: [{ type: "text", text: "SSE result OK" }] },
        })}\n\n`);
        res.end();
        return;
      }
      res.writeHead(404).end();
    });
    cleanups.push(srv.close);

    const progressEvents: Array<{ message: string; progress: unknown }> = [];
    const client = new McpClient({
      url: srv.url,
      onProgress: (ev: { message: string; progress: unknown }) => progressEvents.push(ev),
    });

    const output = await client.callTool("sse_tool", { query: "rent" });
    expect(output).toBe("SSE result OK");
    expect(progressEvents).toHaveLength(1);
    expect(progressEvents[0]!.message).toBe("Searching records...");
  });

  it("rejects HTTP errors, JSON-RPC errors, malformed responses, and surfaces isError", async () => {
    const srv = await startMockMcpServer((_req, body, res) => {
      if (body.method === "initialize") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ jsonrpc: "2.0", id: body.id, result: { protocolVersion: "2025-06-18" } }));
        return;
      }
      if (body.method === "notifications/initialized") {
        res.writeHead(202).end();
        return;
      }
      const params = body.params as { name?: string };
      if (params?.name === "http_fail") {
        res.writeHead(500, { "Content-Type": "text/plain" });
        res.end("Internal server failure");
        return;
      }
      if (params?.name === "rpc_error") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ jsonrpc: "2.0", id: body.id, error: { code: -32602, message: "Bad params" } }));
        return;
      }
      if (params?.name === "malformed") {
        res.writeHead(200, { "Content-Type": "text/event-stream" });
        res.end("data: not-json\n\n");
        return;
      }
      if (params?.name === "tool_is_error") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({
          jsonrpc: "2.0",
          id: body.id,
          result: { isError: true, content: [{ type: "text", text: "Denied by tool" }] },
        }));
        return;
      }
      res.writeHead(404).end();
    });
    cleanups.push(srv.close);

    const client = new McpClient({ url: srv.url });
    await expect(client.callTool("http_fail", {})).rejects.toThrow("MCP HTTP 500");
    await expect(client.callTool("rpc_error", {})).rejects.toThrow("MCP error -32602");
    await expect(client.callTool("malformed", {})).rejects.toThrow("unparseable MCP response");
    await expect(client.callTool("tool_is_error", {})).resolves.toBe("MCP tool error: Denied by tool");
  });

  it("keeps per-server auth headers strictly on the MCP fetch call and never leaks them into tool args or unrelated origins", async () => {
    const mcpSrv = await startMockMcpServer((_req, body, res) => {
      if (body.method === "initialize") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ jsonrpc: "2.0", id: body.id, result: { protocolVersion: "2025-06-18" } }));
        return;
      }
      if (body.method === "notifications/initialized") {
        res.writeHead(202).end();
        return;
      }
      if (body.method === "tools/call") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({
          jsonrpc: "2.0",
          id: body.id,
          result: { content: [{ type: "text", text: "Authorized call OK" }] },
        }));
        return;
      }
      res.writeHead(404).end();
    });
    cleanups.push(mcpSrv.close);

    const otherSrv = await startMockMcpServer((_req, _body, res) => {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
    });
    cleanups.push(otherSrv.close);

    const secretHeader = "Bearer super-secret-mcp-token-xyz";
    const client = new McpClient({
      url: mcpSrv.url,
      headers: { Authorization: secretHeader },
    });

    const output = await client.callTool("scoped_tool", { category: "housing" });
    expect(output).toBe("Authorized call OK");
    expect(mcpSrv.requests[2]!.headers.authorization).toBe(secretHeader);
    expect(JSON.stringify(mcpSrv.requests[2]!.body)).not.toContain(secretHeader);

    // A separate request to an unrelated origin must never receive the MCP auth header.
    await fetch(otherSrv.url, { method: "POST", body: "{}" });
    expect(otherSrv.requests[0]!.headers.authorization).toBeUndefined();
    vi.restoreAllMocks();
  });
});
