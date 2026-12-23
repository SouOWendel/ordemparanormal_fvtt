import { describe, it, expect, vi, afterEach } from "vitest";
import { rejectDuplicateSingleton } from "../../../module/data/items/singleton.mjs";
import { ClassData } from "../../../module/data/items/class-data.mjs";
import { OriginData } from "../../../module/data/items/origin-data.mjs";
import { PathData } from "../../../module/data/items/path-data.mjs";
import { ArmamentData } from "../../../module/data/items/armament-data.mjs";

/** Monta um data model ligado a um item e, opcionalmente, a um ator. */
function makeModel(Model, type, actorItems = null) {
	const actor = actorItems ? { itemTypes: { [type]: actorItems } } : null;
	return new Model({}, { parent: { type, actor } });
}

describe("rejectDuplicateSingleton", () => {
	afterEach(() => vi.restoreAllMocks());

	it("cancela a criação quando o ator já tem um item do mesmo tipo", () => {
		const error = vi.spyOn(ui.notifications, "error");
		const model = makeModel(ClassData, "class", [{ id: "existing" }]);
		expect(rejectDuplicateSingleton(model)).toBe(false);
		expect(error).toHaveBeenCalledOnce();
	});

	it("permite o primeiro item do tipo", () => {
		expect(rejectDuplicateSingleton(makeModel(OriginData, "origin", []))).toBeUndefined();
	});

	it("permite itens fora de um ator", () => {
		expect(rejectDuplicateSingleton(makeModel(PathData, "path"))).toBeUndefined();
	});

	it("ignora tipos que não são singleton", () => {
		expect(rejectDuplicateSingleton(makeModel(ArmamentData, "armament", [{ id: "a" }]))).toBeUndefined();
	});
});

describe("_preCreate dos itens singleton", () => {
	for (const [Model, type] of [
		[ClassData, "class"],
		[OriginData, "origin"],
		[PathData, "path"],
	]) {
		it(`${Model.name} bloqueia um segundo item`, async () => {
			const model = makeModel(Model, type, [{ id: "existing" }]);
			expect(await model._preCreate({}, {}, {})).toBe(false);
		});

		it(`${Model.name} aceita o primeiro item`, async () => {
			const model = makeModel(Model, type, []);
			expect(await model._preCreate({}, {}, {})).not.toBe(false);
		});
	}
});
