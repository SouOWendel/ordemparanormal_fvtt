/**
 * Registro único de caminhos de dados renomeados.
 *
 * Toda mudança de caminho em `system` (ex.: `PV` → `attributes.hp`) entra em `PATH_RENAMES`.
 * A mesma entrada é usada por todas as camadas de compatibilidade:
 *
 * 1. `migrateData` dos DataModels — traduz ao carregar (inclusive compêndios de módulos);
 * 2. shims — o caminho antigo continua respondendo, com aviso de compatibilidade;
 * 3. `migrateWorld` — grava o caminho novo, apaga o antigo e corrige efeitos ativos,
 *    barras de token, flags do Bar Brawl e macros.
 *
 * Este arquivo não depende do Foundry, para poder ser usado nos testes e em scripts Node.
 */
import { SKILL_DEFINITIONS } from "../helpers/skill-definitions.mjs";

// Perícias que existem na ficha de ameaça (as demais são só do agente).
const THREAT_SKILLS = ["fighting", "aim", "resilience", "reflexes", "will", "initiative", "perception", "freeSkill"];

const ITEM_TYPES = [
	"ability",
	"ammunition",
	"armament",
	"class",
	"generalEquipment",
	"origin",
	"path",
	"protection",
	"ritual",
];
const PHYSICAL_ITEM_TYPES = ["ammunition", "armament", "generalEquipment", "protection"];

const ABILITY_KEYS = ["dex", "str", "int", "pre", "vit"];

/**
 * @typedef {object} PathRename
 * @property {string} version              Versão do sistema que fez a mudança (ex.: "9.0.0").
 * @property {"Actor"|"Item"} documentName Tipo de documento afetado.
 * @property {string[]} [types]            Subtipos afetados (ex.: ["agent"]). Ausente = todos.
 * @property {string} from                 Caminho antigo, relativo a `system`.
 * @property {string|null} to              Caminho novo, relativo a `system`; `null` apaga o antigo.
 * @property {(value: *) => *} [transform] Converte o valor antigo para o formato novo.
 * @property {(value: *) => *} [inverse]   Converte de volta, para o shim do caminho antigo.
 * @property {boolean} [merge]             Junta o conteúdo (como texto) ao que já houver em `to`.
 * @property {string} [label]              Rótulo do conteúdo juntado com `merge`.
 * @property {(value: *) => boolean} [when] Só aplica se o valor antigo passar neste teste.
 *
 * Só as entradas simples (sem `transform`, `merge` nem `to: null`) valem para chaves de efeitos,
 * barras de token e macros: as outras mudam o formato do valor, não só o caminho. Uma entrada que
 * move o campo para dentro dele mesmo (`description` → `description.value`) também não é simples:
 * o caminho novo começa com o antigo, e reescrevê-lo de novo daria `description.value.value`.
 */

/**
 * Mudanças de caminho, na ordem em que devem ser aplicadas.
 *
 * Um renome pode mover um objeto inteiro (`PV` → `attributes.hp`) e o seguinte trocar uma chave
 * dentro dele (`attributes.movement.value` → `attributes.movement.walk`): as camadas aplicam as
 * entradas em sequência.
 *
 * Renomes de agente vêm antes dos de ameaça: os efeitos de itens não sabem o tipo do ator e usam
 * a primeira entrada que casar.
 * @type {PathRename[]}
 */
export const PATH_RENAMES = [
	// Fase 1 — recursos, defesa, deslocamento, carga e DT de rituais do agente.
	...[
		["PV", "attributes.hp"],
		["PE", "attributes.pe"],
		["SAN", "attributes.san"],
		["PD", "attributes.pd"],
		["defense", "attributes.ac"],
		["desloc", "attributes.movement"],
		["attributes.movement.value", "attributes.movement.walk"],
		["spaces", "attributes.encumbrance"],
		["ritual", "attributes.ritual"],
		["attributes.ritual.DT", "attributes.ritual.dc"],
	].map(([from, to]) => ({ version: "9.0.0", documentName: "Actor", types: ["agent"], from, to })),

	// Fase 1 — os mesmos conceitos na ameaça.
	...[
		["defense.value", "attributes.ac.value"],
		["attributes.movement.unit", "attributes.movement.units"],
		["disturbingPresence", "attributes.disturbingPresence"],
		["resistances", "traits.resistances"],
		["size", "traits.size"],
	].map(([from, to]) => ({ version: "9.0.0", documentName: "Actor", types: ["threat"], from, to })),

	// Fase 2 — a lista antiga `abilities` da ameaça (sem uso) sai antes de os atributos ocuparem a chave.
	{
		version: "9.0.0",
		documentName: "Actor",
		types: ["threat"],
		from: "abilities",
		to: "details.notes",
		merge: true,
		label: "Habilidades (lista antiga)",
		when: Array.isArray,
	},

	// Fase 2 — atributos, detalhes e perícias do agente e da ameaça.
	...ABILITY_KEYS.map((key) => actorRename(["agent", "threat"], `attributes.${key}`, `abilities.${key}`)),
	...[
		["NEX", "details.nex"],
		["nivel", "details.level"],
		["stage", "details.stage"],
		["patent", "details.patent"],
		["details.patent.prestigePoints", "details.prestige"],
		["biography", "details.biography.value"],
		["appearance", "details.appearance"],
		["personality", "details.personality"],
		["goals", "details.goals"],
	].map(([from, to]) => actorRename(["agent"], from, to)),
	...[
		["attributes.vd", "details.vd"],
		["elements", "details.elements"],
		["details.description", "details.biography.value"],
	].map(([from, to]) => actorRename(["threat"], from, to)),

	// Fase 2 — campos sem uso da ameaça: o texto vai para `details.notes` e o contêiner é apagado.
	...[
		["temporary.abilities", null],
		["temporary.characteristics", "Características"],
		["temporary.senses", "Sentidos"],
		["senses", "Sentidos"],
		["temporary.vulnerabilities", "Vulnerabilidades"],
		["vulnerabilities", "Vulnerabilidades"],
		["temporary.defense", "Resistências"],
		["defense", "Resistências"],
		["temporary.actions", "Ações"],
		["actions", "Ações"],
		["attacks", "Ataques"],
	].map(([from, label]) => ({ ...actorRename(["threat"], from, "details.notes"), merge: true, label })),
	actorRename(["threat"], "temporary", null),

	// Fase 2 — `attr: ["dex"]` vira `ability: "dex"`. O schema antigo criava toda perícia com
	// `["dex"]`; nas perícias de outro atributo, esse valor vira o atributo certo.
	...Object.keys(SKILL_DEFINITIONS).map((key) => ({
		...actorRename(
			THREAT_SKILLS.includes(key) ? ["agent", "threat"] : ["agent"],
			`skills.${key}.attr`,
			`skills.${key}.ability`
		),
		transform: (value) => skillAbilityFromAttr(key, value),
		inverse: (value) => (value ? [value] : []),
	})),

	// Fase 3 — itens. A descrição vira um objeto com o texto da ficha e o do chat, como no DND5e.
	{ ...itemRename(ITEM_TYPES, "description", "description.value"), when: (value) => typeof value === "string" },
	itemRename(ITEM_TYPES, "chatDescription", "description.chat"),
	// Itens físicos: `using.state` vira `equipped`; `using.class` era só o ícone, que sai de `equipped`.
	itemRename(PHYSICAL_ITEM_TYPES, "using.state", "equipped"),
	itemRename(PHYSICAL_ITEM_TYPES, "using", null),
	// Número sem uso; classe, origem e trilha têm `identifier`.
	itemRename(["ability", "class", "origin", "path"], "id", null),
	// Fórmulas sem uso: o ataque é sempre 1d20, e o bônus de dano fica nas partes da fórmula.
	itemRename(["armament"], "formulas.attack.formula", null),
	itemRename(["armament"], "formulas.damage.bonus", null),
];

/**
 * `ability` de uma perícia a partir do `attr` antigo.
 * @param {string} key   Chave da perícia.
 * @param {*} value      `attr` gravado (ex.: `["dex"]`).
 * @returns {string}
 */
export function skillAbilityFromAttr(key, value) {
	const ability = Array.isArray(value) ? value[0] : value;
	const canonical = SKILL_DEFINITIONS[key]?.ability;
	const legacyDefault = Array.isArray(value) && value.length === 1 && ability === "dex";
	if (legacyDefault && canonical && canonical !== "dex") return canonical;
	return typeof ability === "string" ? ability : canonical ?? "";
}

function actorRename(types, from, to) {
	return { version: "9.0.0", documentName: "Actor", types, from, to };
}

function itemRename(types, from, to) {
	return { version: "9.0.0", documentName: "Item", types, from, to };
}

/* -------------------------------------------- */
/*  Utilitários de caminho                      */
/* -------------------------------------------- */

/**
 * @param {object} obj
 * @param {string} path  Caminho com pontos.
 * @returns {*}          O valor, ou `undefined` se algum trecho não existir.
 */
export function getPath(obj, path) {
	let current = obj;
	for (const part of path.split(".")) {
		if (current === null || typeof current !== "object" || !Object.hasOwn(current, part)) return undefined;
		current = current[part];
	}
	return current;
}

/**
 * Grava um valor criando os objetos intermediários que faltarem.
 * @param {object} obj
 * @param {string} path
 * @param {*} value
 * @returns {boolean}  `false` se um trecho intermediário existir e não for objeto.
 */
export function setPath(obj, path, value) {
	const parts = path.split(".");
	const leaf = parts.pop();
	let current = obj;
	for (const part of parts) {
		if (current[part] === undefined) current[part] = {};
		if (current[part] === null || typeof current[part] !== "object" || Array.isArray(current[part])) return false;
		current = current[part];
	}
	current[leaf] = value;
	return true;
}

/**
 * Remove a última chave do caminho, se existir.
 * @param {object} obj
 * @param {string} path
 * @returns {boolean}  Se algo foi removido.
 */
export function deletePath(obj, path) {
	const parts = path.split(".");
	const leaf = parts.pop();
	const parent = parts.length ? getPath(obj, parts.join(".")) : obj;
	if (parent === null || typeof parent !== "object" || !Object.hasOwn(parent, leaf)) return false;
	delete parent[leaf];
	return true;
}

/**
 * Compara versões "x.y.z". Vazio ou ausente conta como mais antigo que qualquer versão.
 * @param {string} target
 * @param {string} [current]
 * @returns {boolean}  Se `target` é mais nova que `current`.
 */
export function isNewerVersion(target, current) {
	if (!current) return true;
	const a = String(target)
		.split(".")
		.map((n) => Number.parseInt(n, 10) || 0);
	const b = String(current)
		.split(".")
		.map((n) => Number.parseInt(n, 10) || 0);
	for (let i = 0; i < Math.max(a.length, b.length); i++) {
		if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0);
	}
	return false;
}

/* -------------------------------------------- */
/*  Seleção                                     */
/* -------------------------------------------- */

/**
 * Renomes que valem para um tipo de documento.
 * @param {"Actor"|"Item"} documentName
 * @param {string|null} [type]           Subtipo; `null` aceita renomes de qualquer subtipo
 *                                       (usado em efeitos de itens, cujo ator alvo é desconhecido).
 * @param {object} [options]
 * @param {string} [options.sinceVersion] Só renomes de versões mais novas que esta.
 * @param {PathRename[]} [options.renames]
 * @returns {PathRename[]}
 */
/**
 * Se a entrada só troca o caminho, sem mudar o valor.
 * @param {PathRename} rename
 * @returns {boolean}
 */
export function isNestedRename(rename) {
	return Boolean(rename.to?.startsWith(`${rename.from}.`));
}

/** Entrada que só troca o caminho (vale para efeitos, barras de token e macros). */
export function isSimpleRename(rename) {
	return Boolean(rename.to) && !rename.transform && !rename.merge && !isNestedRename(rename);
}

export function renamesFor(documentName, type = null, { sinceVersion, renames = PATH_RENAMES } = {}) {
	return renames.filter((r) => {
		if (r.documentName !== documentName) return false;
		if (type && r.types?.length && !r.types.includes(type)) return false;
		if (sinceVersion !== undefined && !isNewerVersion(r.version, sinceVersion)) return false;
		return true;
	});
}

/* -------------------------------------------- */
/*  Camada 1: dados de origem em memória        */
/* -------------------------------------------- */

/**
 * Move os valores dos caminhos antigos para os novos, sem sobrescrever o destino.
 * Pode rodar mais de uma vez e com dados parciais (atualizações). Muta `source`.
 * @param {object} source         Dados de `system`.
 * @param {PathRename[]} renames
 * @returns {boolean}             Se algo mudou.
 */
export function migrateSourcePaths(source, renames) {
	if (!source || typeof source !== "object") return false;
	let changed = false;
	for (const rename of renames) {
		const { from, to } = rename;
		const value = getPath(source, from);
		if (value === undefined) continue;
		if (rename.when && !rename.when(value)) continue;
		if (to && rename.merge) _mergeText(source, to, value, rename.label);
		else if (to && isNestedRename(rename)) {
			// O valor antigo ocupa o lugar do pai do caminho novo: apaga antes de gravar.
			deletePath(source, from);
			setPath(source, to, rename.transform ? rename.transform(value) : value);
			changed = true;
			continue;
		} else if (to) {
			const next = rename.transform ? rename.transform(value) : value;
			const current = getPath(source, to);
			if (current === undefined) setPath(source, to, next);
			else if (_isPlainObject(current) && _isPlainObject(next)) _fillMissing(current, next);
		}
		deletePath(source, from);
		changed = true;
	}
	return changed;
}

/**
 * Texto de um valor antigo, para juntar a um campo de anotações.
 * Textos ficam como estão, listas viram itens separados por vírgula e objetos usam seus textos.
 * @param {*} value
 * @returns {string}
 */
export function toNoteText(value) {
	if (typeof value === "string") return value.trim();
	if (typeof value === "number") return String(value);
	if (Array.isArray(value)) return value.map(toNoteText).filter(Boolean).join(", ");
	if (_isPlainObject(value)) return Object.values(value).map(toNoteText).filter(Boolean).join(" — ");
	return "";
}

function _escapeHTML(text) {
	return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function _mergeText(source, to, value, label) {
	const text = toNoteText(value);
	if (!text) return;
	const html = text.startsWith("<") ? text : `<p>${_escapeHTML(text)}</p>`;
	const block = label ? `<p><strong>${label}</strong></p>${html}` : html;
	const current = getPath(source, to);
	setPath(source, to, typeof current === "string" && current.trim() ? `${current}${block}` : block);
}

function _isPlainObject(value) {
	return value !== null && typeof value === "object" && !Array.isArray(value);
}

/** Copia para `target` as chaves de `source` que ele ainda não tem, em profundidade. O destino vence. */
function _fillMissing(target, source) {
	for (const [key, value] of Object.entries(source)) {
		if (!Object.hasOwn(target, key)) target[key] = value;
		else if (_isPlainObject(target[key]) && _isPlainObject(value)) _fillMissing(target[key], value);
	}
}

/* -------------------------------------------- */
/*  Camada 3: gravação                          */
/* -------------------------------------------- */

/**
 * Par chave/valor que apaga um caminho numa atualização do Foundry.
 * O v14 tem o operador `_del`; o v13 usa a sintaxe `-=`.
 * @param {string} path  Caminho completo (ex.: "system.PV").
 * @returns {[string, *]}
 */
export function deletionEntry(path) {
	if (globalThis._del !== undefined) return [path, globalThis._del];
	const parts = path.split(".");
	const leaf = parts.pop();
	return [[...parts, `-=${leaf}`].join("."), null];
}

/**
 * Atualização que grava os caminhos novos e apaga os antigos.
 * @param {object} rawSystem       `system` como está no banco (antes do `migrateData`), se disponível.
 * @param {object} migratedSystem  `system` depois do `migrateData` (ex.: `doc.toObject().system`).
 * @param {PathRename[]} renames   Renomes ainda não aplicados a este documento.
 * @returns {object}               Atualização com chaves pontuadas; vazia se não há o que fazer.
 */
export function buildRenameUpdate(rawSystem, migratedSystem, renames) {
	const update = {};
	// Os renomes se encadeiam (um move um objeto, o seguinte uma chave dentro dele), então cada
	// entrada é conferida nos dados crus já com as entradas anteriores aplicadas.
	const staged = rawSystem ? structuredClone(rawSystem) : null;
	for (const rename of renames) {
		const { from, to } = rename;
		let inDatabase = true;
		let stagedValue;
		if (staged) {
			const present = getPath(staged, from);
			if (present === undefined || (rename.when && !rename.when(present))) continue;
			inDatabase = getPath(rawSystem, from) !== undefined;
			migrateSourcePaths(staged, [rename]);
			stagedValue = to ? getPath(staged, to) : undefined;
		}
		if (isNestedRename(rename)) {
			// `description` → `description.value`: grava o objeto novo inteiro no lugar do valor antigo.
			const value = getPath(migratedSystem ?? {}, from) ?? (staged ? getPath(staged, from) : undefined);
			if (value !== undefined) update[`system.${from}`] = value;
			continue;
		}
		// Sem os dados crus, a versão do documento já garantiu que ele tem o formato antigo.
		if (inDatabase) _deleteInUpdate(update, `system.${from}`);
		if (!to) continue;
		const value = getPath(migratedSystem ?? {}, to) ?? stagedValue;
		if (value !== undefined) update[`system.${to}`] = value;
	}
	return update;
}

/**
 * Apaga `path` na atualização, descartando o que já havia sido posto dentro dele.
 * O que vier depois dentro do mesmo caminho é gravado de novo, na ordem.
 */
function _deleteInUpdate(update, path) {
	for (const key of Object.keys(update)) {
		const plain = key.replace(/(^|\.)-=/, "$1");
		if (plain.startsWith(`${path}.`)) delete update[key];
	}
	const [key, del] = deletionEntry(path);
	update[key] = del;
}

/**
 * Troca o prefixo de um caminho relativo a `system`.
 * @param {string} path            Ex.: "PV.value".
 * @param {PathRename[]} renames
 * @returns {string}               O caminho novo, ou o mesmo se nenhum renome se aplica.
 */
export function renamePath(path, renames) {
	let result = path;
	for (const { from, to } of renames.filter(isSimpleRename)) {
		if (result === from) result = to;
		else if (result.startsWith(`${from}.`)) result = `${to}${result.slice(from.length)}`;
	}
	return result;
}

/**
 * Troca a chave de uma mudança de efeito ativo (ex.: "system.PV.bonus").
 * @param {string} key
 * @param {PathRename[]} renames
 * @returns {string}
 */
export function renameEffectKey(key, renames) {
	if (typeof key !== "string" || !key.startsWith("system.")) return key;
	return `system.${renamePath(key.slice(7), renames)}`;
}

/**
 * @param {object[]} changes      Mudanças de um efeito ativo.
 * @param {PathRename[]} renames
 * @returns {object[]|null}        Novas mudanças, ou `null` se nada mudou.
 */
export function migrateEffectChanges(changes, renames) {
	if (!Array.isArray(changes) || !renames.length) return null;
	let changed = false;
	const result = changes.map((change) => {
		const key = renameEffectKey(change?.key, renames);
		if (key === change?.key) return change;
		changed = true;
		return { ...change, key };
	});
	return changed ? result : null;
}

/**
 * Atualização das barras de um token (protótipo ou de cena) e das flags do Bar Brawl.
 * @param {object} tokenData       Dados do token (`bar1`, `bar2`, `flags`).
 * @param {PathRename[]} renames
 * @returns {object}               Atualização com chaves pontuadas; vazia se nada mudou.
 */
export function migrateTokenAttributes(tokenData, renames) {
	const update = {};
	if (!tokenData || !renames.length) return update;
	for (const bar of ["bar1", "bar2"]) {
		const attribute = tokenData[bar]?.attribute;
		if (!attribute) continue;
		const renamed = renamePath(attribute, renames);
		if (renamed !== attribute) update[`${bar}.attribute`] = renamed;
	}
	const bars = tokenData.flags?.barbrawl?.resourceBars;
	if (bars && typeof bars === "object") {
		for (const [id, bar] of Object.entries(bars)) {
			const attribute = bar?.attribute;
			if (!attribute || attribute === "custom") continue;
			const renamed = renamePath(attribute, renames);
			if (renamed !== attribute) update[`flags.barbrawl.resourceBars.${id}.attribute`] = renamed;
		}
	}
	return update;
}

/**
 * Troca caminhos antigos no código de uma macro de script.
 * Só reconhece referências explícitas `system.<caminho>`; o resto fica como está.
 * @param {string} command
 * @param {PathRename[]} renames
 * @returns {string|null}  O novo código, ou `null` se nada mudou.
 */
export function migrateMacroCommand(command, renames) {
	if (typeof command !== "string" || !renames.length) return null;
	let result = command;
	for (const { from, to } of renames.filter(isSimpleRename)) {
		const escaped = from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
		result = result.replace(new RegExp(`(\\bsystem\\.)${escaped}(?![\\w$])`, "g"), `$1${to}`);
	}
	return result === command ? null : result;
}

/* -------------------------------------------- */
/*  Camada 2: shims                             */
/* -------------------------------------------- */

/**
 * Se o caminho existe, sem chamar getters (um shim já criado conta como existente).
 * @param {object} obj
 * @param {string} path
 * @returns {boolean}
 */
function _hasOwnPath(obj, path) {
	let current = obj;
	for (const part of path.split(".")) {
		if (current === null || typeof current !== "object") return false;
		const descriptor = Object.getOwnPropertyDescriptor(current, part);
		if (!descriptor) return false;
		if (descriptor.get) return true;
		if (descriptor.value === undefined) return false;
		current = descriptor.value;
	}
	return true;
}

/**
 * Faz os caminhos antigos continuarem respondendo nos dados preparados, apontando para os novos.
 * Leitura e escrita avisam uma vez com `logCompatibilityWarning`.
 * Caminhos antigos que ainda existem nos dados não são tocados.
 * @param {object} data            Dados preparados (`actor.system`).
 * @param {PathRename[]} renames
 * @param {object} [options]
 * @param {(message: string, options: object) => void} [options.warn]
 */
export function applyPathShims(data, renames, { warn } = {}) {
	if (!data || typeof data !== "object") return;
	const log = warn ?? globalThis.foundry?.utils?.logCompatibilityWarning ?? (() => {});
	for (const rename of renames) {
		const { from, to, version } = rename;
		if (!to || rename.merge) continue;
		if (getPath(data, to) === undefined || _hasOwnPath(data, from)) continue;
		const parts = from.split(".");
		const leaf = parts.pop();
		let parent = data;
		let blocked = false;
		for (const part of parts) {
			if (parent[part] === undefined) {
				Object.defineProperty(parent, part, { value: {}, configurable: true, enumerable: false, writable: true });
			}
			parent = parent[part];
			if (parent === null || typeof parent !== "object") {
				blocked = true;
				break;
			}
		}
		if (blocked) continue;
		const message = `O caminho "system.${from}" mudou para "system.${to}".`;
		const nextMajor = (Number.parseInt(version, 10) || 0) + 1;
		const options = { since: `Ordem Paranormal ${version}`, until: `Ordem Paranormal ${nextMajor}.0`, once: true };
		Object.defineProperty(parent, leaf, {
			get() {
				log(message, options);
				const value = getPath(data, to);
				return rename.inverse ? rename.inverse(value) : value;
			},
			set(value) {
				log(message, options);
				setPath(data, to, rename.transform ? rename.transform(value) : value);
			},
			configurable: true,
			enumerable: false,
		});
	}
}
