/**
 * Gera `tests/fixtures/actor-snapshots.json` com o código ANTIGO (fim da Fase 0, commit ce47557),
 * que ainda lê os caminhos antigos (`system.PV`, `system.defense`…). Não roda no código atual.
 *
 *   git worktree add --detach /tmp/antes ce47557
 *   ln -s "$PWD/node_modules" /tmp/antes/node_modules
 *   cp tests/helpers/prepare-actor.mjs /tmp/antes/tests/helpers/
 *   cp tests/fixtures/legacy-world.mjs /tmp/antes/tests/fixtures/legacy-world-current.mjs
 *   cp tests/helpers/generate-actor-snapshots.mjs /tmp/antes/tests/gen-snapshot.test.mjs
 *   (cd /tmp/antes && SNAP_OUT=/tmp/snap.json npx vitest run tests/gen-snapshot.test.mjs)
 *
 * Depois embrulhe o resultado em `{ "_comment": …, "actors": <snap.json> }` e remova o worktree.
 * O `snapshot()` daqui e o de `tests/unit/migration/actor-snapshot.test.mjs` medem as mesmas
 * coisas, cada um com os caminhos da sua versão.
 */
import { it } from "vitest";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { prepareActor } from "./helpers/prepare-actor.mjs";
import { OrdemItem } from "../module/documents/item.mjs";
import { LEGACY_ACTORS } from "./fixtures/legacy-world-current.mjs";

const packActors = (name) => {
	const dir = new URL(`../packs/_source/${name}/`, import.meta.url).pathname;
	return readdirSync(dir)
		.filter((f) => f.endsWith(".json"))
		.map((f) => JSON.parse(readFileSync(dir + f, "utf8")));
};

const pool = (r) => r && { value: r.value, max: r.max };

function critical(text) {
	const c = OrdemItem.prototype.isCritical.call({}, { crtalFormula: text ?? "", roll: { result: "1" } });
	return { threshold: c.margin, multiplier: c.multiplier };
}

function snapshot(actor) {
	const s = actor.system;
	const agent = actor.type === "agent";
	const abilities = s.attributes;
	const out = {
		hp: pool(agent ? s.PV : s.attributes.hp),
		ac: { value: s.defense?.value ?? null, dodge: agent ? s.defense?.dodge : null },
		movement: agent ? s.desloc?.value : s.attributes.movement?.walk,
		abilities: Object.fromEntries(["dex", "int", "pre", "str", "vit"].map((k) => [k, abilities[k]?.value])),
		skills: Object.fromEntries(Object.entries(s.skills ?? {}).map(([k, v]) => [k, v.total ?? null])),
	};
	if (agent) {
		Object.assign(out, {
			pe: pool(s.PE),
			san: pool(s.SAN),
			pd: pool(s.PD),
			perRound: { pe: s.PE.perRound ?? null, pd: s.PD.perRound ?? null },
			spaces: { value: s.spaces.value, max: s.spaces.max },
			ritualDC: s.ritual.DT,
			nex: s.NEX?.value,
		});
	} else {
		Object.assign(out, { vd: s.attributes.vd?.value, dt: s.disturbingPresence?.dt });
	}
	out.weapons = actor.items
		.filter((i) => i.type === "armament")
		.map((i) => {
			const f = i.system.formulas ?? {};
			return {
				name: i.name,
				equipped: i.system.using?.state ?? null,
				attack: { ability: f.attack?.attr ?? "", skill: f.attack?.skill ?? "", bonus: f.attack?.bonus ?? 0 },
				damage: { formula: f.damage?.formula ?? "", ability: f.damage?.attr ?? "", type: f.damage?.type ?? "" },
				critical: critical(i.system.critical),
			};
		});
	return out;
}

it("generates", () => {
	const sources = [
		...LEGACY_ACTORS.map((a) => ({ source: "legacy-world", a })),
		...packActors("agents").map((a) => ({ source: "packs/agents", a })),
		...packActors("threats").map((a) => ({ source: "packs/threats", a })),
	];
	const result = {};
	for (const { source, a } of sources) result[`${source}/${a._id}`] = { name: a.name, ...snapshot(prepareActor(a)) };
	writeFileSync(process.env.SNAP_OUT, JSON.stringify(result, null, "\t") + "\n");
});
