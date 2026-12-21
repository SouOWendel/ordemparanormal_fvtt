import { OrdemDataModel } from "../abstract/ordem-data-model.mjs";
import { toIdentifier } from "../../helpers/identifier.mjs";

export class PathData extends OrdemDataModel {
	static migrationTarget = { documentName: "Item", type: "path" };

	static defineSchema() {
		const fields = foundry.data.fields;
		return {
			id: new fields.NumberField({ required: true, integer: true, initial: 0 }),
			// Nome estável para módulos e regras (ex.: "fighter"); vazio = gerado a partir do nome.
			identifier: new fields.StringField({ initial: "" }),
			// Classe a que a trilha pertence (o `identifier` do item de classe).
			classIdentifier: new fields.StringField({ initial: "" }),
			description: new fields.HTMLField({ initial: game.i18n.localize("op.itemDescriptionPlaceholder") }),
			chatDescription: new fields.HTMLField({ initial: "" }),
		};
	}

	static get metadata() {
		return {
			singleton: true,
		};
	}

	prepareDerivedData() {
		if (!this.identifier) this.identifier = toIdentifier(this.parent?.name);
	}

	static migrateData(data) {
		return super.migrateData(data);
	}
}
