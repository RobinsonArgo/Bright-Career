import test from "node:test";
import assert from "node:assert/strict";
import { buildSync } from "esbuild";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const out = join(mkdtempSync(join(tmpdir(), "bcar-")), "notes.mjs");
buildSync({ entryPoints: ["src/notes.ts"], outfile: out, format: "esm", bundle: true });
const n = await import(out);

const match = { id: "x", source: "Simplify internships", company: "Acme: Labs", title: "ML Intern / Research", url: "https://acme.jobs/1", locations: ["Austin, TX"], terms: ["Summer 2027"], category: "", posted: "", remote: false, sponsorship: "", degrees: [], score: 82, why: ["machine learning"], found: "", status: "queued" };

test("application notes", () => {
	assert.equal(n.applicationTitle(match), "Acme Labs - ML Intern Research");
	const text = n.applicationNote(match, new Date(2026, 11, 3));
	assert.match(text, /^---\ntype: application\ncompany: "Acme: Labs"/);
	assert.match(text, /stage: queued/);
	assert.match(text, /## Cover letter/);
	const a = n.readApplication("a.md", { type: "application", company: "Acme", role: "Intern", stage: "Applied", applied: "2026-11-20", score: 82 });
	assert.equal(a.stage, "applied");
	assert.equal(a.score, 82);
	assert.equal(n.readApplication("b.md", { type: "project" }), null);
	assert.equal(n.readApplication("c.md", { type: "application", stage: "nonsense" }).stage, "queued");
});

test("what needs attention", () => {
	const today = new Date(2026, 11, 3, 9);
	const base = { path: "", company: "", role: "", url: "", score: null, applied: null, deadline: null, next: null };
	assert.match(n.needsAttention({ ...base, stage: "applied", applied: "2026-11-20" }, today), /13 days/);
	assert.equal(n.needsAttention({ ...base, stage: "applied", applied: "2026-12-01" }, today), null);
	assert.equal(n.needsAttention({ ...base, stage: "queued", deadline: "2026-12-05" }, today), "deadline soon");
	assert.equal(n.needsAttention({ ...base, stage: "interview", next: "2026-12-03" }, today), "follow-up due");
});

test("contacts and projects", () => {
	assert.equal(n.readContact("p.md", { type: "contact", company: "Acme", last: "2026-11-01T10:00" }, "Pat").last, "2026-11-01");
	const pr = n.readProject("x.md", { type: "project", summary: "A plugin", skills: "TypeScript, Obsidian", repo: "https://github.com/x" }, "X", 0);
	assert.deepEqual(pr.skills, ["TypeScript", "Obsidian"]);
	assert.equal(pr.link, "https://github.com/x");
	assert.match(n.resumeNote({ school: "State U", degree: "BS Physics", gradYear: "2029", skills: ["python"] }, [pr]), /\*\*X\*\* — TypeScript, Obsidian/);
});
