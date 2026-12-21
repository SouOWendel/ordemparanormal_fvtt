import { applyPathShims, migrateSourcePaths, renamesFor } from "../../migration/path-renames.mjs";
import { normalizeItemValues } from "../../migration/item-values.mjs";

/**
 * Base dos DataModels do sistema. Liga cada tipo à tabela de caminhos renomeados
 * (`module/migration/path-renames.mjs`):
 *
 * - `migrateData` move os caminhos antigos para os novos sempre que um documento é carregado
 *   (e, nos itens, normaliza os valores antigos: ver `module/migration/item-values.mjs`);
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
		if (target?.documentName === "Item") normalizeItemValues(target.type, source);
		return super.migrateData(source);
	}

	/** @override */
	prepareBaseData() {
		super.prepareBaseData?.();
		const target = this.constructor.migrationTarget;
		if (target) applyPathShims(this, renamesFor(target.documentName, target.type));
	}

	/**
	 * Impede que um ator receba um segundo item de um tipo marcado como `metadata.singleton`
	 * (classe, origem, trilha). Itens criados junto com o próprio ator (duplicação, importação)
	 * já estão na coleção dele e não são bloqueados aqui.
	 * @override
	 */
	async _preCreate(data, options, user) {
		const allowed = await super._preCreate?.(data, options, user);
		if (allowed === false) return false;
		if (!this.constructor.metadata?.singleton) return;

		const item = this.parent;
		const actor = item?.parent;
		if (!actor?.itemTypes || actor.items?.has?.(item.id)) return;
		if (!(actor.itemTypes[item.type]?.length > 0)) return;

		const type = game.i18n.localize(`TYPES.Item.${item.type}`);
		ui.notifications.error(game.i18n.format("WARN.singletonItemExists", { type }));
		return false;
	}
}
