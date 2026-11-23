import { OrdemActorSheet } from "./actor-sheet.mjs";

/**
 * Nova ficha de agente (layout "Visão Geral" do Figma).
 *
 * Herda toda a lógica de `OrdemActorSheet` (rolagens, contexto, drag & drop) e troca
 * apenas a apresentação: partes, templates e classes CSS. Nesta fase os templates são
 * estáticos; a integração com os dados do ator é feita seção por seção depois.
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
		content: { template: "systems/ordemparanormal/templates/actor/agent-v2/content.hbs", scrollable: [""] },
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
		options.parts = ["header", "sidebar", "content"];
	}
}
