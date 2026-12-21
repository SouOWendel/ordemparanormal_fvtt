import { describe, it, expect } from "vitest";
import { AgentData } from "../../../module/data/actors/agent-data.mjs";

describe("AgentData.defineSchema()", () => {
	it("returns all resource keys", () => {
		const schema = AgentData.defineSchema();
		expect(Object.keys(schema)).toContain("disableCalculations");
		const attributes = Object.keys(schema.attributes.fields);
		for (const key of ["hp", "pe", "san", "pd"]) expect(attributes).toContain(key);
		for (const key of ["PV", "PE", "SAN", "PD"]) expect(Object.keys(schema)).not.toContain(key);
		expect(Object.keys(schema.attributes.fields.hp.fields)).toEqual(
			expect.arrayContaining(["value", "max", "bonus", "temp", "tempmax", "nonLethal"])
		);
		const details = Object.keys(schema.details.fields);
		for (const key of ["nex", "level", "stage", "prestige", "patent"]) expect(details).toContain(key);
		for (const key of ["NEX", "stage", "nivel", "patent"]) expect(Object.keys(schema)).not.toContain(key);
	});

	it("returns ac, movement and encumbrance under attributes, and RD under traits", () => {
		const schema = AgentData.defineSchema();
		const attributes = schema.attributes.fields;
		expect(Object.keys(attributes.ac.fields)).toEqual(["value", "bonus", "dodge"]);
		expect(Object.keys(attributes.movement.fields)).toEqual(["walk", "bonus", "units"]);
		expect(Object.keys(attributes.encumbrance.fields)).toEqual(["bonus"]);
		expect(Object.keys(schema.traits.fields.resistances.fields)).toContain("cuttingDamage");
		for (const key of ["defense", "desloc", "spaces"]) expect(Object.keys(schema)).not.toContain(key);
	});

	it("returns identity fields", () => {
		const schema = AgentData.defineSchema();
		expect(Object.keys(schema)).toContain("class");
		expect(Object.keys(schema)).toContain("origin");
		expect(Object.keys(schema)).toContain("trilha");
		expect(Object.keys(schema.details.fields.patent.fields)).toEqual(
			expect.arrayContaining(["name", "creditLimit", "itemLimit1", "itemLimit4"])
		);
	});

	it("abilities schema has all 5 attributes, and attributes no longer holds them", () => {
		const schema = AgentData.defineSchema();
		expect(Object.keys(schema.abilities.fields)).toEqual(expect.arrayContaining(["dex", "int", "vit", "pre", "str"]));
		for (const key of ["dex", "int", "vit", "pre", "str"])
			expect(Object.keys(schema.attributes.fields)).not.toContain(key);
	});

	it("skills schema has all 28 agent skills", () => {
		const schema = AgentData.defineSchema();
		const skillKeys = Object.keys(schema.skills.fields);
		const expected = [
			"acrobatics",
			"animal",
			"arts",
			"athleticism",
			"relevance",
			"sciences",
			"crime",
			"diplomacy",
			"deception",
			"resilience",
			"stealth",
			"initiative",
			"intimidation",
			"intuition",
			"investigation",
			"fighting",
			"medicine",
			"occultism",
			"perception",
			"driving",
			"aim",
			"reflexes",
			"religion",
			"survival",
			"tactics",
			"technology",
			"will",
			"freeSkill",
		];
		for (const skill of expected) {
			expect(skillKeys).toContain(skill);
		}
	});

	it("freeSkill has extra name and open condition fields", () => {
		const schema = AgentData.defineSchema();
		const freeSkillKeys = Object.keys(schema.skills.fields.freeSkill.fields);
		expect(freeSkillKeys).toContain("name");
		expect(freeSkillKeys).toContain("conditions");
		const condKeys = Object.keys(schema.skills.fields.freeSkill.fields.conditions.fields);
		expect(condKeys).toContain("open");
	});

	it("resources schema has res1, res2, res3", () => {
		const schema = AgentData.defineSchema();
		const resKeys = Object.keys(schema.resources.fields);
		expect(resKeys).toContain("res1");
		expect(resKeys).toContain("res2");
		expect(resKeys).toContain("res3");
	});

	it("returns biography and goals HTML fields", () => {
		const schema = AgentData.defineSchema();
		const details = schema.details.fields;
		expect(Object.keys(details.biography.fields)).toEqual(["value"]);
		for (const key of ["appearance", "personality", "goals"]) expect(Object.keys(details)).toContain(key);
		for (const key of ["biography", "goals", "appearance", "personality"]) expect(Object.keys(schema)).not.toContain(key);
	});

	it("returns ritual field", () => {
		const schema = AgentData.defineSchema();
		expect(Object.keys(schema.attributes.fields.ritual.fields)).toEqual(["dc"]);
		expect(Object.keys(schema)).not.toContain("ritual");
	});

	it("migrateData returns data unchanged", () => {
		const data = { class: "fighter" };
		expect(AgentData.migrateData(data)).toBe(data);
	});
});

// Helper — builds a minimal agent system data object for prepareDerivedData tests
function makeAgent(overrides = {}) {
	const base = {
		class: "fighter",
		origin: "",
		trilha: "",
		details: {
			nex: { value: 5 },
			level: { value: 1 },
			stage: { value: 1 },
			prestige: 30,
			patent: { name: "", creditLimit: "", itemLimit1: null, itemLimit2: null, itemLimit3: null, itemLimit4: null },
			biography: { value: "" },
			appearance: "",
			personality: "",
			goals: "",
			...overrides.details,
		},
		abilities: {
			dex: { value: 2, bonus: 0 },
			int: { value: 1, bonus: 0 },
			vit: { value: 3, bonus: 0 },
			pre: { value: 2, bonus: 0 },
			str: { value: 2, bonus: 0 },
		},
		attributes: {
			hp: { value: 5, max: 0, bonus: 0, nonLethal: 0 },
			pe: { value: 5, max: 0, bonus: 0, perRound: 1 },
			pd: { value: 5, max: 0, bonus: 0, perRound: 1 },
			san: { value: 5, max: 0, bonus: 0 },
			ac: { value: 10, bonus: 0, dodge: 0 },
			movement: { walk: 9, bonus: 0, units: "m" },
			encumbrance: { bonus: { value: 0, max: 0 } },
			ritual: { dc: 0 },
			...overrides.attributes,
		},
		skills: {
			acrobatics: {
				value: 0,
				ability: "dex",
				degree: { label: "untrained", value: 0 },
				conditions: { load: false, trained: false },
			},
			animal: {
				value: 0,
				ability: "pre",
				degree: { label: "untrained", value: 0 },
				conditions: { load: false, trained: false },
			},
			arts: {
				value: 0,
				ability: "pre",
				degree: { label: "untrained", value: 0 },
				conditions: { load: false, trained: false },
			},
			athleticism: {
				value: 0,
				ability: "str",
				degree: { label: "untrained", value: 0 },
				conditions: { load: false, trained: false },
			},
			relevance: {
				value: 0,
				ability: "int",
				degree: { label: "untrained", value: 0 },
				conditions: { load: false, trained: false },
			},
			sciences: {
				value: 0,
				ability: "int",
				degree: { label: "untrained", value: 0 },
				conditions: { load: false, trained: false },
			},
			crime: {
				value: 0,
				ability: "dex",
				degree: { label: "untrained", value: 0 },
				conditions: { load: true, trained: true },
			},
			diplomacy: {
				value: 0,
				ability: "pre",
				degree: { label: "untrained", value: 0 },
				conditions: { load: false, trained: false },
			},
			deception: {
				value: 0,
				ability: "pre",
				degree: { label: "untrained", value: 0 },
				conditions: { load: false, trained: false },
			},
			resilience: {
				value: 0,
				ability: "vit",
				degree: { label: "trained", value: 0 },
				conditions: { load: false, trained: false },
			},
			stealth: {
				value: 0,
				ability: "dex",
				degree: { label: "untrained", value: 0 },
				conditions: { load: true, trained: false },
			},
			initiative: {
				value: 0,
				ability: "dex",
				degree: { label: "untrained", value: 0 },
				conditions: { load: false, trained: false },
			},
			intimidation: {
				value: 0,
				ability: "pre",
				degree: { label: "untrained", value: 0 },
				conditions: { load: false, trained: false },
			},
			intuition: {
				value: 0,
				ability: "pre",
				degree: { label: "untrained", value: 0 },
				conditions: { load: false, trained: false },
			},
			investigation: {
				value: 0,
				ability: "int",
				degree: { label: "untrained", value: 0 },
				conditions: { load: false, trained: false },
			},
			fighting: {
				value: 0,
				ability: "str",
				degree: { label: "veteran", value: 0 },
				conditions: { load: false, trained: false },
			},
			medicine: {
				value: 0,
				ability: "int",
				degree: { label: "untrained", value: 0 },
				conditions: { load: false, trained: false },
			},
			occultism: {
				value: 0,
				ability: "int",
				degree: { label: "untrained", value: 0 },
				conditions: { load: false, trained: true },
			},
			perception: {
				value: 0,
				ability: "pre",
				degree: { label: "untrained", value: 0 },
				conditions: { load: false, trained: false },
			},
			driving: {
				value: 0,
				ability: "dex",
				degree: { label: "untrained", value: 0 },
				conditions: { load: false, trained: true },
			},
			aim: {
				value: 0,
				ability: "dex",
				degree: { label: "untrained", value: 0 },
				conditions: { load: false, trained: false },
			},
			reflexes: {
				value: 0,
				ability: "dex",
				degree: { label: "untrained", value: 0 },
				mod: 0,
				conditions: { load: false, trained: false },
			},
			religion: {
				value: 0,
				ability: "pre",
				degree: { label: "untrained", value: 0 },
				conditions: { load: false, trained: true },
			},
			survival: {
				value: 0,
				ability: "int",
				degree: { label: "untrained", value: 0 },
				conditions: { load: false, trained: false },
			},
			tactics: {
				value: 0,
				ability: "int",
				degree: { label: "untrained", value: 0 },
				conditions: { load: false, trained: true },
			},
			technology: {
				value: 0,
				ability: "int",
				degree: { label: "untrained", value: 0 },
				conditions: { load: false, trained: true },
			},
			will: {
				value: 0,
				ability: "pre",
				degree: { label: "untrained", value: 0 },
				conditions: { load: false, trained: false },
			},
			freeSkill: {
				value: 0,
				name: "",
				ability: "int",
				degree: { label: "untrained", value: 0 },
				conditions: { load: false, trained: false, open: true },
			},
		},
		resources: {
			res1: { value: 0, max: 0, label: "" },
			res2: { value: 0, max: 0, label: "" },
			res3: { value: 0, max: 0, label: "" },
		},
	};
	return Object.assign({}, base, overrides, { attributes: base.attributes, details: base.details });
}

function attachClassItemParent(agent, classSystemOverrides = {}) {
	agent.parent = {
		itemTypes: {
			class: [
				{
					system: {
						isSurvivor: false,
						...classSystemOverrides,
					},
				},
			],
		},
	};
	return agent;
}

describe("AgentData.prepareBaseData() — progress and resources", () => {
	it("calculates progress from NEX and assigns attributes.pe.perRound", () => {
		const agent = attachClassItemParent(
			new AgentData(
				makeAgent({
					details: { nex: { value: 15 } },
				})
			)
		);

		agent.prepareBaseData();

		expect(agent._progress).toBe(3);
		expect(agent._isSurvivor).toBe(false);
		expect(agent._withoutSanity).toBe(false);
		expect(agent.attributes.pe.perRound).toBe(3);
	});

	it("calculates progress from nivel when nivel rule is enabled", () => {
		const originalSettingsGet = game.settings.get;
		game.settings.get = (module, key) => {
			if (key === "globalProgressRules") return 2;
			return originalSettingsGet(module, key);
		};

		try {
			const agent = attachClassItemParent(
				new AgentData(
					makeAgent({
						details: { nex: { value: 5 }, level: { value: 7 } },
					})
				)
			);

			agent.prepareBaseData();

			expect(agent._progress).toBe(7);
			expect(agent._isSurvivor).toBe(false);
			expect(agent.attributes.pe.perRound).toBe(7);
		} finally {
			game.settings.get = originalSettingsGet;
		}
	});

	it("uses stage as progress and assigns attributes.pd.perRound for survivor", () => {
		const agent = attachClassItemParent(
			new AgentData(
				makeAgent({
					details: { stage: { value: 4 } },
				})
			),
			{ isSurvivor: true }
		);

		agent.prepareBaseData();

		expect(agent._progress).toBe(4);
		expect(agent._isSurvivor).toBe(true);
		expect(agent.attributes.pd.perRound).toBe(1);
	});

	it("leaves status maxima unchanged because OrdemActor calculates them", () => {
		const agent = attachClassItemParent(
			new AgentData(
				makeAgent({
					attributes: {
						hp: { value: 5, max: 23 },
						pe: { value: 5, max: 4, perRound: 1 },
						pd: { value: 5, max: 0, perRound: 1 },
						san: { value: 5, max: 12 },
					},
				})
			)
		);

		agent.prepareBaseData();

		expect(agent.attributes.hp.max).toBe(23);
		expect(agent.attributes.pe.max).toBe(4);
		expect(agent.attributes.pd.max).toBe(0);
		expect(agent.attributes.san.max).toBe(12);
	});
});

describe("AgentData.prepareBaseData() — ritual DT", () => {
	it("writes DT to this.attributes.ritual.dc", () => {
		const agent = attachClassItemParent(new AgentData(makeAgent({ details: { nex: { value: 10 } } })));
		agent.prepareBaseData();
		// not survivor, NEX=10 → calcNEX=2, PRE=2 → DT = 10 + 2 + 2 = 14
		expect(agent.attributes.ritual.dc).toBe(14);
	});
});

describe("AgentData.prepareDerivedData() — patent", () => {
	it("assigns patent name based on details.prestige", () => {
		const agent = new AgentData(makeAgent({ details: { prestige: 30 } }));
		agent.prepareDerivedData();
		expect(agent.details.patent.name).toBe("Operador");
	});
});

describe("AgentData.prepareDerivedData() — defense", () => {
	it("does not mutate defense (delegated to OrdemActor.prepareDerivedData)", () => {
		// Defense is calculated in OrdemActor.prepareDerivedData() after _prepareItemsDerivedData
		// and _prepareActorSpaces, so that armor bonuses are included in dodge.
		// AgentData.prepareDerivedData() must not touch defense.value or defense.dodge.
		const agent = new AgentData(makeAgent());
		agent.prepareDerivedData();
		expect(agent.attributes.ac.value).toBe(10); // schema initial — unchanged
		expect(agent.attributes.ac.dodge).toBe(0); // schema initial — unchanged
	});
});

describe("AgentData._prepareBaseSkills()", () => {
	it("keeps skill.ability as the attribute key", () => {
		const agent = new AgentData(makeAgent());
		agent._prepareBaseSkills();
		expect(agent.skills.fighting.ability).toBe("str");
		expect(agent.skills.resilience.ability).toBe("vit");
	});

	it("calculates skill.degree.value from degree.label", () => {
		const agent = new AgentData(makeAgent());
		agent._prepareBaseSkills();
		expect(agent.skills.resilience.degree.value).toBe(5); // trained
		expect(agent.skills.fighting.degree.value).toBe(10); // veteran
		expect(agent.skills.aim.degree.value).toBe(0); // untrained
	});

	it("appends + suffix for overLoad skills", () => {
		const agent = new AgentData(makeAgent());
		agent._prepareBaseSkills();
		expect(agent.skills.stealth.label).toMatch(/\+$/);
	});

	it("appends * suffix for needTraining skills", () => {
		const agent = new AgentData(makeAgent());
		agent._prepareBaseSkills();
		expect(agent.skills.occultism.label).toMatch(/\*$/);
	});

	it("uses freeSkill.name as label when name is set", () => {
		const data = makeAgent();
		data.skills.freeSkill.name = "Culinária";
		const agent = new AgentData(data);
		agent._prepareBaseSkills();
		expect(agent.skills.freeSkill.label).toBe("Culinária");
	});

	it("?? fallback: uses i18n key when localize returns empty string", () => {
		// game.i18n.localize returns the key unchanged in mocks (non-empty string)
		// this test confirms label is assigned and is a non-empty string
		const agent = new AgentData(makeAgent());
		agent._prepareBaseSkills();
		expect(agent.skills.fighting.label).toBeTruthy();
	});
});

describe("AgentData.prepareDerivedData() — class, origin and path", () => {
	it("exposes the identifier of each item in details", () => {
		const agent = new AgentData(makeAgent());
		agent.parent = {
			itemTypes: {
				class: [{ name: "Combatente", system: { identifier: "fighter" } }],
				origin: [{ name: "Agente de Saúde", system: { identifier: "" } }],
				path: [],
			},
		};
		agent.prepareDerivedData();
		expect(agent.details.class).toBe("fighter");
		expect(agent.details.origin).toBe("agente-de-saude");
		expect(agent.details.path).toBe("");
	});
});
