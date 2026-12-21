/**
 * Valores de itens que mudaram de formato sem mudar de caminho (Fase 3b). Usado pelo
 * `migrateData` dos itens (ao carregar), pelo `migrateWorld` (ao gravar) e pelo
 * `utils/migrate-packs.mjs` (nos compêndios). Sem dependência do Foundry.
 */
import { parseCritical } from "../helpers/critical.mjs";
import { toIdentifier } from "../helpers/identifier.mjs";

/** Rótulos de alcance gravados nos compêndios, com a chave de `CONFIG.op.dropdownRange`. */
export const RANGE_LABELS = Object.freeze({
	pessoal: "personal",
	toque: "touch",
	curto: "short",
	medio: "medium",
	longo: "long",
	extremo: "extreme",
	ilimitado: "unlimited",
	// Armas corpo a corpo: o tipo da arma (`types.rangeType`) já diz isso.
	"corpo-a-corpo": "",
});

const RANGE_KEYS = new Set(Object.values(RANGE_LABELS).filter(Boolean));
const CATEGORY_TYPES = new Set(["armament", "generalEquipment", "protection"]);
const RANGE_TYPES = new Set(["armament", "ritual"]);

/**
 * Normaliza, no lugar, os valores antigos de `system` de um item.
 * @param {string} type      Tipo do item.
 * @param {object} system    `system` do item (é alterado).
 * @returns {string[]}       Caminhos (relativos a `system`) que mudaram.
 */
export function normalizeItemValues(type, system) {
	const changed = [];
	if (!system || typeof system !== "object") return changed;
	const set = (key, value) => {
		if (Object.is(system[key], value)) return;
		system[key] = value;
		changed.push(key);
	};

	if (type === "armament" && (typeof system.critical === "string" || system.critical === null)) {
		set("critical", parseCritical(system.critical));
	}

	if (RANGE_TYPES.has(type) && typeof system.range === "string" && system.range && !RANGE_KEYS.has(system.range)) {
		const key = RANGE_LABELS[toIdentifier(system.range)];
		if (key !== undefined) set("range", key);
	}

	if (CATEGORY_TYPES.has(type) && typeof system.category === "string") {
		const number = Number(system.category);
		set("category", Number.isFinite(number) && system.category.trim() !== "" ? number : 0);
	}

	if (type === "ability" && Object.hasOwn(system, "cost") && typeof system.cost !== "number" && system.cost !== null) {
		const text = String(system.cost ?? "").trim();
		const number = Number(text);
		set("cost", text !== "" && Number.isFinite(number) ? number : null);
	}

	return changed;
}
