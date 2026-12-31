#!/usr/bin/env bash
# Instala ou atualiza o servidor de odds numa VPS Linux com systemd. Uso, dentro da pasta odds-servidor:
#   sudo bash vps/instalar.sh           instala, sem ligar
#   sudo bash vps/instalar.sh --ligar   instala e liga (começa a ler as casas pelo IP desta VPS)
set -euo pipefail
[ "$(uname -s)" = Linux ] || { echo "Só na VPS Linux."; exit 1; }
[ "$(id -u)" = 0 ] || { echo "Rode com sudo."; exit 1; }
command -v systemctl >/dev/null || { echo "Esta VPS não usa systemd."; exit 1; }
command -v node >/dev/null || { echo "Instale o Node 20 ou mais novo."; exit 1; }
[ "$(node -p 'process.versions.node.split(".")[0]')" -ge 20 ] || { echo "O Node precisa ser 20 ou mais novo (tem $(node -v))."; exit 1; }

origem="$(cd "$(dirname "$0")/.." && pwd)"; destino=/opt/betwise-odds; segredo=/etc/betwise-odds.env
if systemctl is-active --quiet betwise-odds && [ "${1:-}" != --ligar ]; then
  echo "O serviço já está ligado. Para atualizar e reiniciar: sudo bash vps/instalar.sh --ligar"; exit 1
fi
getent group betwise-odds >/dev/null || groupadd --system betwise-odds
id betwise-odds >/dev/null 2>&1 || useradd --system --gid betwise-odds --no-create-home --shell /usr/sbin/nologin betwise-odds
install -d "$destino"; install -d -o betwise-odds -g betwise-odds "$destino/data"
if [ "$origem" != "$destino" ]; then cp -r "$origem"/{casas.json,package.json,server.js,lib,public,vps} "$destino/"; fi
# O serviço roda com outro usuário: precisa conseguir ler o código, mesmo se o clone veio com permissão fechada
chmod -R a+rX "$destino"/{casas.json,package.json,server.js,lib,public,vps}

if [ ! -f "$segredo" ]; then
  (umask 077; printf 'ODDS_API_TOKEN=%s\nPORT=3000\nHOST=127.0.0.1\n' "$(node -e 'console.log(require("crypto").randomBytes(32).toString("hex"))')" > "$segredo")
  echo "Senha criada em $segredo. A Vercel usa a mesma."
fi
install -m 644 "$destino/vps/betwise-odds.service" /etc/systemd/system/betwise-odds.service
systemctl daemon-reload
if [ "${1:-}" = --ligar ]; then
  systemctl enable betwise-odds; systemctl restart betwise-odds; sleep 2
  systemctl --no-pager --lines=15 status betwise-odds
else
  echo "Instalado, desligado. Confira as casas e depois: sudo bash vps/instalar.sh --ligar"
fi
