import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { migrateWorld } from "../../../module/migrations.mjs";

/** Ator mínimo criado em uma versão antiga, com a classe ainda em português. */
function makeLegacyActor() {
	return {
		id: "a1",
		name: "Agente Antigo",
		uuid: "Actor.a1",
		items: [],
		_stats: { systemVersion: "6.0.0" },
		toObject() {
			return { _stats: { systemVersion: "6.0.0" }, system: { class: "Combatente", skills: {} } };
		},
		update: vi.fn(async () => {}),
	};
}

describe("migrateWorld", () => {
	const saved = {};

	beforeEach(() => {
		for (const key of ["actors", "items", "scenes", "settings"]) saved[key] = game[key];
	});

	afterEach(() => {
		Object.assign(game, saved);
		vi.restoreAllMocks();
	});

	it("aplica no ator as mudanças calculadas por migrateActorData", async () => {
		const actor = makeLegacyActor();
		const set = vi.fn(async () => {});
		game.actors = Object.assign([actor], { invalidDocumentIds: new Set() });
		game.items = [];
		game.scenes = [];
		game.settings = { ...saved.settings, set };

		await migrateWorld();

		expect(actor.update).toHaveBeenCalledOnce();
		const [updateData] = actor.update.mock.calls[0];
		expect(updateData).toEqual({ "system.class": "fighter" });
		expect(set).toHaveBeenCalledWith("ordemparanormal", "systemMigrationVersion", game.system.version);
	});

	it("respeita bypassVersionCheck em atores já atualizados", async () => {
		const actor = makeLegacyActor();
		actor._stats.systemVersion = "8.0.0";
		actor.toObject = () => ({ _stats: { systemVersion: "8.0.0" }, system: { class: "Ocultista", skills: {} } });
		game.actors = Object.assign([actor], { invalidDocumentIds: new Set() });
		game.items = [];
		game.scenes = [];

		await migrateWorld({ bypassVersionCheck: true });

		expect(actor.update.mock.calls[0][0]).toEqual({ "system.class": "occultist" });
	});
});
