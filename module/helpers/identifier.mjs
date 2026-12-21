/**
 * Identificador estável a partir de um nome, como o `identifier` dos itens do DND5e:
 * sem acentos, em minúsculas, com hífens no lugar de espaços e pontuação.
 * Ex.: "Comandante de Campo" → "comandante-de-campo", "T.I." → "t-i".
 * @param {string} text
 * @returns {string}
 */
export function toIdentifier(text) {
	return String(text ?? "")
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "")
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "");
}
