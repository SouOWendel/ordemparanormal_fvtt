import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { migrateWorld, migrateActorData } from "../../../module/migrations.mjs";
import { PATH_RENAMES } from "../../../module/migration/path-renames.mjs";
import { LEGACY_ACTORS, LEGACY_ITEMS, LEGACY_MACROS, LEGACY_SCENES } from "../../fixtures/legacy-world.mjs";
import { buildFakeWorld, migratedSystem } from "../../setup/fake-world.mjs";

const FIXTURES = { actors: LEGACY_ACTORS, items: LEGACY_ITEMS, macros: LEGACY_MACROS, scenes: LEGACY_SCENES };
const WORLD_KEYS = ["data", "actors", "items", "macros", "scenes", "packs"];

/** Uma mudança de caminho de exemplo, como a Fase 1 vai registrar. */
const EXAMPLE_RENAME = { version: "9.0.0", documentName: "Actor", types: ["agent"], from: "PV", to: "attributes.hp" };

let saved;
let world;

function install(options) {
	world = buildFakeWorld(FIXTURES, options);
	for (const key of WORLD_KEYS) game[key] = world.game[key];
	return world;
}

beforeEach(() => {
	saved = Object.fromEntries(WORLD_KEYS.map((key) => [key, game[key]]));
	vi.spyOn(game.settings, "set").mockResolvedValue(undefined);
	vi.spyOn(ui.notifications, "info").mockReturnValue(undefined);
	vi.spyOn(ui.notifications, "error").mockReturnValue(undefined);
	vi.stubGlobal(
		"fetch",
		vi.fn(async () => ({ ok: false }))
	);
	vi.spyOn(console, "log").mockImplementation(() => {});
	vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
	for (const [key, value] of Object.entries(saved)) game[key] = value;
	PATH_RENAMES.length = 0;
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

describe("migrateWorld — value migrations", () => {
	it("persists the Portuguese class name, read from the raw data", async () => {
		const { game: fake } = install();
		const report = await migrateWorld();
		const actor = fake.actors.get("agent600000000000");
		expect(actor.update).toHaveBeenCalledTimes(1);
		expect(actor.raw.system.class).toBe("fighter");
		expect(report.errors).toEqual([]);
	});

	it("persists skill degrees stored as text", async () => {
		const { game: fake } = install();
		await migrateWorld();
		const skills = fake.actors.get("agent600000000000").raw.system.skills;
		expect(skills.fighting.degree.label).toBe("trained");
		expect(skills.aim.degree.label).toBe("veteran");
	});

	it("normalizes item images inside actors and in the world", async () => {
		const { game: fake } = install();
		await migrateWorld();
		const [faca, colete] = fake.actors.get("agent710000000000").raw.items;
		expect(faca.img).toBe("systems/ordemparanormal/media/icons/armaments/faca-tatica.png");
		expect(colete.img).toBe("systems/ordemparanormal/media/icons/protections/colete.png");
		expect(fake.items.get("itemmundo0000000").raw.img).toBe(
			"systems/ordemparanormal/media/icons/equipments/lanterna.png"
		);
	});

	it("does not touch documents that are already current", async () => {
		const { game: fake } = install();
		await migrateWorld();
		expect(fake.actors.get("agent804000000000").update).not.toHaveBeenCalled();
		expect(fake.actors.get("threat8040000000").update).not.toHaveBeenCalled();
		expect(fake.macros.get("macroscript00000").update).not.toHaveBeenCalled();
	});

	it("is idempotent: a second run changes nothing", async () => {
		const { game: fake } = install();
		await migrateWorld();
		const after = structuredClone(world.raw);
		for (const actor of fake.actors) actor.update.mockClear();
		const report = await migrateWorld({ bypassVersionCheck: true });
		expect(world.raw).toEqual(after);
		expect(report.updated).toBe(0);
	});
});

describe("migrateWorld — version and errors", () => {
	it("marks the world as migrated when nothing fails", async () => {
		install();
		await migrateWorld();
		expect(game.settings.set).toHaveBeenCalledWith("ordemparanormal", "systemMigrationVersion", game.system.version);
		expect(ui.notifications.error).not.toHaveBeenCalled();
	});

	it("keeps going after a failure but does not mark the world as migrated", async () => {
		const { game: fake } = install({ failActors: ["agent600000000000"] });
		const report = await migrateWorld();
		expect(report.errors).toHaveLength(1);
		expect(report.errors[0].label).toContain("Agente da 6.0");
		expect(fake.actors.get("agent710000000000").update).toHaveBeenCalled();
		expect(game.settings.set).not.toHaveBeenCalled();
		expect(ui.notifications.error).toHaveBeenCalledWith(expect.stringContaining("1 erro"), { permanent: true });
	});
});

describe("migrateWorld — path renames reach every layer", () => {
	beforeEach(() => PATH_RENAMES.push(EXAMPLE_RENAME));

	it("on load, the data model already reads the new path", () => {
		const system = migratedSystem("Actor", "agent", { PV: { value: 3, max: 9 } });
		expect(system.attributes.hp).toEqual({ value: 3, max: 9 });
		expect(system.PV).toBeUndefined();
	});

	it("moves the value in the database and deletes the old key", async () => {
		const { game: fake } = install();
		await migrateWorld();
		const system = fake.actors.get("agent804000000000").raw.system;
		expect(system.attributes.hp).toEqual({ value: 12, max: 12 });
		expect(system).not.toHaveProperty("PV");
	});

	it("leaves threats alone (the rename is for agents)", async () => {
		const { game: fake } = install();
		await migrateWorld();
		expect(fake.actors.get("threat8040000000").update).not.toHaveBeenCalled();
	});

	it("renames active effect keys on actors and on their items", async () => {
		const { game: fake } = install();
		await migrateWorld();
		const actor = fake.actors.get("agent710000000000").raw;
		expect(actor.effects[0].changes[0].key).toBe("system.attributes.hp.bonus");
		expect(actor.items[1].effects[0].changes[0].key).toBe("system.attributes.hp.bonus");
	});

	it("updates prototype token bars, scene token bars and Bar Brawl", async () => {
		const { game: fake } = install();
		await migrateWorld();
		expect(fake.actors.get("agent804000000000").raw.prototypeToken.bar1.attribute).toBe("attributes.hp");
		const [linked, unlinked] = world.raw.scenes[0].tokens;
		expect(linked.bar1.attribute).toBe("attributes.hp");
		expect(linked.flags.barbrawl.resourceBars.bar1.attribute).toBe("attributes.hp");
		expect(unlinked.bar1.attribute).toBe("attributes.hp");
	});

	it("rewrites script macros and reports them, but not chat macros", async () => {
		const { game: fake } = install();
		const report = await migrateWorld();
		expect(fake.macros.get("macroscript00000").raw.command).toBe(
			'const pv = actor.system.attributes.hp.value;\nawait actor.update({ "system.attributes.hp.value": pv + 5 });'
		);
		expect(fake.macros.get("macrochat0000000").update).not.toHaveBeenCalled();
		expect(report.macros).toEqual(["Cura rápida"]);
	});

	it("migrates world compendiums by version and locks them again", async () => {
		const packActor = { ...structuredClone(LEGACY_ACTORS[2]), _id: "packagent0000000" };
		const { pack, packDocs } = install({ packActors: [packActor] });
		await migrateWorld();
		expect(pack.configure).toHaveBeenNthCalledWith(1, { locked: false });
		expect(pack.configure).toHaveBeenLastCalledWith({ locked: true });
		expect(packDocs[0].raw.system.attributes.hp.value).toBe(12);
		expect(pack.locked).toBe(true);
	});

	it("a second run after the rename changes nothing", async () => {
		install();
		await migrateWorld();
		game.data = { actors: world.raw.actors, items: world.raw.items, scenes: world.raw.scenes };
		const after = structuredClone(world.raw);
		const report = await migrateWorld();
		expect(world.raw).toEqual(after);
		expect(report.updated).toBe(0);
	});
});

describe("migrateActorData — compatibility with the old call", () => {
	it("still accepts flags as the fourth argument", async () => {
		const actor = { items: [], system: { class: "Combatente" }, _stats: { systemVersion: "7.3.3" } };
		const update = await migrateActorData(actor, { system: actor.system, _stats: actor._stats }, {}, {});
		expect(update["system.class"]).toBe("fighter");
	});
});
