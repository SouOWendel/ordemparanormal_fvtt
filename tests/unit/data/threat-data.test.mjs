import { describe, it, expect } from "vitest";
import { ThreatData } from "../../../module/data/actors/threat-data.mjs";

describe("ThreatData.defineSchema()", () => {
	it("returns all top-level keys", () => {
		const schema = ThreatData.defineSchema();
		const keys = Object.keys(schema);
		expect(keys).toEqual(expect.arrayContaining(["attributes", "abilities", "skills", "details", "traits"]));
		// Fase 1: caminhos movidos para attributes.* e traits.*.
		for (const moved of ["size", "disturbingPresence", "resistances"]) expect(keys).not.toContain(moved);
		// Fase 2: campos sem uso foram fundidos em details.notes ou movidos para details.*.
		for (const gone of ["attacks", "elements", "senses", "defense", "vulnerabilities", "actions", "temporary"]) {
			expect(keys).not.toContain(gone);
		}
	});

	it("attributes schema has hp, ac, movement and disturbingPresence; abilities holds the 5 attributes", () => {
		const schema = ThreatData.defineSchema();
		expect(Object.keys(schema.attributes.fields)).toEqual(["hp", "ac", "movement", "disturbingPresence"]);
		expect(Object.keys(schema.abilities.fields)).toEqual(["dex", "int", "pre", "str", "vit"]);
		expect(Object.keys(schema.abilities.fields.dex.fields)).toEqual(["value", "bonus"]);
		expect(Object.keys(schema.attributes.fields.movement.fields)).toContain("units");
	});

	it("skills schema has all 8 threat skills", () => {
		const schema = ThreatData.defineSchema();
		const skillKeys = Object.keys(schema.skills.fields);
		expect(skillKeys).toContain("fighting");
		expect(skillKeys).toContain("aim");
		expect(skillKeys).toContain("resilience");
		expect(skillKeys).toContain("reflexes");
		expect(skillKeys).toContain("will");
		expect(skillKeys).toContain("initiative");
		expect(skillKeys).toContain("perception");
		expect(skillKeys).toContain("freeSkill");
	});

	it("resistances schema has all 13 damage types", () => {
		const schema = ThreatData.defineSchema();
		const resKeys = Object.keys(schema.traits.fields.resistances.fields);
		expect(resKeys).toContain("cuttingDamage");
		expect(resKeys).toContain("impactDamage");
		expect(resKeys).toContain("piercingDamage");
		expect(resKeys).toContain("ballisticDamage");
		expect(resKeys).toContain("fireDamage");
		expect(resKeys).toContain("eletricDamage");
		expect(resKeys).toContain("coldDamage");
		expect(resKeys).toContain("chemicalDamage");
		expect(resKeys).toContain("mentalDamage");
		expect(resKeys).toContain("bloodDamage");
		expect(resKeys).toContain("deathDamage");
		expect(resKeys).toContain("knowledgeDamage");
		expect(resKeys).toContain("energyDamage");
	});

	it("traits schema has all 6 boolean flags", () => {
		const schema = ThreatData.defineSchema();
		const traitKeys = Object.keys(schema.traits.fields);
		expect(traitKeys).toContain("smell");
		expect(traitKeys).toContain("acceleratedHealing");
		expect(traitKeys).toContain("incorporeal");
		expect(traitKeys).toContain("blindsight");
		expect(traitKeys).toContain("lowLightVision");
		expect(traitKeys).toContain("darkvision");
	});

	it("freeSkill has a name field", () => {
		const schema = ThreatData.defineSchema();
		const freeSkillKeys = Object.keys(schema.skills.fields.freeSkill.fields);
		expect(freeSkillKeys).toContain("name");
	});

	it("details schema exposes biography, fearRiddle, creatureType, vd, elements and notes", () => {
		const schema = ThreatData.defineSchema();
		expect(Object.keys(schema.details.fields)).toEqual([
			"biography",
			"fearRiddle",
			"creatureType",
			"vd",
			"elements",
			"notes",
		]);
	});

	it("size is declared in traits and NOT inside details (ghost-field regression)", () => {
		const schema = ThreatData.defineSchema();
		expect(Object.keys(schema.traits.fields)).toContain("size");
		expect(Object.keys(schema.details.fields)).not.toContain("size");
	});

	it("uses the canonical default attribute for each threat skill", () => {
		const schema = ThreatData.defineSchema();
		const initial = Object.fromEntries(
			Object.entries(schema.skills.fields).map(([key, field]) => [key, field.fields.ability.initial])
		);
		expect(initial).toEqual({
			fighting: "str",
			aim: "dex",
			resilience: "vit",
			reflexes: "dex",
			will: "pre",
			initiative: "dex",
			perception: "pre",
			freeSkill: "int",
		});
	});
});

describe("ThreatData.migrateData()", () => {
	it("returns the same reference (mutation in place)", () => {
		const data = { size: "large" };
		expect(ThreatData.migrateData(data)).toBe(data);
	});

	it("lifts legacy details.size into traits.size when size is empty", () => {
		const data = { details: { size: "large" }, size: "" };
		const out = ThreatData.migrateData(data);
		expect(out.traits.size).toBe("large");
		expect(out.details.size).toBeUndefined();
	});

	it("preserves the stored size when both paths are set", () => {
		const data = { details: { size: "small" }, size: "huge" };
		const out = ThreatData.migrateData(data);
		expect(out.traits.size).toBe("huge");
		expect(out.details.size).toBeUndefined();
	});

	it("removes empty-string details.size without overwriting size", () => {
		const data = { details: { size: "" }, size: "medium" };
		const out = ThreatData.migrateData(data);
		expect(out.traits.size).toBe("medium");
		expect(out.details.size).toBeUndefined();
	});

	it("is idempotent (running twice produces the same result)", () => {
		const data = { details: { size: "large" }, size: "" };
		const once = ThreatData.migrateData(data);
		const snapshot = { size: once.traits.size, details: { ...once.details } };
		ThreatData.migrateData(once);
		expect(once.traits.size).toBe(snapshot.size);
		expect(once.details).toEqual(snapshot.details);
	});

	it("moves details.description to details.biography.value when details.size is absent", () => {
		const data = { size: "medium", details: { description: "x" } };
		const out = ThreatData.migrateData(data);
		expect(out.traits.size).toBe("medium");
		expect(out.details).toEqual({ biography: { value: "x" } });
	});

	it("handles missing details object without throwing", () => {
		const data = { size: "" };
		expect(() => ThreatData.migrateData(data)).not.toThrow();
	});

	it("moves skill attr to ability and heals legacy threat skills initialized with dex", () => {
		const data = {
			skills: {
				fighting: { attr: ["dex"] },
				aim: { attr: ["dex"] },
				resilience: { attr: ["dex"] },
				reflexes: { attr: ["dex"] },
				will: { attr: ["dex"] },
				initiative: { attr: ["dex"] },
				perception: { attr: ["dex"] },
			},
		};

		ThreatData.migrateData(data);

		expect(data.skills.fighting).toEqual({ ability: "str" });
		expect(data.skills.aim).toEqual({ ability: "dex" });
		expect(data.skills.resilience).toEqual({ ability: "vit" });
		expect(data.skills.reflexes).toEqual({ ability: "dex" });
		expect(data.skills.will).toEqual({ ability: "pre" });
		expect(data.skills.initiative).toEqual({ ability: "dex" });
		expect(data.skills.perception).toEqual({ ability: "pre" });
	});

	it("preserves non-legacy custom attributes", () => {
		const data = {
			skills: {
				fighting: { attr: ["pre"] },
				resilience: { attr: ["str"] },
			},
		};

		ThreatData.migrateData(data);

		expect(data.skills.fighting).toEqual({ ability: "pre" });
		expect(data.skills.resilience).toEqual({ ability: "str" });
	});
});

describe("ThreatData._prepareBaseSkills()", () => {
	function makeThreat(overrides = {}) {
		return Object.assign(
			{
				abilities: {
					dex: { value: 2 },
					str: { value: 3 },
					vit: { value: 2 },
					pre: { value: 1 },
					int: { value: 1 },
				},
				skills: {
					fighting: { value: 0, ability: "str", degree: { label: "trained", value: 0 } },
					aim: { value: 0, ability: "dex", degree: { label: "untrained", value: 0 } },
					resilience: { value: 0, ability: "vit", degree: { label: "untrained", value: 0 } },
					reflexes: { value: 0, ability: "dex", degree: { label: "untrained", value: 0 } },
					will: { value: 0, ability: "pre", degree: { label: "untrained", value: 0 } },
					initiative: { value: 0, ability: "dex", degree: { label: "untrained", value: 0 } },
					perception: { value: 0, ability: "pre", degree: { label: "untrained", value: 0 } },
					freeSkill: { value: 0, name: "Instinto", ability: "int", degree: { label: "veteran", value: 0 } },
				},
			},
			overrides
		);
	}

	it("keeps skill.ability as the attribute key", () => {
		const threat = makeThreat();
		const td = new ThreatData(threat);
		td._prepareBaseSkills();
		expect(td.skills.fighting.ability).toBe("str");
		expect(td.skills.aim.ability).toBe("dex");
	});

	it("calculates skill.degree.value from degree.label", () => {
		const threat = makeThreat();
		const td = new ThreatData(threat);
		td._prepareBaseSkills();
		expect(td.skills.fighting.degree.value).toBe(5); // trained = 5
		expect(td.skills.aim.degree.value).toBe(0); // untrained = 0
		expect(td.skills.freeSkill.degree.value).toBe(10); // veteran = 10
	});

	it("derives threat-exclusive degree labels (master/alfa/gama/delta)", () => {
		const threat = makeThreat({
			skills: {
				fighting: { value: 0, ability: "str", degree: { label: "master", value: 0 } },
				aim: { value: 0, ability: "dex", degree: { label: "alfa", value: 0 } },
				resilience: { value: 0, ability: "vit", degree: { label: "gama", value: 0 } },
				reflexes: { value: 0, ability: "dex", degree: { label: "delta", value: 0 } },
				will: { value: 0, ability: "pre", degree: { label: "untrained", value: 0 } },
				initiative: { value: 0, ability: "dex", degree: { label: "untrained", value: 0 } },
				perception: { value: 0, ability: "pre", degree: { label: "untrained", value: 0 } },
				freeSkill: { value: 0, name: "X", ability: "int", degree: { label: "untrained", value: 0 } },
			},
		});
		const td = new ThreatData(threat);
		td._prepareBaseSkills();
		expect(td.skills.fighting.degree.value).toBe(20);
		expect(td.skills.aim.degree.value).toBe(25);
		expect(td.skills.resilience.degree.value).toBe(30);
		expect(td.skills.reflexes.degree.value).toBe(35);
	});

	it("uses freeSkill.name as label when name is set", () => {
		const threat = makeThreat();
		const td = new ThreatData(threat);
		td._prepareBaseSkills();
		expect(td.skills.freeSkill.label).toBe("Instinto");
	});

	it("uses i18n key as label for regular skills", () => {
		const threat = makeThreat();
		const td = new ThreatData(threat);
		td._prepareBaseSkills();
		// game.i18n.localize returns the key unchanged in mocks
		expect(typeof td.skills.fighting.label).toBe("string");
		expect(td.skills.fighting.label.length).toBeGreaterThan(0);
	});

	it("fills in a missing ability from the defaults map", () => {
		const threat = makeThreat();
		threat.skills.fighting.ability = "";
		const td = new ThreatData(threat);
		td._prepareBaseSkills();
		expect(td.skills.fighting.ability).toBe("str");
	});

	// Review round 2 — degree.override (homebrew / non-standard stat blocks)
	it("degree.override (positive int) wins over label-derived value", () => {
		const threat = makeThreat({
			skills: {
				fighting: { value: 0, ability: "str", degree: { label: "trained", value: 0, override: 17 } },
				aim: { value: 0, ability: "dex", degree: { label: "untrained", value: 0, override: null } },
				resilience: { value: 0, ability: "vit", degree: { label: "untrained", value: 0, override: null } },
				reflexes: { value: 0, ability: "dex", degree: { label: "untrained", value: 0, override: null } },
				will: { value: 0, ability: "pre", degree: { label: "untrained", value: 0, override: null } },
				initiative: { value: 0, ability: "dex", degree: { label: "untrained", value: 0, override: null } },
				perception: { value: 0, ability: "pre", degree: { label: "untrained", value: 0, override: null } },
				freeSkill: {
					value: 0,
					name: "X",
					ability: "int",
					degree: { label: "untrained", value: 0, override: null },
				},
			},
		});
		const td = new ThreatData(threat);
		td._prepareBaseSkills();
		expect(td.skills.fighting.degree.value).toBe(17); // override
		expect(td.skills.aim.degree.value).toBe(0); // derived (override is null)
	});

	it("degree.override = 0 (explicit) wins over a 'trained' label that would derive 5", () => {
		const threat = makeThreat({
			skills: {
				fighting: { value: 0, ability: "str", degree: { label: "trained", value: 0, override: 0 } },
				aim: { value: 0, ability: "dex", degree: { label: "untrained", value: 0, override: null } },
				resilience: { value: 0, ability: "vit", degree: { label: "untrained", value: 0, override: null } },
				reflexes: { value: 0, ability: "dex", degree: { label: "untrained", value: 0, override: null } },
				will: { value: 0, ability: "pre", degree: { label: "untrained", value: 0, override: null } },
				initiative: { value: 0, ability: "dex", degree: { label: "untrained", value: 0, override: null } },
				perception: { value: 0, ability: "pre", degree: { label: "untrained", value: 0, override: null } },
				freeSkill: {
					value: 0,
					name: "X",
					ability: "int",
					degree: { label: "untrained", value: 0, override: null },
				},
			},
		});
		const td = new ThreatData(threat);
		td._prepareBaseSkills();
		expect(td.skills.fighting.degree.value).toBe(0); // 0 ≠ null → override wins
	});

	it("degree.override = NaN falls back to label-derived (defensive)", () => {
		const threat = makeThreat({
			skills: {
				fighting: { value: 0, ability: "str", degree: { label: "veteran", value: 0, override: Number.NaN } },
				aim: { value: 0, ability: "dex", degree: { label: "untrained", value: 0, override: null } },
				resilience: { value: 0, ability: "vit", degree: { label: "untrained", value: 0, override: null } },
				reflexes: { value: 0, ability: "dex", degree: { label: "untrained", value: 0, override: null } },
				will: { value: 0, ability: "pre", degree: { label: "untrained", value: 0, override: null } },
				initiative: { value: 0, ability: "dex", degree: { label: "untrained", value: 0, override: null } },
				perception: { value: 0, ability: "pre", degree: { label: "untrained", value: 0, override: null } },
				freeSkill: {
					value: 0,
					name: "X",
					ability: "int",
					degree: { label: "untrained", value: 0, override: null },
				},
			},
		});
		const td = new ThreatData(threat);
		td._prepareBaseSkills();
		expect(td.skills.fighting.degree.value).toBe(10); // veteran derived (NaN guard)
	});
});
