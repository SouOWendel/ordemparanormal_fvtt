import { OrdemDataModel } from "../abstract/ordem-data-model.mjs";

export class OriginData extends OrdemDataModel {
	static migrationTarget = { documentName: "Item", type: "origin" };

	static defineSchema() {
		const fields = foundry.data.fields;
		return {
			id: new fields.NumberField({ required: true, integer: true, initial: 0 }),
			description: new fields.HTMLField({ initial: game.i18n.localize("op.itemDescriptionPlaceholder") }),
			chatDescription: new fields.HTMLField({ initial: "" }),
		};
	}

	static get metadata() {
		return {
			singleton: true,
		};
	}

	static migrateData(data) {
		return super.migrateData(data);
	}
}
