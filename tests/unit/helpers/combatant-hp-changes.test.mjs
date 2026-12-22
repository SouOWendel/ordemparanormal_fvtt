import { describe, it, expect } from "vitest";
import { changesCombatantHP } from "../../../module/hooks.mjs";

describe("changesCombatantHP", () => {
	it("detecta PV de agentes e HP de ameaças", () => {
		expect(changesCombatantHP({ system: { PV: { value: 3 } } })).toBe(true);
		expect(changesCombatantHP({ system: { attributes: { hp: { value: 10 } } } })).toBe(true);
	});

	it("ignora mudanças que o tracker não mostra", () => {
		expect(changesCombatantHP({ name: "Novo nome" })).toBe(false);
		expect(changesCombatantHP({ system: { attributes: { str: { value: 2 } } } })).toBe(false);
		expect(changesCombatantHP({ flags: { ordemparanormal: { reactionUsedRound: 1 } } })).toBe(false);
		expect(changesCombatantHP(undefined)).toBe(false);
	});
});
