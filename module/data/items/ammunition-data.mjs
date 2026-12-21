import { OrdemDataModel } from "../abstract/ordem-data-model.mjs";

export class AmmunitionData extends OrdemDataModel {
	static migrationTarget = { documentName: "Item", type: "ammunition" };

	static defineSchema() {
		const fields = foundry.data.fields;
		return {
			description: new fields.HTMLField({ initial: game.i18n.localize("op.itemDescriptionPlaceholder") }),
			chatDescription: new fields.HTMLField({ initial: "" }),
			weight: new fields.NumberField({ required: true, integer: false, initial: 1 }),
			category: new fields.NumberField({ required: true, integer: true, initial: 0 }),
			using: new fields.SchemaField({
				state: new fields.BooleanField({ initial: true }),
				class: new fields.StringField({ initial: "fas" }),
			}),
			type: new fields.StringField({ initial: "" }),
			defense: new fields.NumberField({ required: true, integer: true, initial: 0 }),
			quantity: new fields.NumberField({ required: true, integer: true, initial: 1 }),
		};
	}

	static migrateData(data) {
		return super.migrateData(data);
	}
}
