import { describe, it, expect, vi, afterEach } from "vitest";
import {
	PATH_RENAMES,
	applyPathShims,
	buildRenameUpdate,
	deletePath,
	deletionEntry,
	getPath,
	isNewerVersion,
	isSimpleRename,
	migrateEffectChanges,
	migrateMacroCommand,
	migrateSourcePaths,
	migrateTokenAttributes,
	renameEffectKey,
	renamePath,
	renamesFor,
	setPath,
	skillAbilityFromAttr,
	toNoteText,
} from "../../../module/migration/path-renames.mjs";

const RENAMES = [
	{ version: "9.0.0", documentName: "Actor", types: ["agent"], from: "PV", to: "attributes.hp" },
	{ version: "9.0.0", documentName: "Actor", types: ["agent"], from: "desloc.value", to: "attributes.movement.walk" },
	{ version: "9.1.0", documentName: "Actor", from: "size", to: "traits.size" },
	{ version: "9.0.0", documentName: "Item", types: ["armament"], from: "description", to: "description.value" },
];
const AGENT = RENAMES.filter((r) => r.documentName === "Actor");

describe("PATH_RENAMES", () => {
	it("registers the phase 1 and 2 moves for agents and threats", () => {
		const paths = (type) =>
			renamesFor("Actor", type)
				.filter((r) => !r.from.startsWith("skills."))
				.map((r) => `${r.from} → ${r.to}`);
		const abilities = ["dex", "str", "int", "pre", "vit"].map((a) => `attributes.${a} → abilities.${a}`);
		expect(paths("agent")).toEqual([
			"PV → attributes.hp",
			"PE → attributes.pe",
			"SAN → attributes.san",
			"PD → attributes.pd",
			"defense → attributes.ac",
			"desloc → attributes.movement",
			"attributes.movement.value → attributes.movement.walk",
			"spaces → attributes.encumbrance",
			"ritual → attributes.ritual",
			"attributes.ritual.DT → attributes.ritual.dc",
			...abilities,
			"NEX → details.nex",
			"nivel → details.level",
			"stage → details.stage",
			"patent → details.patent",
			"details.patent.prestigePoints → details.prestige",
			"biography → details.biography.value",
			"appearance → details.appearance",
			"personality → details.personality",
			"goals → details.goals",
		]);
		expect(paths("threat")).toEqual([
			"defense.value → attributes.ac.value",
			"attributes.movement.unit → attributes.movement.units",
			"disturbingPresence → attributes.disturbingPresence",
			"resistances → traits.resistances",
			"size → traits.size",
			"abilities → details.notes",
			...abilities,
			"attributes.vd → details.vd",
			"elements → details.elements",
			"details.description → details.biography.value",
			"temporary.abilities → details.notes",
			"temporary.characteristics → details.notes",
			"temporary.senses → details.notes",
			"senses → details.notes",
			"temporary.vulnerabilities → details.notes",
			"vulnerabilities → details.notes",
			"temporary.defense → details.notes",
			"defense → details.notes",
			"temporary.actions → details.notes",
			"actions → details.notes",
			"attacks → details.notes",
			"temporary → null",
		]);
	});

	it("registers attr → ability for every skill of each actor type", () => {
		const skills = (type) => renamesFor("Actor", type).filter((r) => r.from.startsWith("skills."));
		expect(skills("agent").length).toBe(28);
		expect(skills("threat").length).toBe(8);
		for (const r of skills("agent")) expect(r.to).toBe(r.from.replace(/\.attr$/, ".ability"));
	});

	it("chains renames on load: desloc.value ends up in attributes.movement.walk", () => {
		const source = { desloc: { value: 9, bonus: 1 }, ritual: { DT: 13 } };
		migrateSourcePaths(source, renamesFor("Actor", "agent"));
		expect(source).toEqual({ attributes: { movement: { walk: 9, bonus: 1 }, ritual: { dc: 13 } } });
	});

	it("old paths keep answering through chained shims", () => {
		const data = { attributes: { ac: { value: 14 }, movement: { walk: 7.5 }, ritual: { dc: 12 }, hp: { value: 3 } } };
		applyPathShims(data, renamesFor("Actor", "agent"), { warn: () => {} });
		expect(data.defense.value).toBe(14);
		expect(data.desloc.value).toBe(7.5);
		expect(data.ritual.DT).toBe(12);
		data.PV.value = 1;
		expect(data.attributes.hp.value).toBe(1);
		expect(Object.keys(data)).toEqual(["attributes"]);
	});

	it("item effects (actor type unknown) use the agent entry first", () => {
		const renames = renamesFor("Actor", null);
		expect(renameEffectKey("system.defense.value", renames)).toBe("system.attributes.ac.value");
		expect(renameEffectKey("system.desloc.value", renames)).toBe("system.attributes.movement.walk");
		expect(renameEffectKey("system.spaces.bonus.max", renames)).toBe("system.attributes.encumbrance.bonus.max");
		expect(renameEffectKey("system.resistances.fireDamage.value", renames)).toBe(
			"system.traits.resistances.fireDamage.value"
		);
		expect(renameEffectKey("system.attributes.dex.value", renames)).toBe("system.abilities.dex.value");
		expect(renameEffectKey("system.NEX.value", renames)).toBe("system.details.nex.value");
		expect(renameEffectKey("system.patent.prestigePoints", renames)).toBe("system.details.prestige");
	});

	it("every entry is well formed", () => {
		for (const r of PATH_RENAMES) {
			expect(r.version).toMatch(/^\d+\.\d+\.\d+$/);
			expect(r.types?.length).toBeGreaterThan(0);
			expect(["Actor", "Item"]).toContain(r.documentName);
			expect(r.from).not.toBe(r.to);
			expect(r.from.startsWith("system.")).toBe(false);
			if (r.to !== null) expect(r.to.startsWith("system.")).toBe(false);
			if (r.merge) expect(r.transform).toBeUndefined();
		}
	});
});

describe("migrateSourcePaths — partial targets", () => {
	it("fills a partially present target instead of dropping the old value", () => {
		const source = { PV: { value: 3, max: 9 }, attributes: { hp: { value: 5 } } };
		migrateSourcePaths(source, [{ from: "PV", to: "attributes.hp" }]);
		expect(source).toEqual({ attributes: { hp: { value: 5, max: 9 } } });
	});
});

describe("path utilities", () => {
	it("getPath reads only own properties", () => {
		expect(getPath({ a: { b: 1 } }, "a.b")).toBe(1);
		expect(getPath({ a: { b: 1 } }, "a.c")).toBeUndefined();
		expect(getPath({ a: 5 }, "a.b")).toBeUndefined();
		expect(getPath({}, "toString")).toBeUndefined();
	});

	it("setPath creates parents and refuses to go through non-objects", () => {
		const obj = { a: 1 };
		expect(setPath(obj, "b.c.d", 2)).toBe(true);
		expect(obj.b.c.d).toBe(2);
		expect(setPath(obj, "a.x", 3)).toBe(false);
		expect(obj.a).toBe(1);
	});

	it("deletePath removes only the leaf", () => {
		const obj = { a: { b: 1, c: 2 } };
		expect(deletePath(obj, "a.b")).toBe(true);
		expect(obj).toEqual({ a: { c: 2 } });
		expect(deletePath(obj, "a.zzz")).toBe(false);
	});

	it("isNewerVersion treats a missing version as older", () => {
		expect(isNewerVersion("9.0.0", "8.0.4")).toBe(true);
		expect(isNewerVersion("9.0.0", "9.0.0")).toBe(false);
		expect(isNewerVersion("9.0.0", "10.0.0")).toBe(false);
		expect(isNewerVersion("9.0.0", undefined)).toBe(true);
		expect(isNewerVersion("6.3.1", "6.3")).toBe(true);
	});
});

describe("renamesFor", () => {
	it("filters by document, subtype and version", () => {
		expect(renamesFor("Actor", "agent", { renames: RENAMES })).toHaveLength(3);
		expect(renamesFor("Actor", "threat", { renames: RENAMES }).map((r) => r.from)).toEqual(["size"]);
		expect(renamesFor("Actor", null, { renames: RENAMES })).toHaveLength(3);
		expect(renamesFor("Actor", "agent", { renames: RENAMES, sinceVersion: "9.0.0" }).map((r) => r.from)).toEqual([
			"size",
		]);
		expect(renamesFor("Item", "armament", { renames: RENAMES })).toHaveLength(1);
	});
});

describe("migrateSourcePaths (on load)", () => {
	it("moves old paths without overwriting the new one", () => {
		const source = { PV: { value: 5, max: 10 }, desloc: { value: 9, bonus: 0 }, attributes: { dex: { value: 2 } } };
		expect(migrateSourcePaths(source, AGENT)).toBe(true);
		expect(source).toEqual({
			attributes: { dex: { value: 2 }, hp: { value: 5, max: 10 }, movement: { walk: 9 } },
			desloc: { bonus: 0 },
		});
	});

	it("is idempotent", () => {
		const source = { PV: { value: 5 } };
		migrateSourcePaths(source, AGENT);
		const once = structuredClone(source);
		expect(migrateSourcePaths(source, AGENT)).toBe(false);
		expect(source).toEqual(once);
	});

	it("keeps the new value when both exist", () => {
		const source = { PV: { value: 1 }, attributes: { hp: { value: 7 } } };
		migrateSourcePaths(source, AGENT);
		expect(source.attributes.hp.value).toBe(7);
		expect(source.PV).toBeUndefined();
	});

	it("accepts partial data and non-objects", () => {
		expect(migrateSourcePaths({ name: "x" }, AGENT)).toBe(false);
		expect(migrateSourcePaths(null, AGENT)).toBe(false);
	});
});

describe("buildRenameUpdate (persisting)", () => {
	it("writes the new path from the migrated data and deletes the old one", () => {
		const raw = { PV: { value: 5 } };
		const migrated = { attributes: { hp: { value: 5 } } };
		expect(buildRenameUpdate(raw, migrated, AGENT.slice(0, 1))).toEqual({
			"system.attributes.hp": { value: 5 },
			"system.-=PV": null,
		});
	});

	it("skips renames already applied in the raw data", () => {
		expect(buildRenameUpdate({ attributes: { hp: {} } }, {}, AGENT)).toEqual({});
	});

	it("without raw data, always writes (callers gate by version)", () => {
		const update = buildRenameUpdate(null, { traits: { size: "medium" } }, [AGENT[2]]);
		expect(update).toEqual({ "system.traits.size": "medium", "system.-=size": null });
	});

	it("uses the v14 _del operator when it exists", () => {
		globalThis._del = Symbol("del");
		try {
			expect(deletionEntry("system.PV")).toEqual(["system.PV", globalThis._del]);
		} finally {
			delete globalThis._del;
		}
		expect(deletionEntry("system.desloc.value")).toEqual(["system.desloc.-=value", null]);
	});
});

describe("renaming references", () => {
	it("renamePath matches whole segments only", () => {
		expect(renamePath("PV", AGENT)).toBe("attributes.hp");
		expect(renamePath("PV.value", AGENT)).toBe("attributes.hp.value");
		expect(renamePath("PVX.value", AGENT)).toBe("PVX.value");
		expect(renamePath("desloc.value", AGENT)).toBe("attributes.movement.walk");
		expect(renamePath("desloc.bonus", AGENT)).toBe("desloc.bonus");
	});

	it("renameEffectKey only touches system keys", () => {
		expect(renameEffectKey("system.PV.bonus", AGENT)).toBe("system.attributes.hp.bonus");
		expect(renameEffectKey("flags.x.PV", AGENT)).toBe("flags.x.PV");
		expect(renameEffectKey(undefined, AGENT)).toBeUndefined();
	});

	it("migrateEffectChanges returns null when nothing changes", () => {
		const changes = [{ key: "system.PV.bonus", mode: 2, value: "5" }, { key: "system.NEX.value" }];
		expect(migrateEffectChanges(changes, AGENT)).toEqual([
			{ key: "system.attributes.hp.bonus", mode: 2, value: "5" },
			{ key: "system.NEX.value" },
		]);
		expect(migrateEffectChanges([{ key: "system.NEX.value" }], AGENT)).toBeNull();
		expect(migrateEffectChanges(undefined, AGENT)).toBeNull();
	});

	it("migrateTokenAttributes covers both bars and Bar Brawl", () => {
		const token = {
			bar1: { attribute: "PV" },
			bar2: { attribute: "SAN" },
			flags: { barbrawl: { resourceBars: { a: { attribute: "PV" }, b: { attribute: "custom" } } } },
		};
		expect(migrateTokenAttributes(token, AGENT)).toEqual({
			"bar1.attribute": "attributes.hp",
			"flags.barbrawl.resourceBars.a.attribute": "attributes.hp",
		});
		expect(migrateTokenAttributes(token, [])).toEqual({});
	});

	it("migrateMacroCommand replaces explicit system paths only", () => {
		const command = 'actor.update({"system.PV.value": 1}); const PV = actor.system.PV; actor.system.PVX;';
		expect(migrateMacroCommand(command, AGENT)).toBe(
			'actor.update({"system.attributes.hp.value": 1}); const PV = actor.system.attributes.hp; actor.system.PVX;'
		);
		expect(migrateMacroCommand("actor.system.NEX.value", AGENT)).toBeNull();
	});
});

describe("applyPathShims", () => {
	afterEach(() => vi.restoreAllMocks());

	it("old paths read and write the new ones, with a warning", () => {
		const warn = vi.fn();
		const data = { attributes: { hp: { value: 3 }, movement: { walk: 9 } } };
		applyPathShims(data, AGENT, { warn });
		expect(data.PV.value).toBe(3);
		expect(data.desloc.value).toBe(9);
		data.desloc.value = 6;
		expect(data.attributes.movement.walk).toBe(6);
		expect(warn).toHaveBeenCalledWith(
			'O caminho "system.PV" mudou para "system.attributes.hp".',
			expect.objectContaining({ since: "Ordem Paranormal 9.0.0", until: "Ordem Paranormal 10.0", once: true })
		);
	});

	it("shims are not enumerable, so they never reach the database", () => {
		const data = { attributes: { hp: { value: 3 } } };
		applyPathShims(data, AGENT, { warn: () => {} });
		expect(Object.keys(data)).toEqual(["attributes"]);
		expect(JSON.parse(JSON.stringify(data))).toEqual({ attributes: { hp: { value: 3 } } });
	});

	it("does not warn unless the old path is used", () => {
		const warn = vi.fn();
		const data = { attributes: { hp: { value: 3 }, movement: { walk: 9 } } };
		applyPathShims(data, AGENT, { warn });
		applyPathShims(data, AGENT, { warn });
		expect(warn).not.toHaveBeenCalled();
		expect(data.PV.value).toBe(3);
		expect(warn).toHaveBeenCalledTimes(1);
	});

	it("leaves existing old paths alone and can run twice", () => {
		const data = { PV: { value: 1 }, attributes: { hp: { value: 3 } } };
		applyPathShims(data, AGENT, { warn: () => {} });
		applyPathShims(data, AGENT, { warn: () => {} });
		expect(data.PV.value).toBe(1);
	});
});

describe("phase 2 rename features", () => {
	const notes = (from, label) => ({ from, to: "details.notes", merge: true, label });

	it("merge appends labelled, escaped text to the target and drops the old path", () => {
		const source = {
			senses: ["Faro", "Visão no escuro"],
			actions: "Ataque <forte>",
			details: { notes: "<p>Já havia.</p>" },
		};
		migrateSourcePaths(source, [notes("senses", "Sentidos"), notes("actions", "Ações")]);
		expect(source).toEqual({
			details: {
				notes:
					"<p>Já havia.</p>" +
					"<p><strong>Sentidos</strong></p><p>Faro, Visão no escuro</p>" +
					"<p><strong>Ações</strong></p><p>Ataque &lt;forte&gt;</p>",
			},
		});
	});

	it("merge keeps HTML as is and ignores empty values", () => {
		const source = { temporary: { abilities: "<p>Garras.</p>", senses: "  " } };
		migrateSourcePaths(source, [notes("temporary.abilities"), notes("temporary.senses", "Sentidos")]);
		expect(source.details.notes).toBe("<p>Garras.</p>");
		expect(source.temporary).toEqual({});
	});

	it("toNoteText flattens arrays and objects", () => {
		expect(toNoteText([{ name: "Mordida", damage: "1d8" }, "", 3])).toBe("Mordida — 1d8, 3");
		expect(toNoteText(null)).toBe("");
	});

	it("when skips a value of the wrong shape", () => {
		const rename = { ...notes("abilities", "Habilidades"), when: Array.isArray };
		const current = { abilities: { dex: { value: 2 } } };
		migrateSourcePaths(current, [rename]);
		expect(current).toEqual({ abilities: { dex: { value: 2 } } });
		expect(buildRenameUpdate(current, current, [rename])).toEqual({});

		const legacy = { abilities: ["Voo"] };
		migrateSourcePaths(legacy, [rename]);
		expect(legacy).toEqual({ details: { notes: "<p><strong>Habilidades</strong></p><p>Voo</p>" } });
	});

	it("a rename to null drops the path", () => {
		const source = { temporary: { x: 1 }, keep: 2 };
		migrateSourcePaths(source, [{ from: "temporary", to: null }]);
		expect(source).toEqual({ keep: 2 });
		expect(buildRenameUpdate({ temporary: {} }, {}, [{ from: "temporary", to: null }])).toEqual({
			"system.-=temporary": null,
		});
	});

	it("only plain renames count as simple (effects, macros and token bars)", () => {
		expect(isSimpleRename({ from: "a", to: "b" })).toBe(true);
		expect(isSimpleRename({ from: "a", to: null })).toBe(false);
		expect(isSimpleRename(notes("a"))).toBe(false);
		expect(isSimpleRename({ from: "a", to: "b", transform: (v) => v })).toBe(false);
		const renames = renamesFor("Actor", "threat");
		expect(renameEffectKey("system.senses", renames)).toBe("system.senses");
		expect(renameEffectKey("system.skills.fighting.attr", renames)).toBe("system.skills.fighting.attr");
	});

	it("skillAbilityFromAttr heals the old ['dex'] default and keeps real choices", () => {
		expect(skillAbilityFromAttr("investigation", ["dex"])).toBe("int");
		expect(skillAbilityFromAttr("stealth", ["dex"])).toBe("dex");
		expect(skillAbilityFromAttr("investigation", ["pre"])).toBe("pre");
		expect(skillAbilityFromAttr("investigation", ["dex", "int"])).toBe("dex");
		expect(skillAbilityFromAttr("investigation", [])).toBe("int");
		expect(skillAbilityFromAttr("investigation", "vit")).toBe("vit");
	});

	it("the shim of a transformed path converts in both directions", () => {
		const data = { skills: { investigation: { ability: "int" } } };
		applyPathShims(data, renamesFor("Actor", "agent"), { warn: () => {} });
		expect(data.skills.investigation.attr).toEqual(["int"]);
		data.skills.investigation.attr = ["pre"];
		expect(data.skills.investigation.ability).toBe("pre");
		expect(Object.keys(data.skills.investigation)).toEqual(["ability"]);
	});

	it("merge entries get no shim", () => {
		const data = { details: { notes: "<p>x</p>" } };
		applyPathShims(data, renamesFor("Actor", "threat"), { warn: () => {} });
		expect(data.senses).toBeUndefined();
		expect(data.temporary).toBeUndefined();
	});

	it("persists a chain where a later entry moves a key out of an earlier target", () => {
		const raw = { patent: { name: "Recruta", prestigePoints: 25 } };
		const migrated = structuredClone(raw);
		migrateSourcePaths(migrated, renamesFor("Actor", "agent"));
		expect(migrated).toEqual({ details: { patent: { name: "Recruta" }, prestige: 25 } });
		expect(buildRenameUpdate(raw, migrated, renamesFor("Actor", "agent"))).toEqual({
			"system.-=patent": null,
			"system.details.patent": { name: "Recruta" },
			"system.details.prestige": 25,
		});
	});

	it("deleting a path drops earlier keys written inside it", () => {
		const renames = [
			{ from: "a", to: "temporary.a" },
			{ from: "temporary", to: null },
		];
		expect(buildRenameUpdate({ a: 1, temporary: {} }, {}, renames)).toEqual({
			"system.-=a": null,
			"system.-=temporary": null,
		});
	});

	it("persists merged notes with every old text field", () => {
		const raw = { senses: "Faro", temporary: { abilities: "<p>Garras.</p>" }, defense: { damageResistances: "Fogo 5" } };
		const migrated = structuredClone(raw);
		migrateSourcePaths(migrated, renamesFor("Actor", "threat"));
		const update = buildRenameUpdate(raw, migrated, renamesFor("Actor", "threat"));
		expect(update).toEqual({
			"system.details.notes": migrated.details.notes,
			"system.-=senses": null,
			"system.-=temporary": null,
			"system.-=defense": null,
		});
		expect(migrated.details.notes).toBe(
			"<p>Garras.</p><p><strong>Sentidos</strong></p><p>Faro</p><p><strong>Resistências</strong></p><p>Fogo 5</p>"
		);
	});
});

describe("phase 3 item renames", () => {
	const renames = renamesFor("Item", "armament");

	it("moves a value into a child of its own path", () => {
		const source = { description: "<p>x</p>", chatDescription: "<p>c</p>", using: { state: true, class: "fas" } };
		migrateSourcePaths(source, renames);
		expect(source).toEqual({ description: { value: "<p>x</p>", chat: "<p>c</p>" }, equipped: true });
		// Já migrado: nada muda.
		expect(migrateSourcePaths(source, renames)).toBe(false);
	});

	it("persists the nested move as the whole new object, without deleting it", () => {
		const raw = { description: "<p>x</p>", chatDescription: "<p>c</p>", using: { state: false, class: "far" } };
		const migrated = structuredClone(raw);
		migrateSourcePaths(migrated, renames);
		expect(buildRenameUpdate(raw, migrated, renames)).toEqual({
			"system.description": { value: "<p>x</p>", chat: "<p>c</p>" },
			"system.description.chat": "<p>c</p>",
			"system.-=chatDescription": null,
			"system.equipped": false,
			"system.-=using": null,
		});
		expect(buildRenameUpdate(migrated, migrated, renames)).toEqual({});
	});

	it("nested moves are not rewritten in effect keys or macros", () => {
		expect(renameEffectKey("system.description.value", renames)).toBe("system.description.value");
		expect(renamePath("description", renames)).toBe("description");
		expect(renamePath("using.state", renames)).toBe("equipped");
	});
});
