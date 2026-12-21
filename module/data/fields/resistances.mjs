/** Tipos de dano que aceitam resistência (RD), imunidade e vulnerabilidade. */
export const RESISTANCE_TYPES = Object.freeze([
	"cuttingDamage",
	"impactDamage",
	"piercingDamage",
	"ballisticDamage",
	"fireDamage",
	"eletricDamage",
	"coldDamage",
	"chemicalDamage",
	"mentalDamage",
	"bloodDamage",
	"deathDamage",
	"knowledgeDamage",
	"energyDamage",
	"fearDamage",
	"damageDamage",
]);

function resistanceField() {
	const fields = foundry.data.fields;
	return new fields.SchemaField({
		value: new fields.NumberField({ integer: true, initial: 0 }),
		vulnerable: new fields.BooleanField({ initial: false }),
		immune: new fields.BooleanField({ initial: false }),
	});
}

/**
 * `traits.resistances`, igual para agentes e ameaças.
 * @returns {foundry.data.fields.SchemaField}
 */
export function resistancesField() {
	return new foundry.data.fields.SchemaField(
		Object.fromEntries(RESISTANCE_TYPES.map((type) => [type, resistanceField()]))
	);
}
