/**
 * Descrição do item: `value` aparece na ficha, `chat` (opcional) no cartão do chat.
 * Mesmo formato do `system.description` dos itens do DND5e.
 * @returns {foundry.data.fields.SchemaField}
 */
export function descriptionField() {
	const fields = foundry.data.fields;
	return new fields.SchemaField({
		value: new fields.HTMLField({ initial: game.i18n.localize("op.itemDescriptionPlaceholder") }),
		chat: new fields.HTMLField({ initial: "" }),
	});
}
