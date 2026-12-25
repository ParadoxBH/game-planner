/**
 * Lista (e, com --apply, apaga) os NPCs repetidos do Hytale que ficaram no servidor.
 *
 * O jogo tem um papel por comportamento do mesmo bicho (Skeleton_Soldier, _Patrol, _Wander). O minerador hoje junta
 * os iguais e grava em raw/npc-aliases.txt quem virou apelido de quem, mas o envio não apaga os que já estavam lá.
 *
 *   node scripts/clean-hytale-npcs.js                           só lista; não faz login nem altera nada
 *   node scripts/clean-hytale-npcs.js --apply --user <usuário>  apaga, depois de confirmar digitando a quantidade
 *
 * Opções: --api <url> (padrão: produção), --out <pasta> (padrão: a saída do HytaleOffline).
 * A senha é pedida sem eco, ou lida de GP_PASSWORD. A conta precisa ser moderadora do jogo.
 *
 * Só entra na lista quem é apelido, não está na geração local e tem o base no servidor. Ficam de fora os editados por
 * outra conta e os ainda citados por outro documento (envie a geração atual antes, que os locais e spawns passam a
 * citar o base). A API guarda o último estado: POST .../entities/{id}/revisions/{n}/restore desfaz.
 */
import { readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const GAME = "hytale";
const PAGE_SIZE = 200;
/** Todo conteúdo que pode citar uma entidade. */
const KINDS = [
  "entities", "items", "recipes", "shops", "shop-categories", "maps", "locations", "spawn-points",
  "collections", "collection-groups", "events", "codes", "shortcuts",
];
/** Textos livres: um id aqui não é referência. */
const TEXT_FIELDS = new Set(["name", "summary", "description", "meta", "media"]);

function readOptions() {
  try {
    return parseArgs({
      options: {
        apply: { type: "boolean", default: false },
        user: { type: "string" },
        api: { type: "string", default: "https://gameplanner.paradoxbh.cloud" },
        out: { type: "string", default: join(ROOT, "dataminers/tools/HytaleOffline/out/hytale") },
      },
    }).values;
  } catch (error) {
    throw new Error(`${error.message}\nUso: node scripts/clean-hytale-npcs.js [--apply --user <usuário>] [--api <url>] [--out <pasta>]`);
  }
}

const options = readOptions();
const origin = options.api.replace(/\/+$/, "").replace(/\/api\/v1$/, "");
const gamePath = `/games/${GAME}`;

async function request(method, path, { body, token } = {}) {
  for (let attempt = 1; ; attempt++) {
    const response = await fetch(`${origin}/api/v1${path}`, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(120_000),
    });
    if (response.status === 429 && attempt <= 6) {
      await new Promise((done) => setTimeout(done, Math.min(30, 2 ** attempt) * 1000));
      continue;
    }
    const text = await response.text();
    if (!response.ok) {
      const error = new Error(`${method} ${path}: HTTP ${response.status} ${text.slice(0, 300)}`);
      error.status = response.status;
      throw error;
    }
    return text ? JSON.parse(text) : null;
  }
}

async function fetchAll(kind) {
  const documents = [];
  for (let page = 0; ; page++) {
    const result = await request("POST", `${gamePath}/${kind}/query?page=${page}&size=${PAGE_SIZE}`);
    documents.push(...result.content);
    if (page + 1 >= result.totalPages) {
      // Página que mudou durante a leitura esconderia uma referência: melhor parar.
      if (documents.length !== result.total) {
        throw new Error(`${kind}: vieram ${documents.length} de ${result.total} documentos; rode de novo.`);
      }
      return documents;
    }
  }
}

function readLocal() {
  const read = (name) => readFileSync(join(resolve(options.out), name), "utf8").replace(/^\uFEFF/, "");
  const aliases = new Map(
    read("raw/npc-aliases.txt").split(/\r?\n/).filter((line) => line.trim()).map((line) => {
      const [alias, base, ...rest] = line.split(" -> ").map((part) => part.trim());
      if (!alias || !base || rest.length) throw new Error(`Linha inesperada em npc-aliases.txt: ${line}`);
      return [alias, base];
    }),
  );
  const current = new Set(JSON.parse(read("entities.json")).map((entity) => entity.extId));
  if (!aliases.size || !current.size) throw new Error("Geração local vazia: rode o HytaleOffline antes.");
  return { aliases, current, generatedAt: statSync(join(resolve(options.out), "entities.json")).mtime };
}

/** Ids de `wanted` citados pelo documento; { kind, extId } de outro tipo não conta. */
function citedIds(document, wanted) {
  const found = new Set();
  const walk = (value) => {
    if (typeof value === "string") {
      if (wanted.has(value)) found.add(value);
    } else if (Array.isArray(value)) {
      value.forEach(walk);
    } else if (value && typeof value === "object") {
      if (typeof value.kind === "string" && "extId" in value && value.kind !== "entity") return;
      Object.values(value).forEach(walk);
    }
  };
  for (const [field, value] of Object.entries(document)) {
    if (field !== "extId" && !TEXT_FIELDS.has(field)) walk(value);
  }
  return found;
}

async function buildPlan() {
  const { aliases, current, generatedAt } = readLocal();
  const content = {};
  for (const kind of KINDS) content[kind] = await fetchAll(kind);

  const online = new Map(content.entities.map((entity) => [entity.extId, entity]));
  const candidates = new Map();
  const skipped = [];
  for (const [alias, base] of aliases) {
    const entity = online.get(alias);
    if (!entity) continue;
    const { createdBy, updatedBy } = entity.meta ?? {};
    if (current.has(alias)) skipped.push({ entity, reason: "está na geração atual" });
    else if (!current.has(base) || !online.has(base)) skipped.push({ entity, reason: `o base ${base} não está no servidor ou na geração atual` });
    else if (createdBy !== updatedBy) skipped.push({ entity, reason: `criado por ${createdBy} e editado por ${updatedBy}` });
    else candidates.set(alias, { entity, base, citedBy: [] });
  }

  // Quem fica de fora volta a contar como documento que cita: repete até a lista parar de mudar.
  for (let changed = true; changed;) {
    changed = false;
    for (const candidate of candidates.values()) candidate.citedBy = [];
    for (const kind of KINDS) {
      for (const document of content[kind]) {
        if (kind === "entities" && candidates.has(document.extId)) continue;
        for (const id of citedIds(document, candidates)) candidates.get(id).citedBy.push(`${kind}/${document.extId}`);
      }
    }
    for (const [alias, { entity, citedBy }] of candidates) {
      if (!citedBy.length) continue;
      const more = citedBy.length > 3 ? ` e mais ${citedBy.length - 3}` : "";
      skipped.push({ entity, reason: `citado por ${citedBy.slice(0, 3).join(", ")}${more}`, cited: true });
      candidates.delete(alias);
      changed = true;
    }
  }

  const unknown = content.entities.filter((entity) => !current.has(entity.extId) && !aliases.has(entity.extId));
  const missing = [...current].filter((id) => !online.has(id));
  return { generatedAt, online, candidates, skipped, unknown, missing };
}

function report({ generatedAt, online, candidates, skipped, unknown, missing }) {
  console.log(`Servidor: ${origin} (${online.size} entidades)`);
  console.log(`Geração local: ${generatedAt.toLocaleString("pt-BR")}\n`);

  console.log(`A apagar: ${candidates.size}`);
  for (const [alias, { entity, base }] of candidates) console.log(`  ${alias} -> ${base}  (${entity.name})`);

  console.log(`\nRepetidos que ficam: ${skipped.length}`);
  for (const { entity, reason } of skipped) console.log(`  ${entity.extId} (${entity.name}): ${reason}`);

  if (unknown.length) {
    console.log(`\nFora da geração atual, mas não são apelidos (este script não mexe): ${unknown.length}`);
    for (const entity of unknown) console.log(`  ${entity.extId} (${entity.name})`);
  }
  if (missing.length) {
    console.log(`\nNa geração atual e ainda não enviados: ${missing.length}`);
    for (const id of missing) console.log(`  ${id}`);
  }
  if (missing.length || skipped.some((entry) => entry.cited)) {
    console.log("\n⚠ O servidor não está com a geração atual: envie-a (HytaleOffline --upload) e rode este script de novo.");
  }
}

function askPassword(prompt) {
  if (process.env.GP_PASSWORD) return process.env.GP_PASSWORD;
  if (!process.stdin.isTTY) throw new Error("Sem terminal para pedir a senha: defina GP_PASSWORD.");
  return new Promise((done, reject) => {
    let password = "";
    const finish = (action) => {
      process.stdin.off("data", onData);
      process.stdin.setRawMode(false);
      process.stdin.pause();
      process.stdout.write("\n");
      action();
    };
    const onData = (chunk) => {
      for (const char of chunk) {
        if (char === "\r" || char === "\n") return finish(() => done(password));
        if (char === "\u0003") return finish(() => reject(new Error("Cancelado.")));
        if (char === "\b" || char === "\u007f") password = password.slice(0, -1);
        else if (char >= " ") password += char;
      }
    };
    process.stdout.write(prompt);
    process.stdin.setEncoding("utf8");
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.on("data", onData);
  });
}

async function apply(candidates) {
  const password = await askPassword(`Senha de ${options.user}: `);
  let tokens = await request("POST", "/auth/login", { body: { username: options.user, password } });

  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await terminal.question(`Apagar ${candidates.size} entidades de ${origin}? Digite ${candidates.size} para confirmar: `);
  terminal.close();
  if (answer.trim() !== String(candidates.size)) {
    console.log("Nada foi apagado.");
    return;
  }

  let deleted = 0;
  try {
    for (const alias of candidates.keys()) {
      const remove = () => request("DELETE", `${gamePath}/entities/${encodeURIComponent(alias)}`, { token: tokens.accessToken });
      try {
        await remove();
      } catch (error) {
        if (error.status !== 401) throw error;
        tokens = await request("POST", "/auth/refresh", { body: { refreshToken: tokens.refreshToken } });
        await remove();
      }
      deleted++;
      console.log(`  apagado ${alias}`);
    }
  } finally {
    console.log(`\nApagadas ${deleted} de ${candidates.size}.`);
  }
}

try {
  if (options.apply && !options.user) throw new Error("--apply precisa de --user <usuário>.");
  const plan = await buildPlan();
  report(plan);
  if (!options.apply) console.log("\nSó listagem: nada foi alterado.");
  else if (plan.candidates.size) await apply(plan.candidates);
} catch (error) {
  console.error(`\n✖ ${error.message}\n`);
  process.exitCode = 1;
}
