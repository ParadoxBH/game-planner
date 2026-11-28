#!/usr/bin/env bash
# Atualiza a produção com o que está no GitHub (branch main).
# Roda na VPS. Do seu PC, depois do git push:
#
#   ssh gameplanner-vps /opt/game-planner/deploy/update.sh
#
set -euo pipefail

cd "$(dirname "$0")/.."

echo "==> Baixando do GitHub"
git fetch --quiet origin main
if [ "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)" ]; then
  echo "    Já está na versão mais nova ($(git log --oneline -1))."
  [ "${1:-}" = "--force" ] || exit 0
fi
git reset --quiet --hard origin/main
echo "    Agora em: $(git log --oneline -1)"

echo "==> Reconstruindo e reiniciando (o banco e as imagens são mantidos)"
cd backend
docker compose -f docker-compose.prod.yml up -d --build --remove-orphans

echo "==> Esperando o backend responder"
for _ in $(seq 1 60); do
  if curl -fsS -m 3 http://127.0.0.1:8081/actuator/health 2>/dev/null | grep -q '"UP"'; then
    echo "    OK: site no ar."
    docker image prune -f >/dev/null
    exit 0
  fi
  sleep 3
done

echo "    ERRO: o backend não respondeu. Últimas linhas do log:"
docker compose -f docker-compose.prod.yml logs --tail 40 app
exit 1
