import { describe, it, expect, beforeAll } from "vitest";

let AgentData;
beforeAll(async () => {
	await import("../../setup/foundry-mocks.mjs");
	({ AgentData } = await import("../../../module/data/actors/agent-data.mjs"));
});

// Canonical skill → attribute mapping from the system rules.
const expected = {
	fighting: "str",
	aim: "dex",
	resilience: "vit",
	reflexes: "dex",
	will: "pre",
	initiative: "dex",
	perception: "pre",
	freeSkill: "int",
	acrobatics: "dex",
	animal: "pre",
	arts: "pre",
	athleticism: "str",
	relevance: "int",
	sciences: "int",
	crime: "dex",
	diplomacy: "pre",
	deception: "pre",
	stealth: "dex",
	intimidation: "pre",
	intuition: "pre",
	investigation: "int",
	medicine: "int",
	occultism: "int",
	driving: "dex",
	religion: "pre",
	survival: "int",
	tactics: "int",
	technology: "int",
};

function getSkillsSchema() {
	const schema = AgentData.defineSchema();
	return schema.skills.fields;
}

describe("AgentData skill schema defaults", () => {
	it("every skill defines an ability default", () => {
		const skills = getSkillsSchema();
		for (const key of Object.keys(expected)) {
			expect(skills[key], `missing skill: ${key}`).toBeDefined();
		}
	});

	it("each skill defaults to its canonical ability", () => {
		const skills = getSkillsSchema();
		for (const [key, ability] of Object.entries(expected)) {
			expect(skills[key].fields.ability.initial, `${key} default ability`).toBe(ability);
		}
	});
});

describe("AgentData.migrateData skill attr → ability", () => {
	const migrate = (skills) => AgentData.migrateData({ skills }).skills;

	it("rewrites legacy ['dex'] to the canonical ability for non-dex skills", () => {
		const skills = migrate({
			investigation: { attr: ["dex"] },
			medicine: { attr: ["dex"] },
			religion: { attr: ["dex"] },
			fighting: { attr: ["dex"] },
			perception: { attr: ["dex"] },
		});
		expect(skills.investigation).toEqual({ ability: "int" });
		expect(skills.medicine.ability).toBe("int");
		expect(skills.religion.ability).toBe("pre");
		expect(skills.fighting.ability).toBe("str");
		expect(skills.perception.ability).toBe("pre");
	});

	it("keeps dex for skills whose canonical ability is dex", () => {
		const skills = migrate({
			acrobatics: { attr: ["dex"] },
			aim: { attr: ["dex"] },
			stealth: { attr: ["dex"] },
		});
		expect(skills.acrobatics.ability).toBe("dex");
		expect(skills.aim.ability).toBe("dex");
		expect(skills.stealth.ability).toBe("dex");
	});

	it("preserves explicit non-dex user choices", () => {
		const skills = migrate({ investigation: { attr: ["pre"] }, medicine: { attr: ["vit"] } });
		expect(skills.investigation.ability).toBe("pre");
		expect(skills.medicine.ability).toBe("vit");
	});

	it("takes the first entry of a multi-ability array", () => {
		expect(migrate({ investigation: { attr: ["dex", "int"] } }).investigation.ability).toBe("dex");
	});

	it("does not overwrite an ability that is already set", () => {
		const skills = migrate({ investigation: { ability: "pre" } });
		expect(skills.investigation.ability).toBe("pre");
	});

	it("handles missing skills object", () => {
		expect(() => AgentData.migrateData({})).not.toThrow();
		expect(() => AgentData.migrateData(null)).not.toThrow();
		expect(() => AgentData.migrateData(undefined)).not.toThrow();
	});

	it("handles skills without attr field", () => {
		const skills = migrate({ investigation: {} });
		expect(skills.investigation.ability).toBeUndefined();
	});

	it("does not touch unknown skill keys", () => {
		expect(migrate({ customSkill: { attr: ["dex"] } }).customSkill).toEqual({ attr: ["dex"] });
	});
});
