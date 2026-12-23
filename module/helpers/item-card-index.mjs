/**
 * Índice dos cards de item no chat.
 *
 * Várias partes do sistema precisam do card de item mais recente, seja de um item
 * (para sincronizar o resultado do ataque) ou de um usuário (para atualizar os alvos).
 * Percorrer `game.messages` e procurar texto no HTML de cada mensagem custa O(n) a cada
 * consulta, o que pesa em campanhas longas. O índice é montado com uma única varredura
 * na primeira consulta e depois mantido pelos hooks de criação e exclusão de mensagens.
 */

const CARD_MARKER = "chat-card item-card";
const ITEM_ID_PATTERN = /data-item-id="([^"]+)"/;

/** @type {Map<string, string>|null} id do item → id da mensagem mais recente */
let byItem = null;
/** @type {Map<string, string>|null} id do autor → id da mensagem mais recente */
let byAuthor = null;

/**
 * @param {object} message
 * @returns {boolean} Se a mensagem é um card de item do sistema.
 */
export function isItemCard(message) {
	return typeof message?.content === "string" && message.content.includes(CARD_MARKER);
}

/**
 * @param {object} message
 * @returns {string|null} O id do item exibido no card.
 */
export function getCardItemId(message) {
	return message?.content?.match(ITEM_ID_PATTERN)?.[1] ?? null;
}

/**
 * Registra uma mensagem no índice. Mensagens mais novas substituem as antigas.
 * @param {object} message
 */
function track(message) {
	if (!isItemCard(message)) return;
	const itemId = getCardItemId(message);
	if (itemId) byItem.set(itemId, message.id);
	const authorId = message.author?.id;
	if (authorId) byAuthor.set(authorId, message.id);
}

/**
 * Monta o índice a partir da coleção de mensagens, na ordem em que foram criadas.
 * @param {Iterable<object>} messages
 */
export function rebuildItemCardIndex(messages = game.messages ?? []) {
	byItem = new Map();
	byAuthor = new Map();
	for (const message of messages) track(message);
}

/** Descarta o índice; a próxima consulta o reconstrói. */
export function resetItemCardIndex() {
	byItem = null;
	byAuthor = null;
}

/**
 * Resolve um id do índice para a mensagem, reconstruindo o índice se ele estiver
 * desatualizado (mensagem apagada ou editada sem passar pelos hooks).
 * @param {"item"|"author"} kind
 * @param {string} key
 * @param {{get: Function}} messages
 * @returns {object|null}
 */
function lookup(kind, key, messages) {
	if (!key || !messages) return null;
	if (!byItem) rebuildItemCardIndex(messages);
	const map = () => (kind === "item" ? byItem : byAuthor);
	const resolve = () => {
		const message = messages.get(map().get(key));
		if (!message || !isItemCard(message)) return null;
		if (kind === "item" && getCardItemId(message) !== key) return null;
		if (kind === "author" && message.author?.id !== key) return null;
		return message;
	};
	const found = resolve();
	if (found || !map().has(key)) return found;
	rebuildItemCardIndex(messages);
	return resolve();
}

/**
 * @param {string} itemId
 * @param {{get: Function}} [messages]
 * @returns {object|null} O card mais recente desse item.
 */
export function findLatestItemCard(itemId, messages = game.messages) {
	return lookup("item", itemId, messages);
}

/**
 * @param {string} userId
 * @param {{get: Function}} [messages]
 * @returns {object|null} O card de item mais recente criado por esse usuário.
 */
export function findLatestItemCardByAuthor(userId, messages = game.messages) {
	return lookup("author", userId, messages);
}

/** Mantém o índice atualizado com as mensagens criadas e apagadas. */
export function registerItemCardIndex() {
	Hooks.on("createChatMessage", (message) => {
		if (byItem) track(message);
	});
	Hooks.on("deleteChatMessage", (message) => {
		if (!byItem) return;
		const itemId = getCardItemId(message);
		const authorId = message.author?.id;
		if (byItem.get(itemId) === message.id || byAuthor.get(authorId) === message.id) resetItemCardIndex();
	});
}
