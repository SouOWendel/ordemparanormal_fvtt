import { describe, it, expect } from "vitest";
import { formatCritical, parseCritical, rangeLabel } from "../../../module/helpers/critical.mjs";

describe("parseCritical", () => {
	it("reads every old text format", () => {
		expect(parseCritical("19/x3")).toEqual({ threshold: 19, multiplier: 3 });
		expect(parseCritical("x3/19")).toEqual({ threshold: 19, multiplier: 3 });
		expect(parseCritical("x4")).toEqual({ threshold: 20, multiplier: 4 });
		expect(parseCritical("18")).toEqual({ threshold: 18, multiplier: 2 });
		expect(parseCritical(" 19 / X3 ")).toEqual({ threshold: 19, multiplier: 3 });
	});

	it("falls back to 20/x2 for empty or invalid parts", () => {
		expect(parseCritical("")).toEqual({ threshold: 20, multiplier: 2 });
		expect(parseCritical(null)).toEqual({ threshold: 20, multiplier: 2 });
		expect(parseCritical("abc/xq")).toEqual({ threshold: 20, multiplier: 2 });
		expect(parseCritical("25")).toEqual({ threshold: 20, multiplier: 2 });
	});

	it("accepts the new object", () => {
		expect(parseCritical({ threshold: 18, multiplier: 4 })).toEqual({ threshold: 18, multiplier: 4 });
		expect(parseCritical({ multiplier: 3 })).toEqual({ threshold: 20, multiplier: 3 });
	});
});

describe("formatCritical", () => {
	it("writes the crit like the books do", () => {
		expect(formatCritical({ threshold: 20, multiplier: 3 })).toBe("x3");
		expect(formatCritical({ threshold: 19, multiplier: 2 })).toBe("19/x2");
		expect(formatCritical("19/x3")).toBe("19/x3");
	});
});

describe("rangeLabel", () => {
	it("localizes known keys and keeps free text", () => {
		CONFIG.op ??= {};
		const saved = CONFIG.op.dropdownRange;
		CONFIG.op.dropdownRange = { short: "op.rangeChoices.short" };
		try {
			expect(rangeLabel("short")).toBe(game.i18n.localize("op.rangeChoices.short"));
			expect(rangeLabel("9 metros")).toBe("9 metros");
			expect(rangeLabel("")).toBe("");
		} finally {
			CONFIG.op.dropdownRange = saved;
		}
	});
});
