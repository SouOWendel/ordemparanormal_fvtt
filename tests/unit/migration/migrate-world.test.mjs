import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { findCompendiumItem, migrateWorld, migrateActorData } from "../../../module/migrations.mjs";
import {
	CURRENT_ACTORS,
	LEGACY_ACTORS,
	LEGACY_ITEMS,
	LEGACY_MACROS,
	LEGACY_SCENES,
} from "../../fixtures/legacy-world.mjs";
import { buildFakeWorld, migratedSystem } from "../../setup/fake-world.mjs";

const FIXTURES = {
	actors: [...LEGACY_ACTORS, ...CURRENT_ACTORS],
	items: LEGACY_ITEMS,
	macros: LEGACY_MACROS,
	scenes: LEGACY_SCENES,
};
const WORLD_KEYS = ["data", "actors", "items", "macros", "scenes", "packs"];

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
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

describe("migrateWorld — value migrations", () => {
	it("replaces the old class text (even in Portuguese) with the compendium item", async () => {
		const { game: fake } = install();
		const report = await migrateWorld();
		const actor = fake.actors.get("agent600000000000");
		expect(actor.update).toHaveBeenCalledTimes(1);
		expect(actor.raw.system.class).toBe("");
		const [classItem] = actor.raw.items;
		expect(classItem).toMatchObject({ name: "Combatente", type: "class" });
		expect(classItem._stats.compendiumSource).toMatch(/^Compendium\.ordemparanormal\.classes\.Item\./);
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
		expect(fake.actors.get("agent900000000000").update).not.toHaveBeenCalled();
		expect(fake.actors.get("threat9000000000").update).not.toHaveBeenCalled();
		expect(fake.macros.get("macrochat0000000").update).not.toHaveBeenCalled();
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

describe("migrateWorld — phase 1 paths reach every layer", () => {
	it("on load, the data model already reads the new paths", () => {
		const system = migratedSystem("Actor", "agent", { PV: { value: 3, max: 9 }, desloc: { value: 9, bonus: 1 } });
		expect(system.attributes.hp).toEqual({ value: 3, max: 9 });
		expect(system.attributes.movement).toEqual({ walk: 9, bonus: 1 });
		expect(system.PV).toBeUndefined();
		expect(system.desloc).toBeUndefined();
	});

	it("moves the agent resources, defense, movement, encumbrance and ritual DT", async () => {
		const { game: fake } = install();
		await migrateWorld();
		const system = fake.actors.get("agent804000000000").raw.system;
		expect(system.attributes).toMatchObject({
			hp: { value: 12, max: 12, nonLethal: 2 },
			san: { value: 8, max: 10 },
			pe: { value: 3, max: 4, perRound: 1 },
			pd: { value: 5, max: 5, perRound: 1 },
			ac: { value: 11, bonus: 1 },
			movement: { walk: 9, bonus: 1.5 },
			encumbrance: { bonus: { value: 0, max: 2 } },
			ritual: { dc: 0 },
		});
		for (const old of ["PV", "SAN", "PE", "PD", "defense", "desloc", "spaces", "ritual"]) {
			expect(system).not.toHaveProperty(old);
		}
		expect(system.attributes.movement).not.toHaveProperty("value");
		expect(system.attributes.ritual).not.toHaveProperty("DT");
	});

	it("moves the threat defense, size, RD, disturbing presence and movement units", async () => {
		const { game: fake } = install();
		await migrateWorld();
		const system = fake.actors.get("threat8040000000").raw.system;
		expect(system.attributes.ac).toEqual({ value: 18 });
		expect(system.attributes.movement).toEqual({ walk: 12, units: "m", squares: 8 });
		expect(system.attributes.disturbingPresence).toEqual({ dt: 20, mentalDamage: "2d6", immuneNex: 0 });
		expect(system.traits).toEqual({
			size: "large",
			resistances: { fireDamage: { value: 5, vulnerable: false, immune: false } },
		});
		for (const old of ["size", "disturbingPresence", "resistances"]) expect(system).not.toHaveProperty(old);
	});

	it("moves the agent abilities, progress, patent, biography and skill attributes", async () => {
		const { game: fake } = install();
		await migrateWorld();
		const system = fake.actors.get("agent804000000000").raw.system;
		expect(system.abilities).toEqual({ dex: { value: 2, bonus: 1 }, int: { value: 3 } });
		expect(system.details).toEqual({
			nex: { value: 5 },
			level: { value: 2 },
			stage: { value: 1 },
			patent: { name: "Recruta", creditLimit: "Baixo", itemLimit1: 2 },
			prestige: 25,
			biography: { value: "<p>Ex-policial.</p>" },
			goals: "<p>Descobrir a verdade.</p>",
			appearance: "Alto",
		});
		// `["dex"]` era o valor inicial do schema antigo: vira o atributo certo da perícia.
		expect(system.skills.investigation).toEqual({ value: 1, ability: "int", degree: { label: "trained", value: 5 } });
		expect(system.skills.stealth.ability).toBe("dex");
		// Escolha explícita do jogador é mantida.
		expect(system.skills.will.ability).toBe("int");
		for (const old of ["NEX", "nivel", "stage", "patent", "biography", "goals", "appearance"]) {
			expect(system).not.toHaveProperty(old);
		}
		for (const key of ["dex", "int"]) expect(system.attributes).not.toHaveProperty(key);
	});

	it("moves the threat abilities and details, and merges the unused text fields into the notes", async () => {
		const { game: fake } = install();
		await migrateWorld();
		const system = fake.actors.get("threat8040000000").raw.system;
		expect(system.abilities).toEqual({ str: { value: 4 } });
		expect(system.details).toEqual({
			biography: { value: "<p>Uma criatura.</p>" },
			creatureType: "creature",
			vd: { value: 80 },
			elements: { main: "blood", others: "" },
			notes:
				"<p>Garras afiadas.</p>" +
				"<p><strong>Sentidos</strong></p><p>Faro</p>" +
				"<p><strong>Resistências</strong></p><p>Fogo 5</p>",
		});
		expect(system.skills.fighting.ability).toBe("str");
		for (const old of ["defense", "senses", "temporary", "elements"]) expect(system).not.toHaveProperty(old);
		for (const key of ["str", "vd"]) expect(system.attributes).not.toHaveProperty(key);
	});

	it("migrates the delta of unlinked tokens", async () => {
		install();
		await migrateWorld();
		const [unlinked] = world.raw.scenes[0].tokens.filter((token) => !token.actorLink);
		expect(unlinked.delta.system.attributes.ac.value).toBe(22);
		expect(unlinked.delta.system.abilities.str.value).toBe(6);
		expect(unlinked.delta.system.attributes).not.toHaveProperty("str");
		expect(unlinked.delta.system).not.toHaveProperty("defense");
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
		const prototype = fake.actors.get("agent804000000000").raw.prototypeToken;
		expect(prototype.bar1.attribute).toBe("attributes.hp");
		expect(prototype.bar2.attribute).toBe("attributes.san");
		expect(prototype.flags.barbrawl.resourceBars.pe.attribute).toBe("attributes.pe");
		expect(prototype.flags.barbrawl.resourceBars.space.attribute).toBe("custom");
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
		const system = { skills: { aim: { degree: "trained" } } };
		const actor = { items: [], system, _stats: { systemVersion: "7.3.3" } };
		const update = await migrateActorData(actor, { system, _stats: actor._stats }, {}, {});
		expect(update["system.skills.aim.degree"]).toEqual({ label: "trained", value: 0 });
	});
});

describe("migrateWorld — class, origin and path become items", () => {
	it("adds the matching compendium items and empties the old texts", async () => {
		const { game: fake } = install();
		const report = await migrateWorld();
		const actor = fake.actors.get("agent804000000000");
		expect(actor.raw.system).toMatchObject({ class: "", origin: "", trilha: "" });
		expect(actor.raw.items.map((item) => [item.type, item.name])).toEqual([
			["class", "Combatente"],
			["path", "Comandante de Campo"],
		]);
		// "Blaster" não existe no compêndio de origens: o campo só fica vazio.
		expect(report.identity).toContainEqual({
			actor: "Agente da 8.0.4",
			added: ["Combatente", "Comandante de Campo"],
			missing: ['origin "blaster"'],
		});
	});

	it("does not add a second item when the agent already has one of that type", async () => {
		const { game: fake } = install();
		await migrateWorld();
		const actor = fake.actors.get("agent710000000000");
		expect(actor.createEmbeddedDocuments).not.toHaveBeenCalled();
		expect(actor.raw.system.class).toBe("");
		expect(actor.raw.items.filter((item) => item.type === "class")).toHaveLength(1);
	});

	it("keeps the old text when creating the item fails", async () => {
		const { game: fake } = install({ failActors: ["agent804000000000"] });
		const report = await migrateWorld();
		expect(report.errors.map((e) => e.label)).toContain("Ator Agente da 8.0.4");
		expect(fake.actors.get("agent804000000000").raw.system.class).toBe("fighter");
	});

	it("also migrates agents in world compendiums", async () => {
		const packActor = { ...structuredClone(LEGACY_ACTORS[2]), _id: "packagent0000000" };
		const { packDocs } = install({ packActors: [packActor] });
		await migrateWorld();
		expect(packDocs[0].raw.system.class).toBe("");
		expect(packDocs[0].raw.items.map((item) => item.name)).toEqual(["Combatente", "Comandante de Campo"]);
	});
});

describe("migrateWorld — phase 3 item paths", () => {
	it("moves description, chat description and equipped state of world items", async () => {
		const { game: fake } = install();
		await migrateWorld();
		expect(fake.items.get("itemmundo0000000").raw.system).toEqual({
			description: { value: "<p>Ilumina.</p>", chat: "<p>Clique.</p>" },
			equipped: false,
		});
		expect(fake.items.get("itemhabilidade00").raw.system).toEqual({
			description: { value: "<p>Um golpe.</p>" },
			abilityType: "class",
			cost: 2,
		});
	});

	it("moves the description of items inside actors", async () => {
		const { game: fake } = install();
		await migrateWorld();
		const [faca] = fake.actors.get("agent710000000000").raw.items;
		expect(faca.system).toEqual({
			description: { value: "<p>Faca</p>" },
			critical: { threshold: 19, multiplier: 3 },
			range: "short",
			category: 1,
			formulas: { attack: { skill: "fighting" }, damage: { formula: "1d4" } },
		});
	});
});

describe("findCompendiumItem", () => {
	it("matches legacy keys, Portuguese names and names without accents", async () => {
		install();
		const name = async (type, value, pack) => (await findCompendiumItem(type, value, pack))?.name ?? null;
		expect(await name("class", "survivor", "ordemparanormal.classes")).toBe("Sobrevivente");
		expect(await name("class", "Especialista", "ordemparanormal.classes")).toBe("Especialista");
		expect(await name("path", "maledictologo", "ordemparanormal.paths")).toBe("Maledictólogo");
		expect(await name("path", "medico de campo", "ordemparanormal.paths")).toBe("Médico de Campo");
		expect(await name("origin", "TI.", "ordemparanormal.origins")).toBe("T.I.");
		expect(await name("origin", "nada disso", "ordemparanormal.origins")).toBeNull();
		expect(await name("class", "fighter", "ordemparanormal.naoexiste")).toBeNull();
	});
});
