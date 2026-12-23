import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import registerHooks from "../../../module/hooks.mjs";
import { OrdemItem } from "../../../module/documents/item.mjs";

/** Documento falso: só o `body` importa, porque é onde o listener delegado fica. */
function makeDocument() {
	const listeners = new Set();
	const body = {
		addEventListener: (_type, listener) => listeners.add(listener),
		removeEventListener: (_type, listener) => listeners.delete(listener),
	};
	return { body, listeners };
}

function makeMessageView(action, { doc = makeDocument(), messageId = "weapon-card", cardClass = "item-card" } = {}) {
	const root = { dataset: { messageId }, ownerDocument: doc };
	const card = {
		dataset: { itemId: "weapon" },
		classList: { contains: (name) => name === cardClass },
		closest: (selector) => (selector === ".message" ? root : null),
	};
	const button = {
		dataset: { action },
		disabled: false,
		closest: (selector) => (selector === ".chat-card" ? card : button),
	};
	const icon = { closest: (selector) => button.closest(selector) };
	return {
		root,
		button,
		icon,
		doc,
		click(target = button) {
			const event = { target, preventDefault: vi.fn() };
			for (const listener of doc.listeners) listener(event);
			return event;
		},
	};
}

function render(view) {
	for (const listener of Hooks._hooks.renderChatMessageHTML ?? []) listener({}, view.root);
}

describe("item card actions on rendered messages", () => {
	let weapon;
	let message;
	let savedHooks;
	let savedMessages;

	beforeEach(() => {
		savedHooks = Hooks._hooks;
		savedMessages = game.messages;
		Hooks._hooks = {};
		registerHooks();
		weapon = {
			rollAttack: vi.fn().mockResolvedValue({ criticalStatus: false, hitResult: null }),
			rollDamage: vi.fn().mockResolvedValue({}),
			rollVolleyDamage: vi.fn().mockResolvedValue({}),
		};
		message = { getFlag: vi.fn(), setFlag: vi.fn().mockResolvedValue({}) };
		game.messages = new Map([["weapon-card", message]]);
		vi.spyOn(OrdemItem, "_getChatCardActor").mockResolvedValue({ items: new Map([["weapon", weapon]]) });
	});

	afterEach(() => {
		vi.restoreAllMocks();
		Hooks._hooks = savedHooks;
		game.messages = savedMessages;
	});

	it("handles the attack action of every message in the same document", async () => {
		const doc = makeDocument();
		const chat = makeMessageView("attack", { doc });
		const popup = makeMessageView("attack", { doc });
		render(chat);
		render(popup);
		const popupClick = popup.click();
		await vi.waitFor(() => expect(weapon.rollAttack).toHaveBeenCalledTimes(1));
		expect(weapon.rollAttack).toHaveBeenLastCalledWith({ event: popupClick });
		chat.click();
		await vi.waitFor(() => expect(weapon.rollAttack).toHaveBeenCalledTimes(2));
	});

	it("uses native damage when clicking the icon inside the button", async () => {
		const view = makeMessageView("damage");
		render(view);
		const event = view.click(view.icon);
		await vi.waitFor(() => expect(weapon.rollDamage).toHaveBeenCalledTimes(1));
		expect(weapon.rollDamage).toHaveBeenCalledWith(expect.objectContaining({ event }));
		expect(view.button.disabled).toBe(false);
	});

	it("preserves native volley damage and the persisted attack results", async () => {
		const attacks = [{ hit: true, isCritical: true, targetUuid: "Actor.target" }];
		message.getFlag.mockImplementation((_scope, key) => (key === "hitResult" ? { attackResults: attacks } : undefined));
		const view = makeMessageView("damage");
		render(view);
		const event = view.click();
		await vi.waitFor(() => expect(weapon.rollVolleyDamage).toHaveBeenCalledExactlyOnceWith(attacks, { event }));
		expect(weapon.rollDamage).not.toHaveBeenCalled();
	});

	it("keeps a single listener per document however many messages render", async () => {
		const doc = makeDocument();
		const views = Array.from({ length: 5 }, () => makeMessageView("attack", { doc }));
		for (const view of views) {
			render(view);
			render(view);
		}
		const wrappedAction = vi.spyOn(OrdemItem, "_onChatCardAction");
		views[2].click();
		await vi.waitFor(() => expect(weapon.rollAttack).toHaveBeenCalledTimes(1));
		expect(doc.listeners.size).toBe(1);
		expect(wrappedAction).toHaveBeenCalledTimes(1);
		expect(Hooks._hooks.renderChatLog).toBeUndefined();
		expect(Hooks._hooks.renderChatPopout).toBeUndefined();
	});

	it("wires messages rendered in a detached window's document", async () => {
		const main = makeMessageView("attack");
		const detached = makeMessageView("attack");
		render(main);
		render(detached);
		expect(main.doc.listeners.size).toBe(1);
		expect(detached.doc.listeners.size).toBe(1);
		detached.click();
		await vi.waitFor(() => expect(weapon.rollAttack).toHaveBeenCalledTimes(1));
	});

	it.each(["dt-card", "oposto-request"])("leaves %s to its command handler", (cardClass) => {
		const view = makeMessageView("rollDT", { cardClass });
		render(view);
		const action = vi.spyOn(OrdemItem, "_onChatCardAction");
		view.click();
		expect(view.doc.listeners.size).toBe(1);
		expect(action).not.toHaveBeenCalled();
	});
});
