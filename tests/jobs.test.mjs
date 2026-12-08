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
	assert.equal(j.boardUrl("smartrecruiters:Colliers").url, "https://api.smartrecruiters.com/v1/companies/Colliers/postings?limit=100");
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

const NOW = new Date("2027-01-15T12:00:00Z");
const BUSINESS = { school: "", degree: "BS International Business", gradYear: "2029", levels: ["internship"], terms: [], roles: ["real estate", "analyst"], skills: ["excel"], locations: ["Los Angeles"], remote: true, citizen: true, sponsorship: false, avoid: ["senior"], companies: ["smartrecruiters:Colliers"], sites: ["Handshake"] };

test("a SmartRecruiters board is read, and an internship is kept even when its title doesn't say so", () => {
	const rows = j.fromSmartRecruiters("Colliers", { content: [
		{ id: "7", name: "Real Estate Analyst Program", releasedDate: "2027-01-10T00:00:00Z", company: { identifier: "Colliers", name: "Colliers" }, location: { fullLocation: "Los Angeles, CA, United States" }, department: { label: "Brokerage" }, experienceLevel: { label: "Internship" } },
		{ id: "8", name: "Facilities Manager", company: { identifier: "Colliers", name: "Colliers" }, location: { fullLocation: "Sydney, NSW, Australia" }, experienceLevel: { label: "Mid-Senior Level" } },
	] }, NOW.toISOString());
	assert.equal(rows[0].url, "https://jobs.smartrecruiters.com/Colliers/7");
	assert.equal(rows[0].id, "smartrecruiters:Colliers:7");
	const r = j.score(rows[0], BUSINESS, NOW);
	assert.ok(r && r.score >= 60, "a real estate internship in their city fits a business student");
	assert.equal(j.score(rows[1], BUSINESS, NOW), null);
});

test("a student who only wants internships asks a SmartRecruiters board for interns", async () => {
	const asked = [];
	const get = async (url) => { asked.push(url); return { content: [] }; };
	await j.gather(get, BUSINESS, { internships: false, newgrad: false }, NOW);
	assert.deepEqual(asked, ["https://api.smartrecruiters.com/v1/companies/Colliers/postings?limit=100&q=intern"]);
	asked.length = 0;
	await j.gather(get, { ...BUSINESS, levels: ["internship", "new grad"] }, { internships: false, newgrad: false }, NOW);
	assert.deepEqual(asked, ["https://api.smartrecruiters.com/v1/companies/Colliers/postings?limit=100"]);
});

test("openings the assistant found on the student's own sites join the list and show where they came from", async () => {
	const found = { found: [
		{ company: "Kidder Mathews", title: "Brokerage Summer Associate", url: "https://app.joinhandshake.com/jobs/1", source: "Handshake", locations: ["Los Angeles, CA"], posted: NOW.toISOString() },
		{ company: "No link", title: "Intern" },
		{ company: "Old Co", title: "Intern", url: "https://x.test/1", posted: "2020-01-01" },
	] };
	const { openings } = await j.gather(async () => ({ content: [] }), { ...BUSINESS, companies: [] }, { internships: false, newgrad: false }, NOW, found);
	assert.equal(openings.length, 1, "rows with no link, or long past, are left out");
	assert.equal(openings[0].id, "found:https://app.joinhandshake.com/jobs/1");
	const r = j.score(openings[0], BUSINESS, NOW);
	assert.ok(r.score >= 50 && r.why.includes("from Handshake"));
	assert.deepEqual(j.fromFound(null, NOW.toISOString()), []);
	assert.deepEqual(j.fromFound({ found: "nope" }, NOW.toISOString()), []);
	assert.equal(j.foundPath("raw/Career/openings.json"), "raw/Career/found.json");
});

test("a new student with an empty profile gets nothing, and openings outside their field are cleared out", () => {
	const eng = { id: "simplify:1", source: "Simplify internships", company: "Acme", title: "Software Engineering Intern", url: "https://x.test/1", locations: ["Los Angeles, CA"], terms: [], category: "Software", posted: NOW.toISOString(), remote: false, sponsorship: "", degrees: [] };
	const re = { ...eng, id: "simplify:2", company: "Brick", title: "Real Estate Intern", category: "" };
	const empty = { ...BUSINESS, roles: [], companies: [] };
	assert.equal(j.score(eng, empty, NOW), null);
	assert.equal(j.merge({ checked: "", problems: [], openings: [] }, [eng, re], empty, NOW).store.openings.length, 0);
	const old = { checked: "", problems: [], openings: [{ ...eng, score: 5, why: [], found: "", status: "new" }, { ...eng, id: "simplify:3", title: "Hardware Intern", score: 5, why: [], found: "", status: "saved" }] };
	const { store } = j.merge(old, [re], BUSINESS, NOW);
	assert.deepEqual(store.openings.map((m) => m.id).sort(), ["simplify:2", "simplify:3"], "the unread one goes; one the student saved stays");
});

test("says which website the application is on and whether to sign in first", () => {
	assert.deepEqual(j.applySite("https://acme.wd5.myworkdayjobs.com/en-US/careers/job/123"), { name: "Workday", signIn: "yes", home: "https://acme.wd5.myworkdayjobs.com", shared: false });
	assert.deepEqual(j.applySite("https://app.joinhandshake.com/jobs/9"), { name: "Handshake", signIn: "yes", home: "https://app.joinhandshake.com", shared: true });
	assert.equal(j.applySite("https://boards.greenhouse.io/acme/jobs/1").signIn, "no");
	assert.deepEqual(j.applySite("https://www.tesla.com/careers/1"), { name: "tesla.com", signIn: "maybe", home: "https://www.tesla.com", shared: false });
	assert.equal(j.applySite("not a link").signIn, "maybe");
	assert.equal(j.applySite("https://notgreenhouse.io.evil.com/x").name, "notgreenhouse.io.evil.com");
	assert.equal(j.applyOn(j.applySite("https://acme.wd5.myworkdayjobs.com/x")), "apply on Workday (sign in first)");
	assert.equal(j.applyOn(j.applySite("https://jobs.lever.co/acme/1")), "apply on Lever (no account needed)");
	assert.equal(j.applyOn(j.applySite("https://www.tesla.com/careers/1")), "apply on tesla.com");
});

test("lists each sign-in site once for the apply list", () => {
	const list = [
		{ company: "Acme", url: "https://acme.wd5.myworkdayjobs.com/a/job/1" }, { company: "Acme", url: "https://acme.wd5.myworkdayjobs.com/a/job/2" },
		{ company: "Bolt", url: "https://bolt.wd1.myworkdayjobs.com/b/job/3" }, { company: "Cog", url: "https://app.joinhandshake.com/jobs/4" },
		{ company: "Dax", url: "https://app.joinhandshake.com/jobs/5" }, { company: "Eel", url: "https://jobs.lever.co/eel/6" }, { company: "Fig", url: "https://fig.com/jobs/7" },
	];
	assert.deepEqual(j.signInFirst(list), [
		{ label: "Workday (Acme)", home: "https://acme.wd5.myworkdayjobs.com" }, { label: "Workday (Bolt)", home: "https://bolt.wd1.myworkdayjobs.com" },
		{ label: "Handshake", home: "https://app.joinhandshake.com" },
	]);
});
