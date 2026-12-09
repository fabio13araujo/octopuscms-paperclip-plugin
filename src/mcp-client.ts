export interface OctopusSiteConfig {
  siteId: string;
  label: string;
  serverUrl: string;
  tokenSecretRef: unknown;
  isDefault?: boolean;
  enabled?: boolean;
  timeoutMs?: number;
}

export interface McpToolDescriptor {
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
}

export interface McpResourceDescriptor {
  uri: string;
  name?: string;
  description?: string;
  mimeType?: string;
}

export interface McpPromptDescriptor {
  name: string;
  description?: string;
  arguments?: Array<{ name: string; description?: string; required?: boolean }>;
}

interface JsonRpcResponse {
  jsonrpc?: string;
  id?: string | number | null;
  result?: any;
  error?: { code?: number; message?: string; data?: unknown };
}

export class OctopusMcpClient {
  private requestCounter = 0;

  async rpcCall(
    serverUrl: string,
    token: string,
    method: string,
    params: Record<string, unknown> = {},
    timeoutMs = 20_000,
  ): Promise<any> {
    const cleanUrl = serverUrl.trim().replace(/\/+$/, "");
    if (!/^https?:\/\//i.test(cleanUrl)) {
      throw new Error(`URL do servidor MCP inválida: "${serverUrl}"`);
    }

    const id = ++this.requestCounter;
    const response = await fetch(cleanUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id,
        method,
        params,
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });

    const contentType = (response.headers.get("content-type") || "").toLowerCase();
    const rawText = await response.text();

    if (!response.ok) {
      throw new Error(
        `OctopusMCP HTTP ${response.status}: ${rawText.slice(0, 300) || response.statusText}`,
      );
    }

    let parsed: JsonRpcResponse | null = null;
    if (contentType.includes("text/event-stream")) {
      parsed = parseSseJsonRpc(rawText);
    } else if (rawText.trim()) {
      parsed = JSON.parse(rawText) as JsonRpcResponse;
    }

    if (!parsed) {
      throw new Error(`Resposta vazia do servidor OctopusMCP para método "${method}".`);
    }

    if (parsed.error) {
      throw new Error(
        `OctopusMCP erro (${parsed.error.code ?? -32603}): ${parsed.error.message || "Falha JSON-RPC"}`,
      );
    }

    return parsed.result;
  }

  async initialize(serverUrl: string, token: string, timeoutMs?: number) {
    return this.rpcCall(
      serverUrl,
      token,
      "initialize",
      {
        protocolVersion: "2025-03-26",
        capabilities: {},
        clientInfo: {
          name: "paperclip-octopuscms-plugin",
          version: "1.0.0",
        },
      },
      timeoutMs,
    );
  }

  async listTools(
    serverUrl: string,
    token: string,
    timeoutMs?: number,
  ): Promise<McpToolDescriptor[]> {
    const res = await this.rpcCall(serverUrl, token, "tools/list", {}, timeoutMs);
    return Array.isArray(res?.tools) ? res.tools : [];
  }

  async listResources(
    serverUrl: string,
    token: string,
    timeoutMs?: number,
  ): Promise<McpResourceDescriptor[]> {
    const res = await this.rpcCall(serverUrl, token, "resources/list", {}, timeoutMs);
    return Array.isArray(res?.resources) ? res.resources : [];
  }

  async listPrompts(
    serverUrl: string,
    token: string,
    timeoutMs?: number,
  ): Promise<McpPromptDescriptor[]> {
    const res = await this.rpcCall(serverUrl, token, "prompts/list", {}, timeoutMs);
    return Array.isArray(res?.prompts) ? res.prompts : [];
  }

  async callTool(
    serverUrl: string,
    token: string,
    name: string,
    args: Record<string, unknown> = {},
    timeoutMs?: number,
  ) {
    return this.rpcCall(
      serverUrl,
      token,
      "tools/call",
      { name, arguments: args },
      timeoutMs,
    );
  }

  async readResource(serverUrl: string, token: string, uri: string, timeoutMs?: number) {
    return this.rpcCall(serverUrl, token, "resources/read", { uri }, timeoutMs);
  }

  async getPrompt(
    serverUrl: string,
    token: string,
    name: string,
    args: Record<string, string> = {},
    timeoutMs?: number,
  ) {
    return this.rpcCall(serverUrl, token, "prompts/get", { name, arguments: args }, timeoutMs);
  }
}

function parseSseJsonRpc(ssePayload: string): JsonRpcResponse | null {
  const lines = ssePayload.replace(/\r\n/g, "\n").split("\n");
  for (const line of lines) {
    if (!line.startsWith("data:")) continue;
    const candidate = line.slice(5).trim();
    if (!candidate) continue;
    try {
      const parsed = JSON.parse(candidate) as JsonRpcResponse;
      if (parsed && typeof parsed === "object" && ("result" in parsed || "error" in parsed)) {
        return parsed;
      }
    } catch {
      // Ignore partial/non-JSON SSE frames
    }
  }
  return null;
}

export function extractToolText(result: any): string {
  if (!result) return "";
  if (typeof result === "string") return result;
  if (Array.isArray(result.content)) {
    return result.content
      .map((item: any) => (item?.type === "text" ? String(item.text || "") : JSON.stringify(item)))
      .join("\n");
  }
  return JSON.stringify(result, null, 2);
}

export function tryParseJson(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}
