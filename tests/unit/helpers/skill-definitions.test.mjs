import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import {
	SKILL_ABILITIES,
	SKILL_DEFINITIONS,
	skillRules,
	skillTotal,
} from "../../../module/helpers/skill-definitions.mjs";
import { op } from "../../../module/helpers/config.mjs";
import { AgentData } from "../../../module/data/actors/agent-data.mjs";
import { ThreatData } from "../../../module/data/actors/threat-data.mjs";

const template = JSON.parse(readFileSync(new URL("../../../template.json", import.meta.url), "utf8"));
const templateSkills = template.Actor.agent.skills;

describe("SKILL_DEFINITIONS", () => {
	it("covers exactly the skills of op.skills", () => {
		expect(Object.keys(SKILL_DEFINITIONS).sort()).toEqual(Object.keys(op.skills).sort());
	});

	it("matches the load and training rules of the old template.json", () => {
		for (const [key, skill] of Object.entries(templateSkills)) {
			if (key === "freeSkill") continue;
			expect(SKILL_DEFINITIONS[key].loadPenalty, `${key} load`).toBe(Boolean(skill.conditions?.load));
			expect(SKILL_DEFINITIONS[key].trainedOnly, `${key} trained`).toBe(Boolean(skill.conditions?.trained));
		}
	});

	it("SKILL_ABILITIES mirrors the definitions", () => {
		for (const [key, def] of Object.entries(SKILL_DEFINITIONS)) expect(SKILL_ABILITIES[key]).toBe(def.ability);
	});

	it("op.skillDefinitions adds label and book reference", () => {
		expect(op.skillDefinitions.crime).toEqual({
			ability: "dex",
			loadPenalty: true,
			trainedOnly: true,
			label: "op.skill.crime",
			reference: op.CompendiumEntries.crime,
		});
	});
});

describe("skillRules", () => {
	it("uses the definition for regular skills, ignoring what is stored", () => {
		expect(skillRules("stealth", { conditions: { load: false } })).toEqual({ loadPenalty: true, trainedOnly: false });
	});

	it("uses the stored choices for the free skill", () => {
		expect(skillRules("freeSkill", { conditions: { load: true, trained: false } })).toEqual({
			loadPenalty: true,
			trainedOnly: false,
		});
	});
});

describe("skillTotal", () => {
	it("adds degree, bonus and modifier like the roll does", () => {
		expect(skillTotal({ degree: { value: 10 }, value: 2, mod: -1 })).toBe(11);
		expect(skillTotal({ degree: { value: 5 }, value: null, mod: null })).toBe(5);
	});
});

describe("prepared skills", () => {
	function agentWithSkills(skills) {
		return new AgentData({ abilities: { dex: { value: 1 }, pre: { value: 1 }, int: { value: 1 } }, skills });
	}

	it("a new agent (all conditions false) still gets + and *", () => {
		const off = { load: false, trained: false };
		const agent = agentWithSkills({
			acrobatics: { ability: "dex", degree: { label: "untrained" }, conditions: off },
			animal: { ability: "pre", degree: { label: "untrained" }, conditions: off },
			arts: { ability: "pre", degree: { label: "untrained" }, conditions: off },
		});
		agent._prepareBaseSkills();
		expect(agent.skills.acrobatics.label).toMatch(/\+$/);
		expect(agent.skills.animal.label).toMatch(/\*$/);
		expect(agent.skills.arts.label).not.toMatch(/[+*]$/);
		expect(agent.skills.acrobatics.conditions).toEqual({ load: true, trained: false });
	});

	it("agents and threats expose skill.total", () => {
		const agent = agentWithSkills({ fighting: { ability: "str", degree: { label: "veteran" }, value: 2, mod: 1 } });
		agent._prepareBaseSkills();
		expect(agent.skills.fighting.total).toBe(13);

		const threat = new ThreatData({
			abilities: { str: { value: 2 } },
			skills: { fighting: { ability: "str", degree: { label: "trained", override: null }, value: 3 } },
		});
		threat._prepareBaseSkills();
		expect(threat.skills.fighting.total).toBe(8);
	});
});
