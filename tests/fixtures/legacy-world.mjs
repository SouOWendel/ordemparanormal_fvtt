/**
 * Mundo simulado para testar a migração (issue #91).
 *
 * Cada entrada é o dado **cru**, como o servidor entrega em `game.data` — ou seja, como ficou
 * gravado na versão indicada em `_stats.systemVersion`, antes de qualquer `migrateData`.
 * Novos formatos antigos entram aqui sempre que um caminho ou valor mudar.
 */

export const LEGACY_ACTORS = [
	{
		_id: "agent600000000000",
		name: "Agente da 6.0",
		type: "agent",
		_stats: { systemVersion: "6.0.0" },
		system: {
			class: "Combatente",
			NEX: { value: 15 },
			PV: { value: 20, max: 20 },
			skills: {
				fighting: { value: 0, attr: ["str"], degree: "trained", mod: 0 },
				aim: { value: 0, attr: ["dex"], degree: "veteran", mod: 0 },
				investigation: { value: 0, attr: ["dex"], degree: { label: "untrained", value: 0 }, mod: 0 },
			},
		},
		prototypeToken: { bar1: { attribute: "PV" }, bar2: { attribute: "SAN" } },
		items: [],
		effects: [],
	},
	{
		_id: "agent710000000000",
		name: "Agente da 7.1",
		type: "agent",
		_stats: { systemVersion: "7.1.0" },
		system: { class: "occultist", NEX: { value: 40 }, PV: { value: 30, max: 30 }, skills: {} },
		prototypeToken: { bar1: { attribute: "PV" } },
		items: [
			{
				_id: "faca000000000000",
				name: "Faca",
				type: "armament",
				img: "systems/ordemparanormal/media/icons/armaments/Faca Tática.png",
				system: {
					description: "<p>Faca</p>",
					critical: "19/x3",
					range: "Curto",
					category: "1",
					formulas: { attack: { formula: "1d4", skill: "fighting" }, damage: { formula: "1d4", bonus: "" } },
				},
				effects: [],
			},
			{
				_id: "colete0000000000",
				name: "Colete",
				type: "protection",
				img: "systems/ordemparanormal/media/icons/general%20equipments/colete.png",
				system: { defense: 5 },
				effects: [
					{
						_id: "efcolete00000000",
						name: "Colete",
						changes: [{ key: "system.PV.bonus", mode: 2, value: "5" }],
					},
				],
			},
			{
				_id: "classeocult00000",
				name: "Ocultista",
				type: "class",
				system: { isSurvivor: false },
				effects: [],
			},
		],
		effects: [{ _id: "efeitoator000000", name: "Bônus", changes: [{ key: "system.PV.bonus", mode: 2, value: "2" }] }],
	},
	{
		_id: "agent804000000000",
		name: "Agente da 8.0.4",
		type: "agent",
		_stats: { systemVersion: "8.0.4" },
		system: {
			class: "fighter",
			origin: "blaster",
			trilha: "comanDeCamp",
			NEX: { value: 5 },
			nivel: { value: 2 },
			stage: { value: 1 },
			patent: { name: "Recruta", prestigePoints: 25, creditLimit: "Baixo", itemLimit1: 2 },
			biography: "<p>Ex-policial.</p>",
			goals: "<p>Descobrir a verdade.</p>",
			appearance: "Alto",
			attributes: { dex: { value: 2, bonus: 1 }, int: { value: 3 } },
			PV: { value: 12, max: 12, nonLethal: 2 },
			SAN: { value: 8, max: 10 },
			PE: { value: 3, max: 4, perRound: 1 },
			PD: { value: 5, max: 5, perRound: 1 },
			defense: { value: 11, bonus: 1, dodge: 0 },
			desloc: { value: 9, bonus: 1.5 },
			spaces: { bonus: { value: 0, max: 2 } },
			ritual: { DT: 0 },
			skills: {
				investigation: { value: 1, attr: ["dex"], degree: { label: "trained", value: 5 } },
				stealth: { value: 0, attr: ["dex"], degree: { label: "untrained", value: 0 } },
				will: { value: 0, attr: ["int"], degree: { label: "untrained", value: 0 } },
			},
		},
		prototypeToken: {
			bar1: { attribute: "PV" },
			bar2: { attribute: "SAN" },
			flags: { barbrawl: { resourceBars: { pe: { attribute: "PE" }, space: { attribute: "custom" } } } },
		},
		items: [],
		effects: [],
	},
	{
		_id: "threat8040000000",
		name: "Ameaça da 8.0.4",
		type: "threat",
		_stats: { systemVersion: "8.0.4" },
		system: {
			attributes: {
				hp: { value: 40, max: 40 },
				movement: { walk: 12, unit: "m", squares: 8 },
				str: { value: 4 },
				vd: { value: 80 },
			},
			size: "large",
			defense: { value: 18, skillResistances: [], damageResistances: "Fogo 5" },
			disturbingPresence: { dt: 20, mentalDamage: "2d6", immuneNex: 0 },
			resistances: { fireDamage: { value: 5, vulnerable: false, immune: false } },
			elements: { main: "blood", others: "" },
			details: { description: "<p>Uma criatura.</p>", creatureType: "creature" },
			abilities: [],
			senses: ["Faro"],
			temporary: { abilities: "<p>Garras afiadas.</p>", senses: "" },
			skills: { fighting: { value: 0, attr: ["dex"], degree: { label: "trained", value: 5 } } },
		},
		prototypeToken: { bar1: { attribute: "attributes.hp" } },
		items: [],
		effects: [],
	},
];

export const LEGACY_ITEMS = [
	{
		_id: "itemmundo0000000",
		name: "Lanterna",
		type: "generalEquipment",
		_stats: { systemVersion: "7.0.0" },
		img: "systems/ordemparanormal/media/icons/general%20equipments/Lanterna.png",
		system: { description: "<p>Ilumina.</p>", chatDescription: "<p>Clique.</p>", using: { state: false, class: "far" } },
		effects: [],
	},
	{
		_id: "itemhabilidade00",
		name: "Golpe",
		type: "ability",
		_stats: { systemVersion: "8.0.4" },
		system: { id: 3, description: "<p>Um golpe.</p>", abilityType: "class", cost: "2" },
		effects: [],
	},
];

export const LEGACY_MACROS = [
	{
		_id: "macroscript00000",
		name: "Cura rápida",
		type: "script",
		command: 'const pv = actor.system.PV.value;\nawait actor.update({ "system.PV.value": pv + 5 });',
	},
	{ _id: "macrochat0000000", name: "Saudação", type: "chat", command: "/ooc system.PV" },
];

export const LEGACY_SCENES = [
	{
		_id: "cena000000000000",
		name: "Cena",
		tokens: [
			{
				_id: "tokenlinked00000",
				name: "Agente vinculado",
				actorId: "agent804000000000",
				actorLink: true,
				bar1: { attribute: "PV" },
				flags: { barbrawl: { resourceBars: { bar1: { attribute: "PV" } } } },
			},
			{
				_id: "tokenunlinked000",
				name: "Ameaça solta",
				actorId: "threat8040000000",
				actorLink: false,
				bar1: { attribute: "attributes.hp" },
				delta: { system: { attributes: { hp: { value: 10 }, str: { value: 6 } }, defense: { value: 22 } } },
			},
		],
	},
];

/** Atores já gravados no formato atual: o `migrateWorld` não deve tocar neles. */
export const CURRENT_ACTORS = [
	{
		_id: "agent900000000000",
		name: "Agente da 9.0",
		type: "agent",
		_stats: { systemVersion: "9.0.0" },
		system: {
			attributes: { hp: { value: 12, max: 12 }, ac: { value: 10 }, movement: { walk: 9 } },
			skills: {},
		},
		prototypeToken: { bar1: { attribute: "attributes.hp" }, bar2: { attribute: "attributes.san" } },
		items: [],
		effects: [{ _id: "efeitoatual00000", name: "Bônus", changes: [{ key: "system.attributes.hp.bonus", value: "2" }] }],
	},
	{
		_id: "threat9000000000",
		name: "Ameaça da 9.0",
		type: "threat",
		_stats: { systemVersion: "9.0.0" },
		system: { attributes: { hp: { value: 40, max: 40 }, ac: { value: 18 } }, traits: { size: "large" }, skills: {} },
		prototypeToken: { bar1: { attribute: "attributes.hp" } },
		items: [],
		effects: [],
	},
];
