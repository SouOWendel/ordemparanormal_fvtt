import { OrdemDataModel } from "../abstract/ordem-data-model.mjs";
import { toIdentifier } from "../../helpers/identifier.mjs";
import { LEGACY_IDENTITY_NAMES } from "../../migration/legacy-values.mjs";

// "combatente" → "fighter": classes do livro usam a chave em inglês, como as fichas antigas.
const CLASS_KEYS = Object.fromEntries(
	Object.entries(LEGACY_IDENTITY_NAMES.class).map(([key, name]) => [toIdentifier(name), key])
);

export class ClassData extends OrdemDataModel {
	static migrationTarget = { documentName: "Item", type: "class" };

	static defineSchema() {
		const fields = foundry.data.fields;
		return {
			id: new fields.NumberField({ required: true, integer: true, initial: 0 }),
			// Nome estável para módulos e regras (ex.: "fighter"); vazio = gerado a partir do nome.
			identifier: new fields.StringField({ initial: "" }),
			description: new fields.HTMLField({ initial: game.i18n.localize("op.itemDescriptionPlaceholder") }),
			chatDescription: new fields.HTMLField({ initial: "" }),
			hpInitial: new fields.NumberField({ integer: true, initial: 0 }),
			hpPerLevel: new fields.NumberField({ integer: true, initial: 0 }),
			peInitial: new fields.NumberField({ integer: true, initial: 0 }),
			pePerLevel: new fields.NumberField({ integer: true, initial: 0 }),
			pdInitial: new fields.NumberField({ integer: true, initial: 0 }),
			pdPerLevel: new fields.NumberField({ integer: true, initial: 0 }),
			sanInitial: new fields.NumberField({ integer: true, initial: 0 }),
			sanPerLevel: new fields.NumberField({ integer: true, initial: 0 }),
			skillCount: new fields.NumberField({ integer: true, initial: 0 }),
			isSurvivor: new fields.BooleanField({ initial: false }),
		};
	}

	static get metadata() {
		return {
			singleton: true,
		};
	}

	prepareDerivedData() {
		if (this.identifier) return;
		const slug = toIdentifier(this.parent?.name);
		this.identifier = CLASS_KEYS[slug] ?? slug;
	}

	static migrateData(data) {
		return super.migrateData(data);
	}
}
