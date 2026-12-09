#!/bin/sh
set -eu

RELEASE_URL="${OCTOPUS_PAPERCLIP_RELEASE_URL:-https://github.com/fabio13araujo/octopuscms-paperclip-plugin/releases/download/paperclip-plugin-latest/octopuscms-paperclip-plugin.tgz}"

if [ -n "${OCTOPUS_PAPERCLIP_PLUGIN_DIR:-}" ]; then
  INSTALL_DIR="${OCTOPUS_PAPERCLIP_PLUGIN_DIR}"
elif [ -d "/paperclip" ]; then
  INSTALL_DIR="/paperclip/octopuscms-paperclip-plugin"
elif [ -d "/root/paperclip" ]; then
  INSTALL_DIR="/root/paperclip/.plugins-local/octopuscms-paperclip-plugin"
else
  INSTALL_DIR="/tmp/octopuscms-paperclip-plugin"
fi

TARBALL_PATH="${INSTALL_DIR}/octopuscms-paperclip-plugin.tgz"

echo ">> Baixando @octopuscms/paperclip-plugin de ${RELEASE_URL}..."
rm -rf "${INSTALL_DIR}"
mkdir -p "${INSTALL_DIR}"

if command -v curl >/dev/null 2>&1; then
  curl -fsSL "${RELEASE_URL}" -o "${TARBALL_PATH}"
elif command -v wget >/dev/null 2>&1; then
  wget -qO "${TARBALL_PATH}" "${RELEASE_URL}"
else
  echo "Erro: nem 'curl' nem 'wget' encontrados no container." >&2
  exit 1
fi

echo ">> Extraindo pacote pré-compilado em ${INSTALL_DIR}..."
tar -xzf "${TARBALL_PATH}" -C "${INSTALL_DIR}" --strip-components=1
rm -f "${TARBALL_PATH}"

install_via_cli() {
  if command -v paperclipai >/dev/null 2>&1; then
    paperclipai plugin install "${INSTALL_DIR}" && return 0
  fi

  for dir in "${PAPERCLIP_HOME:-}" "/app" "/root/paperclip" "$(pwd)"; do
    [ -n "$dir" ] || continue
    if [ -f "$dir/cli/dist/index.js" ]; then
      node "$dir/cli/dist/index.js" plugin install "${INSTALL_DIR}" && return 0
    fi
    if [ -f "$dir/cli/src/index.ts" ] && [ -x "$dir/node_modules/.bin/tsx" ]; then
      (cd "$dir" && "$dir/node_modules/.bin/tsx" cli/src/index.ts plugin install "${INSTALL_DIR}") && return 0
    fi
    if [ -f "$dir/packages/cli/dist/index.js" ]; then
      node "$dir/packages/cli/dist/index.js" plugin install "${INSTALL_DIR}" && return 0
    fi
    if [ -f "$dir/package.json" ] && command -v pnpm >/dev/null 2>&1; then
      (cd "$dir" && pnpm --filter paperclipai exec tsx src/index.ts plugin install "${INSTALL_DIR}") && return 0
    fi
  done

  return 1
}

echo ">> Registrando plugin no Paperclip..."
if install_via_cli; then
  echo "✅ @octopuscms/paperclip-plugin instalado com sucesso!"
  echo "   Reinicie/abra o Paperclip e configure em Settings -> Plugins."
  exit 0
fi

# Fallback: tenta API local do servidor Paperclip (se estiver rodando em 127.0.0.1:PORT)
API_PORT="${PORT:-3100}"
if command -v curl >/dev/null 2>&1; then
  HTTP_CODE=$(curl -s -o /tmp/paperclip_install_res.txt -w "%{http_code}" \
    -X POST "http://127.0.0.1:${API_PORT}/api/plugins/install" \
    -H "Content-Type: application/json" \
    -d "{\"packageName\":\"${INSTALL_DIR}\",\"isLocalPath\":true}" || echo "000")
  if [ "$HTTP_CODE" = "200" ] || [ "$HTTP_CODE" = "201" ]; then
    echo "✅ @octopuscms/paperclip-plugin instalado via API local!"
    exit 0
  fi
fi

echo ""
echo "⚠️  O pacote já foi baixado e extraído em:"
echo "    ${INSTALL_DIR}"
echo ""
echo "   Para finalizar em 5 segundos, abra a interface web do Paperclip:"
echo "   Settings -> Plugins -> Install Plugin e cole o caminho acima:"
echo "   ${INSTALL_DIR}"
