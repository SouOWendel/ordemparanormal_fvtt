/**
 * Prepara um ator do sistema fora do Foundry, na mesma ordem do `ClientDocument#prepareData`:
 * `system.prepareBaseData`, `prepareBaseData` do documento, itens, `system.prepareDerivedData` e
 * `prepareDerivedData` do documento. Os mocks de `tests/setup/foundry-mocks.mjs` não aplicam os
 * valores iniciais do schema, então este helper os preenche antes de montar os DataModels.
 *
 * Efeitos ativos do ator e os transferidos pelos itens são aplicados entre a preparação dos itens e o
 * `system.prepareDerivedData`, como no `Actor#prepareEmbeddedDocuments`. As fórmulas com `@` são
 * resolvidas com o `getRollData` do próprio ator, como faz o `OrdemActor#applyActiveEffects`, e as
 * mudanças seguem as regras do Foundry (somar, multiplicar, substituir, maior ou menor valor).
 * Aceita o formato do v13 (`changes` com `mode`) e o do v14 (`system.changes` com `type`).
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

const MODES = { custom: 0, multiply: 1, add: 2, downgrade: 3, upgrade: 4, override: 5 };

/** Conta simples, como o `Roll.safeEval` do Foundry (o mock devolve só números). */
function evaluate(expression) {
	const text = String(expression).trim();
	if (!/^[\d+\-*/().\s]+$/.test(text)) return text;
	return Function(`"use strict"; return (${text});`)();
}

function castDelta(value, current) {
	if (typeof current === "number") return Number(value);
	if (typeof current === "string") return String(value);
	if (typeof value !== "string") return value;
	const number = Number(value);
	return value.trim() !== "" && Number.isFinite(number) ? number : value;
}

function applyChange(actor, { key, mode, value }) {
	if (!key || mode === MODES.custom) return;
	const current = foundry.utils.getProperty(actor, key);
	const delta = castDelta(value, current);
	let update;
	if (current === undefined || current === null) update = delta;
	else if (mode === MODES.add) update = Array.isArray(current) ? [...current, delta] : current + delta;
	else if (mode === MODES.multiply) update = current * delta;
	else if (mode === MODES.override) update = delta;
	else if (mode === MODES.upgrade) update = Math.max(current, delta);
	else if (mode === MODES.downgrade) update = Math.min(current, delta);
	else return;
	foundry.utils.setProperty(actor, key, update);
}

/** Efeitos que valem para o ator: os dele e os dos itens com `transfer`, sem os desativados. */
export function applicableEffects(actorData) {
	const own = actorData.effects ?? [];
	const fromItems = (actorData.items ?? []).flatMap((i) => (i.effects ?? []).filter((e) => e.transfer !== false));
	return [...own, ...fromItems]
		.filter((e) => !e.disabled)
		.map((e) => ({
			name: e.name,
			changes: (e.changes?.length ? e.changes : e.system?.changes ?? []).map((c) => {
				const mode = c.mode ?? MODES[c.type] ?? MODES.add;
				return { key: c.key, mode, value: c.value, priority: c.priority ?? mode * 10 };
			}),
		}));
}

function applyEffects(actor, effects) {
	const rollData = actor.getRollData();
	const changes = effects.flatMap((e) => e.changes).sort((a, b) => a.priority - b.priority);
	for (const change of changes) {
		if (typeof change.value === "string" && change.value.includes("@")) {
			change.value = evaluate(Roll.replaceFormulaData(change.value, rollData));
		}
	}
	actor.system.prepareEmbeddedData?.();
	for (const change of changes) applyChange(actor, change);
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
	applyEffects(actor, applicableEffects(actorData));
	actor.system.prepareDerivedData?.();
	actor.prepareDerivedData();
	return actor;
}
