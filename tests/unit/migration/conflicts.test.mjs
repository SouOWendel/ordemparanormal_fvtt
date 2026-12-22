/**
 * Dados novos nunca são sobrescritos pelos antigos.
 *
 * Uma ficha pode ter os dois caminhos ao mesmo tempo: alguém preencheu o campo novo, mas o antigo
 * continua gravado (ficha migrada só na memória, módulo que gravou o caminho antigo, compêndio do
 * mundo ainda não migrado). Em todas as rotas de migração, o valor do caminho novo fica; o antigo só
 * preenche chaves que não existem no novo, e os textos juntados em `details.notes` são acrescentados
 * ao que já está lá.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import {
	PATH_RENAMES,
	renamesFor,
	migrateSourcePaths,
	buildRenameUpdate,
	getPath,
	setPath,
	isNestedRename,
} from "../../../module/migration/path-renames.mjs";
import { applyUpdate, buildFakeWorld } from "../../setup/fake-world.mjs";
import { migrateWorld } from "../../../module/migrations.mjs";

const ACTOR_TYPES = ["agent", "threat"];
const ITEM_TYPES = ["ability", "armament", "class", "generalEquipment", "origin", "path", "protection", "ritual"];

/** Um valor antigo e um novo, diferentes, no formato que cada caminho espera. */
function conflictingValues(rename) {
	const { from, to } = rename;
	if (/^skills\.[^.]+\.attr$/.test(from)) return { old: ["pre"], next: "str" };
	if (to === "equipped") return { old: false, next: true };
	if (from === "desloc") return { old: { value: 1, bonus: 1 }, next: { walk: 2, bonus: 3 } };
	if (/^(PV|PE|SAN|PD|defense|spaces|ritual|patent|disturbingPresence|resistances)$/.test(from)) {
		return { old: { value: 1, max: 1, legacyOnly: 9 }, next: { value: 2, max: 2 } };
	}
	if (/^(NEX|nivel|stage)$/.test(from) || /^attributes\.(dex|str|int|pre|vit|vd)$/.test(from)) {
		return { old: { value: 1 }, next: { value: 2 } };
	}
	if (/(\.value|\.DT|prestigePoints)$/.test(from)) return { old: 1, next: 2 };
	return { old: "antigo", next: "novo" };
}

/** Os casos: cada renome que move um valor (não os que juntam texto, apagam ou aninham). */
function cases() {
	const out = [];
	for (const rename of PATH_RENAMES) {
		if (!rename.to || rename.merge || isNestedRename(rename)) continue;
		const documentName = rename.documentName;
		const types = rename.types ?? (documentName === "Actor" ? ACTOR_TYPES : ITEM_TYPES);
		for (const type of types) {
			if (documentName === "Item" && !ITEM_TYPES.includes(type)) continue;
			out.push({ rename, documentName, type, ...conflictingValues(rename) });
		}
	}
	return out;
}

function sourceWithBoth({ rename, old, next }) {
	const source = {};
	setPath(source, rename.to, structuredClone(next));
	setPath(source, rename.from, structuredClone(old));
	return source;
}

function expectNewKept(system, { rename, old, next }) {
	const value = getPath(system, rename.to);
	if (next && typeof next === "object") {
		for (const [key, expected] of Object.entries(next)) expect(value?.[key], `${rename.to}.${key}`).toEqual(expected);
		// Uma chave que só existia no antigo é aproveitada.
		if ("legacyOnly" in old) expect(value.legacyOnly).toBe(old.legacyOnly);
	} else {
		expect(value, rename.to).toEqual(next);
	}
}

describe("the new value wins when the old and the new paths both exist", () => {
	const all = cases();

	it("covers every value rename", () => {
		expect(all.length).toBeGreaterThan(40);
	});

	describe.each(all.map((c) => [`${c.documentName} ${c.type}: ${c.rename.from} → ${c.rename.to}`, c]))(
		"%s",
		(_label, c) => {
			const renames = renamesFor(c.documentName, c.type);

			it("on load (migrateData) and in the compendium script", () => {
				const source = sourceWithBoth(c);
				migrateSourcePaths(source, renames);
				expectNewKept(source, c);
			});

			it("in the persisted update (migrateWorld)", () => {
				const raw = sourceWithBoth(c);
				const migrated = structuredClone(raw);
				migrateSourcePaths(migrated, renames);
				const doc = { system: structuredClone(raw) };
				applyUpdate(doc, buildRenameUpdate(raw, migrated, renames));
				expectNewKept(doc.system, c);
				expect(doc.system).toEqual(migrated);
			});
		}
	);

	it("appends the old threat texts to notes that were already written", () => {
		const source = { details: { notes: "<p>Minhas notas.</p>" }, senses: "Visão no escuro" };
		migrateSourcePaths(source, renamesFor("Actor", "threat"));
		expect(source.details.notes).toBe("<p>Minhas notas.</p><p><strong>Sentidos</strong></p><p>Visão no escuro</p>");
	});

	it("keeps an item description that is already an object", () => {
		const source = { description: { value: "<p>Nova.</p>", chat: "" }, chatDescription: "<p>Antiga.</p>" };
		migrateSourcePaths(source, renamesFor("Item", "armament"));
		expect(source.description).toEqual({ value: "<p>Nova.</p>", chat: "" });
	});
});

describe("migrateWorld with sheets that already have new data", () => {
	const WORLD_KEYS = ["data", "actors", "items", "macros", "scenes", "packs"];
	let saved;

	afterEach(() => {
		for (const [key, value] of Object.entries(saved)) game[key] = value;
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
	});

	it("keeps what was filled in the new fields", async () => {
		saved = Object.fromEntries(WORLD_KEYS.map((key) => [key, game[key]]));
		vi.spyOn(game.settings, "set").mockResolvedValue(undefined);
		vi.spyOn(ui.notifications, "info").mockReturnValue(undefined);
		vi.spyOn(ui.notifications, "error").mockReturnValue(undefined);
		vi.stubGlobal(
			"fetch",
			vi.fn(async () => ({ ok: false }))
		);
		for (const method of ["log", "warn", "error"]) vi.spyOn(console, method).mockImplementation(() => {});

		const agent = {
			_id: "agentmisto000000",
			name: "Agente com os dois",
			type: "agent",
			_stats: { systemVersion: "8.0.4" },
			system: {
				PV: { value: 5, max: 10 },
				attributes: { hp: { value: 30, max: 40 }, dex: { value: 1 } },
				abilities: { dex: { value: 4 } },
				NEX: { value: 5 },
				details: { nex: { value: 50 }, goals: "<p>Nova meta.</p>" },
				goals: "<p>Meta antiga.</p>",
				skills: { fighting: { attr: ["dex"], ability: "str", degree: { label: "trained", value: 5 } } },
			},
			items: [
				{
					_id: "armamisto0000000",
					name: "Faca",
					type: "armament",
					system: {
						using: { state: false, class: "far" },
						equipped: true,
						chatDescription: "<p>Chat antigo.</p>",
						description: { value: "<p>Nova.</p>", chat: "<p>Chat novo.</p>" },
					},
					effects: [],
				},
			],
			effects: [],
		};
		const world = buildFakeWorld({ actors: [agent] });
		for (const key of WORLD_KEYS) game[key] = world.game[key];

		await migrateWorld();

		const raw = game.data.actors.find((a) => a._id === agent._id);
		expect(raw.system.attributes.hp).toEqual({ value: 30, max: 40 });
		expect(raw.system.abilities.dex.value).toBe(4);
		expect(raw.system.details.nex.value).toBe(50);
		expect(raw.system.details.goals).toBe("<p>Nova meta.</p>");
		expect(raw.system.skills.fighting.ability).toBe("str");
		for (const old of ["PV", "NEX", "goals"]) expect(raw.system).not.toHaveProperty(old);
		expect(raw.system.attributes).not.toHaveProperty("dex");

		const knife = raw.items[0].system;
		expect(knife.equipped).toBe(true);
		expect(knife.description).toEqual({ value: "<p>Nova.</p>", chat: "<p>Chat novo.</p>" });
		expect(knife).not.toHaveProperty("using");
		expect(knife).not.toHaveProperty("chatDescription");
	});
});
