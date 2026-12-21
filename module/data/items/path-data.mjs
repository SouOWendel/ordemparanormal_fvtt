import { OrdemDataModel } from "../abstract/ordem-data-model.mjs";
import { descriptionField } from "../fields/item-description.mjs";
import { toIdentifier } from "../../helpers/identifier.mjs";

export class PathData extends OrdemDataModel {
	static migrationTarget = { documentName: "Item", type: "path" };

	static defineSchema() {
		const fields = foundry.data.fields;
		return {
			// Nome estável para módulos e regras (ex.: "fighter"); vazio = gerado a partir do nome.
			identifier: new fields.StringField({ initial: "" }),
			// Classe a que a trilha pertence (o `identifier` do item de classe).
			classIdentifier: new fields.StringField({ initial: "" }),
			description: descriptionField(),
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
