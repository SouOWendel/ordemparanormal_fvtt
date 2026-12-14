import { describe, expect, it } from "vitest";
import { countActiveGroups, createListView, matchesListView } from "../../../module/sheets/agent-v2/list-filters.mjs";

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

	it("counts groups with something checked, not options", () => {
		expect(countActiveGroups({ filters: { type: ["armament", "protection"], state: [], category: ["0"] } })).toBe(2);
	});
});
