#!/bin/sh
set -eu

RELEASE_URL="${OCTOPUS_PAPERCLIP_RELEASE_URL:-https://github.com/fabio13araujo/octopuscms-paperclip-plugin/releases/download/paperclip-plugin-latest/octopuscms-paperclip-plugin.tgz}"
INSTALL_DIR="${OCTOPUS_PAPERCLIP_PLUGIN_DIR:-/tmp/octopuscms-paperclip-plugin}"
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

echo ">> Extraindo pacote pré-compilado..."
tar -xzf "${TARBALL_PATH}" -C "${INSTALL_DIR}" --strip-components=1

echo ">> Instalando plugin no Paperclip..."
if command -v paperclipai >/dev/null 2>&1; then
  paperclipai plugin install "${INSTALL_DIR}"
elif command -v pnpm >/dev/null 2>&1; then
  pnpm paperclipai plugin install "${INSTALL_DIR}"
elif command -v npx >/dev/null 2>&1; then
  npx --yes paperclipai plugin install "${INSTALL_DIR}"
else
  echo "Erro: CLI 'paperclipai' não encontrada (tente rodar dentro do container principal do Paperclip)." >&2
  exit 1
fi

echo "✅ @octopuscms/paperclip-plugin instalado com sucesso!"
echo "   Próximo passo: configure os Sites e o Secret (octo_mcp_...) em Settings -> Plugins no Paperclip."
