import ContextMenu5e from "../applications/context-menu.mjs";
import { calculatePatent } from "../helpers/actor-calculations.mjs";
import { getSkillBonus, isTrainedIn } from "../helpers/reaction-helpers.mjs";
import { OrdemActorSheet } from "./actor-sheet.mjs";
import {
	compareListItems,
	countActiveGroups,
	getListSort,
	isDefaultSort,
	loadListViews,
	matchesListView,
	prepareListControls,
	saveListViews,
} from "./agent-v2/list-filters.mjs";

const TEMPLATES = "systems/ordemparanormal/templates/actor/agent-v2";
const LIST_PARTS = ["list-controls", "item-list", "item-row"];

/**
 * Nova ficha de agente.
 *
 * Herda toda a lógica de `OrdemActorSheet` (rolagens, contexto, drag & drop) e troca
 * a apresentação: partes, templates e classes CSS.
 *
 * Registrada sem `makeDefault`: o usuário escolhe esta ficha em "Configurar Ficha".
 * @extends {OrdemActorSheet}
 */
export class OrdemAgentSheet extends OrdemActorSheet {
	/** @override */
	static DEFAULT_OPTIONS = {
		classes: ["op-agent-v2"],
		position: {
			width: 800,
			height: 1000,
		},
		actions: {
			cycleSkillDegree: OrdemAgentSheet.#onCycleSkillDegree,
		},
	};

	/**
	 * Graus de treinamento de perícia, na ordem do ciclo do indicador.
	 */
	static SKILL_DEGREES = {
		untrained: "destreinado",
		trained: "treinado",
		veteran: "veterano",
		expert: "expert",
	};

	/**
	 * Pesquisa, filtros e ordem das perícias e de cada aba com listas. Ficam na instância
	 * para sobreviver às re-renderizações; filtros e ordem também ficam guardados neste
	 * navegador, por usuário e por ator. Não são dados do ator.
	 * @type {Record<string, {search: string, filters: Record<string, string[]>, sort: {by: string, desc: boolean}}>}
	 */
	#listViews = loadListViews(this.document, ["skills", "inventory", "abilities", "rituals", "effects"]);

	/** Perícias da última renderização, por chave, para filtrar e ordenar as linhas. */
	#skills = new Map();

	/** Fecha os menus de filtro ao clicar fora; renovado a cada renderização. */
	#menuListeners = null;

	/** Cartões da Biografia recolhidos nesta janela (não é salvo no ator). */
	#collapsedPapers = new Set();

	/**
	 * Pontos de prestígio em que cada patente começa, na ordem de `calculatePatent`.
	 * A barra de prestígio mede o progresso até o próximo valor desta lista.
	 */
	static PATENT_THRESHOLDS = [0, 20, 50, 100, 200];

	/** @override */
	static PARTS = {
		header: { template: `${TEMPLATES}/header.hbs` },
		sidebar: { template: `${TEMPLATES}/sidebar.hbs`, scrollable: [""] },
		overview: {
			template: `${TEMPLATES}/tabs/overview.hbs`,
			templates: ["attributes", "traits", "skills"].map((part) => `${TEMPLATES}/parts/${part}.hbs`),
			scrollable: [""],
		},
		inventory: {
			template: `${TEMPLATES}/tabs/inventory.hbs`,
			templates: ["patent", ...LIST_PARTS].map((part) => `${TEMPLATES}/parts/${part}.hbs`),
			scrollable: [".op-item-lists"],
		},
		abilities: {
			template: `${TEMPLATES}/tabs/abilities.hbs`,
			templates: LIST_PARTS.map((part) => `${TEMPLATES}/parts/${part}.hbs`),
			scrollable: [".op-item-lists"],
		},
		rituals: {
			template: `${TEMPLATES}/tabs/rituals.hbs`,
			templates: LIST_PARTS.map((part) => `${TEMPLATES}/parts/${part}.hbs`),
			scrollable: [".op-item-lists"],
		},
		biography: { template: `${TEMPLATES}/tabs/biography.hbs`, scrollable: [""] },
		effects: {
			template: `${TEMPLATES}/tabs/effects.hbs`,
			templates: [`${TEMPLATES}/parts/item-list.hbs`],
			scrollable: [".op-item-lists"],
		},
	};

	/**
	 * Abas da ficha. O id de cada aba é igual ao id da parte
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
		// Retrato: só oferece trocar a imagem a quem pode editar a ficha.
		context.portrait = this.isEditable
			? { action: "onEditImage", tooltip: game.i18n.localize("op.sheetV2.editPortrait") }
			: { action: "", tooltip: "" };
		context.meters = this._prepareMeters();
		context.patent = this._preparePatent();
		context.attributes = this._prepareAttributes();
		context.summary = this._prepareSummary();
		context.traits = this._prepareTraits(context.details);
		context.skills = this._prepareSkills(context.skillTotals);
		context.skillRows = Math.ceil(context.skills.length / 2);
		context.skillControls = prepareListControls("skills", this.#listViews.skills);
		this.#skills = new Map(context.skills.map((skill) => [skill.key, skill]));
		context.inventoryControls = prepareListControls("inventory", this.#listViews.inventory);
		// "4 PE POR RODADA": PD substitui PE na regra "Jogando sem Sanidade".
		const perRoundKey = this.usingWithoutSanityRule ? "pd" : "pe";
		context.perRound = {
			value: this.document.system.attributes[perRoundKey]?.perRound ?? 0,
			cost: context.costLabel,
		};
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
	 * Bloco de patente do Inventário. Nome, limites e crédito já vêm
	 * calculados em `system.details.patent`; aqui só se acha a próxima patente para a barra.
	 * @returns {object}
	 * @protected
	 */
	_preparePatent() {
		const { patent } = this.document.system.details;
		const points = Number(this.document.system.details.prestige) || 0;
		const next = OrdemAgentSheet.PATENT_THRESHOLDS.find((threshold) => threshold > points);
		const pct = next ? Math.clamp((points / next) * 100, 0, 100) : 100;
		const nextName = next ? calculatePatent(next).name : null;
		const categories = ["I", "II", "III", "IV"].map((label, index) => {
			const value = patent[`itemLimit${index + 1}`];
			const available = Number.isFinite(value);
			return {
				label,
				value: available ? value : 0,
				cssClass: available ? "" : "op-patent__category--unavailable",
				tooltip: available
					? game.i18n.format("op.sheetV2.categoryLimitValue", { category: label, value })
					: game.i18n.format("op.sheetV2.categoryUnavailable", { category: label }),
			};
		});
		return { points, next, nextName, pct, name: patent.name, credit: patent.creditLimit, categories };
	}

	/**
	 * Atributos na ordem da ficha (AGI, FOR, INT, PRE, VIG). Valor 0 fica esmaecido.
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
			const value = this.document.system.abilities[key]?.value ?? 0;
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
	 * Caixas de Informação: Defesa e Reações e Deslocamento.
	 * Esquiva e Bloqueio só valem com treino em Reflexos/Fortitude, as mesmas regras de
	 * `reaction-helpers.mjs` usadas na rolagem de reações; sem treino, mostram "—".
	 * @returns {object}
	 * @protected
	 */
	_prepareSummary() {
		const actor = this.document;
		const { ac, movement } = actor.system.attributes;
		const format = (value) => value.toLocaleString(game.i18n.lang, { maximumFractionDigits: 1 });
		const meters = movement.walk ?? 0;
		return {
			defense: ac.value,
			dodge: isTrainedIn(actor, "reflexes") ? ac.dodge : "—",
			block: isTrainedIn(actor, "resilience") ? getSkillBonus(actor, "resilience") : "—",
			// Terreno difícil custa o dobro: metade do deslocamento. Cada quadrado tem 1,5 m.
			movement: format(meters),
			difficultTerrain: format(meters / 2),
			squares: format(Math.floor(meters / 1.5)),
		};
	}

	/**
	 * Cartões de Característica. Usa os itens que `_prepareItems` da ficha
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
	 * Perícias em ordem alfabética do nome traduzido. A Perícia Livre só entra quando tem nome.
	 * @param {Record<string, number>} totals Totais calculados por `_prepareSkillTotals`.
	 * @returns {object[]}
	 * @protected
	 */
	_prepareSkills(totals = {}) {
		const degrees = this.constructor.SKILL_DEGREES;
		const skills = Object.entries(this.document.system.skills)
			.filter(([key, skill]) => key !== "freeSkill" || skill.name)
			.map(([key, skill]) => {
				const degree = skill.degree?.label in degrees ? skill.degree.label : "untrained";
				const attribute = skill.ability || "dex";
				const total = totals[key] ?? 0;
				return {
					key,
					name: skill.label,
					attribute,
					attributeLabel: game.i18n.localize(`op.${attribute}Abv`),
					degree,
					degreeClass: `op-skill__degree--${degrees[degree]}`,
					degreeLabel: game.i18n.localize(CONFIG.op.dropdownDegree[degree]),
					total,
					totalLabel: total.signedString(),
				};
			});
		return skills.sort((a, b) => a.name.localeCompare(b.name, game.i18n.lang));
	}

	/**
	 * Avança o grau da perícia ao clicar no indicador (destreinado → treinado → veterano →
	 * expert → destreinado). O botão direito volta um grau (ver `_onRender`).
	 * @this {OrdemAgentSheet}
	 * @param {PointerEvent} event
	 * @param {HTMLElement} target
	 */
	static async #onCycleSkillDegree(event, target) {
		await this._cycleSkillDegree(target, 1);
	}

	/**
	 * @param {HTMLElement} target Elemento dentro da perícia (`[data-key]`).
	 * @param {number} step       1 para avançar, -1 para voltar.
	 * @protected
	 */
	async _cycleSkillDegree(target, step) {
		if (!this.isEditable) return;
		const key = target.closest("[data-key]")?.dataset.key;
		const skill = this.document.system.skills[key];
		if (!skill) return;
		const order = Object.keys(this.constructor.SKILL_DEGREES);
		const current = Math.max(order.indexOf(skill.degree?.label), 0);
		const next = order[(current + step + order.length) % order.length];
		await this.document.update({ [`system.skills.${key}.degree.label`]: next });
	}

	/**
	 * Listas do Inventário. Os itens já vêm separados por tipo em
	 * `_prepareItems` da ficha antiga; aqui só se montam títulos, colunas e subtítulos.
	 * @override
	 */
	async _preparePartContext(partId, context, options) {
		context = await super._preparePartContext(partId, context, options);
		if (partId === "inventory") context.inventory = { lists: this._prepareInventoryLists(context) };
		if (partId === "abilities") {
			context.abilityControls = prepareListControls("abilities", this.#listViews.abilities);
			context.abilityLists = this._prepareAbilityLists(context);
			context.abilityResources = ["res1", "res2", "res3"].map((key, index) => ({
				key,
				...this.document.system.resources?.[key],
				placeholder: `${game.i18n.localize("op.resource")} ${index + 1}`,
			}));
		}
		if (partId === "rituals") context.ritualTab = this._prepareRitualTab(context);
		if (partId === "biography") context.biographyCards = await this._prepareBiographyCards(context);
		if (partId === "effects") {
			context.effectControls = prepareListControls("effects", this.#listViews.effects);
			context.effectLists = this._prepareEffectLists(context.effects);
		}
		return context;
	}

	/**
	 * Aba Rituais: bloco de Conjuração e uma lista por círculo.
	 * Os rituais já vêm separados por círculo em `_prepareItems` da ficha antiga.
	 * @param {object} context
	 * @returns {object}
	 * @protected
	 */
	_prepareRitualTab(context) {
		const { system } = this.document;
		const cost = context.costLabel;
		const circleCost = { 1: 1, 2: 3, 3: 6, 4: 10 };
		const choice = (group, value) => (value ? game.i18n.localize(`op.${group}Choices.${value}`) : "—");
		const details = (data) => {
			const target = data.target && game.i18n.localize(`op.targetChoices.${data.target}`);
			const skill = data.skillResis && game.i18n.localize(`op.skill.${data.skillResis}`);
			const effect = data.resistance && game.i18n.localize(`op.resistanceChoices.${data.resistance}`);
			return [
				target && `${game.i18n.localize("op.target")}: ${[data.targetQtd, target].filter(Boolean).join(" ")}`,
				skill && `${game.i18n.localize("op.resistance")}: ${[skill, effect?.toLowerCase()].filter(Boolean).join(" ")}`,
			]
				.filter(Boolean)
				.join(" · ");
		};
		const rows = (items = []) =>
			items.map((item) => {
				const { element, circle } = item.system;
				return {
					item,
					element: element && {
						key: element,
						label: `${game.i18n.localize(CONFIG.op.dropdownElement[element] ?? element)} ${circle ?? ""}`.trim(),
					},
					execution: choice("execution", item.system.execution),
					range: choice("range", item.system.range),
					duration: choice("duration", item.system.duration),
					// Alvo e resistência não cabem nas colunas: aparecem ao abrir a descrição.
					details: details(item.system),
				};
			});
		const columns = ["op.execution", "op.range", "op.duration"];
		const createLabel = (circle) => `${game.i18n.localize("op.createRitualCircle")} ${circle}`;
		const lists = Object.entries(context.rituals?.valid ?? {}).map(([circle, items]) => ({
			circle,
			columns,
			label: game.i18n.format("op.sheetV2.ritualCircle", { circle, cost: `${circleCost[circle]} ${cost}` }),
			createLabel: createLabel(circle),
			rows: rows(items),
		}));
		if (context.rituals?.invalid.length) {
			lists.push({
				circle: "",
				columns,
				label: game.i18n.localize("op.otherRituals"),
				rows: rows(context.rituals.invalid),
			});
		}
		const known = this.document.itemTypes.ritual.length;
		return {
			stats: [
				{ label: game.i18n.localize("op.sheetV2.ritualDT"), value: system.attributes.ritual?.dc ?? 0 },
				{
					label: game.i18n.format("op.sheetV2.costLimit", { cost }),
					value: game.i18n.format("op.sheetV2.perRoundValue", { value: context.perRound.value }),
				},
				{ label: game.i18n.localize("op.sheetV2.ritualsKnown"), value: known },
			],
			controls: prepareListControls("rituals", this.#listViews.rituals),
			lists,
		};
	}

	/**
	 * Listas da aba Habilidades: uma por tipo de poder, na ordem de `_prepareItems`
	 * (1 origem … 6 outras). Poderes sem tipo vão para "Outros Itens", sem botão de criar.
	 * @param {object} context Contexto com `abilities` da ficha antiga.
	 * @returns {object[]}
	 * @protected
	 */
	_prepareAbilityLists(context) {
		const types = ["origin", "class", "path", "general", "paranormal", "ability"];
		const preRequisite = game.i18n.localize("op.preRequisite");
		const rows = (items = []) =>
			items.map((item) => ({
				item,
				subtitle: item.system.preRequisite ? `${preRequisite}: ${item.system.preRequisite}` : "",
			}));
		const columns = ["op.cost", "op.execution"];
		const lists = types.map((type, index) => ({
			abilityType: type,
			columns,
			label: game.i18n.localize(`op.abilitiesAbv.${type}`),
			icon: "fa-bahai",
			rows: rows(context.abilities?.valid[index + 1]),
		}));
		if (context.abilities?.invalid.length) {
			lists.push({
				abilityType: "",
				label: game.i18n.localize("op.otherUnclassifiedItems"),
				columns,
				icon: "fa-triangle-exclamation",
				rows: rows(context.abilities.invalid),
			});
		}
		return lists;
	}

	/**
	 * @param {object} context Contexto com `armament`, `generalEquip` e `protection`.
	 * @returns {object[]}
	 * @protected
	 */
	_prepareInventoryLists(context) {
		const lists = [
			{ type: "armament", label: "op.armaments", columns: ["op.critical", "op.range"], items: context.armament },
			{
				type: "generalEquipment",
				label: "op.sheetV2.generalEquipment",
				columns: ["op.sheetV2.notesAbbr", "op.quantity"],
				items: context.generalEquip,
			},
			{
				type: "protection",
				label: "op.protection.plural",
				columns: ["op.sheetV2.notesAbbr", "op.defense"],
				items: context.protection,
			},
		];
		return lists.map(({ items = [], ...list }) => ({
			...list,
			columns: [...list.columns, "op.space"],
			createLabel: game.i18n.format("DOCUMENT.Create", { type: game.i18n.localize(`TYPES.Item.${list.type}`) }),
			// "Obs.": por enquanto só a penalidade das proteções tem o que mostrar.
			rows: items.map((item) => ({ item, subtitle: this._getItemSubtitle(item), notes: item.system.penalty || "" })),
		}));
	}

	/**
	 * Subtítulo da linha e da Dica de Item: "Armas Táticas • Categoria I".
	 * @param {Item} item
	 * @returns {string}
	 * @protected
	 */
	_getItemSubtitle(item) {
		const { proficiency, category } = item.system;
		if (item.type === "ritual") {
			const element = CONFIG.op.dropdownElement[item.system.element];
			const circle = game.i18n.format("op.sheetV2.circle", { circle: item.system.circle });
			return element ? `${game.i18n.localize(element)} • ${circle}` : circle;
		}
		const kind =
			item.type === "armament" && proficiency
				? game.i18n.localize(`op.proficiencyChoices.${proficiency}`)
				: game.i18n.localize(`TYPES.Item.${item.type}`);
		const numeral = ["0", "I", "II", "III", "IV"][category] ?? category;
		return `${kind} • ${game.i18n.localize("op.category")} ${numeral}`;
	}

	/**
	 * Menu do botão "…" de cada item (e do botão direito na linha). Cada opção chama a
	 * mesma ação que a ficha antiga usa nos seus botões.
	 * @override
	 */
	async _onFirstRender(context, options) {
		await super._onFirstRender(context, options);
		this._createContextMenu(this._getItemContextOptions, ".op-item-list .op-item[data-item-id]", { fixed: true });
		this._createContextMenu(this._getEffectContextOptions, ".op-item-list .op-item[data-effect-id]", { fixed: true });
	}

	/**
	 * @returns {ContextMenuEntry[]}
	 * @protected
	 */
	_getItemContextOptions() {
		const run = (action) => (target) => {
			const handler = this.options.actions[action];
			return (handler.handler ?? handler).call(this, new PointerEvent("click"), target);
		};
		const getItem = (target) => this.document.items.get(target.dataset.itemId);
		const equipped = (target) => getItem(target)?.system.equipped === true;
		// Só itens de inventário têm o estado de equipado no modelo de dados. O template.json
		// antigo dá `using` a todos os itens, por isso a checagem é pelo schema.
		const equippable = (target) => this.isEditable && !!getItem(target)?.system.schema?.fields.equipped;
		const editable = () => this.isEditable;
		return [
			{
				label: "op.sheetV2.itemRoll",
				icon: '<i class="fa-solid fa-dice-d20"></i>',
				onClick: (event, target) => run("onRoll")(target),
			},
			{
				label: "op.sheetV2.itemChat",
				icon: '<i class="fa-solid fa-message"></i>',
				visible: (target) => !!getItem(target)?.system.description?.value,
				onClick: (event, target) => run("onSendChat")(target),
			},
			{
				label: "op.sheetV2.itemEquip",
				icon: '<i class="fa-regular fa-star"></i>',
				visible: (target) => equippable(target) && !equipped(target),
				onClick: (event, target) => run("onMarkItem")(target),
			},
			{
				label: "op.sheetV2.itemUnequip",
				icon: '<i class="fa-solid fa-star"></i>',
				visible: (target) => equippable(target) && equipped(target),
				onClick: (event, target) => run("onMarkItem")(target),
			},
			{
				label: "op.edit",
				icon: '<i class="fa-solid fa-pen-to-square"></i>',
				onClick: (event, target) => run("viewDoc")(target),
			},
			{
				label: "op.delete",
				icon: '<i class="fa-solid fa-trash"></i>',
				visible: editable,
				onClick: (event, target) => run("deleteDoc")(target),
			},
		];
	}

	/**
	 * Menu de opções dos efeitos: ativar/desativar, editar e excluir.
	 * @returns {ContextMenuEntry[]}
	 * @protected
	 */
	_getEffectContextOptions() {
		const run = (action) => (target) => {
			const handler = this.options.actions[action];
			return (handler.handler ?? handler).call(this, new PointerEvent("click"), target);
		};
		const disabled = (target) => this._getEmbeddedDocument(target)?.disabled === true;
		const editable = () => this.isEditable;
		return [
			{
				label: "op.sheetV2.effectEnable",
				icon: '<i class="fa-solid fa-toggle-on"></i>',
				visible: (target) => editable() && disabled(target),
				onClick: (event, target) => run("toggleEffect")(target),
			},
			{
				label: "op.sheetV2.effectDisable",
				icon: '<i class="fa-solid fa-toggle-off"></i>',
				visible: (target) => editable() && !disabled(target),
				onClick: (event, target) => run("toggleEffect")(target),
			},
			{
				label: "op.edit",
				icon: '<i class="fa-solid fa-pen-to-square"></i>',
				onClick: (event, target) => run("viewDoc")(target),
			},
			{
				label: "op.delete",
				icon: '<i class="fa-solid fa-trash"></i>',
				visible: editable,
				onClick: (event, target) => run("deleteDoc")(target),
			},
		];
	}

	/** @override */
	_onClose(options) {
		this.#menuListeners?.abort();
		super._onClose(options);
	}

	/** @override */
	async _onRender(context, options) {
		await super._onRender(context, options);
		this.#menuListeners?.abort();
		this.#menuListeners = new AbortController();
		for (const tabId of Object.keys(this.#listViews)) this._activateListView(tabId);
		this._activatePapers();
		this._activateItemTooltips();
		for (const button of this.element.querySelectorAll("[data-item-options]")) {
			button.addEventListener("click", ContextMenu5e.triggerEvent);
		}
		// Botão direito no indicador volta um grau.
		for (const button of this.element.querySelectorAll(".op-skill__degree")) {
			button.addEventListener("contextmenu", (event) => {
				event.preventDefault();
				this._cycleSkillDegree(event.currentTarget, -1);
			});
		}
	}

	/**
	 * Dica de Item: ao parar o mouse na imagem de um item, mostra o
	 * tooltip nativo do Foundry com um resumo do item. O HTML só é montado nessa hora,
	 * para não enriquecer a descrição de todos os itens a cada renderização.
	 * @protected
	 */
	_activateItemTooltips() {
		const delay = game.tooltip.constructor.TOOLTIP_ACTIVATION_MS;
		for (const image of this.element.querySelectorAll(".op-item-list .op-item__image")) {
			image.addEventListener("pointerenter", () => {
				setTimeout(async () => {
					if (!image.matches(":hover")) return;
					const item = this.actor.items.get(image.closest("[data-item-id]")?.dataset.itemId);
					if (!item) return;
					const html = await this._renderItemTooltip(item);
					if (image.matches(":hover")) game.tooltip.activate(image, { html, cssClass: "op-agent-v2 op-item-tooltip" });
				}, delay);
			});
		}
	}

	/**
	 * @param {Item} item
	 * @returns {Promise<string>}
	 * @protected
	 */
	async _renderItemTooltip(item) {
		const { system } = item;
		const summary = [];
		const add = (label, value) => {
			if (value !== "" && value != null) summary.push({ label: game.i18n.localize(label), value });
		};
		if (item.type === "armament") {
			const damageType = CONFIG.op.dropdownDamageType[system.formulas.damage.type];
			const ammunition = CONFIG.op.dropdownWeaponAmmunition[system.types.ammunitionType];
			add("op.damage", system.formulas.damage.formula);
			add("op.critical", system.criticalLabel);
			add("op.range", system.rangeLabel);
			add("op.damageType", damageType && game.i18n.localize(damageType));
			add("op.space", system.weight);
			add("op.ammunitionType", ammunition && game.i18n.localize(ammunition));
		} else if (item.type === "protection") {
			add("op.defense", `+${system.defense}`);
			add("op.space", system.weight);
			add("op.sheetV2.penalty", system.penalty);
		} else if (item.type === "ritual") {
			const choice = (group, value) => value && game.i18n.localize(`op.${group}Choices.${value}`);
			add("op.execution", choice("execution", system.execution));
			add("op.range", choice("range", system.range));
			add("op.duration", choice("duration", system.duration));
			add("op.resistance", choice("resistance", system.resistance));
		} else if (item.type === "ability") {
			add("op.cost", item.displayCost);
			add("op.execution", item.activationLabel);
			add("op.preRequisite", system.preRequisite);
		} else {
			add("op.quantity", system.quantity);
			add("op.space", system.weight);
		}
		const description = await foundry.applications.ux.TextEditor.implementation.enrichHTML(
			system.description?.value ?? "",
			{
				relativeTo: item,
				secrets: item.isOwner,
			}
		);
		return foundry.applications.handlebars.renderTemplate(`${TEMPLATES}/parts/item-tooltip.hbs`, {
			item,
			subtitle: this._getItemSubtitle(item),
			summary,
			description,
		});
	}

	/** Ícone do título de cada lista de efeitos. */
	static EFFECT_ICONS = { temporary: "fa-hourglass-half", passive: "fa-infinity", inactive: "fa-power-off" };

	/**
	 * Listas da aba Efeitos, no mesmo componente de Listagem de Itens das outras abas.
	 * @param {object} categories   Saída de `prepareActiveEffectCategories`.
	 * @returns {object[]}
	 * @protected
	 */
	_prepareEffectLists(categories) {
		return Object.values(categories).map((section) => ({
			section,
			icon: this.constructor.EFFECT_ICONS[section.type],
			columns: ["EFFECT.TabDuration"],
			rows: section.effects.map((effect) => ({
				effect,
				source: effect.origin ? effect.sourceName : effect.parent.name,
				// Efeitos sem duração mostram o traço das outras listas, não o "None" do Foundry.
				duration: (effect.isTemporary && effect.duration.label) || "—",
			})),
		}));
	}

	/**
	 * Cartões da Biografia. A Biografia do Agente tem três
	 * seções editáveis em separado (o histórico é o antigo `biography`); os Objetivos têm
	 * uma seção só, editada pela caneta do cabeçalho.
	 * @param {object} context
	 * @returns {Promise<object[]>}
	 * @protected
	 */
	async _prepareBiographyCards(context) {
		const { system } = this.document;
		const enrich = (html) =>
			foundry.applications.ux.TextEditor.implementation.enrichHTML(html, {
				secrets: this.document.isOwner,
				rollData: this.actor.getRollData(),
				relativeTo: this.actor,
			});
		const section = async (key, label, enriched) => {
			const value = foundry.utils.getProperty(system, key);
			return {
				key,
				field: `system.${key}`,
				label: label && game.i18n.localize(label),
				value,
				enriched: enriched ?? (await enrich(value)),
			};
		};
		const cards = [
			{
				key: "biography",
				title: "op.agentBiography",
				sections: [
					await section("details.appearance", "op.sheetV2.appearance"),
					await section("details.personality", "op.sheetV2.personality"),
					await section("details.biography.value", "op.sheetV2.history", context.enrichedBiography),
				],
			},
			{ key: "goals", title: "op.missionGoals", sections: [await section("details.goals", null, context.enrichedGoals)] },
		];
		return cards.map((card) => ({
			...card,
			title: game.i18n.localize(card.title),
			collapsed: this.#collapsedPapers.has(card.key),
			// Seções com subtítulo têm a própria caneta; sem subtítulo, a caneta fica no cabeçalho.
			headerEdit: !card.sections[0].label,
		}));
	}

	/**
	 * Cartões da Biografia: a seta recolhe o cartão (só nesta janela) e cada caneta abre o
	 * `<prose-mirror>` da sua seção, cujo botão de editar fica escondido no CSS.
	 * @protected
	 */
	_activatePapers() {
		for (const paper of this.element.querySelectorAll(".op-paper[data-paper]")) {
			const { paper: key } = paper.dataset;
			paper.querySelector("[data-paper-collapse]")?.addEventListener("click", (event) => {
				const collapsed = paper.classList.toggle("op-paper--collapsed");
				event.currentTarget.setAttribute("aria-expanded", String(!collapsed));
				if (collapsed) this.#collapsedPapers.add(key);
				else this.#collapsedPapers.delete(key);
			});
			for (const button of paper.querySelectorAll("[data-paper-edit]")) {
				button.addEventListener("click", () => {
					const editor = paper.querySelector(`prose-mirror[name="system.${button.dataset.paperEdit}"]`);
					if (!editor) return;
					if (paper.classList.contains("op-paper--collapsed")) paper.querySelector("[data-paper-collapse]").click();
					editor.open = true;
				});
			}
		}
	}

	/**
	 * Liga a pesquisa e os menus de filtro e ordem das perícias ou de uma aba com listas.
	 * Só mostram, escondem e reordenam linhas: não salvam nada no ator.
	 * @param {string} tabId
	 * @protected
	 */
	_activateListView(tabId) {
		const tab = this.element.querySelector(`[data-list-view="${tabId}"]`);
		const controls = tab?.querySelector(".op-list-controls");
		if (!controls) return;
		const scroller = tab.closest(".tab") ?? tab;
		const view = this.#listViews[tabId];
		const { signal } = this.#menuListeners;

		for (const menu of controls.querySelectorAll("[data-list-menu]")) {
			const toggle = menu.querySelector("[data-list-menu-toggle]");
			const panel = menu.querySelector("[data-list-menu-panel]");
			const setOpen = (open) => {
				panel.hidden = !open;
				toggle.setAttribute("aria-expanded", String(open));
				if (!open) return;
				// A aba rola por conta própria e cortaria o painel: ele para na borda de baixo dela.
				const space = scroller.getBoundingClientRect().bottom - panel.getBoundingClientRect().top - 8;
				panel.style.maxHeight = `${Math.max(space, 120)}px`;
			};
			toggle.addEventListener("click", () => setOpen(panel.hidden));
			document.addEventListener("pointerdown", (event) => !menu.contains(event.target) && setOpen(false), {
				signal,
			});
			menu.addEventListener("keydown", (event) => {
				if (event.key !== "Escape" || panel.hidden) return;
				event.stopPropagation(); // sem isso, o Escape também fecharia a ficha
				setOpen(false);
				toggle.focus();
			});
		}

		// Nenhum destes campos é do ator: a mudança não pode chegar ao formulário da ficha.
		controls.addEventListener("change", (event) => {
			event.stopPropagation();
			const input = event.target;
			if (input.dataset.filterGroup) {
				const group = input.dataset.filterGroup;
				view.filters[group] = [...controls.querySelectorAll(`[data-filter-group="${group}"]:checked`)].map(
					(option) => option.value
				);
			} else if ("listSort" in input.dataset) {
				view.sort.by = input.value;
			} else if ("listSortDirection" in input.dataset) {
				view.sort.desc = input.value === "desc";
			} else return;
			saveListViews(this.document, this.#listViews);
			this._applyListView(tab, tabId);
		});
		controls.querySelector("[data-list-search]").addEventListener("input", (event) => {
			view.search = event.currentTarget.value;
			this._applyListView(tab, tabId);
		});
		controls.querySelector("[data-list-filter-clear]").addEventListener("click", () => {
			view.filters = {};
			for (const input of controls.querySelectorAll("[data-filter-group]")) input.checked = false;
			saveListViews(this.document, this.#listViews);
			this._applyListView(tab, tabId);
		});
		this._applyListView(tab, tabId);
	}

	/**
	 * O que uma linha mostra: um item, um efeito (do agente ou de um item dele) ou uma perícia.
	 * @param {HTMLElement} row
	 * @returns {Item|ActiveEffect|object|undefined}
	 * @protected
	 */
	_getListEntry(row) {
		if (row.dataset.itemId) return this.document.items.get(row.dataset.itemId);
		if (row.dataset.effectId) return this._getEmbeddedDocument(row);
		return this.#skills.get(row.dataset.key);
	}

	/**
	 * Esconde as linhas que não batem com a pesquisa e os filtros, e as listas que ficam
	 * vazias por isso; põe as linhas na ordem escolhida. Também atualiza os botões e menus.
	 * @param {HTMLElement} tab
	 * @param {string} tabId
	 * @protected
	 */
	_applyListView(tab, tabId) {
		const view = this.#listViews[tabId];
		const active = countActiveGroups(view);
		const filtering = active > 0 || view.search.trim() !== "";
		const compare = compareListItems(tabId, view);
		for (const list of tab.querySelectorAll(".op-item-list, .op-skills__list")) {
			const rows = [...list.querySelectorAll(".op-item[data-item-id], .op-item[data-effect-id], .op-skill")]
				.map((row) => ({ row, item: this._getListEntry(row) }))
				.filter(({ item }) => item);
			for (const { row, item } of rows) row.hidden = !matchesListView(item, tabId, view);
			rows.sort((a, b) => compare(a.item, b.item));
			// Mover as linhas não as recria: descrições abertas continuam abertas.
			for (const { row } of rows) row.parentElement.append(row);
			list.hidden = filtering && rows.every(({ row }) => row.hidden);
		}

		const toggle = tab.querySelector("[data-list-menu-toggle]");
		toggle?.classList.toggle("op-list-button--active", active > 0);
		const count = tab.querySelector("[data-list-filter-count]");
		if (count) count.textContent = active ? String(active) : "";
		const summary = tab.querySelector("[data-list-filter-summary]");
		if (summary) {
			const key = { 0: "none", 1: "one" }[active] ?? "many";
			summary.textContent = game.i18n.format(`op.sheetV2.activeFilters.${key}`, { count: active });
		}
		const clear = tab.querySelector("[data-list-filter-clear]");
		if (clear) clear.disabled = active === 0;

		// Rádios sem `name` (o nome os mandaria ao formulário do ator): a escolha única fica aqui.
		const sort = getListSort(tabId, view);
		for (const input of tab.querySelectorAll("[data-list-sort]")) input.checked = input.value === sort?.id;
		for (const input of tab.querySelectorAll("[data-list-sort-direction]")) {
			input.checked = (input.value === "desc") === view.sort.desc;
		}
		const sortMenu = tab.querySelector("[data-sort-kind]");
		if (sortMenu && sort) {
			sortMenu.dataset.sortKind = sort.kind;
			sortMenu.querySelector("[data-list-sort-label]").textContent = game.i18n.localize(sort.label);
			sortMenu
				.querySelector("[data-list-menu-toggle]")
				.classList.toggle("op-list-button--active", !isDefaultSort(tabId, view));
		}
	}

	/**
	 * Dados das Barras de Medição da barra lateral. Seguem a ficha antiga:
	 * PV sempre; SAN e PE no jogo padrão; só PD na regra "Jogando sem Sanidade".
	 * @returns {{key: string, variant: string, label: string, value: number, max: number, percent: number}[]}
	 * @protected
	 */
	_prepareMeters() {
		const keys = this.usingWithoutSanityRule ? ["hp", "pd"] : ["hp", "san", "pe"];
		// PD usa a aparência da barra de PE: não há uma variante própria.
		const variants = { hp: "pv", san: "san", pe: "pe", pd: "pe" };
		const labels = { hp: "op.PV", san: "op.San", pe: "op.PE", pd: "op.PD" };
		return keys.map((key) => {
			const { value = 0, max = 0 } = this.document.system.attributes[key] ?? {};
			const percent = max > 0 ? Math.clamp((value / max) * 100, 0, 100) : 0;
			const label = game.i18n.localize(labels[key]);
			return { key, path: `attributes.${key}`, variant: variants[key], label, value, max, percent };
		});
	}

	/**
	 * Dados do Mostrador de Experiência, escolhidos pela mesma regra da ficha antiga:
	 * Estágio para sobreviventes, NEX na regra de NEX e Nível na regra "NEX & Experiência".
	 * Nesta última o NEX continua valendo, então aparece num selo menor ao lado do Nível.
	 * @returns {{label: string, name: string, value: number, max: number, nex?: object, cssClass?: string}}
	 * @protected
	 */
	_prepareProgressDial() {
		const system = this.document.system;
		if (this.isSurvivor) {
			const { stage } = system.details;
			return { label: game.i18n.localize("op.stage"), name: "system.details.stage.value", value: stage.value, max: 5 };
		}
		const nex = {
			label: game.i18n.format("op.sheetV2.nexPercent", { nex: game.i18n.localize("op.NEX") }),
			name: "system.details.nex.value",
			value: system.details.nex.value,
			max: 99,
		};
		if (this.progressRuleIsNivel) {
			const label = game.i18n.localize("op.nivel");
			const cssClass = "op-progress-dial--nivel";
			const { level } = system.details;
			return { label, name: "system.details.level.value", value: level.value, max: 20, nex, cssClass };
		}
		return nex;
	}
}
