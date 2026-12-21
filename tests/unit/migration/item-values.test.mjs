import { describe, it, expect } from "vitest";
import { normalizeItemValues } from "../../../module/migration/item-values.mjs";

describe("normalizeItemValues", () => {
	it("normalizes an old armament", () => {
		const system = { critical: "19/x3", range: "Médio", category: "2" };
		expect(normalizeItemValues("armament", system)).toEqual(["critical", "range", "category"]);
		expect(system).toEqual({ critical: { threshold: 19, multiplier: 3 }, range: "medium", category: 2 });
	});

	it("is idempotent", () => {
		const system = { critical: "x3", range: "Curto", category: "1" };
		normalizeItemValues("armament", system);
		const once = structuredClone(system);
		expect(normalizeItemValues("armament", system)).toEqual([]);
		expect(system).toEqual(once);
	});

	it("drops the melee range label and keeps unknown free text", () => {
		const melee = { range: "Corpo a Corpo" };
		normalizeItemValues("armament", melee);
		expect(melee.range).toBe("");
		const custom = { range: "9 metros" };
		expect(normalizeItemValues("armament", custom)).toEqual([]);
		expect(custom.range).toBe("9 metros");
	});

	it("turns ability costs into a number or null", () => {
		const cases = [
			["2", 2],
			["", null],
			[" 10 ", 10],
			["livre", null],
		];
		for (const [before, after] of cases) {
			const system = { cost: before };
			normalizeItemValues("ability", system);
			expect(system.cost, JSON.stringify(before)).toBe(after);
		}
		expect(normalizeItemValues("ability", { cost: null })).toEqual([]);
		expect(normalizeItemValues("ability", { cost: 3 })).toEqual([]);
		expect(normalizeItemValues("ability", {})).toEqual([]);
	});

	it("only touches the fields of each type", () => {
		const system = { critical: "x3", range: "Curto", category: "1", cost: "2" };
		expect(normalizeItemValues("generalEquipment", system)).toEqual(["category"]);
		expect(normalizeItemValues("ritual", { range: "Curto", category: "1" })).toEqual(["range"]);
		expect(normalizeItemValues("class", { critical: "x3" })).toEqual([]);
	});
});
