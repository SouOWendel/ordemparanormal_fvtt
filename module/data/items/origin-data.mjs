import { rejectDuplicateSingleton } from "./singleton.mjs";

export class OriginData extends foundry.abstract.TypeDataModel {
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

	/** @inheritDoc */
	async _preCreate(data, options, user) {
		if ((await super._preCreate(data, options, user)) === false) return false;
		return rejectDuplicateSingleton(this);
	}

	static migrateData(data) {
		return super.migrateData(data);
	}
}
