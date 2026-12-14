import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	compareListItems,
	countActiveGroups,
	createListView,
	getEffectOrigin,
	isDefaultSort,
	loadListViews,
	matchesListView,
	saveListViews,
} from "../../../module/sheets/agent-v2/list-filters.mjs";

const item = (name, type, system = {}) => ({ name, type, system });

describe("list filters of the new agent sheet", () => {
	const pistol = item("Pistola Pesada", "armament", { category: 1, using: { state: true } });
	const amulet = item("Amuleto Sagrado", "generalEquipment", { category: 2 });

	it("shows everything with an empty view", () => {
		const view = createListView();
		expect(matchesListView(pistol, "inventory", view)).toBe(true);
		expect(matchesListView(amulet, "inventory", view)).toBe(true);
	});

	it("searches by name ignoring accents and case", () => {
		const view = { search: "PISTOLA", filters: {} };
		expect(matchesListView(pistol, "inventory", view)).toBe(true);
		expect(matchesListView(amulet, "inventory", view)).toBe(false);
	});

	it("matches any option inside a group and every group with options", () => {
		const view = { search: "", filters: { type: ["armament", "generalEquipment"], state: ["equipped"] } };
		expect(matchesListView(pistol, "inventory", view)).toBe(true);
		expect(matchesListView(amulet, "inventory", view)).toBe(false);
	});

	it("filters inventory by category", () => {
		const view = { search: "", filters: { category: ["2"] } };
		expect(matchesListView(pistol, "inventory", view)).toBe(false);
		expect(matchesListView(amulet, "inventory", view)).toBe(true);
	});

	it("filters rituals by element and circle", () => {
		const ritual = item("Decadência", "ritual", { element: "death", circle: 1, execution: "default" });
		expect(matchesListView(ritual, "rituals", { search: "", filters: { element: ["death"], circle: ["1"] } })).toBe(true);
		expect(matchesListView(ritual, "rituals", { search: "", filters: { circle: ["2"] } })).toBe(false);
	});

	it("filters skills by degree and attribute", () => {
		const skill = { name: "Luta", degree: "trained", attribute: "str", total: 5 };
		expect(matchesListView(skill, "skills", { search: "", filters: { degree: ["trained", "expert"] } })).toBe(true);
		expect(matchesListView(skill, "skills", { search: "", filters: { attribute: ["dex"] } })).toBe(false);
	});

	it("filters abilities by cost", () => {
		const paid = item("Ataque Especial", "ability", { abilityType: "class", cost: 2 });
		const free = item("Pensamento Ágil", "ability", { abilityType: "general", cost: 0 });
		const view = { search: "", filters: { cost: ["free"] } };
		expect(matchesListView(paid, "abilities", view)).toBe(false);
		expect(matchesListView(free, "abilities", view)).toBe(true);
	});

	it("tells where an effect comes from", () => {
		const actor = { uuid: "Actor.a1", documentName: "Actor" };
		const fromItem = { parent: { documentName: "Item", parent: actor } };
		expect(getEffectOrigin({ parent: actor, origin: null })).toBe("actor");
		expect(getEffectOrigin({ parent: actor, origin: "Actor.a1" })).toBe("actor");
		expect(getEffectOrigin({ parent: actor, origin: "Actor.a1.Item.i1" })).toBe("item");
		expect(getEffectOrigin(fromItem)).toBe("item");
		expect(getEffectOrigin({ parent: actor, origin: "Actor.b2.Item.i9" })).toBe("other");
	});

	it("counts groups with something checked, not options", () => {
		expect(countActiveGroups({ filters: { type: ["armament", "protection"], state: [], category: ["0"] } })).toBe(2);
	});
});

describe("list sorting of the new agent sheet", () => {
	const items = [
		{ name: "Corda", sort: 300, system: { category: 0, weight: 1 } },
		{ name: "Algemas", sort: 100, system: { category: 1, weight: 2 } },
		{ name: "Binóculos", sort: 200, system: { category: 1, weight: 1 } },
	];
	const order = (by, desc = false) =>
		[...items].sort(compareListItems("inventory", { sort: { by, desc } })).map((item) => item.name);

	it("keeps the manual order and ignores the direction for it", () => {
		expect(order("manual")).toEqual(["Algemas", "Binóculos", "Corda"]);
		expect(order("manual", true)).toEqual(["Algemas", "Binóculos", "Corda"]);
	});

	it("sorts by name in both directions", () => {
		expect(order("name")).toEqual(["Algemas", "Binóculos", "Corda"]);
		expect(order("name", true)).toEqual(["Corda", "Binóculos", "Algemas"]);
	});

	it("sorts by category and breaks ties by name", () => {
		expect(order("category")).toEqual(["Corda", "Algemas", "Binóculos"]);
		expect(order("space", true)).toEqual(["Algemas", "Corda", "Binóculos"]);
	});

	it("falls back to the manual order for an unknown choice", () => {
		expect(order("weight")).toEqual(["Algemas", "Binóculos", "Corda"]);
	});

	it("starts skills by name and sorts them by total", () => {
		const skills = [
			{ name: "Luta", attribute: "str", total: 5 },
			{ name: "Atletismo", attribute: "str", total: 0 },
			{ name: "Pontaria", attribute: "dex", total: 10 },
		];
		const view = createListView("skills");
		expect(view.sort.by).toBe("name");
		const names = (sort) => [...skills].sort(compareListItems("skills", { sort })).map((skill) => skill.name);
		expect(names(view.sort)).toEqual(["Atletismo", "Luta", "Pontaria"]);
		expect(names({ by: "total", desc: true })).toEqual(["Pontaria", "Luta", "Atletismo"]);
	});

	it("puts effects without duration last", () => {
		const effect = (name, remaining) => ({ name, isTemporary: remaining != null, duration: { remaining } });
		const effects = [effect("Sem fim"), effect("Longo", 10), effect("Curto", 2)];
		const sorted = effects.sort(compareListItems("effects", { sort: { by: "duration", desc: false } }));
		expect(sorted.map((e) => e.name)).toEqual(["Curto", "Longo", "Sem fim"]);
	});

	it("only highlights an order other than the first one going up", () => {
		expect(isDefaultSort("inventory", { sort: { by: "manual", desc: true } })).toBe(true);
		expect(isDefaultSort("inventory", { sort: { by: "name", desc: false } })).toBe(false);
		expect(isDefaultSort("skills", { sort: { by: "name", desc: false } })).toBe(true);
		expect(isDefaultSort("skills", { sort: { by: "name", desc: true } })).toBe(false);
	});
});

describe("remembered list views of the new agent sheet", () => {
	const actor = { id: "actor1" };
	let store;

	beforeEach(() => {
		store = new Map();
		vi.stubGlobal("localStorage", {
			getItem: (key) => store.get(key) ?? null,
			setItem: (key, value) => store.set(key, value),
		});
		game.userId = "user1";
	});

	afterEach(() => {
		vi.unstubAllGlobals();
		delete game.userId;
	});

	it("starts empty when nothing was saved", () => {
		expect(loadListViews(actor, ["inventory"]).inventory).toEqual(createListView());
	});

	it("saves filters and order but not the search", () => {
		const views = loadListViews(actor, ["inventory"]);
		views.inventory.search = "corda";
		views.inventory.filters.type = ["armament"];
		views.inventory.sort = { by: "space", desc: true };
		saveListViews(actor, views);
		const loaded = loadListViews(actor, ["inventory"]).inventory;
		expect(loaded).toEqual({ search: "", filters: { type: ["armament"] }, sort: { by: "space", desc: true } });
	});

	it("keeps each user apart", () => {
		saveListViews(actor, { inventory: { filters: { type: ["armament"] }, sort: { by: "name", desc: false } } });
		game.userId = "user2";
		expect(loadListViews(actor, ["inventory"]).inventory.filters).toEqual({});
	});

	it("drops options and orders that no longer exist", () => {
		const data = { inventory: { filters: { type: ["armament", "vehicle"], gone: ["x"] }, sort: { by: "weight" } } };
		store.set("ordemparanormal.sheetV2.lists.user1.actor1", JSON.stringify(data));
		const loaded = loadListViews(actor, ["inventory"]).inventory;
		expect(loaded.filters).toEqual({ type: ["armament"] });
		expect(loaded.sort).toEqual({ by: "manual", desc: false });
	});

	it("ignores broken saved data", () => {
		store.set("ordemparanormal.sheetV2.lists.user1.actor1", "{not json");
		expect(loadListViews(actor, ["inventory"]).inventory).toEqual(createListView());
	});
});
