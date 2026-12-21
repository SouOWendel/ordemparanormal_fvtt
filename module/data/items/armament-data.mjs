import { OrdemDataModel } from "../abstract/ordem-data-model.mjs";
import { descriptionField } from "../fields/item-description.mjs";
import { formatCritical, rangeLabel } from "../../helpers/critical.mjs";

export class ArmamentData extends OrdemDataModel {
	static migrationTarget = { documentName: "Item", type: "armament" };

	static defineSchema() {
		const fields = foundry.data.fields;
		return {
			description: descriptionField(),
			weight: new fields.NumberField({ required: true, integer: false, initial: 1 }),
			category: new fields.NumberField({ required: true, integer: true, initial: 0 }),
			equipped: new fields.BooleanField({ initial: true }),
			quantity: new fields.NumberField({ required: true, integer: true, initial: 1 }),
			proficiency: new fields.StringField({ required: true, initial: "" }),
			types: new fields.SchemaField({
				rangeType: new fields.SchemaField({
					name: new fields.StringField({ initial: "" }),
					subRangeType: new fields.StringField({ initial: "" }),
				}),
				ammunitionType: new fields.StringField({ initial: "" }),
				gripType: new fields.StringField({ initial: "" }),
			}),
			// Margem de ameaça no d20 e multiplicador dos dados de dano (antes, o texto "19/x3").
			critical: new fields.SchemaField({
				threshold: new fields.NumberField({ integer: true, min: 1, max: 20, initial: 20 }),
				multiplier: new fields.NumberField({ integer: true, min: 1, initial: 2 }),
			}),
			range: new fields.StringField({ initial: "" }),
			formulas: new fields.SchemaField({
				attack: new fields.SchemaField({
					attr: new fields.StringField({ initial: "" }),
					skill: new fields.StringField({ initial: "" }),
					bonus: new fields.StringField({ initial: "" }),
				}),
				damage: new fields.SchemaField({
					formula: new fields.StringField({ initial: "1d4" }),
					attr: new fields.StringField({ initial: "" }),
					type: new fields.StringField({ initial: "" }),
					parts: new fields.ArrayField(new fields.ArrayField(new fields.StringField())),
				}),
				extraFormula: new fields.StringField({ initial: "1d4" }),
			}),
			penalty: new fields.StringField({ initial: "" }),
			actionType: new fields.StringField({ initial: "standard" }),
			numberOfAttacks: new fields.NumberField({ required: false, integer: true, initial: 1, min: 1, max: 8 }),
			rangeCategory: new fields.StringField({ initial: "" }),
			conditions: new fields.SchemaField({
				improvised: new fields.BooleanField({ initial: false }),
				throwable: new fields.BooleanField({ initial: false }),
				agile: new fields.BooleanField({ initial: false }),
				automatic: new fields.BooleanField({ initial: false }),
				adaptableGrip: new fields.BooleanField({ initial: false }),
				pistolBlow: new fields.BooleanField({ initial: false }),
			}),
		};
	}

	/** O crítico como os livros escrevem ("x3", "19/x2"), para exibir. */
	get criticalLabel() {
		return formatCritical(this.critical);
	}

	/** O alcance traduzido ("Curto"), para exibir. */
	get rangeLabel() {
		return rangeLabel(this.range);
	}

	static migrateData(data) {
		return super.migrateData(data);
	}
}
