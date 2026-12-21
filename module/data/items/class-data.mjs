import { rejectDuplicateSingleton } from "./singleton.mjs";

export class ClassData extends foundry.abstract.TypeDataModel {
	static defineSchema() {
		const fields = foundry.data.fields;
		return {
			id: new fields.NumberField({ required: true, integer: true, initial: 0 }),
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

	/** @inheritDoc */
	async _preCreate(data, options, user) {
		if ((await super._preCreate(data, options, user)) === false) return false;
		return rejectDuplicateSingleton(this);
	}

	static migrateData(data) {
		return super.migrateData(data);
	}
}
