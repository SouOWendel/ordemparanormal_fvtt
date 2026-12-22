/**
 * Delegação de eventos.
 *
 * Em vez de ligar um listener em cada botão, linha ou campo a cada renderização, a
 * ficha liga um só listener no seu elemento raiz, que sobrevive às renderizações das
 * partes. O custo deixa de crescer com o número de itens do ator.
 */

/**
 * Liga `handler` aos eventos `type` dos descendentes de `root` que casam com `selector`.
 * O handler recebe o evento e o elemento encontrado, que faz o papel do antigo
 * `event.currentTarget` (que agora é a raiz).
 *
 * Use `{ capture: true }` para eventos que não sobem na árvore (como o `change` que
 * `_onAdjustInput` dispara) ou que precisam rodar antes dos listeners do formulário.
 * @param {HTMLElement} root
 * @param {string} type
 * @param {string} selector
 * @param {(event: Event, target: HTMLElement) => any} handler
 * @param {AddEventListenerOptions} [options]
 */
export function delegate(root, type, selector, handler, options) {
	root.addEventListener(
		type,
		(event) => {
			const target = event.target?.closest?.(selector);
			if (!target || !root.contains(target)) return;
			handler(event, target);
		},
		options
	);
}
