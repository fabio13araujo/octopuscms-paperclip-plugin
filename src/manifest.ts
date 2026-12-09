import type { PaperclipPluginManifestV1 } from "@paperclipai/plugin-sdk";

const manifest: PaperclipPluginManifestV1 = {
  id: "octopuscms.mcp-bridge",
  apiVersion: 1,
  version: "1.0.0",
  displayName: "OctopusCMS MCP Bridge",
  description:
    "Conecta agentes e companhias do Paperclip a múltiplas instâncias do OctopusCMS via MCP Streamable HTTP (/api/mcp) com descoberta dinâmica de ferramentas, Multi-Site e controle pelo Editability Gatekeeper.",
  author: "OctopusCMS <contato@octopuscms.com.br>",
  categories: ["connector", "automation", "ui"],
  capabilities: [
    "http.outbound",
    "secrets.read-ref",
    "instance.settings.register",
    "agent.tools.register",
    "ui.page.register",
    "ui.dashboardWidget.register",
    "ui.action.register",
    "plugin.state.read",
    "plugin.state.write",
  ],
  entrypoints: {
    worker: "./dist/worker.js",
    ui: "./dist/ui",
  },
  instanceConfigSchema: {
    type: "object",
    title: "Instâncias OctopusCMS Conectadas (Multi-Site)",
    description:
      "Cadastre um ou mais sites OctopusCMS com URL do servidor MCP (/api/mcp) e referência ao Secret contendo o token octo_mcp_*.",
    properties: {
      sites: {
        type: "array",
        title: "Sites OctopusCMS",
        description: "Lista de instâncias OctopusCMS disponíveis para os agentes e painel.",
        items: {
          type: "object",
          required: ["siteId", "label", "serverUrl", "tokenSecretRef"],
          properties: {
            siteId: {
              type: "string",
              title: "ID do Site (slug)",
              description: "Identificador curto sem espaços (ex: cafeinati, mareceu)",
            },
            label: {
              type: "string",
              title: "Nome de Exibição",
              description: "Nome amigável mostrado no painel e para agentes",
            },
            serverUrl: {
              type: "string",
              title: "URL do Servidor MCP",
              description: "Ex: https://seusite.com.br/api/mcp",
            },
            tokenSecretRef: {
              type: "string",
              title: "Secret do Token MCP (octo_mcp_*)",
              description: "Referência de Secret do Paperclip com o token octo_mcp_*",
              format: "secret_ref",
            },
            isDefault: {
              type: "boolean",
              title: "Site Padrão",
              default: false,
            },
            enabled: {
              type: "boolean",
              title: "Ativo",
              default: true,
            },
            timeoutMs: {
              type: "number",
              title: "Timeout HTTP (ms)",
              default: 20000,
              "x-paperclip-advanced": true,
            },
          },
        },
      },
    },
  },
  tools: [
    {
      name: "octopus_list_sites",
      displayName: "Listar Sites OctopusCMS",
      description:
        "Lista todas as instâncias OctopusCMS configuradas (siteId, label, serverUrl, isDefault) disponíveis para operar nesta companhia.",
      parametersSchema: {
        type: "object",
        properties: {},
      },
    },
    {
      name: "octopus_discover_tools",
      displayName: "Descobrir Ferramentas OctopusMCP",
      description:
        "Consulta em tempo real (tools/list) o catálogo de ferramentas, recursos e prompts disponíveis em um site OctopusCMS. Use antes de chamar uma ferramenta para conhecer os parâmetros exatos.",
      parametersSchema: {
        type: "object",
        properties: {
          siteId: {
            type: "string",
            description: "ID do site OctopusCMS (omita para usar o site padrão)",
          },
          search: {
            type: "string",
            description: "Filtro opcional por palavra-chave no nome ou descrição (ex: 'page', 'widget', 'crm', 'seo', 'blog')",
          },
          includeSchemas: {
            type: "boolean",
            description: "Incluir inputSchema completo de cada tool encontrada (padrão: true quando houver filtro, false na listagem completa)",
          },
        },
      },
    },
    {
      name: "octopus_call_tool",
      displayName: "Executar Ferramenta OctopusCMS",
      description:
        "Executa qualquer ferramenta MCP descoberta no OctopusCMS (ex: octopus_get_site_overview, octopus_upsert_page, octopus_upsert_native_section, octopus_upsert_custom_widget, octopus_patch_custom_widget, octopus_upsert_crm_lead, octopus_run_site_health_audit).",
      parametersSchema: {
        type: "object",
        required: ["toolName"],
        properties: {
          siteId: {
            type: "string",
            description: "ID do site OctopusCMS alvo (omita para usar o site padrão)",
          },
          toolName: {
            type: "string",
            description: "Nome exato da ferramenta MCP retornada por octopus_discover_tools",
          },
          arguments: {
            type: "object",
            description: "Objeto JSON com os argumentos da ferramenta",
          },
        },
      },
    },
    {
      name: "octopus_read_resource",
      displayName: "Ler Resource OctopusCMS",
      description:
        "Lê um recurso MCP do OctopusCMS (ex: octopus://site/overview, octopus://widgets/catalog, octopus://widgets/custom-contract, octopus://analytics/summary, octopus://seo/health, octopus://pages/index).",
      parametersSchema: {
        type: "object",
        required: ["uri"],
        properties: {
          siteId: {
            type: "string",
            description: "ID do site OctopusCMS alvo (omita para usar o site padrão)",
          },
          uri: {
            type: "string",
            description: "URI do resource octopus://...",
          },
        },
      },
    },
    {
      name: "octopus_get_prompt",
      displayName: "Obter Workflow Guiado OctopusCMS",
      description:
        "Obtém um prompt de workflow guiado do OctopusCMS (ex: design_high_converting_page, build_editable_custom_widget, clone_page_across_sites, audit_and_optimize_seo_cro).",
      parametersSchema: {
        type: "object",
        required: ["name"],
        properties: {
          siteId: {
            type: "string",
            description: "ID do site OctopusCMS alvo (omita para usar o site padrão)",
          },
          name: {
            type: "string",
            description: "Nome do prompt MCP",
          },
          arguments: {
            type: "object",
            description: "Argumentos chave-valor do prompt",
          },
        },
      },
    },
  ],
  ui: {
    slots: [
      {
        type: "page",
        id: "octopuscms-console",
        displayName: "OctopusCMS MCP",
        exportName: "OctopusPage",
        routePath: "octopuscms",
        order: 40,
      },
      {
        type: "dashboardWidget",
        id: "octopuscms-status-widget",
        displayName: "Sites OctopusCMS",
        exportName: "OctopusDashboardWidget",
        order: 30,
      },
    ],
  },
};

export default manifest;
