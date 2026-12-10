import test from "node:test";
import assert from "node:assert/strict";
import { buildSync } from "esbuild";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const dir = mkdtempSync(join(tmpdir(), "skill-"));
writeFileSync(join(dir, "obsidian.mjs"), "export const normalizePath = (p) => p;");
const build = (name) => buildSync({ entryPoints: [`src/${name}.ts`], outfile: join(dir, `${name}.mjs`), format: "esm", bundle: true, platform: "node", alias: { obsidian: join(dir, "obsidian.mjs") } });
build("skill");
build("argo");
const s = await import(join(dir, "skill.mjs"));
const { CLAUDE, CODEX } = await import(join(dir, "argo.mjs"));
const TEMPLATE = readFileSync("src/career-skill.txt", "utf8");

// A vault folder in memory: paths that exist, and what the files hold.
function vault(files = {}) {
	const dirs = new Set(), made = [];
	const adapter = {
		exists: async (p) => p in files || dirs.has(p),
		read: async (p) => files[p],
		mkdir: async (p) => { dirs.add(p); made.push(p); },
		write: async (p, text) => { files[p] = text; },
	};
	return { app: { vault: { adapter } }, files, made };
}

test("the skill is written for the vault's assistant", () => {
	const claude = s.skillText(TEMPLATE, CLAUDE, 3), codex = s.skillText(TEMPLATE, CODEX, 3);
	assert.match(claude, /## Browser\n.*the student's own Chrome.*Claude in Chrome tools/);
	assert.match(codex, /## Browser\n.*the student's own Chrome.*`chrome` browser tools.*playwright-extension/);
	assert.doesNotMatch(codex, /Claude in Chrome/);
	assert.match(claude, /^---\nname: career\n/);
	assert.match(claude, /runs \/career,/);
	assert.match(codex, /runs \$career,/);
	for (const text of [claude, codex]) {
		assert.doesNotMatch(text, /\{\{/, "no placeholder is left");
		assert.match(text, /\n<!-- bright-career skill 3 -->\n$/);
		assert.match(text, /## profile/);
		assert.match(text, /Never click the final Submit/);
		assert.match(text, /open the posting in the student's own Chrome /);
		assert.match(text, /Never type or paste a password, sign-in code/);
		assert.match(text, /do the sign-ins \*\*all at once, first\*\*/);
		assert.match(text, /codex resume --last/);
	}
});

test("it goes where that assistant looks, once per version", async () => {
	const c = vault();
	assert.equal(await s.installSkill(c.app, CODEX, TEMPLATE, 1), true);
	assert.deepEqual(c.made, [".agents", ".agents/skills", ".agents/skills/career"]);
	assert.ok(c.files[".agents/skills/career/SKILL.md"].includes("$career"));
	assert.equal(await s.installSkill(c.app, CODEX, TEMPLATE, 1), false, "the same version is left alone");
	c.files[".agents/skills/career/SKILL.md"] += "\nmy own note";
	assert.equal(await s.installSkill(c.app, CODEX, TEMPLATE, 1), false, "and so is the student's edit to it");
	assert.equal(await s.installSkill(c.app, CODEX, TEMPLATE, 2), true, "a newer version replaces it");
	assert.ok(!c.files[".agents/skills/career/SKILL.md"].includes("my own note"));
});

test("a copy Argo-Link installed, which has no version line, is replaced", async () => {
	const c = vault({ ".claude/skills/career/SKILL.md": "---\nname: career\n---\nold" });
	assert.equal(await s.installSkill(c.app, CLAUDE, TEMPLATE, 1), true);
	assert.match(c.files[".claude/skills/career/SKILL.md"], /## profile/);
});
