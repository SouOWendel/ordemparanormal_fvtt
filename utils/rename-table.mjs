/**
 * Gera a tabela de caminhos do guia de migração (`docs/guia-migracao-9.0.md`) a partir da
 * tabela de renomes do sistema, para que as duas nunca discordem.
 *
 * Uso: `node utils/rename-table.mjs` mostra a tabela; `--write` a grava no guia.
 */
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PATH_RENAMES, isNestedRename, isSimpleRename } from "../module/migration/path-renames.mjs";

export const GUIDE_PATH = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../docs/guia-migracao-9.0.md");
export const BEGIN =
	"<!-- tabela-de-caminhos:inicio (gerada por utils/rename-table.mjs) -->\n<!-- prettier-ignore-start -->";
export const END = "<!-- prettier-ignore-end -->\n<!-- tabela-de-caminhos:fim -->";

const TYPE_LABELS = {
	agent: "agente",
	threat: "ameaça",
	ability: "habilidade",
	ammunition: "munição",
	armament: "armamento",
	class: "classe",
	generalEquipment: "equipamento",
	origin: "origem",
	path: "trilha",
	protection: "proteção",
	ritual: "ritual",
};

/** Uma linha por renome; as 28 perícias viram uma linha só. */
function rows() {
	const result = [];
	const seen = new Set();
	for (const rename of PATH_RENAMES) {
		const skill = /^skills\.[^.]+\.attr$/.test(rename.from);
		const from = skill ? "skills.<perícia>.attr" : rename.from;
		const to = skill ? "skills.<perícia>.ability" : rename.to;
		const types = (rename.types ?? []).map((t) => TYPE_LABELS[t] ?? t).join(", ");
		const key = `${rename.documentName}|${from}|${to}|${types}`;
		if (skill && seen.has(key)) continue;
		seen.add(key);
		result.push({ document: rename.documentName === "Actor" ? "Ator" : "Item", from, to, types, rename, skill });
	}
	return result;
}

function note({ rename, skill }) {
	if (skill) return 'Lista `["dex"]` vira texto `"dex"`; o valor inicial antigo vira o atributo certo da perícia.';
	if (rename.merge) return "Texto juntado às anotações" + (rename.label ? ` (título "${rename.label}")` : "") + ".";
	if (rename.to === null) return "Removido.";
	if (isNestedRename(rename)) return "O caminho antigo agora é um objeto.";
	if (rename.transform) return "Valor convertido.";
	return "";
}

function shim({ rename }) {
	if (rename.to === null || rename.merge || isNestedRename(rename)) return "não";
	return isSimpleRename(rename) || rename.transform ? "sim" : "não";
}

/** @returns {string} Tabela em Markdown. */
export function renameTableMarkdown() {
	const code = (text) => (text ? `\`${text}\`` : "—");
	const lines = [
		"| Documento | Tipos | Antes (`system.`) | Depois (`system.`) | Antigo ainda responde até a 10.0 | Observação |",
		"|---|---|---|---|---|---|",
	];
	for (const row of rows()) {
		lines.push(`| ${row.document} | ${row.types} | ${code(row.from)} | ${code(row.to)} | ${shim(row)} | ${note(row)} |`);
	}
	return lines.join("\n");
}

/** O guia com a tabela atual entre os marcadores. */
export function withTable(guide) {
	const start = guide.indexOf(BEGIN);
	const end = guide.indexOf(END);
	if (start < 0 || end < start) throw new Error(`Marcadores da tabela não encontrados em ${GUIDE_PATH}`);
	return `${guide.slice(0, start + BEGIN.length)}\n\n${renameTableMarkdown()}\n\n${guide.slice(end)}`;
}

async function main() {
	if (!process.argv.includes("--write")) {
		process.stdout.write(`${renameTableMarkdown()}\n`);
		return;
	}
	const guide = await readFile(GUIDE_PATH, "utf8");
	await writeFile(GUIDE_PATH, withTable(guide));
	process.stdout.write(`Tabela atualizada em ${path.relative(process.cwd(), GUIDE_PATH)}\n`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
