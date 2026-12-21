/**
 * Comparação antes e depois da migração (#91): o que o jogador vê na ficha precisa ser igual.
 *
 * `tests/fixtures/actor-snapshots.json` foi gerado com o código do fim da Fase 0 (commit ce47557),
 * que ainda usa os caminhos antigos, a partir dos mesmos atores: o mundo simulado de
 * `tests/fixtures/legacy-world.mjs` e os compêndios de atores e ameaças daquele commit. Aqui os
 * mesmos atores passam pela migração atual e pela preparação atual, e o resultado é comparado.
 *
 * Para gerar de novo: crie um worktree em ce47557, copie `tests/helpers/prepare-actor.mjs` e o
 * fixture atual para ele e rode lá um teste que grave `snapshot()` com os caminhos antigos.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { prepareActor } from "../../helpers/prepare-actor.mjs";
import { LEGACY_ACTORS } from "../../fixtures/legacy-world.mjs";
import { buildFakeWorld } from "../../setup/fake-world.mjs";
import { migrateWorld } from "../../../module/migrations.mjs";

const GOLDEN = JSON.parse(readFileSync(new URL("../../fixtures/actor-snapshots.json", import.meta.url), "utf8")).actors;
const BEFORE_COMMIT = "ce47557";

const pool = (r) => r && { value: r.value, max: r.max };

function snapshot(actor) {
	const s = actor.system;
	const agent = actor.type === "agent";
	const out = {
		hp: pool(s.attributes.hp),
		ac: { value: s.attributes.ac?.value ?? null, dodge: agent ? s.attributes.ac?.dodge : null },
		movement: s.attributes.movement?.walk,
		abilities: Object.fromEntries(["dex", "int", "pre", "str", "vit"].map((k) => [k, s.abilities[k]?.value])),
		skills: Object.fromEntries(Object.entries(s.skills ?? {}).map(([k, v]) => [k, v.total ?? null])),
	};
	if (agent) {
		Object.assign(out, {
			pe: pool(s.attributes.pe),
			san: pool(s.attributes.san),
			pd: pool(s.attributes.pd),
			perRound: { pe: s.attributes.pe.perRound ?? null, pd: s.attributes.pd.perRound ?? null },
			spaces: { value: s.attributes.encumbrance.value, max: s.attributes.encumbrance.max },
			ritualDC: s.attributes.ritual.dc,
			nex: s.details.nex?.value,
		});
	} else {
		Object.assign(out, { vd: s.details.vd?.value, dt: s.disturbingPresence?.dt });
	}
	out.weapons = actor.items
		.filter((i) => i.type === "armament")
		.map((i) => {
			const f = i.system.formulas ?? {};
			return {
				name: i.name,
				equipped: i.system.equipped ?? null,
				attack: { ability: f.attack?.attr ?? "", skill: f.attack?.skill ?? "", bonus: f.attack?.bonus ?? 0 },
				damage: { formula: f.damage?.formula ?? "", ability: f.damage?.attr ?? "", type: f.damage?.type ?? "" },
				critical: { threshold: i.system.critical.threshold, multiplier: i.system.critical.multiplier },
			};
		});
	return out;
}

/**
 * Mudanças intencionais, aplicadas ao instantâneo de antes:
 * - Fase 1: `defense.bonus` e `desloc.bonus` estavam no schema, mas nenhum código os somava.
 *   Agora `attributes.ac.bonus` e `attributes.movement.bonus` são somados.
 */
function withIntentionalChanges(raw, before) {
	const expected = structuredClone(before);
	if (raw.type === "agent") {
		const acBonus = Number(raw.system?.defense?.bonus) || 0;
		expected.ac.value += acBonus;
		expected.ac.dodge += acBonus;
		expected.movement += Number(raw.system?.desloc?.bonus) || 0;
	}
	return expected;
}

/** Atores dos compêndios no commit de antes, lidos do git (os arquivos atuais já foram migrados). */
function packActorsAt(commit, name) {
	const git = (...args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
	return git("ls-tree", "--name-only", `${commit}:packs/_source/${name}`)
		.split("\n")
		.filter((f) => f.endsWith(".json"))
		.map((f) => JSON.parse(git("show", `${commit}:packs/_source/${name}/${f}`)));
}

function hasCommit(commit) {
	try {
		execFileSync("git", ["cat-file", "-e", `${commit}^{commit}`], { stdio: "ignore" });
		return true;
	} catch {
		return false;
	}
}

describe("actor snapshot before and after the migration", () => {
	for (const actor of LEGACY_ACTORS) {
		it(`legacy world: ${actor.name}`, () => {
			const { name, ...before } = GOLDEN[`legacy-world/${actor._id}`];
			expect(snapshot(prepareActor(structuredClone(actor))), name).toEqual(withIntentionalChanges(actor, before));
		});
	}

	describe.runIf(hasCommit(BEFORE_COMMIT))("system compendiums", () => {
		for (const pack of ["agents", "threats"]) {
			it(`${pack} from ${BEFORE_COMMIT}`, () => {
				const actors = packActorsAt(BEFORE_COMMIT, pack);
				expect(actors.length).toBeGreaterThan(0);
				for (const actor of actors) {
					const { name, ...before } = GOLDEN[`packs/${pack}/${actor._id}`];
					expect(snapshot(prepareActor(structuredClone(actor))), name).toEqual(withIntentionalChanges(actor, before));
				}
			});
		}
	});

	describe("after migrateWorld", () => {
		const WORLD_KEYS = ["data", "actors", "items", "macros", "scenes", "packs"];
		// Valores que dependem do item de classe: a migração cria o item quando o texto antigo
		// corresponde a uma classe do compêndio (decisão 5), e a ficha passa a calculá-los.
		const CLASS_DEPENDENT = ["hp", "pe", "san", "pd", "perRound", "ritualDC"];
		let saved;

		afterEach(() => {
			for (const [key, value] of Object.entries(saved)) game[key] = value;
			vi.restoreAllMocks();
			vi.unstubAllGlobals();
		});

		it("gives the same sheet values from the persisted data", async () => {
			saved = Object.fromEntries(WORLD_KEYS.map((key) => [key, game[key]]));
			vi.spyOn(game.settings, "set").mockResolvedValue(undefined);
			vi.spyOn(ui.notifications, "info").mockReturnValue(undefined);
			vi.spyOn(ui.notifications, "error").mockReturnValue(undefined);
			vi.stubGlobal(
				"fetch",
				vi.fn(async () => ({ ok: false }))
			);
			for (const method of ["log", "warn", "error"]) vi.spyOn(console, method).mockImplementation(() => {});
			const world = buildFakeWorld({ actors: LEGACY_ACTORS });
			for (const key of WORLD_KEYS) game[key] = world.game[key];

			await migrateWorld();

			for (const legacy of LEGACY_ACTORS) {
				const raw = game.data.actors.find((a) => a._id === legacy._id);
				const gainedClass = !legacy.items?.some((i) => i.type === "class") && raw.items.some((i) => i.type === "class");
				const { name, ...before } = GOLDEN[`legacy-world/${legacy._id}`];
				const expected = withIntentionalChanges(legacy, before);
				const actor = prepareActor(structuredClone(raw));
				const received = snapshot(actor);
				if (gainedClass) {
					expect(actor.system.isDerivatedCalcsActive, name).toBe(true);
					for (const key of CLASS_DEPENDENT) delete expected[key], delete received[key];
				}
				expect(received, name).toEqual(expected);
			}
		});
	});

	it("the golden file covers every legacy actor", () => {
		for (const actor of LEGACY_ACTORS) expect(GOLDEN).toHaveProperty(`legacy-world/${actor._id}`);
	});
});
