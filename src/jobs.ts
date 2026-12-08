// Bright Career's finder: reads public job lists, turns them into one shape, scores them against the
// student's profile, and keeps the list. No Obsidian here, so the background runner can use it too.

export interface Profile {
	school: string;
	degree: string; // "BS Computer Science", "BA Natural Science, then BS Computer Engineering"
	gradYear: string;
	levels: string[]; // "internship", "new grad"
	terms: string[]; // "Summer 2027"
	roles: string[]; // what they want to do: "software", "machine learning", "physics research"
	skills: string[];
	locations: string[]; // cities or states they'd work in
	remote: boolean;
	citizen: boolean; // US citizen, for roles that require it
	sponsorship: boolean; // needs visa sponsorship
	avoid: string[]; // words that rule a posting out: "senior", "PhD"
	companies: string[]; // watchlist: "greenhouse:anthropic", "lever:palantir", "ashby:openai", "smartrecruiters:Colliers"
	sites: string[]; // job sites the student has their own account on: "Handshake", "LinkedIn", their school's career site
}

export interface Opening {
	id: string;
	source: string;
	company: string;
	title: string;
	url: string;
	locations: string[];
	terms: string[];
	category: string;
	posted: string; // ISO
	remote: boolean;
	sponsorship: string;
	degrees: string[];
}

export type Status = "new" | "saved" | "queued" | "applying" | "hidden";
export interface Match extends Opening { score: number; why: string[]; found: string; status: Status }
export interface Store { checked: string; problems: string[]; openings: Match[] }

export type Get = (url: string) => Promise<unknown>;

// ---------- sources ----------

const SIMPLIFY = {
	internships: "https://raw.githubusercontent.com/SimplifyJobs/Summer2027-Internships/dev/.github/scripts/listings.json",
	newgrad: "https://raw.githubusercontent.com/SimplifyJobs/New-Grad-Positions/dev/.github/scripts/listings.json",
};

interface SimplifyRow { id: string; company_name: string; title: string; url: string; locations?: string[]; terms?: string[]; category?: string; date_posted: number; active: boolean; is_visible?: boolean; sponsorship?: string; degrees?: string[] }

export function fromSimplify(rows: SimplifyRow[], kind: string, since: number): Opening[] {
	return rows.filter((r) => r.active && r.is_visible !== false && r.date_posted * 1000 >= since).map((r) => ({
		id: `simplify:${r.id}`, source: `Simplify ${kind}`, company: r.company_name, title: r.title, url: r.url,
		locations: r.locations ?? [], terms: (r.terms ?? []).filter((t) => t !== "N/A"), category: r.category ?? "",
		posted: new Date(r.date_posted * 1000).toISOString(), remote: (r.locations ?? []).some((l) => /remote/i.test(l)),
		sponsorship: r.sponsorship ?? "", degrees: r.degrees ?? [],
	}));
}

const isoOr = (s: string | undefined, fallback: string) => (s && !Number.isNaN(Date.parse(s)) ? new Date(s).toISOString() : fallback);

interface GreenhouseJob { id: number; title: string; absolute_url: string; location?: { name?: string }; updated_at?: string; first_published?: string; departments?: { name: string }[] }
export function fromGreenhouse(board: string, d: { jobs?: GreenhouseJob[] }, now: string): Opening[] {
	return (d.jobs ?? []).map((j) => {
		const loc = j.location?.name ?? "";
		return { id: `greenhouse:${board}:${j.id}`, source: "Greenhouse", company: board, title: j.title, url: j.absolute_url, locations: loc ? loc.split(/\s*[|;]\s*/) : [], terms: [], category: j.departments?.[0]?.name ?? "", posted: isoOr(j.first_published ?? j.updated_at, now), remote: /remote/i.test(loc), sponsorship: "", degrees: [] };
	});
}

interface LeverJob { id: string; text: string; hostedUrl: string; createdAt?: number; categories?: { location?: string; team?: string; commitment?: string; allLocations?: string[] }; workplaceType?: string }
export function fromLever(board: string, d: LeverJob[], now: string): Opening[] {
	return (Array.isArray(d) ? d : []).map((j) => {
		const locs = j.categories?.allLocations?.length ? j.categories.allLocations : j.categories?.location ? [j.categories.location] : [];
		return { id: `lever:${board}:${j.id}`, source: "Lever", company: board, title: j.text, url: j.hostedUrl, locations: locs, terms: [], category: [j.categories?.team, j.categories?.commitment].filter(Boolean).join(" · "), posted: j.createdAt ? new Date(j.createdAt).toISOString() : now, remote: j.workplaceType === "remote" || locs.some((l) => /remote/i.test(l)), sponsorship: "", degrees: [] };
	});
}

interface AshbyJob { id: string; title: string; jobUrl: string; location?: string; secondaryLocations?: { location: string }[]; publishedAt?: string; isRemote?: boolean; department?: string; employmentType?: string; isListed?: boolean }
export function fromAshby(board: string, d: { jobs?: AshbyJob[] }, now: string): Opening[] {
	return (d.jobs ?? []).filter((j) => j.isListed !== false).map((j) => ({
		id: `ashby:${board}:${j.id}`, source: "Ashby", company: board, title: j.title, url: j.jobUrl,
		locations: [j.location ?? "", ...(j.secondaryLocations ?? []).map((l) => l.location)].filter(Boolean), terms: [],
		category: [j.department, j.employmentType].filter(Boolean).join(" · "), posted: isoOr(j.publishedAt, now), remote: !!j.isRemote, sponsorship: "", degrees: [],
	}));
}

interface SmartJob { id: string; name: string; releasedDate?: string; company?: { identifier?: string; name?: string }; location?: { fullLocation?: string; remote?: boolean }; department?: { label?: string }; experienceLevel?: { label?: string } }
export function fromSmartRecruiters(board: string, d: { content?: SmartJob[] }, now: string): Opening[] {
	return (d.content ?? []).map((j) => ({
		id: `smartrecruiters:${board}:${j.id}`, source: "SmartRecruiters", company: j.company?.name ?? board, title: j.name,
		url: `https://jobs.smartrecruiters.com/${j.company?.identifier ?? board}/${j.id}`,
		locations: j.location?.fullLocation ? [j.location.fullLocation] : [], terms: [],
		category: [j.experienceLevel?.label, j.department?.label].filter(Boolean).join(" · "), posted: isoOr(j.releasedDate, now), remote: !!j.location?.remote, sponsorship: "", degrees: [],
	}));
}

/** Openings the student's assistant found where this add-on can't look: sites they sign in to, employers' own pages, web search. */
// ---------- Where the application is ----------
// The website an opening's application is on, so the student can sign in there before the assistant starts.
// signIn: "no" means these forms take an application without an account; "yes" means an account on that site.
// shared: one account covers every employer there (Handshake, LinkedIn); otherwise each employer has its own copy of the site.
export interface ApplySite { name: string; signIn: "yes" | "no" | "maybe"; home: string; shared: boolean }
const SITES: [RegExp, string, ApplySite["signIn"], string?][] = [
	[/(^|\.)greenhouse\.io$/, "Greenhouse", "no"], [/(^|\.)lever\.co$/, "Lever", "no"], [/(^|\.)ashbyhq\.com$/, "Ashby", "no"],
	[/(^|\.)smartrecruiters\.com$/, "SmartRecruiters", "no"], [/(^|\.)workable\.com$/, "Workable", "no"], [/(^|\.)applytojob\.com$/, "JazzHR", "no"],
	[/(^|\.)rippling\.com$/, "Rippling", "no"], [/(^|\.)pinpointhq\.com$/, "Pinpoint", "no"], [/(^|\.)bamboohr\.com$/, "BambooHR", "no"],
	[/(^|\.)myworkdayjobs\.com$|(^|\.)myworkdaysite\.com$/, "Workday", "yes"], [/(^|\.)icims\.com$/, "iCIMS", "yes"], [/(^|\.)oraclecloud\.com$/, "Oracle", "yes"],
	[/(^|\.)taleo\.net$/, "Taleo", "yes"], [/(^|\.)successfactors\.(com|eu)$/, "SuccessFactors", "yes"], [/(^|\.)eightfold\.ai$/, "Eightfold", "yes"],
	[/(^|\.)joinhandshake\.com$/, "Handshake", "yes", "https://app.joinhandshake.com"], [/(^|\.)linkedin\.com$/, "LinkedIn", "yes", "https://www.linkedin.com/jobs"],
	[/(^|\.)indeed\.com$/, "Indeed", "yes", "https://www.indeed.com"], [/(^|\.)usajobs\.gov$/, "USAJOBS", "yes", "https://www.usajobs.gov"],
];
export function applySite(url: string): ApplySite {
	let u: URL;
	try { u = new URL(url); } catch { return { name: "the posting's site", signIn: "maybe", home: url, shared: false }; }
	const host = u.hostname.toLowerCase();
	for (const [re, name, signIn, home] of SITES) if (re.test(host)) return { name, signIn, home: home ?? u.origin, shared: !!home };
	return { name: host.replace(/^www\./, ""), signIn: "maybe", home: u.origin, shared: false };
}
/** Short text for a row: where the application is and whether to sign in first. */
export const applyOn = (s: ApplySite) => `apply on ${s.name}${s.signIn === "yes" ? " (sign in first)" : s.signIn === "no" ? " (no account needed)" : ""}`;
/** The sites to sign in to before applying to these openings, each once. Workday and the like keep a separate account per employer, so those are listed per employer. */
export function signInFirst(list: { company: string; url: string }[]): { label: string; home: string }[] {
	const seen = new Map<string, { label: string; home: string }>();
	for (const m of list) {
		const s = applySite(m.url);
		if (s.signIn !== "yes") continue;
		if (!seen.has(s.home)) seen.set(s.home, { label: s.shared ? s.name : `${s.name} (${m.company})`, home: s.home });
	}
	return [...seen.values()];
}

export interface FoundRow { company?: string; title?: string; url?: string; source?: string; locations?: string[]; terms?: string[]; category?: string; posted?: string }
export const foundPath = (storePath: string) => storePath.replace(/[^/]*$/, "found.json");
export function fromFound(d: unknown, now: string): Opening[] {
	const rows = (d as { found?: FoundRow[] } | null)?.found;
	const since = Date.parse(now) - 60 * 864e5;
	return (Array.isArray(rows) ? rows : []).filter((r) => r.company && r.title && /^https?:\/\//.test(r.url ?? "") && Date.parse(isoOr(r.posted, now)) >= since).map((r) => ({
		id: `found:${r.url}`, source: r.source?.trim() || "Found for you", company: r.company as string, title: r.title as string, url: r.url as string,
		locations: r.locations ?? [], terms: r.terms ?? [], category: r.category ?? "", posted: isoOr(r.posted, now),
		remote: (r.locations ?? []).some((l) => /remote/i.test(l)), sponsorship: "", degrees: [],
	}));
}
const isFound = (o: Opening) => o.id.startsWith("found:");

/** "greenhouse:anthropic" → where its public job list lives. */
export function boardUrl(entry: string): { kind: string; board: string; url: string } | null {
	const m = entry.trim().match(/^(greenhouse|lever|ashby|smartrecruiters)\s*:\s*([\w.-]+)$/i);
	if (!m) return null;
	const kind = m[1].toLowerCase(), board = m[2];
	const url = kind === "greenhouse" ? `https://boards-api.greenhouse.io/v1/boards/${board}/jobs`
		: kind === "lever" ? `https://api.lever.co/v0/postings/${board}?mode=json`
		: kind === "ashby" ? `https://api.ashbyhq.com/posting-api/job-board/${board}`
		: `https://api.smartrecruiters.com/v1/companies/${board}/postings?limit=100`;
	return { kind, board, url };
}

export interface Sources { internships: boolean; newgrad: boolean }

/** One pass over every source. A source that fails is reported and skipped. */
export async function gather(get: Get, profile: Profile, sources: Sources, now: Date, found?: unknown): Promise<{ openings: Opening[]; problems: string[] }> {
	const problems: string[] = [], iso = now.toISOString(), openings: Opening[] = fromFound(found, iso);
	const internsOnly = profile.levels.length === 1 && profile.levels[0] === "internship"; // a big employer lists thousands of jobs and SmartRecruiters gives 100 at a time
	const since = now.getTime() - 60 * 864e5; // Simplify keeps old rows; only look at the last 60 days
	const tasks: [string, () => Promise<void>][] = [];
	if (sources.internships) tasks.push(["Simplify internships", async () => { openings.push(...fromSimplify((await get(SIMPLIFY.internships)) as SimplifyRow[], "internships", since)); }]);
	if (sources.newgrad) tasks.push(["Simplify new grad", async () => { openings.push(...fromSimplify((await get(SIMPLIFY.newgrad)) as SimplifyRow[], "new grad", since)); }]);
	for (const c of profile.companies) {
		const b = boardUrl(c);
		if (!b) { if (c.trim()) problems.push(`"${c}" isn't greenhouse:, lever:, ashby: or smartrecruiters: followed by the company's board name`); continue; }
		tasks.push([`${b.board} (${b.kind})`, async () => {
			const d = await get(b.kind === "smartrecruiters" && internsOnly ? `${b.url}&q=intern` : b.url);
			openings.push(...(b.kind === "smartrecruiters" ? fromSmartRecruiters(b.board, d as { content?: SmartJob[] }, iso) : b.kind === "greenhouse" ? fromGreenhouse(b.board, d as { jobs?: GreenhouseJob[] }, iso) : b.kind === "lever" ? fromLever(b.board, d as LeverJob[], iso) : fromAshby(b.board, d as { jobs?: AshbyJob[] }, iso)));
		}]);
	}
	await Promise.all(tasks.map(async ([name, run]) => { try { await run(); } catch (e) { problems.push(`${name}: ${(e as Error).message}`); } }));
	return { openings, problems };
}

// ---------- matching ----------

const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9+#./ ]/g, " ").replace(/\s+/g, " ").trim();
/** Whole-word (or whole-phrase) match, so "ai" doesn't match "maintenance" and "c++" still works. */
export function has(text: string, phrase: string): boolean {
	const t = ` ${words(text)} `, p = words(phrase);
	return p.length > 0 && t.includes(` ${p} `);
}
const STUDENT = /\b(intern|internship|co-?op|fellow(ship)?|student|apprentice|summer|undergrad(uate)?|university|new grad|graduate|entry[- ]level|early career|junior|associate|research assistant|reu)\b/i;
const NEWGRAD = /\b(new grad|graduate|entry[- ]level|early career|junior|associate|university|i\b|engineer i\b)/i;
const ABROAD = /\b(canada|uk|united kingdom|england|london|ireland|india|germany|poland|finland|france|netherlands|spain|italy|sweden|switzerland|israel|singapore|china|hong kong|taiwan|japan|korea|australia|brazil|mexico|emea|apac|europe)\b/i;
/** Remote only helps a US student if it's remote in the US (or just "Remote"). */
export const remoteHere = (o: Opening) => o.remote && o.locations.some((l) => /remote/i.test(l) && !ABROAD.test(l));
const SENIOR = /\b(senior|sr\.?|staff|principal|lead|manager|director|head of|vp|architect)\b/i;

/** Score 0–100 with the reasons, or null if the posting is ruled out. */
export function score(o: Opening, p: Profile, now: Date): { score: number; why: string[] } | null {
	const title = o.title, all = `${o.title} ${o.category} ${o.company}`;
	if (p.avoid.some((w) => has(title, w))) return null;
	if (SENIOR.test(title) && !STUDENT.test(title)) return null;
	const intern = p.levels.includes("internship"), grad = p.levels.includes("new grad");
	const fromIntern = o.source === "Simplify internships", fromGrad = o.source === "Simplify new grad";
	const studentish = fromIntern || fromGrad || isFound(o) || STUDENT.test(title) || /\b(internship|entry level)\b/i.test(o.category);
	if (!studentish) return null;
	const picked = isFound(o); // their assistant checked the level and eligibility when it read the posting
	if (!picked && !intern && (fromIntern || /\b(intern|internship|co-?op)\b/i.test(title))) return null;
	if (!picked && !grad && (fromGrad || (NEWGRAD.test(title) && !/\b(intern|internship|co-?op|student|fellow)\b/i.test(title)))) return null;
	if (p.terms.length && o.terms.length && !o.terms.some((t) => p.terms.some((x) => x.toLowerCase() === t.toLowerCase()))) return null;
	if (!p.citizen && /citizenship is required/i.test(o.sponsorship)) return null;
	if (p.sponsorship && /does not offer sponsorship|citizenship is required/i.test(o.sponsorship)) return null;

	let s = 20;
	const why: string[] = [];
	const roleHits = p.roles.filter((r) => has(title, r));
	const catHits = p.roles.filter((r) => !roleHits.includes(r) && has(o.category, r));
	if (roleHits.length) { s += Math.min(40, 25 * roleHits.length); why.push(roleHits.join(", ")); }
	if (catHits.length) { s += 10; why.push(`${catHits[0]} team`); }
	const skillHits = p.skills.filter((k) => has(all, k));
	if (skillHits.length) { s += Math.min(15, 5 * skillHits.length); why.push(skillHits.slice(0, 3).join(", ")); }
	const place = o.locations.find((l) => p.locations.some((x) => has(l, x)));
	if (place) { s += 15; why.push(place); } else if (p.remote && remoteHere(o)) { s += 10; why.push("remote"); }
	const listed = p.companies.some((c) => { const b = boardUrl(c); return !!b && (b.board.toLowerCase() === o.company.toLowerCase() || o.id.startsWith(`${b.kind}:${b.board}:`)); });
	// Nothing to do with the work they want: not theirs. An empty profile keeps nothing, so a new student never gets someone else's field.
	if (!roleHits.length && !catHits.length && !listed && !isFound(o)) return null;
	if (listed) { s += 10; why.push("on your list"); }
	const days = (now.getTime() - Date.parse(o.posted)) / 864e5;
	if (days <= 3) { s += 10; why.push("posted in the last 3 days"); } else if (days > 30) s -= 10;
	if (isFound(o)) { s += 30; why.push(`from ${o.source}`); } // their assistant already read it against their profile
	else if (!roleHits.length && !catHits.length) s -= 15;
	return { score: Math.max(0, Math.min(100, s)), why };
}

/** Adds what's new, rescores the rest, keeps everything the student acted on, and drops the weakest beyond `keep`. */
export function merge(store: Store, found: Opening[], p: Profile, now: Date, keep = 400, autoQueue = 0): { store: Store; added: Match[] } {
	const iso = now.toISOString(), byId = new Map(store.openings.map((m) => [m.id, m]));
	const added: Match[] = [];
	// The same posting often has several ids (one per location or board): one row each.
	const sameJob = (o: Opening) => `${o.company}|${o.title}`.toLowerCase().replace(/\s+/g, " ");
	const seen = new Set<string>(store.openings.map(sameJob));
	for (const o of found) {
		if (!byId.has(o.id) && seen.has(sameJob(o))) continue;
		seen.add(sameJob(o));
		const r = score(o, p, now), old = byId.get(o.id);
		if (old) { byId.set(o.id, { ...old, ...o, score: r?.score ?? 0, why: r?.why ?? [] }); continue; }
		if (!r) continue;
		const m: Match = { ...o, ...r, found: iso, status: autoQueue && r.score >= autoQueue ? "queued" : "new" };
		byId.set(o.id, m);
		added.push(m);
	}
	// Unread openings that no longer fit (the profile changed, or they were kept by an older version) go.
	const kept = [...byId.values()].filter((m) => m.status !== "new" || score(m, p, now) !== null).sort((a, b) => b.score - a.score || b.posted.localeCompare(a.posted));
	const acted = kept.filter((m) => m.status !== "new");
	const fresh = kept.filter((m) => m.status === "new").slice(0, Math.max(0, keep - acted.length));
	return { store: { ...store, checked: iso, openings: [...acted, ...fresh].sort((a, b) => b.score - a.score) }, added };
}

export function parseStore(text: string | null): Store {
	if (!text) return { checked: "", problems: [], openings: [] };
	const d = JSON.parse(text) as Partial<Store>;
	return { checked: d.checked ?? "", problems: d.problems ?? [], openings: Array.isArray(d.openings) ? d.openings : [] };
}

// ---------- the run window ----------

export const RUNS: [string, number | "always"][] = [["Off", 0], ["1 hour", 1], ["4 hours", 4], ["1 day", 24], ["1 week", 168], ["Always", "always"]];
export type Until = number | "always" | null; // ms timestamp, always, or off

export function untilFor(choice: number | "always", now: number): Until {
	return choice === "always" ? "always" : choice ? now + choice * 3600e3 : null;
}
export const running = (u: Until, now: number) => u === "always" || (typeof u === "number" && u > now);
export const due = (checked: string, everyMin: number, now: number) => !checked || now - Date.parse(checked) >= everyMin * 60e3 - 30e3;
