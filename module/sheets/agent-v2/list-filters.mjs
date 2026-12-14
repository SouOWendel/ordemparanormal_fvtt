/**
 * Filtros das listas da nova ficha de agente. Cada aba tem grupos de opções marcáveis:
 * dentro de um grupo basta uma opção bater; entre grupos, todas precisam bater.
 * Um grupo sem nada marcado não filtra.
 */

const CATEGORIES = ["0", "I", "II", "III", "IV"];

/**
 * Grupos de filtro por aba. `style` escolhe a aparência no menu: caixas de seleção
 * ("check") ou etiquetas em linha ("pill"), para listas curtas como categorias.
 */
export const LIST_FILTER_GROUPS = {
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
};

/**
 * Estado inicial da pesquisa e dos filtros de uma aba.
 * @returns {{search: string, filters: Record<string, string[]>}}
 */
export function createListView() {
	return { search: "", filters: {} };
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
	return { search: view.search, groups };
}

/**
 * Texto sem acentos e em minúsculas, para comparar pesquisas.
 * @param {string} text
 * @returns {string}
 */
export function normalizeText(text) {
	return text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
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
