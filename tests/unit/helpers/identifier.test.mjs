import { describe, it, expect } from "vitest";
import { toIdentifier } from "../../../module/helpers/identifier.mjs";
import { ClassData } from "../../../module/data/items/class-data.mjs";
import { PathData } from "../../../module/data/items/path-data.mjs";

describe("toIdentifier", () => {
	it("removes accents, lowercases and joins words with hyphens", () => {
		expect(toIdentifier("Comandante de Campo")).toBe("comandante-de-campo");
		expect(toIdentifier("Maledictólogo")).toBe("maledictologo");
		expect(toIdentifier("T.I.")).toBe("t-i");
		expect(toIdentifier("  Body   Builder ")).toBe("body-builder");
		expect(toIdentifier(undefined)).toBe("");
	});
});

describe("class, origin and path identifiers", () => {
	const prepared = (Model, name, system = {}) => {
		const data = new Model(system);
		data.parent = { name };
		data.prepareDerivedData();
		return data;
	};

	it("a stored identifier wins", () => {
		expect(prepared(ClassData, "Combatente", { identifier: "custom" }).identifier).toBe("custom");
	});

	it("rulebook classes fall back to the English key, others to the slug of the name", () => {
		expect(prepared(ClassData, "Combatente").identifier).toBe("fighter");
		expect(prepared(ClassData, "Sobrevivente").identifier).toBe("survivor");
		expect(prepared(ClassData, "Caçador de Monstros").identifier).toBe("cacador-de-monstros");
		expect(prepared(PathData, "Médico de Campo").identifier).toBe("medico-de-campo");
	});
});
