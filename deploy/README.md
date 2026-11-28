# Deploy — VPS Hostinger em `gameplanner.paradoxbh.cloud`

```
Internet ──443──▶ Caddy da VPS (HTTPS automático)
                   ├─ gameplanner.paradoxbh.cloud ─▶ 127.0.0.1:8081  (container web)
                   └─ outro.paradoxbh.cloud       ─▶ 127.0.0.1:8082  (próximos projetos)

container web (backend/docker-compose.prod.yml)
   ├─ /                          → front (dist/ do Vite)
   └─ /api/*, /media/*, /actuator/* → app:8080 → db (PostGIS)
```

Front e API no mesmo domínio: sem CORS e sem a porta 8080 exposta. Cada projeto novo na VPS
é um compose próprio publicando uma porta no loopback, mais um bloco no `/etc/caddy/Caddyfile`.

| Arquivo | Para quê |
|---|---|
| `Dockerfile.web` (raiz) | build do front (`--base=/`, API relativa) + Caddy servindo os estáticos |
| `deploy/Caddyfile.web` | Caddy de dentro do container: estáticos + repasse de `/api` e `/media` |
| `deploy/Caddyfile` | modelo do Caddy da borda (VPS), com HTTPS |
| `backend/docker-compose.prod.yml` | `db` + `app` + `web` |
| `backend/.env.example` | segredos de produção (copiar para `backend/.env`) |

## 1. DNS (uma vez)

Painel Hostinger → **Domínios → paradoxbh.cloud → DNS / Nameservers** → adicionar:

| Tipo | Nome | Aponta para | TTL |
|---|---|---|---|
| A | `gameplanner` | IP da VPS | 300 |

Opcional: um `A` com nome `*` faz qualquer subdomínio futuro já cair na VPS.
Conferir (do seu PC): `nslookup gameplanner.paradoxbh.cloud` deve devolver o IP da VPS.

## 2. Preparar a VPS (uma vez)

```bash
ssh root@IP_DA_VPS

apt update && apt upgrade -y

# Docker (pular se o template da Hostinger já trouxe: docker --version)
curl -fsSL https://get.docker.com | sh

# Firewall: SSH, HTTP (emissão do certificado) e HTTPS
ufw allow OpenSSH && ufw allow 80/tcp && ufw allow 443/tcp && ufw --force enable
```

Se o painel da Hostinger tiver firewall próprio ativo para a VPS, liberar 80 e 443 lá também.

Caddy (repositório oficial):

```bash
apt install -y debian-keyring debian-archive-keyring apt-transport-https curl
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | tee /etc/apt/sources.list.d/caddy-stable.list
apt update && apt install -y caddy
```

## 3. Subir o game-planner

```bash
git clone https://github.com/ParadoxBH/game-planner.git /opt/game-planner
cd /opt/game-planner/backend

cp .env.example .env
openssl rand -base64 48   # cole como JWT_SECRET
openssl rand -base64 24   # cole como POSTGRES_PASSWORD
nano .env

docker compose -f docker-compose.prod.yml up -d --build
docker compose -f docker-compose.prod.yml ps      # db, app (healthy) e web
curl -s http://127.0.0.1:8081/actuator/health     # {"status":"UP",...}
```

O primeiro build demora (Maven + npm). Ligar o HTTPS:

```bash
cp /opt/game-planner/deploy/Caddyfile /etc/caddy/Caddyfile
systemctl reload caddy
```

Abrir `https://gameplanner.paradoxbh.cloud`. Se o certificado não sair: `journalctl -u caddy -n 50`
(quase sempre é DNS ainda não propagado ou porta 80 fechada).

## 4. Dados

O banco nasce vazio (o Flyway cria o schema na subida). Duas opções:

**a) Começar do zero:** registrar a conta pelo site e promover a admin:

```bash
cd /opt/game-planner/backend
docker compose -f docker-compose.prod.yml exec db psql -U gameplanner -d gameplanner \
  -c "UPDATE app_user SET platform_admin = true, verified = true WHERE username = 'seu-usuario';"
```

**b) Levar o banco e as imagens do seu PC** (PowerShell, na pasta `backend/`, com o banco local de pé):

```powershell
docker exec gameplanner-db pg_dump -U gameplanner -d gameplanner -Fc -f /tmp/gameplanner.dump
docker cp gameplanner-db:/tmp/gameplanner.dump .\gameplanner.dump
tar -czf media.tgz -C var/media .
scp gameplanner.dump media.tgz root@IP_DA_VPS:/tmp/
```

Na VPS (o `app` parado durante a restauração):

```bash
cd /opt/game-planner/backend
C="docker compose -f docker-compose.prod.yml"
$C stop app
$C cp /tmp/gameplanner.dump db:/tmp/gameplanner.dump
$C exec db pg_restore -U gameplanner -d gameplanner --clean --if-exists --no-owner /tmp/gameplanner.dump
# Imagens: extrai no volume media-data, com o dono do usuário da aplicação (uid 10001)
$C run --rm --no-deps -u 0 -v /tmp:/in --entrypoint sh app \
  -c "tar -xzf /in/media.tgz -C /var/lib/gameplanner/media && chown -R 10001:10001 /var/lib/gameplanner/media"
$C start app
```

O `pg_restore` pode avisar sobre objetos do PostGIS que já existem — é esperado.
Os dois lados usam a mesma imagem `postgis/postgis:16-3.4`.

## 5. Atualizar

O servidor é um clone do GitHub (`/opt/game-planner`). Do seu PC, na pasta do projeto, com
tudo commitado no `main`:

```powershell
npm run deploy
```

Isso (`scripts/deploy-vps.js`) faz o `git push` do `main` e roda `deploy/update.sh` na VPS, que
baixa o `main`, reconstrói as imagens, reinicia e espera o backend responder. Banco, imagens e
`.env` ficam intactos (moram em volumes e fora do Git). Se o servidor já estiver na versão mais
nova, nada é reconstruído; `npm run deploy -- --force` reconstrói mesmo assim.

Só o que está **commitado** vai para o servidor: o script avisa se há alteração sem commit e
recusa rodar fora do `main`. Sem npm, o equivalente é
`git push` e `ssh gameplanner-vps /opt/game-planner/deploy/update.sh`.

O acesso `ssh gameplanner-vps` usa a chave `~/.ssh/gameplanner_vps` e o atalho em `~/.ssh/config`.
Em outro computador (o de casa, por exemplo), é preciso levar os dois ou criar uma chave nova
e adicioná-la ao `/root/.ssh/authorized_keys` do servidor.

## 6. Outro projeto no mesmo domínio

1. DNS: `A` `outro` → IP da VPS (dispensável se já tiver o `*`).
2. O compose do projeto publica em `127.0.0.1:8082` (uma porta livre por projeto).
3. Acrescentar ao `/etc/caddy/Caddyfile`:
   ```
   outro.paradoxbh.cloud {
       reverse_proxy 127.0.0.1:8082
   }
   ```
4. `systemctl reload caddy`.

## Testar localmente antes

Na pasta `backend/`, com um `.env` de teste (pode ser cópia do `.env.example` com valores quaisquer):

```powershell
docker compose -f docker-compose.prod.yml -p gp-prodtest up -d --build
```

Abrir `http://localhost:8081`. Para derrubar e apagar os volumes de teste:
`docker compose -f docker-compose.prod.yml -p gp-prodtest down -v`.
