/**
 * Filtros das listas da nova ficha de agente. Cada aba tem grupos de opções marcáveis:
 * dentro de um grupo basta uma opção bater; entre grupos, todas precisam bater.
 * Um grupo sem nada marcado não filtra.
 */

const CATEGORIES = ["0", "I", "II", "III", "IV"];
const ATTRIBUTES = ["dex", "str", "int", "pre", "vit"];
const ABILITY_TYPES = ["origin", "class", "path", "general", "paranormal", "ability"];

/**
 * De onde vem um efeito: do próprio agente, de um item dele ou de outra fonte (um ritual
 * de outro personagem, por exemplo). Efeitos sem origem foram criados direto no agente.
 * @param {ActiveEffect} effect
 * @returns {"actor"|"item"|"other"}
 */
export function getEffectOrigin(effect) {
	if (effect.parent?.documentName === "Item") return "item";
	const actor = effect.parent;
	if (!effect.origin || effect.origin === actor?.uuid) return "actor";
	return effect.origin.startsWith(`${actor?.uuid}.Item.`) ? "item" : "other";
}

/**
 * Grupos de filtro por aba. `style` escolhe a aparência no menu: caixas de seleção
 * ("check") ou etiquetas em linha ("pill"), para listas curtas como categorias.
 */
export const LIST_FILTER_GROUPS = {
	// Perícias não são itens: recebem um resumo com `degree`, `attribute` e `total`.
	skills: [
		{
			id: "degree",
			label: "op.sheetV2.filterGroup.degree",
			style: "check",
			options: () => Object.entries(CONFIG.op.dropdownDegree).map(([value, label]) => ({ value, label })),
			value: (skill) => skill.degree,
		},
		{
			id: "attribute",
			label: "op.sheetV2.filterGroup.attribute",
			style: "pill",
			options: () => ATTRIBUTES.map((value) => ({ value, label: `op.${value}Abv` })),
			value: (skill) => skill.attribute,
		},
	],
	inventory: [
		{
			id: "type",
			label: "op.sheetV2.filterGroup.type",
			style: "check",
			options: () => [
				{ value: "armament", label: "op.armaments" },
				{ value: "generalEquipment", label: "op.sheetV2.generalEquipment" },
				{ value: "protection", label: "op.protection.plural" },
			],
			value: (item) => item.type,
		},
		{
			id: "category",
			label: "op.sheetV2.filterGroup.category",
			style: "pill",
			options: () => CATEGORIES.map((label, value) => ({ value: String(value), label })),
			value: (item) => String(item.system.category ?? 0),
		},
		{
			id: "state",
			label: "op.sheetV2.filterGroup.state",
			style: "check",
			options: () => [
				{ value: "equipped", label: "op.sheetV2.inventoryFilter.equipped" },
				{ value: "unequipped", label: "op.sheetV2.inventoryFilter.unequipped" },
			],
			value: (item) => (item.system.using?.state === true ? "equipped" : "unequipped"),
		},
	],
	rituals: [
		{
			id: "element",
			label: "op.sheetV2.filterGroup.element",
			style: "check",
			options: () => Object.entries(CONFIG.op.dropdownElement).map(([value, label]) => ({ value, label })),
			value: (item) => item.system.element,
		},
		{
			id: "circle",
			label: "op.sheetV2.filterGroup.circle",
			style: "pill",
			options: () =>
				[1, 2, 3, 4].map((circle) => ({
					value: String(circle),
					label: game.i18n.format("op.sheetV2.circleShort", { circle }),
				})),
			value: (item) => String(item.system.circle),
		},
		{
			id: "execution",
			label: "op.sheetV2.filterGroup.execution",
			style: "pill",
			options: () =>
				Object.entries(CONFIG.op.dropdownExecution)
					.filter(([value]) => value !== "passive")
					.map(([value, label]) => ({ value, label })),
			value: (item) => item.system.execution,
		},
	],
	abilities: [
		{
			id: "abilityType",
			label: "op.sheetV2.filterGroup.abilityType",
			style: "check",
			options: () => ABILITY_TYPES.map((value) => ({ value, label: `op.abilitiesAbv.${value}` })),
			value: (item) => item.system.abilityType,
		},
		{
			id: "cost",
			label: "op.sheetV2.filterGroup.cost",
			style: "pill",
			options: () => [
				{ value: "paid", label: "op.sheetV2.costFilter.paid" },
				{ value: "free", label: "op.sheetV2.costFilter.free" },
			],
			value: (item) => (item.system.cost > 0 ? "paid" : "free"),
		},
		{
			id: "execution",
			label: "op.sheetV2.filterGroup.execution",
			style: "pill",
			options: () => Object.entries(CONFIG.op.dropdownExecution).map(([value, label]) => ({ value, label })),
			value: (item) => item.system.activation,
		},
	],
	effects: [
		{
			id: "origin",
			label: "op.sheetV2.filterGroup.origin",
			style: "check",
			options: () => ["actor", "item", "other"].map((value) => ({ value, label: `op.sheetV2.effectOrigin.${value}` })),
			value: getEffectOrigin,
		},
	],
};

const byName = (a, b) => a.name.localeCompare(b.name, game.i18n.lang);
const elementName = (item) => game.i18n.localize(CONFIG.op.dropdownElement[item.system.element] ?? "");
const manualSort = { id: "manual", label: "op.sheetV2.sort.manual", kind: "manual", value: (doc) => doc.sort ?? 0 };
const nameSort = { id: "name", label: "op.sheetV2.sort.name", kind: "text" };
// Efeitos sem duração ficam depois dos que acabam, na ordem crescente.
const remaining = (effect) => (effect.isTemporary ? effect.duration.remaining ?? Infinity : Infinity);

/**
 * Ordenações por aba. A primeira é a ordem manual, a que o jogador monta arrastando.
 * `value` dá um número e `text` um texto para comparar; sem nenhum dos dois, vale o nome.
 * `kind` decide os rótulos da direção: texto (A → Z) ou número (1 → 9); a ordem manual
 * não tem direção. Empates caem para o nome. As perícias não se arrastam, então começam
 * pelo nome.
 */
export const LIST_SORTS = {
	skills: [
		nameSort,
		{
			id: "attribute",
			label: "op.sheetV2.filterGroup.attribute",
			kind: "text",
			text: (skill) => game.i18n.localize(`op.${skill.attribute}Abv`),
		},
		{ id: "total", label: "op.sheetV2.sort.total", kind: "number", value: (skill) => skill.total },
	],
	inventory: [
		manualSort,
		nameSort,
		{
			id: "category",
			label: "op.sheetV2.filterGroup.category",
			kind: "number",
			value: (item) => item.system.category ?? 0,
		},
		{ id: "space", label: "op.sheetV2.sort.space", kind: "number", value: (item) => item.system.weight ?? 0 },
	],
	rituals: [
		manualSort,
		nameSort,
		{ id: "element", label: "op.sheetV2.filterGroup.element", kind: "text", text: elementName },
	],
	abilities: [
		manualSort,
		nameSort,
		{ id: "cost", label: "op.sheetV2.filterGroup.cost", kind: "number", value: (item) => item.system.cost ?? 0 },
	],
	effects: [
		manualSort,
		nameSort,
		{ id: "duration", label: "op.sheetV2.sort.duration", kind: "number", value: remaining },
	],
};

/**
 * Estado inicial da pesquisa, dos filtros e da ordem de uma aba: a primeira ordenação dela.
 * @param {string} [tabId]
 * @returns {{search: string, filters: Record<string, string[]>, sort: {by: string, desc: boolean}}}
 */
export function createListView(tabId) {
	return { search: "", filters: {}, sort: { by: LIST_SORTS[tabId]?.[0].id ?? "manual", desc: false } };
}

/**
 * A ordenação escolhida numa aba, ou a manual se a escolha não existir mais.
 * @param {string} tabId
 * @param {{sort: {by: string}}} view
 * @returns {object}
 */
export function getListSort(tabId, view) {
	const sorts = LIST_SORTS[tabId] ?? [];
	return sorts.find((sort) => sort.id === view.sort.by) ?? sorts[0];
}

/**
 * Se a aba está na ordem de sempre (a primeira, crescente), para o botão não se destacar.
 * @param {string} tabId
 * @param {{sort: {by: string, desc: boolean}}} view
 * @returns {boolean}
 */
export function isDefaultSort(tabId, view) {
	const sort = getListSort(tabId, view);
	return sort === LIST_SORTS[tabId]?.[0] && (sort.kind === "manual" || !view.sort.desc);
}

/**
 * Função de comparação de itens para a ordem escolhida na aba.
 * @param {string} tabId
 * @param {{sort: {by: string, desc: boolean}}} view
 * @returns {(a: Item, b: Item) => number}
 */
export function compareListItems(tabId, view) {
	const sort = getListSort(tabId, view);
	const sign = view.sort.desc && sort?.kind !== "manual" ? -1 : 1;
	return (a, b) => {
		let diff = 0;
		if (sort?.value) diff = sort.value(a) - sort.value(b);
		else if (sort?.text) diff = sort.text(a).localeCompare(sort.text(b), game.i18n.lang);
		return sign * (diff || byName(a, b));
	};
}

/**
 * Quantos grupos têm alguma opção marcada.
 * @param {{filters: Record<string, string[]>}} view
 * @returns {number}
 */
export function countActiveGroups(view) {
	return Object.values(view.filters).filter((values) => values?.length).length;
}

/**
 * Dados do menu de filtro de uma aba, com as opções marcadas conforme a visão atual.
 * @param {string} tabId
 * @param {{search: string, filters: Record<string, string[]>}} view
 * @returns {object}
 */
export function prepareListControls(tabId, view) {
	const groups = (LIST_FILTER_GROUPS[tabId] ?? []).map((group) => {
		const selected = new Set(view.filters[group.id] ?? []);
		return {
			id: group.id,
			label: game.i18n.localize(group.label),
			style: group.style,
			options: group.options().map((option) => ({
				value: option.value,
				label: game.i18n.localize(option.label),
				checked: selected.has(option.value),
			})),
		};
	});
	const current = getListSort(tabId, view);
	const sorts = (LIST_SORTS[tabId] ?? []).map((sort) => ({
		id: sort.id,
		label: game.i18n.localize(sort.label),
		checked: sort.id === current?.id,
	}));
	return {
		search: view.search,
		groups,
		sorts,
		sort: { label: game.i18n.localize(current?.label ?? ""), kind: current?.kind, desc: view.sort.desc },
	};
}

/**
 * Texto sem acentos e em minúsculas, para comparar pesquisas.
 * @param {string} text
 * @returns {string}
 */
export function normalizeText(text) {
	return text
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "")
		.toLowerCase();
}

/**
 * Se o item aparece com a pesquisa pelo nome e os filtros marcados.
 * @param {Item} item
 * @param {string} tabId
 * @param {{search: string, filters: Record<string, string[]>}} view
 * @returns {boolean}
 */
export function matchesListView(item, tabId, view) {
	const query = normalizeText(view.search.trim());
	if (query && !normalizeText(item.name).includes(query)) return false;
	return (LIST_FILTER_GROUPS[tabId] ?? []).every((group) => {
		const selected = view.filters[group.id];
		return !selected?.length || selected.includes(group.value(item));
	});
}

/**
 * Chave do `localStorage` com os filtros e a ordem de um ator. Inclui o usuário porque
 * o mesmo navegador pode ser usado por mais de um jogador (ou pelo mestre testando).
 * @param {Actor} actor
 * @returns {string}
 */
function storageKey(actor) {
	return `ordemparanormal.sheetV2.lists.${game.userId}.${actor.id}`;
}

/**
 * Visões das abas com o que ficou guardado neste navegador. A pesquisa não é guardada:
 * é uma busca do momento. Grupos, opções e ordens que não existem mais são descartados.
 * @param {Actor} actor
 * @param {string[]} tabIds
 * @returns {Record<string, {search: string, filters: Record<string, string[]>, sort: {by: string, desc: boolean}}>}
 */
export function loadListViews(actor, tabIds) {
	let saved = {};
	try {
		saved = JSON.parse(localStorage.getItem(storageKey(actor))) ?? {};
	} catch {
		saved = {};
	}
	return Object.fromEntries(
		tabIds.map((tabId) => {
			const view = createListView(tabId);
			const stored = saved[tabId] ?? {};
			for (const group of LIST_FILTER_GROUPS[tabId] ?? []) {
				const allowed = new Set(group.options().map((option) => option.value));
				const values = Array.isArray(stored.filters?.[group.id]) ? stored.filters[group.id] : [];
				const kept = values.filter((value) => allowed.has(value));
				if (kept.length) view.filters[group.id] = kept;
			}
			if (LIST_SORTS[tabId]?.some((sort) => sort.id === stored.sort?.by)) {
				view.sort = { by: stored.sort.by, desc: stored.sort.desc === true };
			}
			return [tabId, view];
		})
	);
}

/**
 * Guarda neste navegador os filtros e a ordem das abas de um ator.
 * @param {Actor} actor
 * @param {Record<string, {filters: Record<string, string[]>, sort: {by: string, desc: boolean}}>} views
 */
export function saveListViews(actor, views) {
	const data = Object.fromEntries(Object.entries(views).map(([tabId, { filters, sort }]) => [tabId, { filters, sort }]));
	try {
		localStorage.setItem(storageKey(actor), JSON.stringify(data));
	} catch {
		// Armazenamento cheio ou bloqueado: a ficha segue funcionando, só não lembra.
	}
}
