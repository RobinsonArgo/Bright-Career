import test from "node:test";
import assert from "node:assert/strict";
import { buildSync } from "esbuild";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const out = join(mkdtempSync(join(tmpdir(), "bcar-")), "jobs.mjs");
buildSync({ entryPoints: ["src/jobs.ts"], outfile: out, format: "esm", bundle: true, platform: "node" });
const j = await import(out);

const now = new Date("2026-12-03T20:00:00Z");
const profile = { school: "", degree: "BS Computer Science", gradYear: "2029", levels: ["internship"], terms: ["Summer 2027"], roles: ["software", "machine learning"], skills: ["python", "c++"], locations: ["CA", "Seattle"], remote: true, citizen: true, sponsorship: false, avoid: ["phd"], companies: ["greenhouse:acme"] };
const opening = (over) => ({ id: "x", source: "Simplify internships", company: "Acme", title: "Software Engineer Intern", url: "https://x", locations: ["San Jose, CA"], terms: ["Summer 2027"], category: "Software", posted: "2026-12-02T00:00:00Z", remote: false, sponsorship: "Offers Sponsorship", degrees: ["Bachelor's"], ...over });

test("whole-word matching", () => {
	assert.ok(j.has("Machine Learning Intern", "machine learning"));
	assert.ok(j.has("C++ Developer", "c++"));
	assert.ok(!j.has("Maintenance Tech", "ai"));
	assert.ok(j.has("San Jose, CA", "CA"));
	assert.ok(!j.has("Canada", "CA"));
});

test("scores what fits and rules out what doesn't", () => {
	const good = j.score(opening(), profile, now);
	assert.ok(good.score >= 70, `good fit scored ${good.score}`);
	assert.ok(good.why.includes("software"));
	assert.equal(j.score(opening({ title: "PhD Research Intern" }), profile, now), null, "avoid words");
	assert.equal(j.score(opening({ title: "Senior Software Engineer", source: "Greenhouse" }), profile, now), null, "senior roles");
	assert.equal(j.score(opening({ terms: ["Fall 2026"] }), profile, now), null, "wrong term");
	assert.equal(j.score(opening({ title: "Software Engineer", source: "Greenhouse", terms: [] }), profile, now), null, "not a student role");
	assert.equal(j.score(opening({ source: "Simplify new grad", title: "Software Engineer I" }), profile, now), null, "new grad when only internships wanted");
	assert.equal(j.score(opening({ sponsorship: "U.S. Citizenship is Required" }), { ...profile, citizen: false }, now), null, "citizenship");
	const abroad = j.score(opening({ locations: ["Remote in Canada"], remote: true }), profile, now);
	const home = j.score(opening({ locations: ["Remote in USA"], remote: true }), profile, now);
	assert.ok(home.score > abroad.score, "remote abroad doesn't count as remote");
	const off = j.score(opening({ title: "Marketing Intern", category: "Marketing" }), profile, now);
	assert.ok(off.score < good.score - 30, "no role match scores low");
});

test("merge keeps what you acted on, adds new, skips duplicates, auto-queues", () => {
	const a = opening({ id: "a" }), b = opening({ id: "b", title: "Machine Learning Intern" }), dup = opening({ id: "a2" });
	let { store, added } = j.merge({ checked: "", problems: [], openings: [] }, [a, b, dup], profile, now, 400, 80);
	assert.equal(added.length, 2);
	assert.ok(store.openings.every((m) => m.status === "queued" || m.score < 80));
	store.openings = store.openings.map((m) => (m.id === "a" ? { ...m, status: "hidden" } : m));
	({ store, added } = j.merge(store, [a, b], profile, now));
	assert.equal(added.length, 0);
	assert.equal(store.openings.find((m) => m.id === "a").status, "hidden", "keeps your choice");
	const many = Array.from({ length: 20 }, (_, i) => opening({ id: `m${i}`, title: `Software Intern ${i}` }));
	assert.equal(j.merge({ checked: "", problems: [], openings: [] }, many, profile, now, 5).store.openings.length, 5);
});

test("sources become one shape", () => {
	const s = j.fromSimplify([{ id: "1", company_name: "A", title: "T", url: "u", locations: ["Remote in USA"], terms: ["Summer 2027", "N/A"], category: "AI/ML/Data", date_posted: 1796300000, active: true }, { id: "2", active: false, date_posted: 1796300000 }], "internships", 0);
	assert.equal(s.length, 1);
	assert.deepEqual(s[0].terms, ["Summer 2027"]);
	assert.ok(s[0].remote);
	assert.equal(j.fromGreenhouse("acme", { jobs: [{ id: 5, title: "Intern", absolute_url: "u", location: { name: "SF | NYC" } }] }, "now")[0].locations.length, 2);
	assert.equal(j.fromLever("acme", [{ id: "x", text: "Intern", hostedUrl: "u", workplaceType: "remote" }], "now")[0].remote, true);
	assert.equal(j.fromAshby("acme", { jobs: [{ id: "x", title: "Intern", jobUrl: "u", isListed: false }] }, "now").length, 0);
	assert.equal(j.boardUrl("lever: palantir").url, "https://api.lever.co/v0/postings/palantir?mode=json");
	assert.equal(j.boardUrl("workday:x"), null);
});

test("run window", () => {
	const t = 1_000_000;
	assert.equal(j.untilFor(0, t), null);
	assert.equal(j.untilFor(1, t), t + 3600e3);
	assert.ok(j.running("always", t));
	assert.ok(j.running(t + 1, t));
	assert.ok(!j.running(t - 1, t));
	assert.ok(!j.running(null, t));
	assert.ok(j.due("", 30, t));
	assert.ok(!j.due(new Date(t - 10 * 60e3).toISOString(), 30, t));
});
