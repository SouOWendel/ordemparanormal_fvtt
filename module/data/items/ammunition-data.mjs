import { OrdemDataModel } from "../abstract/ordem-data-model.mjs";
import { descriptionField } from "../fields/item-description.mjs";

export class AmmunitionData extends OrdemDataModel {
	static migrationTarget = { documentName: "Item", type: "ammunition" };

	static defineSchema() {
		const fields = foundry.data.fields;
		return {
			description: descriptionField(),
			weight: new fields.NumberField({ required: true, integer: false, initial: 1 }),
			category: new fields.NumberField({ required: true, integer: true, initial: 0 }),
			equipped: new fields.BooleanField({ initial: true }),
			type: new fields.StringField({ initial: "" }),
			defense: new fields.NumberField({ required: true, integer: true, initial: 0 }),
			quantity: new fields.NumberField({ required: true, integer: true, initial: 1 }),
		};
	}

	static migrateData(data) {
		return super.migrateData(data);
	}
}
