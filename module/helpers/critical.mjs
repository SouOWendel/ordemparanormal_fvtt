/**
 * Crítico de uma arma: a margem (`threshold`, o menor resultado do d20 que é crítico) e o
 * multiplicador dos dados de dano. Antes da 9.0 era um texto como "19/x3", "x4" ou "19".
 */

/** Crítico padrão: 20 no dado, dano x2. */
export const DEFAULT_CRITICAL = Object.freeze({ threshold: 20, multiplier: 2 });

/**
 * Lê o crítico no formato antigo ("19/x3", "x3", "19", "") ou no novo (objeto).
 * Partes ausentes ou inválidas ficam com o padrão.
 * @param {string|{threshold?: number, multiplier?: number}|null|undefined} value
 * @returns {{threshold: number, multiplier: number}}
 */
export function parseCritical(value) {
	if (value && typeof value === "object") {
		return {
			threshold: _valid(value.threshold, 1, 20) ?? DEFAULT_CRITICAL.threshold,
			multiplier: _valid(value.multiplier, 1) ?? DEFAULT_CRITICAL.multiplier,
		};
	}
	const result = { ...DEFAULT_CRITICAL };
	for (const part of String(value ?? "").split("/")) {
		const text = part.trim().toLowerCase();
		if (!text) continue;
		if (text.includes("x")) result.multiplier = _valid(text.replaceAll("x", ""), 1) ?? result.multiplier;
		else result.threshold = _valid(text, 1, 20) ?? result.threshold;
	}
	return result;
}

/**
 * Texto curto do crítico, como os livros escrevem: "x3", "19/x2", "18/x4".
 * @param {object|string} value
 * @returns {string}
 */
export function formatCritical(value) {
	const { threshold, multiplier } = parseCritical(value);
	return threshold < 20 ? `${threshold}/x${multiplier}` : `x${multiplier}`;
}

function _valid(value, min, max = Infinity) {
	const number = Number(value);
	if (!Number.isInteger(number) || number < min || number > max) return null;
	return number;
}

/**
 * Nome do alcance para exibir: a tradução da chave (`short` → "Curto") ou, para um texto livre
 * que a migração não reconheceu, o próprio texto.
 * @param {string} value
 * @returns {string}
 */
export function rangeLabel(value) {
	if (!value) return "";
	const key = globalThis.CONFIG?.op?.dropdownRange?.[value];
	return key ? game.i18n.localize(key) : value;
}
