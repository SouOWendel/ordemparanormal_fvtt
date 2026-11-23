import { getSkillBonus, isTrainedIn } from "../helpers/reaction-helpers.mjs";
import { OrdemActorSheet } from "./actor-sheet.mjs";

/**
 * Nova ficha de agente (layout "Visão Geral" do Figma).
 *
 * Herda toda a lógica de `OrdemActorSheet` (rolagens, contexto, drag & drop) e troca
 * apenas a apresentação: partes, templates e classes CSS. A integração com os dados
 * do ator é feita seção por seção; as abas ainda sem layout novo reaproveitam as
 * partes da ficha antiga.
 *
 * Registrada sem `makeDefault`: o usuário escolhe esta ficha em "Configurar Ficha".
 * @extends {OrdemActorSheet}
 */
export class OrdemAgentSheet extends OrdemActorSheet {
	/** @override */
	static DEFAULT_OPTIONS = {
		classes: ["op-agent-v2"],
		position: {
			width: 600,
			height: 820,
		},
	};

	/** @override */
	static PARTS = {
		header: { template: "systems/ordemparanormal/templates/actor/agent-v2/header.hbs" },
		sidebar: { template: "systems/ordemparanormal/templates/actor/agent-v2/sidebar.hbs", scrollable: [""] },
		overview: { template: "systems/ordemparanormal/templates/actor/agent-v2/content.hbs", scrollable: [""] },
		// Abas ainda no layout antigo, até receberem o visual novo.
		inventory: super.PARTS.inventory,
		abilities: super.PARTS.abilities,
		rituals: super.PARTS.rituals,
		biography: super.PARTS.biography,
		effects: super.PARTS.effects,
	};

	/**
	 * Abas do Menu de Abas (Figma 404:743). O id de cada aba é igual ao id da parte
	 * que ela mostra, então `_preparePartContext` da ficha antiga encontra `context.tab`.
	 * @override
	 */
	static TABS = {
		primary: {
			tabs: [
				{ id: "overview" },
				{ id: "inventory" },
				{ id: "abilities" },
				{ id: "rituals" },
				{ id: "biography" },
				{ id: "effects" },
			],
			labelPrefix: "op.tab",
			initial: "overview",
		},
	};

	/**
	 * Remove o tema claro fixo herdado da ficha antiga, para que o Foundry aplique
	 * `themed theme-light/theme-dark` conforme a preferência do usuário (como no dnd5e).
	 * @override
	 */
	_initializeApplicationOptions(options) {
		const applicationOptions = super._initializeApplicationOptions(options);
		applicationOptions.classes = applicationOptions.classes.filter((cls) => !["themed", "theme-light"].includes(cls));
		return applicationOptions;
	}

	/** @override */
	_configureRenderOptions(options) {
		super._configureRenderOptions(options);
		options.parts = ["header", "sidebar", "overview"];
		// Com permissão limitada, só a Visão Geral.
		if (this.document.limited) return;
		options.parts.push("inventory", "abilities", "rituals", "biography", "effects");
	}

	/** @override */
	async _prepareContext(options) {
		const context = await super._prepareContext(options);
		// A ficha antiga mescla suas abas com as que o core já preparou; aqui substituímos,
		// para que as abas filtradas em `_getTabs` (ex.: permissão limitada) não voltem.
		context.tabs = this._getTabs(options.parts);
		context.progressDial = this._prepareProgressDial();
		context.meters = this._prepareMeters();
		context.attributes = this._prepareAttributes();
		context.summary = this._prepareSummary();
		context.traits = this._prepareTraits(context.details);
		// "4 PE POR RODADA": PD substitui PE na regra "Jogando sem Sanidade".
		const perRoundKey = this.usingWithoutSanityRule ? "PD" : "PE";
		context.perRound = { value: this.document.system[perRoundKey]?.perRound ?? 0, cost: context.costLabel };
		return context;
	}

	/**
	 * Usa a API de abas do ApplicationV2 (`TABS` + `_prepareTabs`) no lugar da montagem
	 * manual da ficha antiga, mostrando só as abas cujas partes vão ser renderizadas.
	 * @param {string[]} parts Partes desta renderização.
	 * @returns {Record<string, ApplicationTab>}
	 * @override
	 */
	_getTabs(parts) {
		const tabs = this._prepareTabs("primary");
		for (const id of Object.keys(tabs)) {
			if (!parts.includes(id)) delete tabs[id];
		}
		return tabs;
	}

	/**
	 * Atributos na ordem do Figma (AGI, FOR, INT, PRE, VIG). Valor 0 fica esmaecido.
	 * @returns {{key: string, value: number, abbr: string, label: string, cssClass: string}[]}
	 * @protected
	 */
	_prepareAttributes() {
		const order = [
			["dex", "op.dexAbv", "op.attDex"],
			["str", "op.strAbv", "op.attStr"],
			["int", "op.intAbv", "op.attInt"],
			["pre", "op.preAbv", "op.attPre"],
			["vit", "op.vitAbv", "op.attVit"],
		];
		return order.map(([key, abbr, label]) => {
			const value = this.document.system.attributes[key]?.value ?? 0;
			return {
				key,
				value,
				abbr: game.i18n.localize(abbr),
				label: game.i18n.localize(label),
				cssClass: value === 0 ? "op-attribute--zero" : "",
			};
		});
	}

	/**
	 * Caixas de Informação: Defesa e Reações (Figma 782:1598) e Deslocamento (782:1573).
	 * Esquiva e Bloqueio só valem com treino em Reflexos/Fortitude, as mesmas regras de
	 * `reaction-helpers.mjs` usadas na rolagem de reações; sem treino, mostram "—".
	 * @returns {object}
	 * @protected
	 */
	_prepareSummary() {
		const actor = this.document;
		const { defense, desloc } = actor.system;
		const format = (value) => value.toLocaleString(game.i18n.lang, { maximumFractionDigits: 1 });
		const meters = desloc.value ?? 0;
		return {
			defense: defense.value,
			dodge: isTrainedIn(actor, "reflexes") ? defense.dodge : "—",
			block: isTrainedIn(actor, "resilience") ? getSkillBonus(actor, "resilience") : "—",
			// Terreno difícil custa o dobro: metade do deslocamento. Cada quadrado tem 1,5 m.
			movement: format(meters),
			difficultTerrain: format(meters / 2),
			squares: format(Math.floor(meters / 1.5)),
		};
	}

	/**
	 * Cartões de Característica (Figma 218:448). Usa os itens que `_prepareItems` da ficha
	 * antiga separa em `context.details`; um cartão sem item abre o compêndio do tipo.
	 * @param {{origin: Item|null, class: Item|null, path: Item|null}} details
	 * @returns {{type: string, label: string, item: Item|null}[]}
	 * @protected
	 */
	_prepareTraits(details = {}) {
		return ["origin", "class", "path"].map((type) => ({
			type,
			label: game.i18n.localize(`TYPES.Item.${type}`),
			item: details[type] ?? null,
		}));
	}

	/**
	 * Dados das Barras de Medição da barra lateral (Figma 218:539). Seguem a ficha antiga:
	 * PV sempre; SAN e PE no jogo padrão; só PD na regra "Jogando sem Sanidade".
	 * @returns {{key: string, variant: string, label: string, value: number, max: number, percent: number}[]}
	 * @protected
	 */
	_prepareMeters() {
		const keys = this.usingWithoutSanityRule ? ["PV", "PD"] : ["PV", "SAN", "PE"];
		// PD usa a aparência da barra de PE: o Figma não tem uma variante própria.
		const variants = { PV: "pv", SAN: "san", PE: "pe", PD: "pe" };
		const labels = { PV: "op.PV", SAN: "op.San", PE: "op.PE", PD: "op.PD" };
		return keys.map((key) => {
			const { value = 0, max = 0 } = this.document.system[key] ?? {};
			const percent = max > 0 ? Math.clamp((value / max) * 100, 0, 100) : 0;
			return { key, variant: variants[key], label: game.i18n.localize(labels[key]), value, max, percent };
		});
	}

	/**
	 * Dados do Mostrador de Experiência. Ele mostra um único valor, escolhido pela mesma
	 * regra da ficha antiga: Estágio para sobreviventes, Nível na regra "NEX & Experiência"
	 * e NEX nos demais casos.
	 * @returns {{label: string, name: string, value: number, max: number}}
	 * @protected
	 */
	_prepareProgressDial() {
		const system = this.document.system;
		if (this.isSurvivor) {
			return { label: game.i18n.localize("op.stage"), name: "system.stage.value", value: system.stage.value, max: 5 };
		}
		if (this.progressRuleIsNivel) {
			return { label: game.i18n.localize("op.nivel"), name: "system.nivel.value", value: system.nivel.value, max: 20 };
		}
		return {
			label: game.i18n.format("op.sheetV2.nexPercent", { nex: game.i18n.localize("op.NEX") }),
			name: "system.NEX.value",
			value: system.NEX.value,
			max: 99,
		};
	}
}
