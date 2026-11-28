/**
 * npm run deploy — publica o main em https://gameplanner.paradoxbh.cloud
 *
 * 1. Confere que está no main (é o que o servidor publica).
 * 2. Avisa se há alteração sem commit: ela NÃO vai para o servidor.
 * 3. git push origin main
 * 4. Roda deploy/update.sh na VPS (baixa, reconstrói, reinicia, espera o backend).
 *
 * Precisa do acesso SSH "gameplanner-vps" (chave em ~/.ssh, ver deploy/README.md).
 * Argumentos extras vão para o update.sh: npm run deploy -- --force
 */
import { spawnSync } from "node:child_process";

const SSH_HOST = "gameplanner-vps";
const UPDATE_SCRIPT = "/opt/game-planner/deploy/update.sh";

function run(cmd, args) {
  const result = spawnSync(cmd, args, { stdio: "inherit" });
  if (result.error) throw result.error;
  return result.status ?? 1;
}

function output(cmd, args) {
  return spawnSync(cmd, args, { encoding: "utf8" }).stdout.trim();
}

function fail(message) {
  console.error(`\n✖ ${message}\n`);
  process.exit(1);
}

const branch = output("git", ["rev-parse", "--abbrev-ref", "HEAD"]);
if (branch !== "main") {
  fail(`Você está no branch "${branch}". O servidor publica o main: troque para ele (git checkout main) e junte as mudanças.`);
}

const pending = output("git", ["status", "--porcelain"]);
if (pending) {
  console.warn("⚠ Alterações sem commit (NÃO vão para o servidor):");
  console.warn(pending.split("\n").map((line) => `   ${line}`).join("\n"));
  console.warn("");
}

console.log("==> Enviando o main para o GitHub");
if (run("git", ["push", "origin", "main"]) !== 0) {
  fail("O git push falhou. Se o GitHub tem commits que você não tem, rode git pull e tente de novo.");
}

console.log(`\n==> Atualizando o servidor (${SSH_HOST})`);
const status = run("ssh", [SSH_HOST, UPDATE_SCRIPT, ...process.argv.slice(2)]);
if (status === 255) {
  fail(`Não consegui entrar no servidor por SSH. Teste: ssh ${SSH_HOST} "echo ok" (ver deploy/README.md).`);
}
if (status !== 0) fail("A atualização no servidor falhou (log acima).");

console.log("\n✔ Publicado: https://gameplanner.paradoxbh.cloud\n");
