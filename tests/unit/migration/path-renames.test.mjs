import { describe, it, expect, vi, afterEach } from "vitest";
import {
	PATH_RENAMES,
	applyPathShims,
	buildRenameUpdate,
	deletePath,
	deletionEntry,
	getPath,
	isNewerVersion,
	migrateEffectChanges,
	migrateMacroCommand,
	migrateSourcePaths,
	migrateTokenAttributes,
	renameEffectKey,
	renamePath,
	renamesFor,
	setPath,
} from "../../../module/migration/path-renames.mjs";

const RENAMES = [
	{ version: "9.0.0", documentName: "Actor", types: ["agent"], from: "PV", to: "attributes.hp" },
	{ version: "9.0.0", documentName: "Actor", types: ["agent"], from: "desloc.value", to: "attributes.movement.walk" },
	{ version: "9.1.0", documentName: "Actor", from: "size", to: "traits.size" },
	{ version: "9.0.0", documentName: "Item", types: ["armament"], from: "description", to: "description.value" },
];
const AGENT = RENAMES.filter((r) => r.documentName === "Actor");

describe("PATH_RENAMES", () => {
	it("registers the phase 1 moves for agents and threats", () => {
		const paths = (type) => renamesFor("Actor", type).map((r) => `${r.from} → ${r.to}`);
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
		]);
		expect(paths("threat")).toEqual([
			"defense.value → attributes.ac.value",
			"attributes.movement.unit → attributes.movement.units",
			"disturbingPresence → attributes.disturbingPresence",
			"resistances → traits.resistances",
			"size → traits.size",
		]);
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
	});

	it("every entry is well formed", () => {
		for (const r of PATH_RENAMES) {
			expect(r.version).toMatch(/^\d+\.\d+\.\d+$/);
			expect(r.types?.length).toBeGreaterThan(0);
			expect(["Actor", "Item"]).toContain(r.documentName);
			expect(r.from).not.toBe(r.to);
			expect(r.from.startsWith("system.")).toBe(false);
			expect(r.to.startsWith("system.")).toBe(false);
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
