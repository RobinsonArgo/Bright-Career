import { ItemView, MarkdownRenderer, Setting, TFile, normalizePath, type WorkspaceLeaf } from "obsidian";
import { showNeedsArgoLink } from "./argo";
import { RUNS, applyOn, applySite, signInFirst, untilFor, type Match } from "./jobs";
import { STAGES, STAGE_NAMES, needsAttention, type Application } from "./notes";
import type BrightCareer from "./main";

export const VIEW = "bright-career";
const TABS: [string, string][] = [["find", "Find"], ["apps", "Applications"], ["resume", "Resume"], ["projects", "Projects"], ["contacts", "Contacts"], ["profile", "Profile"]];
const FILTERS: [string, string][] = [["new", "New"], ["saved", "Saved"], ["queued", "To apply"], ["applying", "With Claude"], ["hidden", "Hidden"], ["all", "All"]];

const ago = (iso: string) => {
	if (!iso) return "never";
	const m = Math.round((Date.now() - Date.parse(iso)) / 60e3);
	return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`;
};
const when = (t: number) => new Date(t).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" });
const csv = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);

export class CareerView extends ItemView {
	private search = "";
	constructor(leaf: WorkspaceLeaf, private plugin: BrightCareer) { super(leaf); }
	getViewType() { return VIEW; }
	getDisplayText() { return "Bright Career"; }
	getIcon() { return "briefcase"; }
	async onOpen() { this.contentEl.addClass("bk-root"); this.draw(); }
	async onClose() { /* nothing to clean up */ }

	draw() {
		const el = this.contentEl, p = this.plugin, s = p.settings;
		if (el.contains(activeDocument.activeElement) && activeDocument.activeElement?.matches("input, textarea")) return; // don't redraw under someone typing
		const scroll = el.querySelector(".bk-body")?.scrollTop ?? 0;
		el.empty();
		if (!p.linked) { showNeedsArgoLink(el, "Bright Career", () => void p.checkLink(), p.ai); return; }
		const top = el.createDiv("bk-top");
		top.createSpan({ cls: "bk-brand", text: "BRIGHT CAREER" });
		const tabs = top.createDiv("bk-chips");
		for (const [id, label] of TABS) this.chip(tabs, label, s.tab === id, () => { s.tab = id; void p.saveSettings(); this.draw(); });
		const body = el.createDiv("bk-body");
		window.requestAnimationFrame(() => { body.scrollTop = scroll; });
		const screens: Record<string, () => void> = {
			apps: () => this.apps(body), resume: () => void this.resume(body), projects: () => this.projects(body), contacts: () => this.contacts(body), profile: () => this.profile(body),
		};
		(screens[s.tab] ?? (() => this.find(body)))();
	}

	private chip(parent: HTMLElement, text: string, on: boolean, click: () => void, cls = ""): HTMLButtonElement {
		const b = parent.createEl("button", { cls: `bk-chip ${cls}`.trim(), text });
		b.toggleClass("is-on", on);
		b.addEventListener("click", click);
		return b;
	}
	private button(parent: HTMLElement, text: string, click: () => void, cta = false): HTMLButtonElement {
		const b = parent.createEl("button", { cls: cta ? "bk-chip mod-cta" : "bk-chip", text });
		b.addEventListener("click", click);
		return b;
	}
	private section(parent: HTMLElement, title: string): HTMLElement {
		const s = parent.createDiv("bk-section");
		s.createEl("h4", { text: title });
		return s;
	}

	// ---------- Find ----------

	private find(body: HTMLElement) {
		const p = this.plugin, s = p.settings, now = Date.now();
		const run = body.createDiv("bk-run");
		const head = run.createDiv("bk-run-head");
		const dot = head.createSpan("bk-pulse");
		dot.toggleClass("is-on", p.isRunning());
		head.createSpan({ cls: "bk-run-title", text: p.searching ? "Searching now…" : p.isRunning() ? (s.until === "always" ? "Always looking" : `Looking until ${when(s.until as number)}`) : "Not looking right now" });
		head.createSpan({ cls: "bk-muted", text: `Last checked ${ago(p.store.checked)} · every ${s.every} min while on` });
		const chips = run.createDiv("bk-chips");
		chips.createSpan({ cls: "bk-muted", text: "Keep looking for" });
		const cur = s.until === "always" ? "always" : s.until === null || !p.isRunning() ? 0 : null;
		for (const [label, v] of RUNS) this.chip(chips, label, cur === v, () => void p.setRun(untilFor(v, now)));
		this.button(chips, "Search now", () => void p.search(true)).disabled = p.searching;
		this.button(chips, `Search my job sites with ${p.ai.name}`, () => p.findOnMySites()).setAttribute("aria-label", `${p.ai.name} looks on the sites you sign in to (${s.profile.sites.join(", ") || "Handshake, LinkedIn, your school's career site"}), employers' own pages and the web, and adds what fits you here. You sign in yourself; it only reads.`);
		if (!s.profile.roles.length) {
			const need = run.createDiv({ cls: "bk-warn", text: `Openings are scored against your profile, and it's empty. ${p.ai.name} can fill it in from what this vault already knows about you, or type it on the Profile tab. ` });
			this.button(need, `Set me up from my vault with ${p.ai.name}`, () => p.setUpFromVault(), true);
		}
		if (p.store.problems.length) run.createDiv({ cls: "bk-muted", text: `Didn't answer last time: ${p.store.problems.join("; ")}` });

		const all = p.store.openings;
		const count = (f: string) => all.filter((m) => (f === "all" ? m.status !== "hidden" : m.status === f) && (f !== "new" || m.score >= s.minScore)).length;
		const row = body.createDiv("bk-chips bk-filter");
		for (const [id, label] of FILTERS) this.chip(row, `${label.replace("Claude", p.ai.name)} · ${count(id)}`, s.filter === id, () => { s.filter = id; void p.saveSettings(); this.draw(); });
		const box = row.createEl("input", { type: "search", cls: "bk-search", placeholder: "Filter by company, title or place" });
		box.value = this.search;
		box.addEventListener("input", () => {
			this.search = box.value.toLowerCase();
			body.querySelectorAll<HTMLElement>(".bk-job").forEach((j) => j.toggle(!this.search || (j.dataset.text ?? "").includes(this.search)));
		});

		const queued = all.filter((m) => m.status === "queued");
		if (queued.length) {
			const bar = body.createDiv("bk-applybar");
			bar.createSpan({ text: `${queued.length} on your apply list. ${p.ai.name} tailors your resume, fills each application and stops before submitting, so you check and send each one.` });
			this.button(bar, `Apply with ${p.ai.name} (${queued.length})`, () => void p.applyWithClaude(queued), true);
			const sites = signInFirst(queued);
			if (sites.length) {
				const first = body.createDiv("bk-applybar");
				first.createSpan({ text: `Sign in to ${sites.length === 1 ? "this site" : "these sites"} in Chrome first, so ${p.ai.name} can go straight to the forms:` });
				for (const st of sites) this.button(first, `${st.label} ↗`, () => window.open(st.home));
			}
		}

		const list = all.filter((m) => (s.filter === "all" ? m.status !== "hidden" : m.status === s.filter) && (s.filter !== "new" || m.score >= s.minScore));
		if (!list.length) {
			body.createDiv({ cls: "bk-empty", text: all.length ? "Nothing here." : "No openings yet. Pick how long to keep looking, or Search now." });
			return;
		}
		for (const m of list.slice(0, 150)) this.job(body, m);
		if (list.length > 150) body.createDiv({ cls: "bk-muted", text: `${list.length - 150} more, lower scores. Raise the bar on the Profile tab or filter above.` });
	}

	private job(parent: HTMLElement, m: Match) {
		const p = this.plugin;
		const r = parent.createDiv("bk-job");
		r.dataset.text = `${m.company} ${m.title} ${m.locations.join(" ")}`.toLowerCase();
		r.toggle(!this.search || r.dataset.text.includes(this.search));
		const sc = r.createDiv({ cls: "bk-score", text: String(m.score) });
		sc.addClass(m.score >= 75 ? "is-high" : m.score >= 55 ? "is-mid" : "is-low");
		const main = r.createDiv("bk-main");
		main.createDiv({ cls: "bk-title", text: m.title });
		main.createDiv({ cls: "bk-muted", text: [m.company, m.locations.slice(0, 3).join("; ") + (m.locations.length > 3 ? ` +${m.locations.length - 3}` : ""), m.terms.join(", "), `posted ${ago(m.posted)}`, applyOn(applySite(m.url))].filter(Boolean).join(" · ") });
		if (m.why.length) {
			const why = main.createDiv("bk-why");
			for (const w of m.why) why.createSpan({ cls: "bk-tag", text: w });
		}
		const btns = r.createDiv("bk-btns");
		if (m.status === "new" || m.status === "hidden") this.button(btns, "Save", () => void p.setStatus([m.id], "saved"));
		if (m.status !== "queued" && m.status !== "applying") this.button(btns, "Add to apply list", () => void p.setStatus([m.id], "queued"), true);
		if (m.status === "queued") this.button(btns, `Apply with ${p.ai.name}`, () => void p.applyWithClaude([m]), true);
		if (m.status === "queued" || m.status === "saved") this.button(btns, "Remove", () => void p.setStatus([m.id], "new"));
		if (m.status === "applying") this.button(btns, "Open note", () => void p.applicationFor(m).then((f) => p.app.workspace.getLeaf("tab").openFile(f)));
		if (m.status !== "hidden") this.button(btns, "Hide", () => void p.setStatus([m.id], "hidden"));
		this.button(btns, "Posting ↗", () => window.open(m.url));
	}

	// ---------- Applications ----------

	private apps(body: HTMLElement) {
		const p = this.plugin, apps = p.applications(), today = new Date();
		const top = body.createDiv("bk-chips");
		top.createSpan({ cls: "bk-muted", text: `${apps.length} applications · notes in ${p.settings.appFolder}` });
		const attention = apps.map((a) => [a, needsAttention(a, today)] as const).filter(([, n]) => n);
		if (attention.length) {
			const sec = this.section(body, `Needs you · ${attention.length}`);
			for (const [a, why] of attention) this.appCard(sec, a, why);
		}
		const board = body.createDiv("bk-board");
		const cols: [string, string[]][] = [["To apply", ["queued", "applying"]], ["Applied", ["applied"]], ["Interviewing", ["interview"]], ["Offer", ["offer"]], ["Closed", ["rejected", "withdrawn"]]];
		for (const [title, stages] of cols) {
			const list = apps.filter((a) => stages.includes(a.stage)).sort((x, y) => (y.applied ?? "").localeCompare(x.applied ?? ""));
			const col = board.createDiv("bk-col");
			col.createEl("h4", { text: `${title} · ${list.length}` });
			for (const a of list) this.appCard(col, a, needsAttention(a, today));
		}
		if (!apps.length) body.createDiv({ cls: "bk-empty", text: `No applications yet. On the Find tab, add openings to your apply list, then Apply with ${p.ai.name}.` });
	}

	private appCard(parent: HTMLElement, a: Application, attention: string | null) {
		const p = this.plugin;
		const c = parent.createDiv("bk-card");
		c.createDiv({ cls: "bk-title", text: a.company });
		c.createDiv({ cls: "bk-muted", text: a.role });
		const meta = [a.applied && `applied ${a.applied}`, a.deadline && `deadline ${a.deadline}`, a.next && `next ${a.next}`].filter(Boolean).join(" · ");
		if (meta) c.createDiv({ cls: "bk-muted", text: meta });
		if (attention) c.createDiv({ cls: "bk-warn", text: attention });
		const row = c.createDiv("bk-btns");
		const pick = row.createEl("select", { cls: "dropdown" });
		for (const st of STAGES) pick.createEl("option", { text: STAGE_NAMES[st].replace("Claude", p.ai.name), value: st }).selected = st === a.stage;
		pick.addEventListener("change", () => void p.setStage(a, pick.value));
		this.button(row, "Note", () => void p.openPath(a.path));
		if (a.url) this.button(row, "↗", () => window.open(a.url));
		if (a.stage === "applied" && attention) this.button(row, "Draft follow-up", () => p.ask(`Draft a short, polite follow-up email about my application in ${a.path} (read it first, plus any contact notes for ${a.company}). Save the draft under a "## Follow-up" heading in that note. Don't send anything.`));
	}

	// ---------- Resume ----------

	private async resume(body: HTMLElement) {
		const p = this.plugin, path = normalizePath(p.settings.resumeNote), f = this.app.vault.getAbstractFileByPath(path);
		const row = body.createDiv("bk-chips");
		if (!(f instanceof TFile)) {
			const box = body.createDiv("bk-empty");
			box.createEl("h3", { text: "No resume note yet" });
			box.createEl("p", { text: `Your resume lives in ${path} as Markdown: easy to edit, and ${p.ai.name} can tailor a copy for each application.` });
			this.button(box, "Start one from my profile and projects", () => void p.makeResume(), true);
			this.button(box, `Ask ${p.ai.name} to write it from my vault`, () => p.ask(`Write my one-page resume in ${path} (Markdown, sections: Education, Projects, Experience, Skills) from my notes in this vault: my classes, projects (notes with type: project), skills and activities. Only true facts; mark anything you're unsure of with (check). My profile:\n${p.profileText()}`));
			return;
		}
		this.button(row, "Edit", () => void p.openPath(path), true);
		this.button(row, "Save as PDF", () => void this.app.workspace.getLeaf("tab").openFile(f).then(() => { (this.app as unknown as { commands: { executeCommandById(id: string): boolean } }).commands.executeCommandById("workspace:export-pdf"); }));
		this.button(row, `Review it with ${p.ai.name}`, () => p.ask(`Review my resume in ${path} like a recruiter for ${p.settings.profile.roles.join(", ") || "the roles I want"}: what's strong, what's weak, what's missing, and rewrite the weakest bullets with numbers where my notes support them. Ask before changing the note.`));
		const pick = row.createEl("select", { cls: "dropdown" });
		pick.createEl("option", { text: "Tailor for an opening…", value: "" });
		for (const m of p.store.openings.filter((x) => ["saved", "queued", "applying"].includes(x.status)).slice(0, 40)) pick.createEl("option", { text: `${m.company}: ${m.title}`, value: m.id });
		pick.addEventListener("change", () => {
			const m = p.store.openings.find((x) => x.id === pick.value);
			if (m) void p.applicationFor(m).then((n) => p.ask(`Tailor my resume (${path}) for ${m.company}'s "${m.title}" (${m.url}). Write the tailored version under "## Tailored resume" in ${n.path}, leaving ${path} as it is. Only true facts from my notes.`));
		});
		const sheet = body.createDiv("bk-resume markdown-rendered");
		await MarkdownRenderer.render(this.app, await this.app.vault.cachedRead(f), sheet, f.path, this);
	}

	// ---------- Projects ----------

	private projects(body: HTMLElement) {
		const p = this.plugin, list = p.projects();
		const row = body.createDiv("bk-chips");
		const name = row.createEl("input", { type: "text", cls: "bk-search", placeholder: "New project name" });
		this.button(row, "Add project", () => { if (name.value.trim()) void p.newProject(name.value.trim()); else name.focus(); }, true);
		this.button(row, `Find my projects with ${p.ai.name}`, () => p.ask(`Look through this vault and my code folders for things I've built (apps, plugins, research, lab work, class projects). For each one that doesn't have a project note yet, make one in ${p.settings.projectFolder} with type: project, summary (one sentence), skills (list), link (repo or page) and date, plus 2–3 resume bullets with real numbers where my notes have them. Show me the list before writing.`));
		if (!list.length) { body.createDiv({ cls: "bk-empty", text: "No project notes yet. Any note with type: project shows up here." }); return; }
		const grid = body.createDiv("bk-grid");
		for (const x of list) {
			const c = grid.createDiv("bk-card");
			c.createDiv({ cls: "bk-title", text: x.name });
			c.createDiv({ cls: "bk-muted", text: x.date });
			if (x.summary) c.createDiv({ text: x.summary });
			if (x.skills.length) { const t = c.createDiv("bk-why"); for (const k of x.skills) t.createSpan({ cls: "bk-tag", text: k }); }
			const b = c.createDiv("bk-btns");
			this.button(b, "Note", () => void p.openPath(x.path));
			if (x.link) this.button(b, "Link ↗", () => window.open(x.link));
			this.button(b, "Resume bullets", () => p.ask(`Write 3 strong resume bullets for my project in ${x.path} (what I built, the tools, a real result or number from my notes). Put them under "## Resume bullets" in that note.`));
		}
	}

	// ---------- Contacts ----------

	private contacts(body: HTMLElement) {
		const p = this.plugin, list = p.contacts(), today = new Date().toISOString().slice(0, 10);
		const row = body.createDiv("bk-chips");
		const name = row.createEl("input", { type: "text", cls: "bk-search", placeholder: "Name" });
		const company = row.createEl("input", { type: "text", cls: "bk-search", placeholder: "Company or school" });
		this.button(row, "Add contact", () => { if (name.value.trim()) void p.newContact(name.value.trim(), company.value.trim()); else name.focus(); }, true);
		const due = list.filter((c) => c.next && c.next <= today);
		if (due.length) { const s = this.section(body, `Reach out · ${due.length}`); for (const c of due) this.contact(s, c); }
		const byCompany = new Map<string, typeof list>();
		for (const c of list) byCompany.set(c.company || "Other", [...(byCompany.get(c.company || "Other") ?? []), c]);
		for (const [co, people] of [...byCompany].sort((a, b) => a[0].localeCompare(b[0]))) {
			const s = this.section(body, `${co} · ${people.length}`);
			const open = p.store.openings.filter((m) => m.company.toLowerCase() === co.toLowerCase() && m.status !== "hidden").length;
			if (open) s.createDiv({ cls: "bk-muted", text: `${open} opening${open > 1 ? "s" : ""} here on the Find tab` });
			for (const c of people) this.contact(s, c);
		}
		if (!list.length) body.createDiv({ cls: "bk-empty", text: "No contacts yet. Any note with type: contact shows up here, grouped by company." });
	}

	private contact(parent: HTMLElement, c: ReturnType<BrightCareer["contacts"]>[number]) {
		const p = this.plugin;
		const r = parent.createDiv("bk-job");
		const main = r.createDiv("bk-main");
		main.createDiv({ cls: "bk-title", text: c.name });
		main.createDiv({ cls: "bk-muted", text: [c.role, c.company, c.how, c.last && `last talked ${c.last}`, c.next && `reach out ${c.next}`].filter(Boolean).join(" · ") });
		const b = r.createDiv("bk-btns");
		this.button(b, "Note", () => void p.openPath(c.path));
		this.button(b, "Draft a message", () => p.ask(`Draft a short, genuine message to ${c.name} (${c.path}; read it first) about ${p.settings.profile.roles[0] ?? "opportunities"} at ${c.company || "their company"}: who I am, why them, one specific ask. Save it in that note under "## Drafts". Don't send it.`));
	}

	// ---------- Profile ----------

	private profile(body: HTMLElement) {
		const p = this.plugin, s = p.settings, pr = s.profile;
		body.createDiv({ cls: "bk-muted bk-hint", text: `What you're looking for. Openings are scored against this, and ${p.ai.name} uses it when filling applications. Saved in this vault only.` });
		this.button(body.createDiv("bk-chips"), `Set this up from my vault with ${p.ai.name}`, () => p.setUpFromVault(), !pr.roles.length);
		const el = body.createDiv("bk-form");
		const save = () => { void p.saveSettings(); };
		const text = (name: string, desc: string, get: () => string, set: (v: string) => void, area = false) => {
			const st = new Setting(el).setName(name).setDesc(desc);
			if (area) st.addTextArea((t) => { t.setValue(get()).onChange((v) => { set(v); save(); }); t.inputEl.rows = 4; });
			else st.addText((t) => t.setValue(get()).onChange((v) => { set(v); save(); }));
		};
		new Setting(el).setName("About you").setHeading();
		text("School", "", () => pr.school, (v) => { pr.school = v; });
		text("Degree", "What you're studying, or the degree you'll finish with.", () => pr.degree, (v) => { pr.degree = v; });
		text("Graduation year", "", () => pr.gradYear, (v) => { pr.gradYear = v; });
		text("Skills", "Comma-separated: python, c++, cad, lab techniques…", () => pr.skills.join(", "), (v) => { pr.skills = csv(v); }, true);
		new Setting(el).setName("US citizen").setDesc("Some roles (often defense and government labs) require it.").addToggle((t) => t.setValue(pr.citizen).onChange((v) => { pr.citizen = v; save(); }));
		new Setting(el).setName("Needs visa sponsorship").addToggle((t) => t.setValue(pr.sponsorship).onChange((v) => { pr.sponsorship = v; save(); }));
		new Setting(el).setName("What you want").setHeading();
		new Setting(el).setName("Looking for").addToggle((t) => t.setValue(pr.levels.includes("internship")).setTooltip("Internships").onChange((v) => { pr.levels = [...pr.levels.filter((x) => x !== "internship"), ...(v ? ["internship"] : [])]; save(); }))
			.addExtraButton((b) => b.setIcon("info").setTooltip("Left: internships · right: new grad jobs"))
			.addToggle((t) => t.setValue(pr.levels.includes("new grad")).setTooltip("New grad jobs").onChange((v) => { pr.levels = [...pr.levels.filter((x) => x !== "new grad"), ...(v ? ["new grad"] : [])]; s.sources.newgrad = v; save(); }));
		text("Terms", "Comma-separated, like Summer 2027. Leave empty for any.", () => pr.terms.join(", "), (v) => { pr.terms = csv(v); });
		text("Kinds of work", "Comma-separated words that should be in the job title: software, research, real estate, marketing, finance, nursing…", () => pr.roles.join(", "), (v) => { pr.roles = csv(v); }, true);
		text("Places", "Comma-separated cities or states: Los Angeles, CA, Seattle…", () => pr.locations.join(", "), (v) => { pr.locations = csv(v); });
		new Setting(el).setName("Remote is fine").addToggle((t) => t.setValue(pr.remote).onChange((v) => { pr.remote = v; save(); }));
		text("Rule out", "Comma-separated words that skip a posting: senior, PhD, sales…", () => pr.avoid.join(", "), (v) => { pr.avoid = csv(v); });
		text("Companies to watch", "One per line, by the job board they use: greenhouse:anthropic, lever:palantir, ashby:openai, smartrecruiters:Colliers. The name is the last part of their jobs page address. Employers on other systems are covered by Search my job sites.", () => pr.companies.join("\n"), (v) => { pr.companies = v.split("\n").map((x) => x.trim()).filter(Boolean); }, true);
		text("Job sites you use", `Comma-separated sites you have your own account on: Handshake, LinkedIn, your school's career site. ${p.ai.name} reads openings there when you press Search my job sites; you sign in yourself.`, () => pr.sites.join(", "), (v) => { pr.sites = csv(v); });
		new Setting(el).setName("Searching").setHeading();
		new Setting(el).setName("Student internship list").setDesc("Simplify's list of thousands of internships, updated daily (github.com/SimplifyJobs).").addToggle((t) => t.setValue(s.sources.internships).onChange((v) => { s.sources.internships = v; save(); }));
		new Setting(el).setName("New grad list").setDesc("Simplify's new grad jobs.").addToggle((t) => t.setValue(s.sources.newgrad).onChange((v) => { s.sources.newgrad = v; save(); }));
		new Setting(el).setName("Check every (minutes)").addSlider((sl) => sl.setLimits(15, 240, 15).setValue(s.every).onChange((v) => { s.every = v; save(); }));
		new Setting(el).setName("Show openings scoring at least").addSlider((sl) => sl.setLimits(0, 90, 5).setValue(s.minScore).onChange((v) => { s.minScore = v; save(); }));
		new Setting(el).setName("Add to the apply list on its own at").setDesc("Openings that score this high go straight onto your apply list. 0 is off. You still check and submit each one.").addSlider((sl) => sl.setLimits(0, 100, 5).setValue(s.autoQueue).onChange((v) => { s.autoQueue = v; save(); }));
		new Setting(el).setName("Rescore what's saved").setDesc("After changing your profile.").addButton((b) => b.setButtonText("Search and rescore now").onClick(() => void p.search(true)));
	}
}
