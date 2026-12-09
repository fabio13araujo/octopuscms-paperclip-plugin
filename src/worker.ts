import { definePlugin, runWorker, type PluginContext, type ToolResult } from "@paperclipai/plugin-sdk";
import manifest from "./manifest.js";
import {
  OctopusMcpClient,
  extractToolText,
  tryParseJson,
  type McpToolDescriptor,
  type OctopusSiteConfig,
} from "./mcp-client.js";

const TOOL_CACHE_TTL_MS = 5 * 60 * 1000;

interface CachedToolsEntry {
  fetchedAt: number;
  tools: McpToolDescriptor[];
}

function normalizeSites(rawConfig: Record<string, unknown> | undefined): OctopusSiteConfig[] {
  const rawSites = Array.isArray(rawConfig?.sites) ? rawConfig.sites : [];
  return rawSites
    .filter(
      (s): s is Record<string, any> =>
        Boolean(s && typeof s === "object" && s.siteId && s.serverUrl && s.enabled !== false),
    )
    .map((s) => ({
      siteId: String(s.siteId).trim(),
      label: String(s.label || s.siteId).trim(),
      serverUrl: String(s.serverUrl).trim(),
      tokenSecretRef: s.tokenSecretRef,
      isDefault: Boolean(s.isDefault),
      enabled: s.enabled !== false,
      timeoutMs: typeof s.timeoutMs === "number" ? s.timeoutMs : 20_000,
    }));
}

function pickSite(sites: OctopusSiteConfig[], requestedSiteId?: string): OctopusSiteConfig {
  if (sites.length === 0) {
    throw new Error(
      "Nenhum site OctopusCMS configurado neste plugin. Cadastre ao menos um site nas configurações do plugin no Paperclip.",
    );
  }
  if (requestedSiteId && requestedSiteId.trim()) {
    const clean = requestedSiteId.trim();
    const matched = sites.find((s) => s.siteId === clean);
    if (!matched) {
      throw new Error(
        `Site OctopusCMS "${clean}" não encontrado. Sites disponíveis: ${sites.map((s) => s.siteId).join(", ")}`,
      );
    }
    return matched;
  }
  return sites.find((s) => s.isDefault) || sites[0];
}

async function resolveSiteToken(
  ctx: PluginContext,
  site: OctopusSiteConfig,
  companyId?: string,
): Promise<string> {
  if (!site.tokenSecretRef) {
    throw new Error(`Site "${site.siteId}" não possui tokenSecretRef configurado.`);
  }
  if (typeof site.tokenSecretRef === "string" && site.tokenSecretRef.trim().startsWith("octo_mcp_")) {
    return site.tokenSecretRef.trim();
  }
  const resolved = await ctx.secrets.resolve(site.tokenSecretRef as any, {
    companyId,
    configPath: `sites.${site.siteId}.tokenSecretRef`,
  });
  if (!resolved || !String(resolved).trim()) {
    throw new Error(`Secret do token MCP para "${site.siteId}" resolveu vazio.`);
  }
  return String(resolved).trim();
}

const plugin = definePlugin({
  async setup(ctx) {
    const mcp = new OctopusMcpClient();
    const toolsCache = new Map<string, CachedToolsEntry>();

    async function loadSites(companyId?: string) {
      const cfg = await ctx.config.get(companyId);
      return normalizeSites(cfg);
    }

    async function getCachedTools(site: OctopusSiteConfig, token: string, force = false) {
      const cacheKey = `${site.siteId}::${site.serverUrl}`;
      const hit = toolsCache.get(cacheKey);
      if (!force && hit && Date.now() - hit.fetchedAt < TOOL_CACHE_TTL_MS) {
        return hit.tools;
      }
      const tools = await mcp.listTools(site.serverUrl, token, site.timeoutMs);
      toolsCache.set(cacheKey, { fetchedAt: Date.now(), tools });
      return tools;
    }

    // ==================== AGENT TOOLS ====================

    ctx.tools.register(
      "octopus_list_sites",
      {
        displayName: "Listar Sites OctopusCMS",
        description:
          "Lista as instâncias OctopusCMS configuradas para esta companhia (Multi-Site).",
        parametersSchema: { type: "object", properties: {} },
      },
      async (_params, runCtx): Promise<ToolResult> => {
        try {
          const sites = await loadSites(runCtx.companyId);
          const safeList = sites.map((s) => ({
            siteId: s.siteId,
            label: s.label,
            serverUrl: s.serverUrl,
            isDefault: Boolean(s.isDefault),
          }));
          return {
            content: JSON.stringify({ total: safeList.length, sites: safeList }, null, 2),
            data: { total: safeList.length, sites: safeList },
          };
        } catch (err: any) {
          return { error: err?.message || "Falha ao listar sites OctopusCMS." };
        }
      },
    );

    ctx.tools.register(
      "octopus_discover_tools",
      {
        displayName: "Descobrir Ferramentas OctopusMCP",
        description:
          "Lista dinamicamente as ferramentas disponíveis via tools/list em um site OctopusCMS.",
        parametersSchema: manifest.tools![1].parametersSchema,
      },
      async (params: any, runCtx): Promise<ToolResult> => {
        try {
          const sites = await loadSites(runCtx.companyId);
          const site = pickSite(sites, params?.siteId);
          const token = await resolveSiteToken(ctx, site, runCtx.companyId);
          const allTools = await getCachedTools(site, token);

          const search = typeof params?.search === "string" ? params.search.trim().toLowerCase() : "";
          const filtered = search
            ? allTools.filter(
                (t) =>
                  t.name.toLowerCase().includes(search) ||
                  (t.description || "").toLowerCase().includes(search),
              )
            : allTools;

          const includeSchemas =
            typeof params?.includeSchemas === "boolean" ? params.includeSchemas : Boolean(search);

          const mapped = filtered.map((t) => ({
            name: t.name,
            description: t.description,
            ...(includeSchemas ? { inputSchema: t.inputSchema } : {}),
          }));

          const payload = {
            siteId: site.siteId,
            label: site.label,
            totalDiscovered: allTools.length,
            matchedCount: mapped.length,
            tools: mapped,
          };
          return {
            content: JSON.stringify(payload, null, 2),
            data: payload,
          };
        } catch (err: any) {
          return { error: err?.message || "Falha ao descobrir ferramentas do OctopusMCP." };
        }
      },
    );

    ctx.tools.register(
      "octopus_call_tool",
      {
        displayName: "Executar Ferramenta OctopusCMS",
        description: "Executa qualquer ferramenta MCP no site OctopusCMS selecionado.",
        parametersSchema: manifest.tools![2].parametersSchema,
      },
      async (params: any, runCtx): Promise<ToolResult> => {
        try {
          const toolName = String(params?.toolName || "").trim();
          if (!toolName) {
            return { error: "O parâmetro 'toolName' é obrigatório." };
          }
          const sites = await loadSites(runCtx.companyId);
          const site = pickSite(sites, params?.siteId);
          const token = await resolveSiteToken(ctx, site, runCtx.companyId);
          const args =
            params?.arguments && typeof params.arguments === "object" ? params.arguments : {};

          const mcpRes = await mcp.callTool(site.serverUrl, token, toolName, args, site.timeoutMs);
          const text = extractToolText(mcpRes);

          if (mcpRes?.isError) {
            return { error: text || `Falha ao executar ${toolName} em ${site.siteId}.` };
          }

          return {
            content: text,
            data: { siteId: site.siteId, toolName, result: tryParseJson(text) },
          };
        } catch (err: any) {
          return { error: err?.message || "Erro ao chamar ferramenta no OctopusMCP." };
        }
      },
    );

    ctx.tools.register(
      "octopus_read_resource",
      {
        displayName: "Ler Resource OctopusCMS",
        description: "Lê um recurso MCP (octopus://...) de um site OctopusCMS.",
        parametersSchema: manifest.tools![3].parametersSchema,
      },
      async (params: any, runCtx): Promise<ToolResult> => {
        try {
          const uri = String(params?.uri || "").trim();
          if (!uri) return { error: "O parâmetro 'uri' é obrigatório." };
          const sites = await loadSites(runCtx.companyId);
          const site = pickSite(sites, params?.siteId);
          const token = await resolveSiteToken(ctx, site, runCtx.companyId);
          const res = await mcp.readResource(site.serverUrl, token, uri, site.timeoutMs);
          const first = Array.isArray(res?.contents) ? res.contents[0] : null;
          const text = first?.text || JSON.stringify(res, null, 2);
          return {
            content: text,
            data: { siteId: site.siteId, uri, contents: res?.contents || [] },
          };
        } catch (err: any) {
          return { error: err?.message || "Erro ao ler resource do OctopusMCP." };
        }
      },
    );

    ctx.tools.register(
      "octopus_get_prompt",
      {
        displayName: "Obter Workflow Guiado OctopusCMS",
        description: "Obtém um prompt de workflow guiado do servidor MCP OctopusCMS.",
        parametersSchema: manifest.tools![4].parametersSchema,
      },
      async (params: any, runCtx): Promise<ToolResult> => {
        try {
          const name = String(params?.name || "").trim();
          if (!name) return { error: "O parâmetro 'name' é obrigatório." };
          const sites = await loadSites(runCtx.companyId);
          const site = pickSite(sites, params?.siteId);
          const token = await resolveSiteToken(ctx, site, runCtx.companyId);
          const promptArgs =
            params?.arguments && typeof params.arguments === "object" ? params.arguments : {};
          const res = await mcp.getPrompt(site.serverUrl, token, name, promptArgs, site.timeoutMs);
          return {
            content: JSON.stringify(res, null, 2),
            data: { siteId: site.siteId, prompt: res },
          };
        } catch (err: any) {
          return { error: err?.message || "Erro ao obter prompt do OctopusMCP." };
        }
      },
    );

    // ==================== UI DATA & ACTIONS ====================

    ctx.data.register("octopus-sites-status", async (params) => {
      const companyId = typeof params?.companyId === "string" ? params.companyId : undefined;
      const sites = await loadSites(companyId);

      const results = await Promise.all(
        sites.map(async (site) => {
          try {
            const token = await resolveSiteToken(ctx, site, companyId);
            const [initInfo, tools] = await Promise.all([
              mcp.initialize(site.serverUrl, token, site.timeoutMs),
              getCachedTools(site, token),
            ]);
            return {
              siteId: site.siteId,
              label: site.label,
              serverUrl: site.serverUrl,
              isDefault: Boolean(site.isDefault),
              connected: true,
              serverVersion: initInfo?.serverInfo?.version || "unknown",
              toolsCount: tools.length,
              toolsPreview: tools.slice(0, 12).map((t) => ({
                name: t.name,
                description: t.description || "",
              })),
            };
          } catch (err: any) {
            return {
              siteId: site.siteId,
              label: site.label,
              serverUrl: site.serverUrl,
              isDefault: Boolean(site.isDefault),
              connected: false,
              toolsCount: 0,
              error: err?.message || "Falha de conexão",
            };
          }
        }),
      );

      return { sites: results };
    });

    ctx.data.register("octopus-site-tools", async (params) => {
      const companyId = typeof params?.companyId === "string" ? params.companyId : undefined;
      const siteId = typeof params?.siteId === "string" ? params.siteId : undefined;
      const sites = await loadSites(companyId);
      const site = pickSite(sites, siteId);
      const token = await resolveSiteToken(ctx, site, companyId);
      const tools = await getCachedTools(site, token, params?.refresh === true);
      return {
        siteId: site.siteId,
        label: site.label,
        total: tools.length,
        tools: tools.map((t) => ({ name: t.name, description: t.description || "" })),
      };
    });

    ctx.actions.register("test-connection", async (params, actionCtx) => {
      const companyId = actionCtx.companyId || (typeof params?.companyId === "string" ? params.companyId : undefined);
      const siteId = typeof params?.siteId === "string" ? params.siteId : undefined;
      const sites = await loadSites(companyId);
      const site = pickSite(sites, siteId);
      const token = await resolveSiteToken(ctx, site, companyId);
      const initInfo = await mcp.initialize(site.serverUrl, token, site.timeoutMs);
      const tools = await getCachedTools(site, token, true);
      return {
        ok: true,
        siteId: site.siteId,
        serverVersion: initInfo?.serverInfo?.version || "unknown",
        toolsCount: tools.length,
      };
    });

    ctx.actions.register("run-health-audit", async (params, actionCtx) => {
      const companyId = actionCtx.companyId || (typeof params?.companyId === "string" ? params.companyId : undefined);
      const siteId = typeof params?.siteId === "string" ? params.siteId : undefined;
      const sites = await loadSites(companyId);
      const site = pickSite(sites, siteId);
      const token = await resolveSiteToken(ctx, site, companyId);
      const res = await mcp.callTool(
        site.serverUrl,
        token,
        "octopus_run_site_health_audit",
        {},
        site.timeoutMs,
      );
      return {
        ok: !res?.isError,
        siteId: site.siteId,
        report: tryParseJson(extractToolText(res)),
      };
    });
  },

  async onHealth() {
    return { status: "ok" };
  },
});

export default plugin;
runWorker(plugin, import.meta.url);
