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

const TEST_RENAME = Object.freeze({
	version: "99.0.0",
	documentName: "Actor",
	types: ["agent"],
	from: "quenchLegacyGoals",
	to: "goals",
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
								assert.equal(actor.system.goals, "<p>antigo</p>");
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
								actor.system.goals,
								"<p>novo</p>",
								"O Foundry não aplicou migrateData à atualização: traduzir as chaves em _preUpdate."
							);
						})
					);
				});

				it("o shim responde no caminho antigo", async () => {
					await withTestRename(() =>
						withActor({ name: "[Quench] Migração shim", type: "agent", system: { goals: "<p>x</p>" } }, async (actor) => {
							actor.reset();
							assert.equal(actor.system.quenchLegacyGoals, "<p>x</p>");
							assert.notInclude(Object.keys(actor.system), "quenchLegacyGoals");
						})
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

				it("o ator não recebe uma segunda classe, mas pode ser duplicado com a dele", async () => {
					const classData = { name: "[Quench] Classe", type: "class" };
					await withActor({ name: "[Quench] Item único", type: "agent", items: [classData] }, async (actor) => {
						assert.lengthOf(actor.itemTypes.class, 1, "a classe criada junto com o ator foi bloqueada");
						const created = await actor.createEmbeddedDocuments("Item", [classData]);
						assert.lengthOf(created, 0);
						assert.lengthOf(actor.itemTypes.class, 1);
					});
				});
			});
		},
		{ displayName: "OP | Migrations: Foundry behavior the path table relies on" }
	);
});
