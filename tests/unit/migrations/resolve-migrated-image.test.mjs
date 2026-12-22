import { describe, it, expect, vi, afterEach } from "vitest";
import { resolveMigratedImage } from "../../../module/migrations.mjs";

const BASE = "systems/ordemparanormal/media/icons";

describe("resolveMigratedImage", () => {
	afterEach(() => vi.unstubAllGlobals());

	it("normaliza acentos, maiúsculas e espaços", async () => {
		const img = await resolveMigratedImage({ type: "armament", img: `${BASE}/armaments/Espada Lâmina.png` });
		expect(img).toBe(`${BASE}/armaments/espada-lamina.png`);
	});

	it("move proteções da pasta antiga para protections", async () => {
		const img = await resolveMigratedImage({ type: "protection", img: `${BASE}/general%20equipments/Colete.png` });
		expect(img).toBe(`${BASE}/protections/colete.png`);
	});

	it("não muda imagens já migradas ou de fora do sistema", async () => {
		expect(await resolveMigratedImage({ type: "armament", img: `${BASE}/armaments/faca.png` })).toBeNull();
		expect(await resolveMigratedImage({ type: "armament", img: "icons/svg/sword.svg" })).toBeNull();
	});

	it("procura cada arquivo de equipamento só uma vez", async () => {
		const fetch = vi.fn(async (path) => ({ ok: path.includes("/operational/") }));
		vi.stubGlobal("fetch", fetch);
		const item = { type: "generalEquipment", img: `${BASE}/general%20equipments/Lanterna Tática.png` };
		const first = await resolveMigratedImage(item);
		const callsAfterFirst = fetch.mock.calls.length;
		const second = await resolveMigratedImage({ ...item });
		expect(first).toBe(`${BASE}/equipments/operational/lanterna-tatica.png`);
		expect(second).toBe(first);
		expect(fetch.mock.calls.length).toBe(callsAfterFirst);
	});
});
