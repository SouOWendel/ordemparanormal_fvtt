/**
 * Regras fixas de cada perícia: atributo-base, penalidade de carga (marcada com "+") e
 * "somente treinada" (marcada com "*"). Fonte única: os DataModels de agente e ameaça usam
 * estas regras em vez de gravá-las em cada ator, e `CONFIG.op.skillDefinitions` as expõe com
 * rótulo e referência do livro para fichas, macros e módulos.
 *
 * Sem dependência do Foundry.
 */

/**
 * @typedef {object} SkillDefinition
 * @property {"dex"|"int"|"vit"|"pre"|"str"} ability  Atributo-base.
 * @property {boolean} loadPenalty                     Sofre penalidade de carga.
 * @property {boolean} trainedOnly                     Só pode ser usada treinada.
 */

/** @type {Readonly<Record<string, SkillDefinition>>} */
export const SKILL_DEFINITIONS = Object.freeze({
	acrobatics: { ability: "dex", loadPenalty: true, trainedOnly: false },
	animal: { ability: "pre", loadPenalty: false, trainedOnly: true },
	arts: { ability: "pre", loadPenalty: false, trainedOnly: false },
	athleticism: { ability: "str", loadPenalty: false, trainedOnly: false },
	relevance: { ability: "int", loadPenalty: false, trainedOnly: false },
	sciences: { ability: "int", loadPenalty: false, trainedOnly: false },
	crime: { ability: "dex", loadPenalty: true, trainedOnly: true },
	diplomacy: { ability: "pre", loadPenalty: false, trainedOnly: false },
	deception: { ability: "pre", loadPenalty: false, trainedOnly: false },
	resilience: { ability: "vit", loadPenalty: false, trainedOnly: false },
	stealth: { ability: "dex", loadPenalty: true, trainedOnly: false },
	initiative: { ability: "dex", loadPenalty: false, trainedOnly: false },
	intimidation: { ability: "pre", loadPenalty: false, trainedOnly: false },
	intuition: { ability: "pre", loadPenalty: false, trainedOnly: false },
	investigation: { ability: "int", loadPenalty: false, trainedOnly: false },
	fighting: { ability: "str", loadPenalty: false, trainedOnly: false },
	medicine: { ability: "int", loadPenalty: false, trainedOnly: false },
	occultism: { ability: "int", loadPenalty: false, trainedOnly: true },
	perception: { ability: "pre", loadPenalty: false, trainedOnly: false },
	driving: { ability: "dex", loadPenalty: false, trainedOnly: true },
	aim: { ability: "dex", loadPenalty: false, trainedOnly: false },
	reflexes: { ability: "dex", loadPenalty: false, trainedOnly: false },
	religion: { ability: "pre", loadPenalty: false, trainedOnly: true },
	survival: { ability: "int", loadPenalty: false, trainedOnly: false },
	tactics: { ability: "int", loadPenalty: false, trainedOnly: true },
	technology: { ability: "int", loadPenalty: false, trainedOnly: true },
	will: { ability: "pre", loadPenalty: false, trainedOnly: false },
	// Perícia livre: o jogador escolhe as regras, que ficam gravadas em `conditions`.
	freeSkill: { ability: "int", loadPenalty: false, trainedOnly: false },
});

/** Atributo-base de cada perícia (`{ acrobatics: "dex", … }`). */
export const SKILL_ABILITIES = Object.freeze(
	Object.fromEntries(Object.entries(SKILL_DEFINITIONS).map(([key, def]) => [key, def.ability]))
);

/**
 * Regras efetivas de uma perícia preparada. Na perícia livre valem as escolhas gravadas.
 * @param {string} key
 * @param {object} [skill]  Dados da perícia (para `freeSkill`).
 * @returns {{loadPenalty: boolean, trainedOnly: boolean}}
 */
export function skillRules(key, skill) {
	if (key === "freeSkill") {
		return { loadPenalty: Boolean(skill?.conditions?.load), trainedOnly: Boolean(skill?.conditions?.trained) };
	}
	const def = SKILL_DEFINITIONS[key];
	return { loadPenalty: Boolean(def?.loadPenalty), trainedOnly: Boolean(def?.trainedOnly) };
}

/**
 * Total de uma perícia: grau de treinamento + bônus (`value`) + modificador (`mod`).
 * É o mesmo número que a rolagem soma ao d20.
 * @param {object} skill  Perícia com `degree.value` já calculado.
 * @returns {number}
 */
export function skillTotal(skill) {
	return (Number(skill?.degree?.value) || 0) + (Number(skill?.value) || 0) + (Number(skill?.mod) || 0);
}
