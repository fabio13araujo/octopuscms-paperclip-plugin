import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createTestHarness } from "@paperclipai/plugin-sdk/testing";
import manifest from "./manifest.js";
import plugin from "./worker.js";

describe("@octopuscms/paperclip-plugin", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("discovers tools dynamically and routes Multi-Site calls with Paperclip secrets", async () => {
    const harness = createTestHarness({
      manifest,
      config: {
        sites: [
          {
            siteId: "cafeinati",
            label: "Cafeinati",
            serverUrl: "https://cafeinati.com.br/api/mcp",
            tokenSecretRef: "sec_cafeinati",
            isDefault: true,
          },
          {
            siteId: "mareceu",
            label: "Mar & Céu",
            serverUrl: "https://mareceu.com.br/api/mcp",
            tokenSecretRef: "sec_mareceu",
            isDefault: false,
          },
        ],
      },
    });

    vi.spyOn(harness.ctx.secrets, "resolve").mockImplementation(async (ref: any) => {
      if (ref === "sec_cafeinati") return "octo_mcp_secret_cafeinati";
      if (ref === "sec_mareceu") return "octo_mcp_secret_mareceu";
      return "";
    });

    const rpcCalls: Array<{ url: string; auth: string | null; method: string; params: any }> = [];

    globalThis.fetch = vi.fn(async (url: any, init: any) => {
      const body = JSON.parse(String(init?.body || "{}"));
      rpcCalls.push({
        url: String(url),
        auth: init?.headers?.Authorization || null,
        method: body.method,
        params: body.params,
      });

      if (body.method === "initialize") {
        return new Response(
          JSON.stringify({
            jsonrpc: "2.0",
            id: body.id,
            result: { serverInfo: { name: "octopuscms-mcp", version: "2.0.0" } },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      if (body.method === "tools/list") {
        return new Response(
          JSON.stringify({
            jsonrpc: "2.0",
            id: body.id,
            result: {
              tools: [
                {
                  name: "octopus_get_site_overview",
                  description: "Overview do site",
                  inputSchema: { type: "object", properties: {} },
                },
                {
                  name: "octopus_run_site_health_audit",
                  description: "Auditoria SEO e Saúde",
                  inputSchema: { type: "object", properties: {} },
                },
              ],
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      if (body.method === "tools/call") {
        return new Response(
          JSON.stringify({
            jsonrpc: "2.0",
            id: body.id,
            result: {
              content: [{ type: "text", text: JSON.stringify({ ok: true, score: 96 }) }],
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      if (body.method === "resources/read") {
        return new Response(
          JSON.stringify({
            jsonrpc: "2.0",
            id: body.id,
            result: {
              contents: [{ uri: body.params.uri, text: JSON.stringify({ pagesCount: 8 }) }],
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      return new Response("Not found", { status: 404 });
    }) as any;

    await plugin.definition.setup(harness.ctx);

    // 1. List Multi-Site config (must never leak token)
    const sitesRes = await harness.executeTool("octopus_list_sites", {}, { companyId: "cmp_1" });
    expect(sitesRes.error).toBeUndefined();
    expect(sitesRes.content).not.toContain("octo_mcp_secret");
    expect((sitesRes.data as any).total).toBe(2);

    // 2. Discover tools on specific secondary site ('mareceu')
    const discoverRes = await harness.executeTool(
      "octopus_discover_tools",
      { siteId: "mareceu", search: "health" },
      { companyId: "cmp_1" },
    );
    expect((discoverRes.data as any).siteId).toBe("mareceu");
    expect((discoverRes.data as any).matchedCount).toBe(1);
    expect(rpcCalls[0].url).toBe("https://mareceu.com.br/api/mcp");
    expect(rpcCalls[0].auth).toBe("Bearer octo_mcp_secret_mareceu");

    // 3. Call tool on default site ('cafeinati')
    const callRes = await harness.executeTool(
      "octopus_call_tool",
      { toolName: "octopus_run_site_health_audit", arguments: {} },
      { companyId: "cmp_1" },
    );
    expect((callRes.data as any).siteId).toBe("cafeinati");
    expect((callRes.data as any).result.score).toBe(96);

    // 4. Read MCP resource
    const resRead = await harness.executeTool(
      "octopus_read_resource",
      { uri: "octopus://site/overview" },
      { companyId: "cmp_1" },
    );
    expect(resRead.content).toContain("pagesCount");

    // 5. UI data & action
    const uiStatus: any = await harness.getData("octopus-sites-status", { companyId: "cmp_1" });
    expect(uiStatus.sites).toHaveLength(2);
    expect(uiStatus.sites[0].connected).toBe(true);

    const auditAction: any = await harness.performAction("run-health-audit", {
      companyId: "cmp_1",
      siteId: "mareceu",
    });
    expect(auditAction.ok).toBe(true);
    expect(auditAction.report.score).toBe(96);
  });
});
