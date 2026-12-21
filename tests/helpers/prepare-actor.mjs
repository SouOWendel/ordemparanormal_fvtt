/**
 * Prepara um ator do sistema fora do Foundry, na mesma ordem do `ClientDocument#prepareData`:
 * `system.prepareBaseData`, `prepareBaseData` do documento, itens, `system.prepareDerivedData` e
 * `prepareDerivedData` do documento. Os mocks de `tests/setup/foundry-mocks.mjs` não aplicam os
 * valores iniciais do schema, então este helper os preenche antes de montar os DataModels.
 *
 * Efeitos ativos não são aplicados: o instantâneo compara só o que vem dos dados e dos itens.
 *
 * Este arquivo não depende dos caminhos do `system` e também roda no código antigo, para gerar
 * `tests/fixtures/actor-snapshots.json` (ver `tests/unit/migration/actor-snapshot.test.mjs`).
 */
import * as dataModels from "../../module/data/_module.mjs";
import { OrdemActor } from "../../module/documents/actor.mjs";

const ACTOR_MODELS = { agent: dataModels.AgentData, threat: dataModels.ThreatData };
const ITEM_MODELS = {
	armament: dataModels.ArmamentData,
	generalEquipment: dataModels.GeneralEquipmentData,
	protection: dataModels.ProtectionData,
	ability: dataModels.AbilityData,
	ritual: dataModels.RitualData,
	origin: dataModels.OriginData,
	path: dataModels.PathData,
	class: dataModels.ClassData,
};

function initialOf(field) {
	const value = typeof field.initial === "function" ? field.initial() : field.initial;
	return value && typeof value === "object" ? structuredClone(value) : value;
}

/** Preenche, sem sobrescrever, os valores que faltam com o `initial` de cada campo do schema. */
export function fillDefaults(schema, data = {}) {
	const out = data && typeof data === "object" ? data : {};
	for (const [key, field] of Object.entries(schema ?? {})) {
		if (field?.fields) out[key] = fillDefaults(field.fields, out[key] ?? {});
		else if (out[key] === undefined || out[key] === null) {
			const initial = initialOf(field ?? {});
			if (initial !== undefined) out[key] = initial;
		}
	}
	return out;
}

function buildSystem(model, system, parent) {
	if (!model) return structuredClone(system ?? {});
	const source = model.migrateData(structuredClone(system ?? {}));
	return new model(fillDefaults(model.defineSchema(), source), { parent });
}

/**
 * @param {object} actorData  Dados crus do ator (`{name, type, system, items}`).
 * @returns {OrdemActor}      O ator preparado.
 */
export function prepareActor(actorData) {
	const actor = Object.create(OrdemActor.prototype);
	Object.assign(actor, { name: actorData.name, type: actorData.type, flags: actorData.flags ?? {} });
	actor.items = (actorData.items ?? []).map((data) => {
		const item = { _id: data._id, name: data.name, type: data.type, parent: actor, actor };
		item.system = buildSystem(ITEM_MODELS[data.type], data.system, item);
		return item;
	});
	const itemTypes = {};
	for (const type of [...Object.keys(ITEM_MODELS), "ammunition"]) itemTypes[type] = [];
	for (const item of actor.items) (itemTypes[item.type] ??= []).push(item);
	Object.defineProperty(actor, "itemTypes", { value: itemTypes });

	actor.system = buildSystem(ACTOR_MODELS[actorData.type], actorData.system, actor);
	actor.system.prepareBaseData?.();
	actor.prepareBaseData();
	for (const item of actor.items) {
		item.system.prepareBaseData?.();
		item.system.prepareDerivedData?.();
	}
	actor.system.prepareDerivedData?.();
	actor.prepareDerivedData();
	return actor;
}
