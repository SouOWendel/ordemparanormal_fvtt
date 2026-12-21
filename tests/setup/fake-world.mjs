/**
 * Monta um `game` falso a partir dos dados crus de `tests/fixtures/legacy-world.mjs`, para
 * rodar o `migrateWorld` de verdade fora do Foundry.
 *
 * - `game.data.*` guarda os dados crus (como o servidor entrega);
 * - `toObject()` devolve os dados depois do `migrateData` real dos DataModels do sistema;
 * - `update()` aplica a atualização aos dados crus, como o banco faria, e registra a chamada.
 */
import { vi } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import * as dataModels from "../../module/data/_module.mjs";

const PACK_SOURCE = new URL("../../packs/_source/", import.meta.url).pathname;

/** Documentos de um compêndio do sistema, lidos de `packs/_source/<name>` (sem as pastas). */
export function loadSystemPack(name) {
	const docs = [];
	const walk = (dir) => {
		for (const entry of readdirSync(dir, { withFileTypes: true })) {
			const path = join(dir, entry.name);
			if (entry.isDirectory()) walk(path);
			else if (entry.name.endsWith(".json") && entry.name !== "_folder.json") {
				docs.push(JSON.parse(readFileSync(path, "utf8")));
			}
		}
	};
	walk(join(PACK_SOURCE, name));
	return docs;
}

/** Compêndio do sistema só para leitura, como o `migrateWorld` o usa. */
function fakeSystemPack(name) {
	const docs = loadSystemPack(name);
	const collection = `ordemparanormal.${name}`;
	return {
		id: collection,
		collection,
		documentName: "Item",
		metadata: { packageType: "system", label: name },
		getIndex: vi.fn(async () => docs.map(({ _id, name: docName, type }) => ({ _id, name: docName, type }))),
		getDocument: vi.fn(async (id) => {
			const doc = docs.find((d) => d._id === id);
			return doc && { ...fakeDocument(structuredClone(doc), "Item"), uuid: `Compendium.${collection}.Item.${id}` };
		}),
	};
}

const MODELS = {
	Actor: { agent: dataModels.AgentData, threat: dataModels.ThreatData },
	Item: {
		armament: dataModels.ArmamentData,
		generalEquipment: dataModels.GeneralEquipmentData,
		protection: dataModels.ProtectionData,
		ability: dataModels.AbilityData,
		ritual: dataModels.RitualData,
		origin: dataModels.OriginData,
		path: dataModels.PathData,
		class: dataModels.ClassData,
	},
};

/** `system` depois do `migrateData` do DataModel do tipo. */
export function migratedSystem(documentName, type, system) {
	const model = MODELS[documentName]?.[type];
	const copy = structuredClone(system ?? {});
	return model ? model.migrateData(copy) : copy;
}

/** Aplica uma atualização com chaves pontuadas, `-=chave` e listas embutidas, como o banco. */
export function applyUpdate(target, update) {
	for (const [key, value] of Object.entries(update)) {
		if (key === "items" || key === "effects") {
			for (const change of value) {
				const embedded = target[key]?.find((e) => e._id === change._id);
				if (embedded) applyUpdate(embedded, Object.fromEntries(Object.entries(change).filter(([k]) => k !== "_id")));
			}
			continue;
		}
		const parts = key.split(".");
		const leaf = parts.pop();
		let current = target;
		for (const part of parts) {
			current[part] ??= {};
			current = current[part];
		}
		if (leaf.startsWith("-=")) delete current[leaf.slice(2)];
		else current[leaf] = structuredClone(value);
	}
}

class FakeCollection extends Array {
	get(id) {
		return this.find((doc) => doc.id === id);
	}
	get size() {
		return this.length;
	}
	get invalidDocumentIds() {
		return new Set();
	}
}

function fakeEmbedded(raw, documentName, parentType) {
	return {
		id: raw._id,
		name: raw.name,
		type: raw.type,
		toObject: () => ({
			...structuredClone(raw),
			system: documentName ? migratedSystem(documentName, raw.type ?? parentType, raw.system) : raw.system,
		}),
	};
}

function fakeDocument(raw, documentName, { failUpdate = false } = {}) {
	const doc = {
		id: raw._id,
		name: raw.name,
		type: raw.type,
		_stats: raw._stats,
		raw,
		updates: [],
		get items() {
			return FakeCollection.from(raw.items ?? [], (i) => fakeEmbedded(i, "Item"));
		},
		get effects() {
			return FakeCollection.from(raw.effects ?? [], (e) => fakeEmbedded(e));
		},
		toObject: () => {
			const copy = structuredClone(raw);
			if (documentName === "Actor" || documentName === "Item") {
				copy.system = migratedSystem(documentName, raw.type, raw.system);
			}
			copy.items = (raw.items ?? []).map((i) => ({
				...structuredClone(i),
				system: migratedSystem("Item", i.type, i.system),
			}));
			return copy;
		},
		createEmbeddedDocuments: vi.fn(async (name, list) => {
			if (failUpdate) throw new Error(`Falha simulada em ${raw.name}`);
			const key = name === "Item" ? "items" : "effects";
			raw[key] ??= [];
			for (const data of list)
				raw[key].push({ ...structuredClone(data), _id: `criado${raw[key].length}`.padEnd(16, "0") });
			return list;
		}),
		update: vi.fn(async (update) => {
			if (failUpdate) throw new Error(`Falha simulada em ${raw.name}`);
			doc.updates.push(update);
			applyUpdate(raw, update);
			return doc;
		}),
	};
	return doc;
}

/**
 * @param {object} fixtures                  Dados crus (ver `legacy-world.mjs`).
 * @param {object} [options]
 * @param {string[]} [options.failActors]    Ids de atores cuja atualização falha.
 * @param {object[]} [options.packActors]    Atores de um compêndio do mundo (trancado).
 * @returns {object}                         O `game` falso e atalhos para inspeção.
 */
export function buildFakeWorld(fixtures, { failActors = [], packActors = [] } = {}) {
	const raw = structuredClone(fixtures);
	const actors = FakeCollection.from(raw.actors ?? [], (a) =>
		fakeDocument(a, "Actor", { failUpdate: failActors.includes(a._id) })
	);
	const items = FakeCollection.from(raw.items ?? [], (i) => fakeDocument(i, "Item"));
	// Como `WorldCollection#fromCompendium`: sem `_id` e com a origem anotada.
	items.fromCompendium = (doc) => {
		const data = doc.toObject();
		delete data._id;
		return { ...data, _stats: { ...data._stats, compendiumSource: doc.uuid } };
	};
	const macros = FakeCollection.from(raw.macros ?? [], (m) =>
		Object.defineProperty(fakeDocument(m, "Macro"), "command", { get: () => m.command })
	);

	const scenes = FakeCollection.from(raw.scenes ?? [], (sceneRaw) => {
		const tokens = FakeCollection.from(sceneRaw.tokens, (tokenRaw) => {
			const base = actors.get(tokenRaw.actorId);
			const tokenActor = tokenRaw.actorLink
				? base
				: fakeDocument(
						{
							...structuredClone(base?.raw ?? {}),
							system: foundryMerge(structuredClone(base?.raw.system ?? {}), tokenRaw.delta?.system ?? {}),
						},
						"Actor"
				  );
			if (!tokenRaw.actorLink) {
				// Como no Foundry, a atualização de um ator não vinculado vai para o delta do token.
				const applyToActor = tokenActor.update.getMockImplementation();
				tokenActor.update.mockImplementation(async (update) => {
					applyUpdate((tokenRaw.delta ??= {}), update);
					return applyToActor(update);
				});
			}
			return {
				id: tokenRaw._id,
				name: tokenRaw.name,
				actorLink: tokenRaw.actorLink,
				actor: tokenActor,
				toObject: () => structuredClone(tokenRaw),
			};
		});
		const scene = {
			...fakeDocument(sceneRaw, "Scene"),
			tokens,
			updateEmbeddedDocuments: vi.fn(async (name, updates) => {
				for (const update of updates) {
					const tokenRaw = sceneRaw.tokens.find((t) => t._id === update._id);
					applyUpdate(tokenRaw, Object.fromEntries(Object.entries(update).filter(([k]) => k !== "_id")));
				}
			}),
		};
		return scene;
	});

	const packDocs = FakeCollection.from(structuredClone(packActors), (a) => fakeDocument(a, "Actor"));
	const pack = {
		id: "world.agentes",
		collection: "world.agentes",
		documentName: "Actor",
		locked: true,
		metadata: { packageType: "world", label: "Agentes" },
		configure: vi.fn(async ({ locked }) => {
			pack.locked = locked;
		}),
		getDocuments: vi.fn(async () => packDocs),
	};

	const game = {
		data: { actors: raw.actors ?? [], items: raw.items ?? [], scenes: raw.scenes ?? [] },
		actors,
		items,
		macros,
		scenes,
		packs: FakeCollection.from([
			...(packActors.length ? [pack] : []),
			...["classes", "origins", "paths"].map(fakeSystemPack),
		]),
	};
	return { game, raw, pack, packDocs };
}

function foundryMerge(target, source) {
	for (const [key, value] of Object.entries(source)) {
		if (value && typeof value === "object" && !Array.isArray(value)) target[key] = foundryMerge(target[key] ?? {}, value);
		else target[key] = value;
	}
	return target;
}
