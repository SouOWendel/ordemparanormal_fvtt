import { applyPathShims, migrateSourcePaths, renamesFor } from "../../migration/path-renames.mjs";

/**
 * Base dos DataModels do sistema. Liga cada tipo à tabela de caminhos renomeados
 * (`module/migration/path-renames.mjs`):
 *
 * - `migrateData` move os caminhos antigos para os novos sempre que um documento é carregado;
 * - `prepareBaseData` cria os shims, para que leituras e escritas nos caminhos antigos continuem
 *   funcionando (com aviso) durante o prazo de compatibilidade.
 *
 * Subclasses definem `migrationTarget` e chamam `super` em `migrateData` (no fim) e em
 * `prepareBaseData` (no começo).
 */
export class OrdemDataModel extends foundry.abstract.TypeDataModel {
	/**
	 * Documento e subtipo deste modelo, para escolher os renomes que valem para ele.
	 * @type {{documentName: "Actor"|"Item", type: string}|null}
	 */
	static migrationTarget = null;

	/** @override */
	static migrateData(source) {
		const target = this.migrationTarget;
		if (target) migrateSourcePaths(source, renamesFor(target.documentName, target.type));
		return super.migrateData(source);
	}

	/** @override */
	prepareBaseData() {
		super.prepareBaseData?.();
		const target = this.constructor.migrationTarget;
		if (target) applyPathShims(this, renamesFor(target.documentName, target.type));
	}
}
