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
