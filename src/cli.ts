// Bright Career's background search, for when Obsidian is closed: `node career-run.mjs <vault> [config folder]`.
// It reads the plugin's settings, searches only while the student's search window is on, and writes the same
// openings file the plugin shows. When Obsidian is open the plugin searches itself, so this steps aside.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { due, foundPath, gather, merge, parseStore, running } from "./jobs";
import type { Settings } from "./main";

const [vault, config = ".obsidian"] = process.argv.slice(2);
const log = (s: string) => console.log(`${new Date().toISOString()} ${s}`);

function obsidianOpen(): boolean {
	try { execFileSync("pgrep", ["-x", process.platform === "darwin" ? "Obsidian" : "obsidian"]); return true; } catch { return false; }
}

async function main() {
	if (!vault) { console.error("Usage: node career-run.mjs <vault folder> [config folder]"); process.exit(2); }
	const settingsPath = join(vault, config, "plugins", "bright-career", "data.json");
	if (!existsSync(settingsPath)) { log("Bright Career isn't set up in this vault yet."); return; }
	const s = JSON.parse(readFileSync(settingsPath, "utf8")) as Settings;
	const now = new Date();
	if (!running(s.until, now.getTime())) { log("Search window is off."); return; }
	if (obsidianOpen()) { log("Obsidian is open, so the plugin is searching."); return; }
	const storePath = join(vault, s.storePath || "Career/openings.json");
	const store = parseStore(existsSync(storePath) ? readFileSync(storePath, "utf8") : null);
	if (!due(store.checked, s.every || 30, now.getTime())) { log("Checked recently."); return; }
	const get = async (url: string) => { const r = await fetch(url, { headers: { Accept: "application/json" } }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json() as Promise<unknown>; };
	const foundFile = foundPath(storePath);
	let found: unknown = null;
	try { if (existsSync(foundFile)) found = JSON.parse(readFileSync(foundFile, "utf8")); } catch { /* a half-written file: next run */ }
	const { openings, problems } = await gather(get, s.profile, s.sources, now, found);
	const { store: next, added } = merge(store, openings, s.profile, now, 400, s.autoQueue || 0);
	mkdirSync(dirname(storePath), { recursive: true });
	writeFileSync(storePath, JSON.stringify({ ...next, problems }));
	const good = added.filter((m) => m.score >= (s.minScore ?? 50));
	log(`Checked ${openings.length} openings: ${added.length} new, ${good.length} that fit.${problems.length ? ` Problems: ${problems.join("; ")}` : ""}`);
	if (good.length && process.platform === "darwin") {
		const top = good.sort((a, b) => b.score - a.score)[0];
		const msg = `${good.length} new opening${good.length > 1 ? "s" : ""} that fit you. Top: ${top.company}, ${top.title}`.replace(/["\\]/g, "");
		try { execFileSync("osascript", ["-e", `display notification "${msg}" with title "Bright Career"`]); } catch { /* notifications are optional */ }
	}
}

main().catch((e: Error) => { log(`Failed: ${e.message}`); process.exit(1); });
