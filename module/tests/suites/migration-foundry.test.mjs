/**
 * Comportamento do Foundry de que a tabela de caminhos depende (issue #93, seção 5.4).
 * Rodar no v13 e no v14. Se o teste de atualização falhar, o Foundry não passa os dados de
 * `update()` pelo `migrateData`, e precisamos traduzir as chaves em `OrdemActor._preUpdate`
 * antes de renomear qualquer caminho.
 *
 * Prefixo das fixtures: "[Quench]".
 */
import { installBatchGuards, withActor } from "../helpers/fixtures.mjs";
import { PATH_RENAMES, deletionEntry } from "../../migration/path-renames.mjs";
import { findCompendiumItem } from "../../migrations.mjs";

const TEST_RENAME = Object.freeze({
	version: "99.0.0",
	documentName: "Actor",
	types: ["agent"],
	from: "quenchLegacyGoals",
	to: "details.goals",
});

/** Registra o renome de teste só durante `fn`. */
async function withTestRename(fn) {
	PATH_RENAMES.push(TEST_RENAME);
	try {
		return await fn();
	} finally {
		const index = PATH_RENAMES.indexOf(TEST_RENAME);
		if (index >= 0) PATH_RENAMES.splice(index, 1);
	}
}

Hooks.once("quenchReady", (quench) => {
	quench.registerBatch(
		"ordemparanormal.migration-foundry",
		(context) => {
			const { describe, it, assert } = context;
			installBatchGuards(context, { prefix: "[Quench]" });

			describe("tabela de caminhos no Foundry real", () => {
				it("migrateData traduz o caminho antigo ao criar o documento", async () => {
					await withTestRename(() =>
						withActor(
							{ name: "[Quench] Migração criar", type: "agent", system: { quenchLegacyGoals: "<p>antigo</p>" } },
							async (actor) => {
								assert.equal(actor.system.details.goals, "<p>antigo</p>");
								assert.notProperty(actor._source.system, "quenchLegacyGoals");
							}
						)
					);
				});

				it("atualização num caminho antigo chega ao caminho novo", async () => {
					await withTestRename(() =>
						withActor({ name: "[Quench] Migração atualizar", type: "agent" }, async (actor) => {
							await actor.update({ "system.quenchLegacyGoals": "<p>novo</p>" });
							assert.equal(
								actor.system.details.goals,
								"<p>novo</p>",
								"O Foundry não aplicou migrateData à atualização: traduzir as chaves em _preUpdate."
							);
						})
					);
				});

				it("o shim responde no caminho antigo", async () => {
					await withTestRename(() =>
						withActor(
							{ name: "[Quench] Migração shim", type: "agent", system: { details: { goals: "<p>x</p>" } } },
							async (actor) => {
								actor.reset();
								assert.equal(actor.system.quenchLegacyGoals, "<p>x</p>");
								assert.notInclude(Object.keys(actor.system), "quenchLegacyGoals");
							}
						)
					);
				});

				it("a sintaxe de remoção desta versão apaga a chave", async () => {
					await withActor({ name: "[Quench] Migração remover", type: "agent" }, async (actor) => {
						await actor.update({ "flags.ordemparanormal.quenchTemp": 1 });
						const [key, value] = deletionEntry("flags.ordemparanormal.quenchTemp");
						await actor.update({ [key]: value });
						assert.isUndefined(actor.getFlag("ordemparanormal", "quenchTemp"));
					});
				});

				it("um agente criado com os caminhos da 8.x fica com os da 9.0", async () => {
					const system = { PV: { value: 7, max: 9 }, desloc: { value: 6, bonus: 0 }, defense: { value: 12 } };
					await withActor({ name: "[Quench] Migração 8.x", type: "agent", system }, async (actor) => {
						const source = actor.toObject().system;
						assert.equal(source.attributes.hp.value, 7);
						assert.equal(source.attributes.movement.walk, 6);
						assert.equal(source.attributes.ac.value, 12);
						assert.notProperty(source, "PV");
						assert.notProperty(source, "desloc");
					});
				});

				it("atualizar system.PV.value (macro antiga) chega a attributes.hp", async () => {
					await withActor({ name: "[Quench] Migração PV", type: "agent" }, async (actor) => {
						await actor.update({ "system.PV.value": 3 });
						assert.equal(actor.system.attributes.hp.value, 3);
					});
				});

				it("as barras de token oferecem os recursos novos", () => {
					assert.includeMembers(CONFIG.Actor.trackableAttributes.agent.bar, ["attributes.hp", "attributes.san"]);
					assert.equal(game.system.primaryTokenAttribute, "attributes.hp");
				});

				it("o ator não recebe uma segunda classe, mas pode ser duplicado com a dele", async () => {
					const classData = { name: "[Quench] Classe", type: "class" };
					await withActor({ name: "[Quench] Item único", type: "agent", items: [classData] }, async (actor) => {
						assert.lengthOf(actor.itemTypes.class, 1, "a classe criada junto com o ator foi bloqueada");
						const created = await actor.createEmbeddedDocuments("Item", [classData]);
						assert.lengthOf(created, 0);
						assert.lengthOf(actor.itemTypes.class, 1);
					});
				});

				it("um item criado com a descrição e o equipado da 8.x fica com os caminhos da 9.0", async () => {
					const items = [
						{
							name: "[Quench] Faca antiga",
							type: "armament",
							system: { description: "<p>Faca</p>", chatDescription: "<p>Chat</p>", using: { state: false } },
						},
					];
					await withActor({ name: "[Quench] Item 8.x", type: "agent", items }, async (actor) => {
						const [item] = actor.items;
						assert.equal(item.system.description.value, "<p>Faca</p>");
						assert.equal(item.system.description.chat, "<p>Chat</p>");
						assert.isFalse(item.system.equipped);
						assert.notProperty(item._source.system, "using");
						assert.notProperty(item._source.system, "chatDescription");
					});
				});

				it("uma arma com o crítico e o alcance em texto fica com os valores normalizados", async () => {
					const items = [
						{
							name: "[Quench] Arma antiga",
							type: "armament",
							system: { critical: "19/x3", range: "Médio", category: "2" },
						},
					];
					await withActor({ name: "[Quench] Arma 8.x", type: "agent", items }, async (actor) => {
						const [item] = actor.items;
						assert.deepEqual(item.system.critical, { threshold: 19, multiplier: 3 });
						assert.equal(item.system.criticalLabel, "19/x3");
						assert.equal(item.system.range, "medium");
						assert.strictEqual(item.system.category, 2);
					});
				});

				it("details.class traz o identifier do item de classe", async () => {
					const items = [{ name: "Combatente", type: "class" }];
					await withActor({ name: "[Quench] Identificador", type: "agent", items }, async (actor) => {
						assert.equal(actor.system.details.class, "fighter");
						assert.equal(actor.system.details.path, "");
					});
				});

				it("os textos antigos de classe, origem e trilha acham o item nos compêndios do sistema", async () => {
					const fighter = await findCompendiumItem("class", "fighter", "ordemparanormal.classes");
					const path = await findCompendiumItem("path", "comanDeCamp", "ordemparanormal.paths");
					const origin = await findCompendiumItem("origin", "agenteDeSaude", "ordemparanormal.origins");
					assert.equal(fighter?.name, "Combatente");
					assert.equal(path?.name, "Comandante de Campo");
					assert.equal(origin?.name, "Agente de Saúde");
					assert.isNull(await findCompendiumItem("origin", "blaster", "ordemparanormal.origins"));
				});
			});
		},
		{ displayName: "OP | Migrations: Foundry behavior the path table relies on" }
	);
});
