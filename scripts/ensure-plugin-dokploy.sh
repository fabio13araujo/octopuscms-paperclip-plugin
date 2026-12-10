#!/bin/sh
set -eu

# Script idempotente para Dokploy / Docker Compose:
# Garante que o plugin `paperclip-plugin-octopuscms` esteja instalado e atualizado
# após qualquer upgrade da imagem do Paperclip, sem perder a configuração salva no banco.

PACKAGE_NAME="${OCTOPUS_PAPERCLIP_NPM_PACKAGE:-paperclip-plugin-octopuscms}"
PLUGIN_KEY="${OCTOPUS_PAPERCLIP_PLUGIN_KEY:-octopuscms.mcp-bridge}"
API_PORT="${PORT:-3100}"
HEALTH_URL="http://127.0.0.1:${API_PORT}/api/health"
MAX_WAIT_SECONDS="${OCTOPUS_PAPERCLIP_WAIT_SECONDS:-60}"

run_paperclip_cli() {
  if command -v paperclipai >/dev/null 2>&1; then
    paperclipai "$@"
    return $?
  fi
  for dir in "${PAPERCLIP_HOME:-}" "/app" "/root/paperclip" "$(pwd)"; do
    [ -n "$dir" ] || continue
    if [ -f "$dir/cli/dist/index.js" ]; then
      node "$dir/cli/dist/index.js" "$@"
      return $?
    fi
    if [ -f "$dir/cli/src/index.ts" ] && command -v pnpm >/dev/null 2>&1; then
      (cd "$dir" && pnpm --filter paperclipai exec tsx src/index.ts "$@")
      return $?
    fi
  done
  echo "Erro: CLI do Paperclip não encontrada." >&2
  return 1
}

echo ">> Aguardando Paperclip ficar pronto em ${HEALTH_URL}..."
waited=0
while [ "$waited" -lt "$MAX_WAIT_SECONDS" ]; do
  if command -v curl >/dev/null 2>&1 && curl -fsS "${HEALTH_URL}" >/dev/null 2>&1; then
    break
  fi
  sleep 2
  waited=$((waited + 2))
done

if run_paperclip_cli plugin inspect "${PLUGIN_KEY}" >/dev/null 2>&1; then
  echo ">> Plugin ${PLUGIN_KEY} já instalado — verificando atualização (${PACKAGE_NAME})..."
  run_paperclip_cli plugin upgrade "${PLUGIN_KEY}" || echo "⚠️ Upgrade ignorado (já na versão mais recente ou offline)."
else
  echo ">> Instalando ${PACKAGE_NAME} pela primeira vez..."
  run_paperclip_cli plugin install "${PACKAGE_NAME}"
fi

echo "✅ Plugin ${PLUGIN_KEY} pronto e persistido!"
