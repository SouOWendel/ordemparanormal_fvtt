import { OrdemDataModel } from "../abstract/ordem-data-model.mjs";

export class AbilityData extends OrdemDataModel {
	static migrationTarget = { documentName: "Item", type: "ability" };

	static defineSchema() {
		const fields = foundry.data.fields;
		return {
			id: new fields.NumberField({ required: true, integer: true, initial: 0 }),
			description: new fields.HTMLField({ initial: game.i18n.localize("op.itemDescriptionPlaceholder") }),
			chatDescription: new fields.HTMLField({ initial: "" }),
			abilityType: new fields.StringField({ initial: "" }),
			cost: new fields.NumberField({ integer: true, initial: 0 }),
			preRequisite: new fields.StringField({ initial: "" }),
			activation: new fields.StringField({ initial: "" }),
			costType: new fields.StringField({ initial: "PE" }),
		};
	}

	static migrateData(data) {
		return super.migrateData(data);
	}
}
