# `@octopuscms/paperclip-plugin`

Plugin oficial para conectar empresas e agentes autônomos do **Paperclip** ([`paperclipai/paperclip`](https://github.com/paperclipai/paperclip)) a uma ou mais instâncias do **OctopusCMS** via **MCP Streamable HTTP** (`/api/mcp`).

## Recursos
- **Multi-Site por Companhia:** Cadastre quantos sites OctopusCMS quiser (ex.: `cafeinati`, `mareceu`) com seleção de site padrão.
- **Descoberta Dinâmica (`tools/list`):** Sempre que você adicionar novas ferramentas no OctopusCMS, os agentes do Paperclip as descobrem automaticamente via `octopus_discover_tools` sem precisar atualizar o plugin.
- **Segurança com Secrets:** Tokens `octo_mcp_*` ficam armazenados no cofre de *Secrets* do Paperclip (`tokenSecretRef`) e são resolvidos apenas em memória via `ctx.secrets.resolve(...)`.
- **Painel UI no Paperclip:** Página dedicada (`OctopusCMS MCP`) e widget no Dashboard para testar conexões e rodar auditoria de Saúde do Site (`octopus_run_site_health_audit`).

## Build e Instalação Local no Paperclip

```bash
cd packages/paperclip-plugin-octopuscms
npm install
npm run build
paperclipai plugin install ./packages/paperclip-plugin-octopuscms
```

## Configuração no Paperclip
1. No painel do OctopusCMS (`/admin` → **MCP Server**), gere um Personal Access Token (`octo_mcp_...`) no escopo desejado (`read`, `design` ou `full`).
2. No Paperclip, crie um **Secret** na companhia com o valor do token `octo_mcp_...`.
3. Nas configurações do plugin **OctopusCMS MCP Bridge**, adicione um item em **Sites OctopusCMS**:
   - **siteId:** `cafeinati`
   - **label:** `Cafeinati`
   - **serverUrl:** `https://cafeinati.com.br/api/mcp`
   - **tokenSecretRef:** selecione o Secret criado
   - **isDefault:** `true`

## Ferramentas Disponíveis para Agentes
- `octopus_list_sites` — Lista os sites OctopusCMS disponíveis.
- `octopus_discover_tools` — Descobre dinamicamente as 67+ ferramentas MCP do site alvo (`search`, `includeSchemas`).
- `octopus_call_tool` — Executa qualquer ferramenta MCP (`siteId`, `toolName`, `arguments`).
- `octopus_read_resource` — Lê recursos `octopus://site/overview`, `octopus://widgets/custom-contract`, `octopus://analytics/summary`, `octopus://seo/health`, `octopus://pages/{pageId}`.
- `octopus_get_prompt` — Obtém workflows guiados (`design_high_converting_page`, `clone_page_across_sites`, `audit_and_optimize_seo_cro`).
