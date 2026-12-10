# `paperclip-plugin-octopuscms`

Plugin oficial para conectar empresas e agentes autônomos do **Paperclip** ([`paperclipai/paperclip`](https://github.com/paperclipai/paperclip)) a uma ou mais instâncias do **OctopusCMS** via **MCP Streamable HTTP** (`/api/mcp`).

## Recursos
- **Multi-Site por Companhia:** Cadastre quantos sites OctopusCMS quiser (ex.: `cafeinati`, `mareceu`) com seleção de site padrão.
- **Descoberta Dinâmica (`tools/list`):** Sempre que você adicionar novas ferramentas no OctopusCMS, os agentes do Paperclip as descobrem automaticamente via `octopus_discover_tools` sem precisar atualizar o plugin.
- **Autenticação Flexível:** Aceita tanto referências de Secret do Paperclip (`ctx.secrets.resolve`) quanto o token `octo_mcp_*` diretamente.
- **Painel UI no Paperclip:** Página dedicada (`OctopusCMS MCP`) e widget no Dashboard para testar conexões e rodar auditoria de Saúde do Site (`octopus_run_site_health_audit`).

---

## Instalação Zero-Loss no Dokploy (Sobrevive a Upgrades do Paperclip)

### 1. Publicar no npm (Configuração única no GitHub)
1. Crie um **Granular Access Token** no [npmjs.com](https://www.npmjs.com) com permissão **Read & Write** para publicar pacotes.
2. Em `https://github.com/fabio13araujo/octopuscms-paperclip-plugin/settings/secrets/actions`, crie o secret **`NPM_TOKEN`** com esse token.
3. Rode o workflow **Release Paperclip Plugin** na aba **Actions** (ou faça um push com nova `version` no `package.json`). O pacote `paperclip-plugin-octopuscms` será publicado automaticamente.

### 2. Instalar pela interface do Paperclip (Zero Terminal)
No seu Paperclip rodando via Docker Compose no Dokploy (com o volume persistente montado em `/paperclip` e banco PostgreSQL persistente):
1. Abra **Settings → System plugins → `+ Install system plugin`**.
2. Digite:
   ```text
   paperclip-plugin-octopuscms
   ```
3. Clique em **Install**. O Paperclip instala o pacote dentro do volume persistente `/paperclip/.paperclip/plugins/` e grava o estado no PostgreSQL — **ao atualizar a imagem do Paperclip no Dokploy, o plugin e suas configurações continuam intactos**.

### 3. Auto-atualização automática no Startup (Docker Compose / Dokploy)
Se quiser garantir que qualquer ambiente novo já suba com o plugin instalado e sempre atualizado no boot do container, mantenha os volumes persistentes no seu `docker-compose.yml` do Dokploy e dispare o helper idempotente em background após o servidor subir:

```yaml
services:
  paperclip:
    image: ghcr.io/paperclipai/paperclip:latest
    volumes:
      - paperclip_data:/paperclip
    # Opcional: auto-instala ou atualiza o plugin sem perder a configuração
    # após cada restart/upgrade do container
    post_start:
      - command:
          - sh
          - -c
          - "curl -fsSL https://raw.githubusercontent.com/fabio13araujo/octopuscms-paperclip-plugin/main/scripts/ensure-plugin-dokploy.sh | sh &"

volumes:
  paperclip_data:
```

*(Caso sua versão do Docker/Dokploy não suporte `post_start`, basta rodar uma vez no Terminal do container após um deploy limpo: `curl -fsSL https://raw.githubusercontent.com/fabio13araujo/octopuscms-paperclip-plugin/main/scripts/ensure-plugin-dokploy.sh | sh`.)*

---

## Configuração dos Sites no Paperclip
1. No painel do OctopusCMS (`/admin` → **MCP Server**), gere um Personal Access Token (`octo_mcp_...`) no escopo desejado (`read`, `design` ou `full`).
2. No Paperclip, abra **Settings → System plugins → OctopusCMS MCP Bridge** e adicione um ou mais sites em **Sites OctopusCMS**:
   - **siteId:** `cafeinati`
   - **label:** `Cafeinati`
   - **serverUrl:** `https://cafeinati.com.br/api/mcp`
   - **Token MCP (`octo_mcp_*`) ou Secret Ref:** cole o token `octo_mcp_...` (ou referência de Secret do Paperclip)
   - **isDefault:** `true`
3. Clique em **Save Configuration**.

## Ferramentas Disponíveis para Agentes
- `octopus_list_sites` — Lista os sites OctopusCMS disponíveis.
- `octopus_discover_tools` — Descobre dinamicamente as 67+ ferramentas MCP do site alvo (`search`, `includeSchemas`).
- `octopus_call_tool` — Executa qualquer ferramenta MCP (`siteId`, `toolName`, `arguments`).
- `octopus_read_resource` — Lê recursos `octopus://site/overview`, `octopus://widgets/custom-contract`, `octopus://analytics/summary`, `octopus://seo/health`, `octopus://pages/{pageId}`.
- `octopus_get_prompt` — Obtém workflows guiados (`design_high_converting_page`, `clone_page_across_sites`, `audit_and_optimize_seo_cro`).

---

## Desenvolvimento Local
```bash
cd packages/paperclip-plugin-octopuscms
npm install
npm run typecheck
npm test
npm run build
```
