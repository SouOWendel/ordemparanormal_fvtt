import { OrdemDataModel } from "../abstract/ordem-data-model.mjs";
import { calculateSkillProficiency } from "../../helpers/actor-calculations.mjs";
import { SKILL_ABILITIES, skillTotal } from "../../helpers/skill-definitions.mjs";
import { resistancesField } from "../fields/resistances.mjs";

// Atributo-base de cada perícia (fonte única em helpers/skill-definitions.mjs).
const defaultAttrs = SKILL_ABILITIES;

function skillField(defaultAttr = "dex") {
	const fields = foundry.data.fields;
	return new fields.SchemaField({
		value: new fields.NumberField({ required: true, integer: true, initial: 0 }),
		ability: new fields.StringField({ initial: defaultAttr }),
		degree: new fields.SchemaField({
			label: new fields.StringField({ initial: "untrained" }),
			// `value` is *derived* from `label` by default (calculateSkillProficiency),
			// or from `override` when the GM wants an arbitrary number (homebrew /
			// non-standard stat blocks). Both fields are stored; the override wins
			// in prepareDerivedData. Setting override to null restores the derived
			// behaviour.
			value: new fields.NumberField({ required: true, integer: true, initial: 0 }),
			override: new fields.NumberField({
				required: false,
				nullable: true,
				integer: true,
				initial: null,
			}),
		}),
	});
}

function freeSkillField() {
	const fields = foundry.data.fields;
	return new fields.SchemaField({
		value: new fields.NumberField({ required: true, integer: true, initial: 0 }),
		name: new fields.StringField({ initial: "" }),
		ability: new fields.StringField({ initial: "int" }),
		degree: new fields.SchemaField({
			label: new fields.StringField({ initial: "untrained" }),
			value: new fields.NumberField({ required: true, integer: true, initial: 0 }),
			override: new fields.NumberField({
				required: false,
				nullable: true,
				integer: true,
				initial: null,
			}),
		}),
	});
}

function abilityField() {
	const fields = foundry.data.fields;
	return new fields.SchemaField({
		value: new fields.NumberField({ integer: true, initial: 1 }),
		bonus: new fields.NumberField({ integer: true, initial: 0 }),
	});
}

export class ThreatData extends OrdemDataModel {
	static migrationTarget = { documentName: "Actor", type: "threat" };

	static defineSchema() {
		const fields = foundry.data.fields;
		return {
			attributes: new fields.SchemaField({
				hp: new fields.SchemaField({
					value: new fields.NumberField({ required: true, integer: true, initial: 10 }),
					max: new fields.NumberField({ required: true, integer: true, initial: 10 }),
				}),
				ac: new fields.SchemaField({
					value: new fields.NumberField({ integer: true, initial: 0 }),
				}),
				movement: new fields.SchemaField({
					walk: new fields.NumberField({ integer: false, initial: 0 }),
					units: new fields.StringField({ initial: "m" }),
					squares: new fields.NumberField({ integer: true, initial: 0 }),
				}),
				disturbingPresence: new fields.SchemaField({
					dt: new fields.NumberField({ integer: true, initial: 0 }),
					mentalDamage: new fields.StringField({ initial: "" }),
					immuneNex: new fields.NumberField({ integer: true, initial: 0 }),
				}),
			}),
			abilities: new fields.SchemaField({
				dex: abilityField(),
				int: abilityField(),
				pre: abilityField(),
				str: abilityField(),
				vit: abilityField(),
			}),
			skills: new fields.SchemaField({
				fighting: skillField(defaultAttrs.fighting),
				aim: skillField(defaultAttrs.aim),
				resilience: skillField(defaultAttrs.resilience),
				reflexes: skillField(defaultAttrs.reflexes),
				will: skillField(defaultAttrs.will),
				initiative: skillField(defaultAttrs.initiative),
				perception: skillField(defaultAttrs.perception),
				freeSkill: freeSkillField(),
			}),
			details: new fields.SchemaField({
				biography: new fields.SchemaField({ value: new fields.HTMLField({ initial: "" }) }),
				fearRiddle: new fields.HTMLField({ initial: "" }),
				creatureType: new fields.StringField({ initial: "" }),
				vd: new fields.SchemaField({
					value: new fields.NumberField({ integer: true, initial: 0 }),
				}),
				elements: new fields.SchemaField({
					main: new fields.StringField({ initial: "" }),
					others: new fields.StringField({ initial: "" }),
				}),
				// Habilidades e anotações em texto livre; recebe o conteúdo dos campos antigos sem uso.
				notes: new fields.HTMLField({ initial: "" }),
			}),
			traits: new fields.SchemaField({
				size: new fields.StringField({ initial: "" }),
				resistances: resistancesField(),
				smell: new fields.BooleanField({ initial: false }),
				acceleratedHealing: new fields.BooleanField({ initial: false }),
				incorporeal: new fields.BooleanField({ initial: false }),
				blindsight: new fields.BooleanField({ initial: false }),
				lowLightVision: new fields.BooleanField({ initial: false }),
				darkvision: new fields.BooleanField({ initial: false }),
			}),
		};
	}

	prepareDerivedData() {
		this._prepareBaseSkills();
	}

	_prepareBaseSkills() {
		const abilities = this.abilities;
		const skills = this.skills;

		for (const [keySkill, skill] of Object.entries(skills)) {
			if (!skill) continue;
			if (!skill.ability) skill.ability = defaultAttrs[keySkill] ?? "";
			if (skill.ability) {
				if (!Object.prototype.hasOwnProperty.call(abilities, skill.ability)) {
					console.warn(
						`Atributo '${skill.ability}' necessário para a perícia '${keySkill}' não foi encontrado em system.abilities.`
					);
				}

				if (!skill.degree) skill.degree = { value: 0, label: "untrained", override: null };

				// Override wins when set (any integer, including 0). Otherwise we
				// derive the proficiency bonus from the training label as before.
				// Homebrew threats / sourcebook stat blocks with non-standard
				// numbers use the override; the dropdown stays usable for the
				// common case.
				if (skill.degree.override != null && Number.isFinite(skill.degree.override)) {
					skill.degree.value = skill.degree.override;
				} else {
					skill.degree.value = calculateSkillProficiency(skill.degree.label);
				}
				skill.total = skillTotal(skill);

				if (keySkill === "freeSkill" && skill.name) {
					skill.label = skill.name;
				} else {
					const labelKey = CONFIG.op.skills[keySkill] || keySkill;
					skill.label = game.i18n.localize(labelKey) ?? keySkill;
				}
			}
		}
	}

	static migrateData(data) {
		// Ameaças antigas gravavam o tamanho em system.details.size, fora do schema. O valor sobe
		// para `size`, e o PATH_RENAMES (no super) o leva para `traits.size`.
		if (data?.details?.size && !data.size && !data.traits?.size) {
			data.size = data.details.size;
		}
		if (data?.details && data.details.size !== undefined) {
			delete data.details.size;
		}

		return super.migrateData(data);
	}
}
