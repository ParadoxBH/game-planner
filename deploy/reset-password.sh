#!/usr/bin/env bash
# Redefine a senha de uma conta direto no banco, para quem não consegue entrar (o site ainda não
# tem "esqueci a senha"). A senha é digitada aqui, sem aparecer na tela, e só o hash bcrypt vai
# para o banco. Todas as sessões da conta são encerradas.
#
# Do seu PC (o -t é obrigatório: é ele que deixa digitar a senha):
#
#   ssh -t gameplanner-vps /opt/game-planner/deploy/reset-password.sh <usuario>
#
set -euo pipefail

if [ $# -ne 1 ]; then
  echo "Uso: $0 <usuario>" >&2
  exit 1
fi
if [ ! -t 0 ]; then
  echo "Rode com ssh -t (precisa de terminal para digitar a senha)." >&2
  exit 1
fi

cd "$(dirname "$0")/../backend"
set -a; . ./.env; set +a
PSQL=(docker compose -f docker-compose.prod.yml exec -T db psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 -tA)

USERNAME=$(printf '%s' "$1" | tr '[:upper:]' '[:lower:]' | xargs)
if [ "$("${PSQL[@]}" -v u="$USERNAME" <<< "SELECT count(*) FROM app_user WHERE username = :'u';")" != "1" ]; then
  echo "Conta \"$USERNAME\" não existe." >&2
  exit 1
fi

read -rsp "Nova senha para $USERNAME: " PASSWORD; echo
read -rsp "Repita a nova senha: " CONFIRM; echo
if [ "$PASSWORD" != "$CONFIRM" ]; then
  echo "As senhas não são iguais. Nada foi alterado." >&2
  exit 1
fi
BYTES=$(printf '%s' "$PASSWORD" | wc -c)
if [ "${#PASSWORD}" -lt 10 ] || [ "$BYTES" -gt 72 ]; then
  echo "A senha precisa de 10 a 72 bytes (letra acentuada conta 2). Nada foi alterado." >&2
  exit 1
fi

# bcrypt custo 10, o mesmo da aplicação. A senha vai pela entrada padrão, nunca na linha de comando.
HASH=$(printf '%s\n' "$PASSWORD" | htpasswd -niBC 10 x | cut -d: -f2-)
unset PASSWORD CONFIRM

"${PSQL[@]}" -v u="$USERNAME" -v h="$HASH" <<< "
  UPDATE app_user SET password_hash = :'h', token_version = token_version + 1 WHERE username = :'u';" >/dev/null

echo "Senha de $USERNAME redefinida. Todas as sessões dessa conta foram encerradas: entre de novo no site."
