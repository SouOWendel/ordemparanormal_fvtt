import { OrdemDataModel } from "../abstract/ordem-data-model.mjs";
import { descriptionField } from "../fields/item-description.mjs";

export class AbilityData extends OrdemDataModel {
	static migrationTarget = { documentName: "Item", type: "ability" };

	static defineSchema() {
		const fields = foundry.data.fields;
		return {
			description: descriptionField(),
			abilityType: new fields.StringField({ initial: "" }),
			cost: new fields.NumberField({ integer: true, nullable: true, initial: 0 }),
			preRequisite: new fields.StringField({ initial: "" }),
			activation: new fields.StringField({ initial: "" }),
			costType: new fields.StringField({ initial: "PE" }),
		};
	}

	static migrateData(data) {
		return super.migrateData(data);
	}
}
