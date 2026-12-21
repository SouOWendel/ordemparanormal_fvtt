/**
 * Aplica o PATH_RENAMES aos compêndios do sistema em `packs/_source` (camada 4 da migração).
 *
 * Roda uma vez por mudança de caminho; o diff dos JSON entra no PR para revisão e depois vem
 * o `npm run build:db`. Pode rodar de novo sem efeito: só reescreve arquivos que mudaram.
 *
 *   node ./utils/migrate-packs.mjs            # grava
 *   node ./utils/migrate-packs.mjs --dry-run  # só lista o que mudaria
 */
import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { normalizeItemValues } from "../module/migration/item-values.mjs";
import { fileURLToPath } from "node:url";
import {
	migrateEffectChanges,
	migrateMacroCommand,
	migrateSourcePaths,
	migrateTokenAttributes,
	renamesFor,
} from "../module/migration/path-renames.mjs";

const ACTOR_TYPES = new Set(["agent", "threat"]);

/**
 * Migra um documento de compêndio em memória.
 * @param {object} doc
 * @returns {boolean}  Se algo mudou.
 */
export function migratePackDocument(doc) {
	let changed = false;
	const isActor = ACTOR_TYPES.has(doc?.type) && doc.system;
	const isMacro = typeof doc?.command === "string";

	if (isActor) {
		const renames = renamesFor("Actor", doc.type);
		changed = migrateSourcePaths(doc.system, renames) || changed;
		changed = _migrateToken(doc.prototypeToken, renames) || changed;
		for (const effect of doc.effects ?? []) changed = _migrateEffect(effect, renames) || changed;
		for (const item of doc.items ?? []) changed = _migrateItem(item) || changed;
	} else if (isMacro) {
		if (doc.type === "script") {
			const actorRenames = renamesFor("Actor", null);
			const actorFrom = new Set(actorRenames.map((r) => r.from));
			const itemRenames = renamesFor("Item", null).filter((r) => !actorFrom.has(r.from));
			const command = migrateMacroCommand(doc.command, [...actorRenames, ...itemRenames]);
			if (command !== null) {
				doc.command = command;
				changed = true;
			}
		}
	} else if (doc?.system) {
		changed = _migrateItem(doc);
	}
	return changed;
}

function _migrateItem(item) {
	let changed = migrateSourcePaths(item.system, renamesFor("Item", item.type));
	changed = normalizeItemValues(item.type, item.system).length > 0 || changed;
	// Efeitos de itens agem no ator que os carrega, cujo tipo não se sabe aqui.
	for (const effect of item.effects ?? []) changed = _migrateEffect(effect, renamesFor("Actor", null)) || changed;
	return changed;
}

function _migrateEffect(effect, renames) {
	let changed = false;
	for (const holder of [effect, effect.system]) {
		if (!Array.isArray(holder?.changes)) continue;
		const migrated = migrateEffectChanges(holder.changes, renames);
		if (migrated) {
			holder.changes = migrated;
			changed = true;
		}
	}
	return changed;
}

function _migrateToken(token, renames) {
	const update = migrateTokenAttributes(token, renames);
	for (const [key, value] of Object.entries(update)) {
		const parts = key.split(".");
		const leaf = parts.pop();
		let target = token;
		for (const part of parts) target = target[part];
		target[leaf] = value;
	}
	return Object.keys(update).length > 0;
}

async function* _jsonFiles(dir) {
	for (const entry of await readdir(dir, { withFileTypes: true })) {
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) yield* _jsonFiles(full);
		else if (entry.name.endsWith(".json")) yield full;
	}
}

async function main() {
	const dryRun = process.argv.includes("--dry-run");
	const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../packs/_source");
	const changed = [];
	for await (const file of _jsonFiles(root)) {
		const text = await readFile(file, "utf8");
		const doc = JSON.parse(text);
		if (!migratePackDocument(doc)) continue;
		changed.push(path.relative(root, file));
		// Mantém a indentação de cada arquivo (há fontes com tab e com dois espaços).
		const indent = text.match(/\n([ \t]+)"/)?.[1] ?? "\t";
		const eol = text.endsWith("\n") ? "\n" : "";
		if (!dryRun) await writeFile(file, `${JSON.stringify(doc, null, indent)}${eol}`);
	}
	console.log(`${changed.length} arquivo(s) ${dryRun ? "mudariam" : "migrados"}:`);
	for (const file of changed) console.log(`  ${file}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
