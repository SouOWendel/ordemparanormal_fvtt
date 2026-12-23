/**
 * Garante que um ator tenha no máximo um item de cada tipo marcado como singleton
 * (classe, origem e trilha). Chamado no `_preCreate` dos data models desses tipos,
 * então vale para qualquer forma de criação: ficha, macro, módulo ou API.
 * @param {foundry.abstract.TypeDataModel} model  Data model do item sendo criado.
 * @returns {false|void}                           `false` cancela a criação.
 */
export function rejectDuplicateSingleton(model) {
	const item = model.parent;
	const actor = item?.actor;
	if (!actor || !model.constructor.metadata?.singleton) return;
	if (!actor.itemTypes[item.type]?.length) return;
	const typeLabel = game.i18n.localize(`TYPES.Item.${item.type}`);
	ui.notifications.error(game.i18n.format("WARN.singletonItemExists", { type: typeLabel }));
	return false;
}
