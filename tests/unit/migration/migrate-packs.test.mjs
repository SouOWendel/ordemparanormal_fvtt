import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { migratePackDocument } from "../../../utils/migrate-packs.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../packs/_source");

function packFiles(dir = ROOT) {
	return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) return packFiles(full);
		return entry.name.endsWith(".json") ? [full] : [];
	});
}

describe("migratePackDocument", () => {
	it("moves agent paths, token bars and Bar Brawl", () => {
		const doc = {
			type: "agent",
			system: { PV: { value: 5, max: 5 }, desloc: { value: 9, bonus: 0 } },
			prototypeToken: { bar1: { attribute: "PV" }, flags: { barbrawl: { resourceBars: { pe: { attribute: "PE" } } } } },
			items: [{ type: "protection", system: {}, effects: [{ changes: [{ key: "system.defense.value", value: "2" }] }] }],
		};
		expect(migratePackDocument(doc)).toBe(true);
		expect(doc.system).toEqual({ attributes: { hp: { value: 5, max: 5 }, movement: { walk: 9, bonus: 0 } } });
		expect(doc.prototypeToken.bar1.attribute).toBe("attributes.hp");
		expect(doc.prototypeToken.flags.barbrawl.resourceBars.pe.attribute).toBe("attributes.pe");
		expect(doc.items[0].effects[0].changes[0].key).toBe("system.attributes.ac.value");
		expect(migratePackDocument(doc)).toBe(false);
	});

	it("rewrites script macros only", () => {
		const script = { type: "script", command: "actor.system.PE.value" };
		const chat = { type: "chat", command: "/ooc system.PE.value" };
		expect(migratePackDocument(script)).toBe(true);
		expect(script.command).toBe("actor.system.attributes.pe.value");
		expect(migratePackDocument(chat)).toBe(false);
	});

	it("the system compendiums in packs/_source are already migrated", () => {
		const pending = packFiles().filter((file) => migratePackDocument(JSON.parse(readFileSync(file, "utf8"))));
		expect(pending.map((file) => path.relative(ROOT, file))).toEqual([]);
	});
});
