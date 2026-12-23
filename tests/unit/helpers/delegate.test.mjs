import { describe, it, expect, vi } from "vitest";
import { delegate } from "../../../module/helpers/delegate.mjs";

/** Elemento falso com `closest` por classe e `contains` pela cadeia de pais. */
function el(className, parent = null) {
	const node = {
		className,
		parent,
		closest(selector) {
			for (let n = node; n; n = n.parent) if (selector === `.${n.className}`) return n;
			return null;
		},
		contains(other) {
			for (let n = other; n; n = n.parent) if (n === node) return true;
			return false;
		},
	};
	return node;
}

function makeRoot() {
	const root = el("root");
	const listeners = [];
	root.addEventListener = (type, listener, options) => listeners.push({ type, listener, options });
	root.fire = (type, target) => {
		const event = { type, target };
		for (const l of listeners) if (l.type === type) l.listener(event);
		return event;
	};
	root.listeners = listeners;
	return root;
}

describe("delegate", () => {
	it("chama o handler com o elemento que casa com o seletor", () => {
		const root = makeRoot();
		const button = el("button", el("row", root));
		const icon = el("icon", button);
		const handler = vi.fn();
		delegate(root, "click", ".button", handler);
		const event = root.fire("click", icon);
		expect(handler).toHaveBeenCalledExactlyOnceWith(event, button);
	});

	it("ignora cliques fora do seletor e elementos fora da raiz", () => {
		const root = makeRoot();
		const outsideButton = el("button", el("other"));
		const handler = vi.fn();
		delegate(root, "click", ".button", handler);
		root.fire("click", el("row", root));
		root.fire("click", outsideButton);
		expect(handler).not.toHaveBeenCalled();
	});

	it("repassa as opções do listener, como a fase de captura", () => {
		const root = makeRoot();
		delegate(root, "change", ".input", vi.fn(), { capture: true });
		expect(root.listeners[0].options).toEqual({ capture: true });
	});
});
