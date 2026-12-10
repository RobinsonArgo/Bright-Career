import { App, FileSystemAdapter, Notice, Platform, Plugin, PluginSettingTab, Setting, TFile, normalizePath, requestUrl } from "obsidian";
import { askClaude } from "./claude";
import { due, foundPath, gather, merge, parseStore, running, type Match, type Profile, type Sources, type Store, type Until } from "./jobs";
import {
	applicationNote, applicationTitle, contactNote, isoDay, projectNote, readApplication, readContact, readProject, resumeNote, safeName,
	type Application, type Contact, type Project,
} from "./notes";
import { CLAUDE, assistant, commandFor, hasArgoLink } from "./argo";
import { STARTER, mergeList, newStarter } from "./starter";
import { installSkill } from "./skill";
import SKILL from "./career-skill.txt";
import { CareerView, VIEW } from "./view";

export interface Settings {
	profile: Profile;
	sources: Sources;
	until: Until;
	every: number;
	minScore: number;
	autoQueue: number;
	storePath: string;
	appFolder: string;
	contactFolder: string;
	projectFolder: string;
	resumeNote: string;
	claude: string;
	tab: string;
	filter: string;
	askedSetup?: boolean; // the first-run setup from the vault was started once
	starterMade?: string; // when Argo-Link setup's profile was last applied
}
export const DEFAULTS: Settings = {
	profile: {
		school: "", degree: "", gradYear: "", levels: ["internship"], terms: [], roles: [], skills: [], locations: [], remote: true,
		citizen: true, sponsorship: false, avoid: ["senior", "staff", "principal", "phd"], companies: [], sites: [],
	},
	sources: { internships: true, newgrad: false },
	until: "always",
	every: 30,
	minScore: 50,
	autoQueue: 0,
	storePath: "raw/Career/openings.json",
	appFolder: "wiki/Career/Applications",
	contactFolder: "wiki/Career/Contacts",
	projectFolder: "wiki/Projects",
	resumeNote: "wiki/Career/Resume.md",
	claude: "claude",
	tab: "find",
	filter: "new",
};

/** Raise this whenever career-skill.txt changes, so vaults get the new text. */
const SKILL_VERSION = 5;

export default class BrightCareer extends Plugin {
	settings: Settings = DEFAULTS;
	store: Store = { checked: "", problems: [], openings: [] };
	searching = false;
	linked = false; // Bright Career runs only in an Argo-Link vault
	ai = CLAUDE; // Codex in a vault set up for Codex
	private status: HTMLElement | null = null;

	async onload() {
		const saved = (await this.loadData()) as Partial<Settings> | null;
		this.settings = { ...structuredClone(DEFAULTS), ...saved, profile: { ...DEFAULTS.profile, ...saved?.profile }, sources: { ...DEFAULTS.sources, ...saved?.sources } };
		this.linked = await hasArgoLink(this.app);
		this.ai = await assistant(this.app);
		await this.putSkill();
		await this.applyStarter();
		this.registerView(VIEW, (leaf) => new CareerView(leaf, this));
		this.addRibbonIcon("briefcase", "Open Bright Career", () => void this.open());
		this.addCommand({ id: "open", name: "Open", callback: () => void this.open() });
		this.addCommand({ id: "search", name: "Search for openings now", callback: () => void this.search(true) });
		this.addCommand({ id: "stop", name: "Stop searching", callback: () => void this.setRun(null) });
		this.addSettingTab(new CareerSettings(this.app, this));
		this.status = this.addStatusBarItem();
		this.status.addClass("mod-clickable");
		this.status.addEventListener("click", () => void this.open());
		this.app.workspace.onLayoutReady(() => { if (this.linked) void this.reload().then(() => { void this.firstRun(); window.setTimeout(() => void this.tick(), 15000); }); });
		this.registerInterval(window.setInterval(() => void this.tick(), 60 * 1000));
		const watched = () => [this.settings.storePath].map(normalizePath);
		this.registerEvent(this.app.vault.on("modify", (f) => { if (watched().includes(f.path) && !this.searching) void this.reload(); }));
		const fromSetup = (f: { path: string }) => {
			if (f.path === STARTER) void this.applyStarter().then(() => this.search(false));
			else if (f.path === normalizePath(foundPath(this.settings.storePath))) void this.search(false);
		};
		this.registerEvent(this.app.vault.on("create", fromSetup));
		this.registerEvent(this.app.vault.on("modify", fromSetup));
		this.registerEvent(this.app.metadataCache.on("changed", (f) => { if (f.path.endsWith(".md")) this.redrawSoon(); }));
	}

	async saveSettings() { await this.saveData(this.settings); }

	/** The career skill goes into an Argo-Link vault, where its assistant looks for skills. */
	async putSkill() {
		if (!this.linked) return;
		try { await installSkill(this.app, this.ai, SKILL, SKILL_VERSION); } catch (e) { console.error("Bright Career couldn't write its skill", e); }
	}

	/** Right after install the profile is empty: start the setup from the vault once, so the first openings the student sees are in their field. */
	async firstRun() {
		if (this.settings.askedSetup || this.settings.profile.roles.length) return;
		this.settings.askedSetup = true;
		await this.saveSettings();
		new Notice(`Bright Career: ${this.ai.name} is setting up your profile from your vault and looking for openings in your field. This can take a while.`, 12000);
		this.setUpFromVault();
	}

	/** Ask the vault's assistant to fill the profile from what the vault already knows about the student. */
	setUpFromVault() { this.ask(`${this.ai.skill}career profile: set up my Bright Career profile from what this vault already knows about me.`); }

	/** Fill the profile from raw/Profile/Add-ons.json, which the career skill writes: its answers win, lists are merged, the student can edit after. */
	async applyStarter() {
		const st = await newStarter<{ profile?: Partial<Profile> }>(this.app, "career", this.settings.starterMade);
		if (!st?.data.profile) return;
		const p = this.settings.profile, q = st.data.profile;
		for (const [k, v] of Object.entries(q) as [keyof Profile, Profile[keyof Profile]][]) {
			if (Array.isArray(v)) (p[k] as string[]) = mergeList(v, (p[k] as string[]) ?? []);
			else if (v !== "" && v !== undefined && v !== null) (p as unknown as Record<string, unknown>)[k] = v;
		}
		this.settings.starterMade = st.made;
		await this.saveSettings();
		new Notice("Bright Career: profile filled in from your vault. Change anything on the Profile tab.");
	}

	async checkLink() {
		this.linked = await hasArgoLink(this.app);
		this.ai = await assistant(this.app);
		await this.putSkill();
		if (this.linked) await this.reload();
		else new Notice("Argo-Link isn't set up in this vault yet.");
		this.redraw();
	}

	isRunning() { return running(this.settings.until, Date.now()); }

	async setRun(until: Until) {
		this.settings.until = until;
		await this.saveSettings();
		this.redraw();
		if (this.isRunning()) void this.search(false);
	}

	/** Every minute: search if the window is open and it's been `every` minutes. */
	async tick() {
		if (!this.linked || this.searching || !this.isRunning() || !due(this.store.checked, this.settings.every, Date.now())) { this.redraw(); return; }
		await this.search(false);
	}

	async search(manual: boolean) {
		if (!this.linked) { if (manual) new Notice("Bright Career needs Argo-Link in this vault."); return; }
		if (this.searching) return;
		if (!this.settings.profile.roles.length && !this.settings.profile.companies.length) { if (manual) new Notice("Fill in your profile first (Profile tab, or Set me up from my vault), so the search knows your field."); return; }
		this.searching = true;
		this.redraw();
		try {
			const get = async (url: string) => (await requestUrl({ url, headers: { Accept: "application/json" } })).json as unknown;
			const now = new Date(), s = this.settings;
			const { openings, problems } = await gather(get, s.profile, s.sources, now, await this.readFound());
			const { store, added } = merge(this.store, openings, s.profile, now, 400, s.autoQueue);
			this.store = { ...store, problems };
			await this.writeStore();
			const good = added.filter((m) => m.score >= s.minScore);
			if (good.length) new Notice(`Bright Career: ${good.length} new opening${good.length > 1 ? "s" : ""} that fit you${s.autoQueue ? `, ${added.filter((m) => m.status === "queued").length} added to your apply list` : ""}.`, 8000);
			else if (manual) new Notice(`Bright Career: checked ${openings.length} openings, nothing new that fits.`);
			if (problems.length && manual) new Notice(`Some sources didn't answer: ${problems.join("; ")}`, 10000);
		} catch (e) {
			if (manual) new Notice(`Bright Career couldn't search: ${(e as Error).message}`, 8000);
		} finally {
			this.searching = false;
			this.redraw();
		}
	}

	/** What the assistant found on the student's own job sites, if it has looked. */
	private async readFound(): Promise<unknown> {
		const path = normalizePath(foundPath(this.settings.storePath));
		try { return (await this.app.vault.adapter.exists(path)) ? JSON.parse(await this.app.vault.adapter.read(path)) : null; } catch { return null; }
	}

	/** Ask the assistant to look where this add-on can't: the job sites the student signs in to, employers' own pages and the web. */
	findOnMySites() { this.ask(`${this.ai.skill}career find: look for openings that fit me on my own job sites and the web, and add them to Bright Career.`); }

	private async writeStore() {
		const path = normalizePath(this.settings.storePath), folder = path.split("/").slice(0, -1).join("/");
		if (folder && !(await this.app.vault.adapter.exists(folder))) await this.app.vault.createFolder(folder);
		await this.app.vault.adapter.write(path, JSON.stringify(this.store));
	}

	async reload() {
		const path = normalizePath(this.settings.storePath);
		try { this.store = parseStore((await this.app.vault.adapter.exists(path)) ? await this.app.vault.adapter.read(path) : null); }
		catch (e) { new Notice(`Bright Career couldn't read ${path}: ${(e as Error).message}`); }
		this.redraw();
	}

	async setStatus(ids: string[], status: Match["status"]) {
		const set = new Set(ids);
		this.store.openings = this.store.openings.map((m) => (set.has(m.id) ? { ...m, status } : m));
		await this.writeStore();
		this.redraw();
	}

	private redrawTimer = 0;
	redrawSoon() { window.clearTimeout(this.redrawTimer); this.redrawTimer = window.setTimeout(() => this.redraw(), 400); }

	redraw() {
		for (const leaf of this.app.workspace.getLeavesOfType(VIEW)) (leaf.view as CareerView).draw();
		if (!this.status) return;
		const fresh = this.store.openings.filter((m) => m.status === "new" && m.score >= this.settings.minScore).length;
		const queued = this.store.openings.filter((m) => m.status === "queued").length;
		this.status.setText(`💼 ${this.searching ? "searching…" : this.isRunning() ? "on" : "off"}${fresh ? ` · ${fresh} new` : ""}${queued ? ` · ${queued} to apply` : ""}`);
	}

	async open() {
		const { workspace } = this.app;
		const leaf = workspace.getLeavesOfType(VIEW)[0] ?? workspace.getLeaf("tab");
		await leaf.setViewState({ type: VIEW, active: true });
		await workspace.revealLeaf(leaf);
	}

	// ---------- notes ----------

	private notes<T>(read: (f: TFile, fm: Record<string, unknown> | undefined) => T | null): T[] {
		return this.app.vault.getMarkdownFiles().map((f) => read(f, this.app.metadataCache.getFileCache(f)?.frontmatter)).filter((x): x is T => x !== null);
	}
	applications(): Application[] { return this.notes((f, fm) => readApplication(f.path, fm)); }
	contacts(): Contact[] { return this.notes((f, fm) => readContact(f.path, fm, f.basename)); }
	projects(): Project[] { return this.notes((f, fm) => readProject(f.path, fm, f.basename, f.stat.ctime)).sort((a, b) => b.date.localeCompare(a.date)); }

	private async write(path: string, text: string): Promise<TFile> {
		const p = normalizePath(path), folder = p.split("/").slice(0, -1).join("/");
		if (folder && !this.app.vault.getAbstractFileByPath(folder)) await this.app.vault.createFolder(folder);
		const old = this.app.vault.getAbstractFileByPath(p);
		return old instanceof TFile ? old : this.app.vault.create(p, text);
	}
	async openPath(path: string) {
		const f = this.app.vault.getAbstractFileByPath(normalizePath(path));
		if (f instanceof TFile) await this.app.workspace.getLeaf("tab").openFile(f);
	}

	/** The opening's application note, made if it isn't there yet. */
	async applicationFor(m: Match): Promise<TFile> {
		const existing = this.applications().find((a) => a.url === m.url);
		const f = existing && this.app.vault.getAbstractFileByPath(existing.path);
		if (f instanceof TFile) return f;
		return this.write(`${this.settings.appFolder}/${applicationTitle(m)}.md`, applicationNote(m, new Date()));
	}

	async setStage(a: Application, stage: string) {
		const f = this.app.vault.getAbstractFileByPath(a.path);
		if (!(f instanceof TFile)) return;
		await this.app.fileManager.processFrontMatter(f, (fm: Record<string, unknown>) => {
			fm.stage = stage;
			if (stage === "applied" && !fm.applied) { fm.applied = isoDay(new Date()); fm.next = isoDay(new Date(Date.now() + 10 * 864e5)); }
		});
	}

	async newContact(name: string, company: string) {
		const f = await this.write(`${this.settings.contactFolder}/${safeName(name)}.md`, contactNote(name, company, new Date()));
		await this.app.workspace.getLeaf("tab").openFile(f);
	}
	async newProject(name: string) {
		const f = await this.write(`${this.settings.projectFolder}/${safeName(name)}.md`, projectNote(name, new Date()));
		await this.app.workspace.getLeaf("tab").openFile(f);
	}
	async makeResume() {
		const f = await this.write(this.settings.resumeNote, resumeNote(this.settings.profile, this.projects()));
		await this.app.workspace.getLeaf("tab").openFile(f);
	}

	// ---------- Claude ----------

	ask(prompt: string) {
		const a = this.app.vault.adapter;
		askClaude(a instanceof FileSystemAdapter ? a.getBasePath() : null, prompt, commandFor(this.ai, this.settings.claude, Platform.isWin), this.ai.app);
	}

	profileText(): string {
		const p = this.settings.profile;
		return [
			p.school && `School: ${p.school}`, p.degree && `Degree: ${p.degree}${p.gradYear ? `, graduating ${p.gradYear}` : ""}`,
			p.roles.length && `Looking for: ${p.roles.join(", ")} (${p.levels.join(", ")}${p.terms.length ? `, ${p.terms.join(", ")}` : ""})`,
			p.skills.length && `Skills: ${p.skills.join(", ")}`, p.locations.length && `Places: ${p.locations.join(", ")}${p.remote ? ", or remote" : ""}`,
			`US citizen: ${p.citizen ? "yes" : "no"}; needs sponsorship: ${p.sponsorship ? "yes" : "no"}`,
		].filter(Boolean).join("\n");
	}

	/** One Claude session goes through the apply list. Claude fills each application; the student submits. */
	async applyWithClaude(list: Match[]) {
		if (!list.length) return;
		const notes: string[] = [];
		for (const m of list) notes.push((await this.applicationFor(m)).path);
		await this.setStatus(list.map((m) => m.id), "applying");
		this.ask([
			`Help me apply to ${list.length === 1 ? "this opening" : `these ${list.length} openings`}, one at a time. Each has an application note:`,
			...notes.map((n) => `- ${n}`), "",
			"For each one:",
			`1. Read the posting (the note's url, in my own Chrome, where I'm already signed in to my job sites) and my resume note (${this.settings.resumeNote}), projects (notes with type: project) and profile below. If the posting says I don't qualify (year, degree, citizenship, deadline passed), tell me and set stage: withdrawn with the reason in the Log.`,
			"2. Write a tailored resume and a short cover letter into the note's sections, using only true facts from my notes. Never invent experience, grades or skills.",
			`3. Open the application in my own Chrome and fill it in from my resume and profile. Never type a password, a sign-in code or a CAPTCHA: I do those. With more than one opening, open them all first and give me one list of the tabs that need me to sign in or make an account, then carry on with the others while I do that. Ask me before uploading any file or answering anything my notes don't cover (demographics, salary, references).`,
			"4. Stop before the final submit: show me what you filled in and wait for me to say submit, or let me click it myself.",
			"5. Once it's submitted, set stage: applied, applied: today and next: 10 days from today in the note, and add a line to its Log. Set stage: applying while you work on it.",
			"", "My profile:", this.profileText(),
		].join("\n"));
	}
}

class CareerSettings extends PluginSettingTab {
	constructor(app: App, private plugin: BrightCareer) { super(app, plugin); }
	display() {
		const el = this.containerEl, p = this.plugin, s = p.settings;
		el.empty();
		el.createEl("p", { cls: "setting-item-description", text: "Your profile, the search window and job sources are on the Profile and Find tabs in Bright Career itself." });
		const path = (name: string, desc: string, key: "storePath" | "appFolder" | "contactFolder" | "projectFolder" | "resumeNote") =>
			new Setting(el).setName(name).setDesc(desc).addText((t) => t.setValue(s[key]).onChange(async (v) => { s[key] = v.trim() || DEFAULTS[key]; await p.saveSettings(); }));
		path("Openings file", "Where found openings are saved. A background search can write the same file.", "storePath");
		path("Applications folder", "One note per application.", "appFolder");
		path("Contacts folder", "New contact notes go here. Any note with type: contact counts.", "contactFolder");
		path("Projects folder", "New project notes go here. Any note with type: project counts.", "projectFolder");
		path("Resume note", "Your resume, in Markdown.", "resumeNote");
		new Setting(el).setName(`${p.ai.app} command`).setDesc(`Apply with ${p.ai.name} and the other ${p.ai.name} buttons open this in a new terminal in your vault, and copy the request too.`).addText((t) => t.setValue(commandFor(p.ai, s.claude, Platform.isWin)).onChange(async (v) => { s.claude = v.trim() || "claude"; await p.saveSettings(); }));
	}
}
