import { describe, it, expect, beforeEach } from "vitest";
import {
	findLatestItemCard,
	findLatestItemCardByAuthor,
	rebuildItemCardIndex,
	resetItemCardIndex,
	isItemCard,
	getCardItemId,
} from "../../../module/helpers/item-card-index.mjs";

/** Coleção mínima com a mesma interface que `game.messages` usa aqui. */
function makeMessages(list) {
	return {
		list,
		get(id) {
			return this.list.find((m) => m.id === id);
		},
		[Symbol.iterator]() {
			return this.list[Symbol.iterator]();
		},
	};
}

const card = (id, itemId, authorId) => ({
	id,
	author: { id: authorId },
	content: `<div class="ordemparanormal chat-card item-card" data-item-id="${itemId}"></div>`,
});
const text = (id, authorId) => ({ id, author: { id: authorId }, content: "<p>oi</p>" });

describe("item card index", () => {
	beforeEach(() => resetItemCardIndex());

	it("reconhece cards e extrai o id do item", () => {
		expect(isItemCard(card("m1", "i1", "u1"))).toBe(true);
		expect(isItemCard(text("m2", "u1"))).toBe(false);
		expect(getCardItemId(card("m1", "i1", "u1"))).toBe("i1");
	});

	it("acha o card mais recente de um item e de um autor", () => {
		const messages = makeMessages([
			card("m1", "i1", "u1"),
			card("m2", "i2", "u2"),
			card("m3", "i1", "u2"),
			text("m4", "u1"),
		]);
		expect(findLatestItemCard("i1", messages).id).toBe("m3");
		expect(findLatestItemCardByAuthor("u1", messages).id).toBe("m1");
		expect(findLatestItemCardByAuthor("u2", messages).id).toBe("m3");
		expect(findLatestItemCard("ausente", messages)).toBeNull();
	});

	it("reconstrói o índice quando o card guardado foi apagado", () => {
		const messages = makeMessages([card("m1", "i1", "u1"), card("m2", "i1", "u1")]);
		rebuildItemCardIndex(messages);
		messages.list.pop();
		expect(findLatestItemCard("i1", messages).id).toBe("m1");
		expect(findLatestItemCardByAuthor("u1", messages).id).toBe("m1");
	});

	it("não varre a coleção de novo a cada consulta", () => {
		let scans = 0;
		const messages = makeMessages([card("m1", "i1", "u1")]);
		const iterate = messages[Symbol.iterator];
		messages[Symbol.iterator] = function () {
			scans++;
			return iterate.call(this);
		};
		for (let i = 0; i < 5; i++) findLatestItemCard("i1", messages);
		expect(scans).toBe(1);
	});
});
