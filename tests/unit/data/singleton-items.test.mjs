import { describe, it, expect, vi } from "vitest";

vi.mock("../../../module/applications/context-menu.mjs", () => ({
	default: class ContextMenu5e {},
}));

import { ClassData } from "../../../module/data/items/class-data.mjs";
import { OriginData } from "../../../module/data/items/origin-data.mjs";
import { ArmamentData } from "../../../module/data/items/armament-data.mjs";
import { OrdemActor } from "../../../module/documents/actor.mjs";

function makeActor(existing = {}, ownIds = []) {
	return { itemTypes: existing, items: { has: (id) => ownIds.includes(id) } };
}

function makeModel(Model, type, actor, id = "new") {
	return new Model({}, { parent: { id, type, parent: actor } });
}

describe("singleton items (_preCreate)", () => {
	it("blocks a second class on the same actor", async () => {
		const actor = makeActor({ class: [{ id: "old" }] });
		const spy = vi.spyOn(ui.notifications, "error");
		expect(await makeModel(ClassData, "class", actor)._preCreate({}, {}, null)).toBe(false);
		expect(spy).toHaveBeenCalledOnce();
		spy.mockRestore();
	});

	it("allows the first origin", async () => {
		const actor = makeActor({ origin: [] });
		expect(await makeModel(OriginData, "origin", actor)._preCreate({}, {}, null)).not.toBe(false);
	});

	it("allows items created together with the actor", async () => {
		const actor = makeActor({ class: [{ id: "new" }] }, ["new"]);
		expect(await makeModel(ClassData, "class", actor)._preCreate({}, {}, null)).not.toBe(false);
	});

	it("allows world items and non-singleton types", async () => {
		expect(await makeModel(ClassData, "class", null)._preCreate({}, {}, null)).not.toBe(false);
		const actor = makeActor({ armament: [{ id: "old" }] });
		expect(await makeModel(ArmamentData, "armament", actor)._preCreate({}, {}, null)).not.toBe(false);
	});
});

describe("OrdemActor#isSurvivor", () => {
	const get = (ctx) => Object.getOwnPropertyDescriptor(OrdemActor.prototype, "isSurvivor").get.call(ctx);

	it("reads the class item, like AgentData", () => {
		expect(get({ type: "agent", itemTypes: { class: [{ system: { isSurvivor: true } }] } })).toBe(true);
		expect(get({ type: "agent", itemTypes: { class: [] }, system: { class: "survivor" } })).toBe(false);
		expect(get({ type: "threat", itemTypes: {} })).toBe(false);
	});
});
