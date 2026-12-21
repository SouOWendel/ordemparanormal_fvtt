/**
 * Valores antigos que mudaram sem mudar de caminho. Usados pelo `migrateData` (ao carregar)
 * e pelo `migrateWorld` (ao gravar). Sem dependência do Foundry.
 */

/** Nomes de classe gravados em português antes da 6.3.1. */
export const LEGACY_CLASS_NAMES = Object.freeze({
	Combatente: "fighter",
	Especialista: "specialist",
	Ocultista: "occultist",
});
