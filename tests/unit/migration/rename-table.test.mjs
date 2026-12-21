import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { GUIDE_PATH, renameTableMarkdown, withTable } from "../../../utils/rename-table.mjs";
import { PATH_RENAMES } from "../../../module/migration/path-renames.mjs";

describe("migration guide", () => {
	const guide = readFileSync(GUIDE_PATH, "utf8");

	it("has the table generated from the current rename registry", () => {
		expect(withTable(guide), "rode `node utils/rename-table.mjs --write`").toBe(guide);
	});

	it("lists every old path", () => {
		const table = renameTableMarkdown();
		for (const { from } of PATH_RENAMES) {
			const shown = /^skills\.[^.]+\.attr$/.test(from) ? "skills.<perícia>.attr" : from;
			expect(table, from).toContain(`\`${shown}\``);
		}
	});
});
