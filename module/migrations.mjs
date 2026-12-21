/**
 * Migração de dados do mundo, no modelo do DND5e:
 * https://github.com/foundryvtt/dnd5e/blob/00c6def8b0cc06d4691480a6f142709832713ecd/module/migration.mjs
 *
 * Mudanças de caminho ficam em `module/migration/path-renames.mjs`; este arquivo só as grava.
 */

import {
	PATH_RENAMES,
	buildRenameUpdate,
	isNewerVersion,
	migrateEffectChanges,
	migrateMacroCommand,
	migrateSourcePaths,
	migrateTokenAttributes,
	renamesFor,
} from "./migration/path-renames.mjs";
import { LEGACY_CLASS_NAMES, LEGACY_IDENTITY_NAMES } from "./migration/legacy-values.mjs";
import { normalizeItemValues } from "./migration/item-values.mjs";
import { toIdentifier } from "./helpers/identifier.mjs";

export { LEGACY_CLASS_NAMES };

/** Textos antigos do agente e onde procurar o item que os substitui. */
const IDENTITY_FIELDS = Object.freeze([
	{ field: "class", type: "class", pack: "ordemparanormal.classes" },
	{ field: "origin", type: "origin", pack: "ordemparanormal.origins" },
	{ field: "trilha", type: "path", pack: "ordemparanormal.paths" },
]);

/**
 * @typedef {object} MigrationReport
 * @property {number} updated                          Documentos atualizados.
 * @property {{label: string, error: Error}[]} errors  Falhas, uma por documento.
 * @property {string[]} macros                         Macros cujo código foi alterado.
 * @property {{actor: string, added: string[], missing: string[]}[]} identity
 *   Agentes cujos textos antigos de classe, origem ou trilha foram trocados por itens.
 */

/**
 * Migra o mundo inteiro: atores, itens, macros, cenas (tokens) e compêndios do mundo.
 * A versão do mundo só é marcada como migrada se nada falhar.
 * @param {object} [options]
 * @param {boolean} [options.bypassVersionCheck=false]  Reaplica as migrações com portão de versão.
 * @returns {Promise<MigrationReport>}
 */
export async function migrateWorld({ bypassVersionCheck = false } = {}) {
	const gameVersion = game.system.version;
	const flags = { bypassVersionCheck };
	/** @type {MigrationReport} */
	const report = { updated: 0, errors: [], macros: [], identity: [] };
	_compendiumIndexes.clear();

	const actors = _withInvalid(game.actors);
	const items = _withInvalid(game.items);
	const macros = Array.from(game.macros ?? []);
	const scenes = Array.from(game.scenes ?? []);
	const packs = Array.from(game.packs ?? []).filter(
		(pack) => pack.metadata?.packageType === "world" && ["Actor", "Item"].includes(pack.documentName)
	);

	const progress = _createProgress(
		`Ordem Paranormal: migrando o mundo para a versão ${gameVersion}…`,
		actors.length + items.length + macros.length + scenes.length + packs.length
	);

	for (const [actor, valid] of actors) {
		await _attempt(report, `Ator ${actor.name}`, async () => {
			const raw = _rawSource("actors", actor.id);
			const migrated = valid ? actor.toObject() : raw;
			const updateData = await migrateActorData(actor, raw ?? migrated, {}, flags, { raw, migrated });
			const identity = valid ? await migrateLegacyIdentity(raw ?? migrated, actor) : null;
			return _updateActor(actor, updateData, identity, report, { enforceTypes: false, diff: valid, render: false });
		});
		progress.advance();
	}

	for (const [item, valid] of items) {
		await _attempt(report, `Item ${item.name}`, async () => {
			const raw = _rawSource("items", item.id);
			const migrated = valid ? item.toObject() : raw;
			const updateData = await migrateItemData(raw ?? migrated, flags, { raw, migrated, migrateImage: true });
			if (foundry.utils.isEmpty(updateData)) return false;
			await item.update(updateData, { enforceTypes: false, diff: valid, render: false });
			return true;
		});
		progress.advance();
	}

	for (const macro of macros) {
		await _attempt(report, `Macro ${macro.name}`, async () => {
			const updateData = migrateMacroData(macro);
			if (foundry.utils.isEmpty(updateData)) return false;
			await macro.update(updateData, { render: false });
			report.macros.push(macro.name);
			return true;
		});
		progress.advance();
	}

	for (const scene of scenes) {
		await _migrateScene(scene, flags, report);
		progress.advance();
	}

	for (const pack of packs) {
		await _migrateCompendium(pack, flags, report);
		progress.advance();
	}

	progress.finish();

	if (report.macros.length) {
		console.log("Ordem Paranormal | Macros com caminhos antigos atualizados:", report.macros);
	}
	if (report.identity.length) {
		console.log("Ordem Paranormal | Classe, origem e trilha antigas trocadas por itens:", report.identity);
		const missing = report.identity.filter((entry) => entry.missing.length);
		if (missing.length) {
			console.warn(
				"Ordem Paranormal | Sem item correspondente no compêndio (o campo ficou vazio):",
				missing.map(({ actor, missing }) => `${actor}: ${missing.join(", ")}`)
			);
		}
	}

	if (report.errors.length) {
		for (const { label, error } of report.errors) console.error(`Ordem Paranormal | Falha na migração: ${label}`, error);
		ui.notifications.error(
			`A migração para a versão ${gameVersion} terminou com ${report.errors.length} erro(s). ` +
				"Veja o console (F12); ela será tentada de novo na próxima vez que o mundo abrir.",
			{ permanent: true }
		);
		return report;
	}

	await game.settings.set("ordemparanormal", "systemMigrationVersion", gameVersion);
	ui.notifications.info(`Migração da versão ${gameVersion} está completa!`, { permanent: true });
	return report;
}

/* -------------------------------------------- */
/*  Documentos                                  */
/* -------------------------------------------- */

/**
 * Calcula a atualização de um ator.
 * @param {Actor|object} actor             O documento (usado para itens e efeitos quando faltam nos dados).
 * @param {object} actorData               Dados de origem do ator (o mais crus possível).
 * @param {object} [migrationData]         Reservado (compatível com a assinatura do DND5e).
 * @param {object} [flags]
 * @param {boolean} [flags.bypassVersionCheck]
 * @param {object} [options]
 * @param {object} [options.raw]           Dados como estão no banco, antes do `migrateData`.
 * @param {object} [options.migrated]      Dados depois do `migrateData` (`actor.toObject()`).
 * @returns {Promise<object>}              Atualização; vazia se não há o que mudar.
 */
export async function migrateActorData(actor, actorData, migrationData = {}, flags = {}, { raw, migrated } = {}) {
	const updateData = {};
	const system = actorData?.system ?? {};
	const version = actorData?._stats?.systemVersion;
	const needs = (target) => flags.bypassVersionCheck || isNewerVersion(target, version);

	// Grau de perícia como texto (< 6.9.2).
	for (const [key, skill] of Object.entries(system.skills ?? {})) {
		// O objeto inteiro: gravar só `degree.label` sobre um texto não funciona.
		if (typeof skill?.degree === "string") updateData[`system.skills.${key}.degree`] = { label: skill.degree, value: 0 };
	}

	// Caminhos renomeados.
	const type = actorData?.type ?? actor?.type;
	const renames = _pendingRenames("Actor", type, raw, version, flags);
	Object.assign(updateData, buildRenameUpdate(raw?.system ?? null, migrated?.system ?? system, renames));

	// Barras do token-protótipo e flags do Bar Brawl.
	const tokenUpdate = migrateTokenAttributes(actorData?.prototypeToken, renamesFor("Actor", type));
	for (const [key, value] of Object.entries(tokenUpdate)) updateData[`prototypeToken.${key}`] = value;

	// Itens dentro do ator.
	const itemUpdates = [];
	for (const itemData of _embedded(actorData?.items, actor?.items)) {
		const migratedItem = actor?.items?.get?.(itemData._id)?.toObject?.() ?? itemData;
		const itemUpdate = await migrateItemData(itemData, flags, {
			raw: raw ? itemData : undefined,
			migrated: migratedItem,
			migrateImage: needs("7.3.0"),
		});
		if (!foundry.utils.isEmpty(itemUpdate)) itemUpdates.push({ ...itemUpdate, _id: itemData._id });
	}
	if (itemUpdates.length) updateData.items = itemUpdates;

	// Efeitos do próprio ator.
	const effectUpdates = [];
	for (const effectData of _embedded(actorData?.effects, actor?.effects)) {
		const effectUpdate = migrateEffectData(effectData, renamesFor("Actor", type));
		if (!foundry.utils.isEmpty(effectUpdate)) effectUpdates.push({ ...effectUpdate, _id: effectData._id });
	}
	if (effectUpdates.length) updateData.effects = effectUpdates;

	return updateData;
}

/**
 * Troca os textos antigos de classe, origem e trilha do agente (`system.class`, `system.origin`,
 * `system.trilha`) pelo item do compêndio do sistema com o mesmo nome. Sem item correspondente, ou
 * se o agente já tem um item daquele tipo, o campo só fica vazio. Sem portão de versão: um campo
 * vazio não tem o que migrar, então rodar de novo não muda nada.
 * @param {object} actorData               Dados de origem do ator.
 * @param {Actor} [actor]                  O documento (para os itens, quando faltam nos dados).
 * @param {object} [options]
 * @param {Function} [options.lookup]      `(type, value, packId) => Promise<object|null>`; por padrão,
 *                                         procura nos compêndios do sistema.
 * @returns {Promise<{update: object, create: object[], added: string[], missing: string[]}>}
 */
export async function migrateLegacyIdentity(actorData, actor, { lookup = findCompendiumItem } = {}) {
	const result = { update: {}, create: [], added: [], missing: [] };
	if ((actorData?.type ?? actor?.type) !== "agent") return result;
	const system = actorData?.system ?? {};
	const items = _embedded(actorData?.items, actor?.items);
	for (const { field, type, pack } of IDENTITY_FIELDS) {
		const value = system[field];
		if (typeof value !== "string" || !value.trim()) continue;
		result.update[`system.${field}`] = "";
		if (items.some((item) => item?.type === type)) continue;
		const itemData = await lookup(type, value, pack);
		if (itemData) {
			result.create.push(itemData);
			result.added.push(itemData.name);
		} else {
			result.missing.push(`${field} "${value}"`);
		}
	}
	return result;
}

/** Índices dos compêndios já lidos nesta migração. */
const _compendiumIndexes = new Map();

/**
 * Procura num compêndio do sistema o item de um tipo pelo nome, aceitando a chave antiga das
 * listas de escolha (ex.: "comanDeCamp" → "Comandante de Campo") ou o próprio nome.
 * @param {string} type    "class", "origin" ou "path".
 * @param {string} value   Texto antigo gravado no ator.
 * @param {string} packId  Ex.: "ordemparanormal.classes".
 * @returns {Promise<object|null>}  Dados para criar o item no ator.
 */
export async function findCompendiumItem(type, value, packId) {
	const pack = game.packs?.get?.(packId);
	if (!pack) return null;
	if (!_compendiumIndexes.has(packId)) _compendiumIndexes.set(packId, await pack.getIndex({ fields: ["type"] }));
	const index = _compendiumIndexes.get(packId);
	const wanted = new Set(
		[LEGACY_IDENTITY_NAMES[type]?.[value], value].filter(Boolean).map((name) => toIdentifier(name))
	);
	const entry = Array.from(index ?? []).find((e) => (!e.type || e.type === type) && wanted.has(toIdentifier(e.name)));
	if (!entry) return null;
	const doc = await pack.getDocument(entry._id);
	if (!doc) return null;
	if (game.items?.fromCompendium) return game.items.fromCompendium(doc);
	const data = doc.toObject();
	delete data._id;
	return data;
}

/**
 * Calcula a atualização de um item (do mundo, de compêndio ou dentro de um ator).
 * @param {object} itemData                 Dados de origem do item.
 * @param {object} [flags]
 * @param {object} [options]
 * @param {object} [options.raw]            Dados como estão no banco, antes do `migrateData`.
 * @param {object} [options.migrated]       Dados depois do `migrateData`.
 * @param {boolean} [options.migrateImage]  Normaliza o caminho da imagem (7.3.0).
 * @returns {Promise<object>}
 */
export async function migrateItemData(itemData, flags = {}, { raw, migrated, migrateImage = false } = {}) {
	const updateData = {};
	if (migrateImage) await _migrateItemImage(itemData, updateData);

	const version = itemData?._stats?.systemVersion;
	const renames = _pendingRenames("Item", itemData?.type, raw, version, flags);
	Object.assign(updateData, buildRenameUpdate(raw?.system ?? null, migrated?.system ?? itemData?.system, renames));

	// Valores em formato antigo (crítico em texto, alcance com rótulo, categoria e custo em texto).
	const staged = structuredClone(raw?.system ?? itemData?.system ?? {});
	migrateSourcePaths(staged, renamesFor("Item", itemData?.type));
	for (const key of normalizeItemValues(itemData?.type, staged)) updateData[`system.${key}`] = staged[key];

	// Efeitos do item agem no ator que o carrega, cujo tipo não se sabe aqui.
	const effectUpdates = [];
	for (const effectData of itemData?.effects ?? []) {
		const effectUpdate = migrateEffectData(effectData, renamesFor("Actor", null));
		if (!foundry.utils.isEmpty(effectUpdate)) effectUpdates.push({ ...effectUpdate, _id: effectData._id });
	}
	if (effectUpdates.length) updateData.effects = effectUpdates;

	return updateData;
}

/**
 * Troca as chaves das mudanças de um efeito ativo.
 * No v14 as mudanças ficam em `system.changes`; no v13, em `changes`.
 * @param {object} effectData
 * @param {import("./migration/path-renames.mjs").PathRename[]} renames
 * @returns {object}
 */
export function migrateEffectData(effectData, renames) {
	const inSystem = Array.isArray(effectData?.system?.changes);
	const changes = inSystem ? effectData.system.changes : effectData?.changes;
	const migrated = migrateEffectChanges(changes, renames);
	if (!migrated) return {};
	return { [inSystem ? "system.changes" : "changes"]: migrated };
}

/**
 * Troca caminhos antigos no código de uma macro de script.
 * @param {Macro|object} macro
 * @returns {object}
 */
export function migrateMacroData(macro) {
	if (macro?.type !== "script") return {};
	const actorRenames = renamesFor("Actor", null);
	const actorFrom = new Set(actorRenames.map((r) => r.from));
	// Renomes de item com o mesmo caminho antigo de um renome de ator seriam ambíguos no texto.
	const itemRenames = renamesFor("Item", null).filter((r) => !actorFrom.has(r.from));
	const command = migrateMacroCommand(macro.command, [...actorRenames, ...itemRenames]);
	return command === null ? {} : { command };
}

/* -------------------------------------------- */
/*  Cenas e compêndios                          */
/* -------------------------------------------- */

/**
 * Barras dos tokens da cena e dados dos atores não vinculados (o delta de cada token).
 * @param {Scene} scene
 * @param {object} flags
 * @param {MigrationReport} report
 */
async function _migrateScene(scene, flags, report) {
	const rawScene = _rawSource("scenes", scene.id);
	const tokenUpdates = [];
	for (const token of scene.tokens ?? []) {
		const tokenUpdate = migrateTokenAttributes(token.toObject?.() ?? token, renamesFor("Actor", token.actor?.type));
		if (!foundry.utils.isEmpty(tokenUpdate)) tokenUpdates.push({ ...tokenUpdate, _id: token.id });

		const tokenActor = token.actor;
		if (!tokenActor || token.actorLink) continue;
		await _attempt(report, `Token ${token.name} na cena ${scene.name}`, async () => {
			const rawDelta = rawScene?.tokens?.find((t) => t._id === token.id)?.delta;
			const source = tokenActor.toObject();
			const updateData = await migrateActorData(tokenActor, source, {}, flags, {
				raw: rawDelta ? { ...rawDelta, type: tokenActor.type } : undefined,
				migrated: source,
			});
			// O protótipo pertence ao ator base, não ao token.
			for (const key of Object.keys(updateData)) if (key.startsWith("prototypeToken.")) delete updateData[key];
			if (foundry.utils.isEmpty(updateData)) return false;
			await tokenActor.update(updateData, { enforceTypes: false, diff: true, render: false });
			return true;
		});
	}
	if (tokenUpdates.length) {
		await _attempt(report, `Tokens da cena ${scene.name}`, async () => {
			await scene.updateEmbeddedDocuments("Token", tokenUpdates, { render: false });
			return true;
		});
	}
}

/**
 * Compêndio do mundo (desbloqueado durante a migração).
 * @param {CompendiumCollection} pack
 * @param {object} flags
 * @param {MigrationReport} report
 */
async function _migrateCompendium(pack, flags, report) {
	const wasLocked = pack.locked;
	await _attempt(report, `Compêndio ${pack.metadata.label ?? pack.collection}`, async () => {
		if (wasLocked) await pack.configure({ locked: false });
		try {
			const documents = await pack.getDocuments();
			for (const doc of documents) {
				await _attempt(report, `${doc.name} (${pack.collection})`, async () => {
					const source = doc.toObject();
					const options = { enforceTypes: false, diff: true, render: false };
					if (pack.documentName === "Actor") {
						const updateData = await migrateActorData(doc, source, {}, flags, { migrated: source });
						const identity = await migrateLegacyIdentity(source, doc);
						return _updateActor(doc, updateData, identity, report, options);
					}
					const updateData = await migrateItemData(source, flags, { migrated: source, migrateImage: true });
					if (foundry.utils.isEmpty(updateData)) return false;
					await doc.update(updateData, options);
					return true;
				});
			}
		} finally {
			if (wasLocked) await pack.configure({ locked: true });
		}
		return false;
	});
}

/* -------------------------------------------- */
/*  Utilitários                                 */
/* -------------------------------------------- */

/**
 * Grava a migração de um ator. Os itens de classe, origem e trilha são criados antes de limpar o
 * texto antigo, para que uma falha na criação não apague o valor.
 */
async function _updateActor(actor, updateData, identity, report, options) {
	let changed = false;
	if (identity?.create.length) {
		await actor.createEmbeddedDocuments("Item", identity.create, { render: false });
		changed = true;
	}
	if (identity && !foundry.utils.isEmpty(identity.update)) {
		Object.assign(updateData, identity.update);
		report.identity.push({ actor: actor.name, added: identity.added, missing: identity.missing });
	}
	if (foundry.utils.isEmpty(updateData)) return changed;
	await actor.update(updateData, options);
	return true;
}

/**
 * Renomes que ainda podem faltar num documento. Com os dados crus, a presença do caminho antigo
 * decide (ver `buildRenameUpdate`); sem eles, decide a versão gravada no documento.
 */
function _pendingRenames(documentName, type, raw, version, flags) {
	if (raw || flags.bypassVersionCheck) return renamesFor(documentName, type, { renames: PATH_RENAMES });
	return renamesFor(documentName, type, { sinceVersion: version ?? "0.0.0", renames: PATH_RENAMES });
}

/** Documentos válidos e inválidos de uma coleção do mundo, como pares `[documento, válido]`. */
function _withInvalid(collection) {
	if (!collection) return [];
	const valid = Array.from(collection, (doc) => [doc, true]);
	const invalidIds = Array.from(collection.invalidDocumentIds ?? []);
	return valid.concat(invalidIds.map((id) => [collection.getInvalid(id), false]));
}

/** Dados de origem como vieram do servidor, antes de qualquer `migrateData`. */
function _rawSource(collectionName, id) {
	return game.data?.[collectionName]?.find?.((d) => d._id === id);
}

/** Dados de documentos embutidos: os crus, se houver, senão os do documento. */
function _embedded(rawList, collection) {
	if (Array.isArray(rawList)) return rawList;
	return Array.from(collection ?? [], (doc) => doc.toObject?.() ?? doc);
}

/** Roda uma migração e registra o erro sem interromper as demais. */
async function _attempt(report, label, fn) {
	try {
		if (await fn()) report.updated += 1;
	} catch (error) {
		report.errors.push({ label, error });
	}
}

/** Barra de progresso (v13+); em versões sem ela, só a mensagem inicial aparece. */
function _createProgress(message, total) {
	let done = 0;
	const notification = ui.notifications?.info?.(message, { progress: true });
	const update = (pct) => notification?.update?.({ pct });
	return {
		advance() {
			done += 1;
			update(total ? done / total : 1);
		},
		finish() {
			update(1);
		},
	};
}

/**
 * Normaliza o caminho da imagem de um item (7.3.0).
 * @param {object} item        Dados do item (`img`, `type`).
 * @param {object} updateData  Recebe `img` se precisar mudar.
 */
async function _migrateItemImage(item, updateData) {
	const itemImg = item?.img;
	if (!itemImg || !itemImg.includes("media/icons/")) return;

	const removeAccents = (str) => str.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
	const findInEquipments = async (normalizedFileName) => {
		const subfolders = ["accessories", "ammunition", "explosives", "operational", "paranormal"];
		const basePath = "systems/ordemparanormal/media/icons/equipments";
		for (const folder of subfolders) {
			const testPath = `${basePath}/${folder}/${normalizedFileName}`;
			try {
				const response = await fetch(testPath, { method: "HEAD" });
				if (response.ok) return testPath;
			} catch (err) {
				console.error(`Erro ao verificar o arquivo ${testPath}:`, err);
			}
		}
		return null;
	};

	let newImg = itemImg;
	let isEquipmentItem = false;

	if (newImg.includes("general%20equipments") || newImg.includes("general equipments")) {
		if (item.type === "protection") {
			newImg = newImg.replace("general%20equipments", "protections").replace("general equipments", "protections");
		} else {
			isEquipmentItem = true;
		}
	}

	const parts = newImg.split("/");
	const fileName = parts[parts.length - 1];
	let decodedFileName = fileName;
	try {
		decodedFileName = decodeURIComponent(fileName);
	} catch {
		// Nome com "%" solto: usa como está.
	}
	const normalizedFileName = removeAccents(decodedFileName).toLowerCase().replace(/\s+/g, "-");

	if (isEquipmentItem) {
		const foundPath = await findInEquipments(normalizedFileName);
		newImg = foundPath ?? `systems/ordemparanormal/media/icons/equipments/${normalizedFileName}`;
	} else if (decodedFileName !== normalizedFileName) {
		parts[parts.length - 1] = normalizedFileName;
		newImg = parts.join("/");
	}

	if (newImg !== itemImg) updateData.img = newImg;
}
