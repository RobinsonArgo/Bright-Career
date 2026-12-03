// Applications, contacts and projects are ordinary notes with a few properties, so the student,
// Claude and this plugin can all read and change them. This file only builds and reads them.
import type { Match, Profile } from "./jobs";

export const STAGES = ["queued", "applying", "applied", "interview", "offer", "rejected", "withdrawn"] as const;
export type Stage = (typeof STAGES)[number];
export const STAGE_NAMES: Record<Stage, string> = { queued: "To apply", applying: "Claude is filling it", applied: "Applied", interview: "Interviewing", offer: "Offer", rejected: "Not this time", withdrawn: "Withdrawn" };

export interface Application { path: string; company: string; role: string; stage: Stage; applied: string | null; deadline: string | null; url: string; next: string | null; score: number | null }
export interface Contact { path: string; name: string; company: string; role: string; how: string; last: string | null; next: string | null }
export interface Project { path: string; name: string; summary: string; skills: string[]; link: string; date: string }

type FM = Record<string, unknown> | undefined;
const str = (v: unknown) => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");
const day = (v: unknown) => { const s = str(v); return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null; };
const list = (v: unknown) => (Array.isArray(v) ? v.map(str).filter(Boolean) : str(v).split(",").map((x) => x.trim()).filter(Boolean));

export const safeName = (s: string) => s.replace(/[\\/:*?"<>|#^[\]]/g, " ").replace(/\s+/g, " ").trim().slice(0, 90);
const yaml = (s: string) => JSON.stringify(s); // a JSON string is valid YAML and escapes everything
export const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export function applicationTitle(m: { company: string; title: string }): string { return safeName(`${m.company} - ${m.title}`); }

export function applicationNote(m: Match, today: Date): string {
	return [
		"---", "type: application", `company: ${yaml(m.company)}`, `role: ${yaml(m.title)}`, "stage: queued", "applied:", "deadline:", `url: ${yaml(m.url)}`,
		`locations: ${yaml(m.locations.join("; "))}`, `score: ${m.score}`, `found: ${isoDay(today)}`, "next:", "---",
		`# ${m.company}: ${m.title}`, "", `[Open the posting](${m.url}) · ${m.source}${m.terms.length ? ` · ${m.terms.join(", ")}` : ""}`, "",
		`**Why it fits:** ${m.why.join(" · ") || "—"}`, "",
		"## Tailored resume", "", "## Cover letter", "", "## Application answers", "", "## Log", `- ${isoDay(today)}: added to the apply list`, "",
	].join("\n");
}

export function readApplication(path: string, fm: FM): Application | null {
	if (str(fm?.type) !== "application") return null;
	const st = str(fm?.stage).toLowerCase() as Stage;
	const sc = Number(fm?.score);
	return {
		path, company: str(fm?.company) || "?", role: str(fm?.role), stage: (STAGES as readonly string[]).includes(st) ? st : "queued",
		applied: day(fm?.applied), deadline: day(fm?.deadline), url: str(fm?.url), next: day(fm?.next), score: Number.isFinite(sc) && str(fm?.score) ? sc : null,
	};
}

export function readContact(path: string, fm: FM, name: string): Contact | null {
	if (str(fm?.type) !== "contact") return null;
	return { path, name, company: str(fm?.company), role: str(fm?.role), how: str(fm?.how), last: day(fm?.last), next: day(fm?.next) };
}

export function readProject(path: string, fm: FM, name: string, ctime: number): Project | null {
	if (str(fm?.type) !== "project") return null;
	return { path, name, summary: str(fm?.summary) || str(fm?.description), skills: list(fm?.skills), link: str(fm?.link) || str(fm?.repo) || str(fm?.url), date: day(fm?.date) ?? day(fm?.created) ?? isoDay(new Date(ctime)) };
}

export function contactNote(name: string, company: string, today: Date): string {
	return ["---", "type: contact", `company: ${yaml(company)}`, "role:", "how: \"\"", "email:", "linkedin:", `last: ${isoDay(today)}`, "next:", "---", `# ${name}`, "", "## How we met", "", "## Notes", "", ""].join("\n");
}

export function projectNote(name: string, today: Date): string {
	return ["---", "type: project", "summary: \"\"", "skills: []", "link:", `date: ${isoDay(today)}`, "---", `# ${name}`, "", "## What it does", "", "## What I built and learned", "", "## Resume bullets", "- ", ""].join("\n");
}

export function resumeNote(p: Profile, projects: Project[]): string {
	return [
		"---", "type: resume", "---", "# Your Name", "email · phone · github.com/you · linkedin.com/in/you", "",
		"## Education", `**${p.school || "Your school"}** — ${p.degree || "your degree"}${p.gradYear ? `, expected ${p.gradYear}` : ""}`, "- Relevant courses: ", "",
		"## Projects", ...(projects.length ? projects.slice(0, 4).flatMap((x) => [`**${x.name}**${x.skills.length ? ` — ${x.skills.join(", ")}` : ""}`, `- ${x.summary || "what it does and what you built"}`, ""]) : ["**Project name** — tools", "- what it does and what you built", ""]),
		"## Experience", "**Role**, Organization — dates", "- what you did, with a number if you can", "",
		"## Skills", p.skills.join(", ") || "languages, tools", "",
	].join("\n");
}

/** Applications that need a nudge: applied 10+ days ago with nothing since, a next date that's here, or a deadline within 3 days. */
export function needsAttention(a: Application, today: Date): string | null {
	const t = isoDay(today), days = (d: string) => Math.round((Date.parse(`${t}T12:00`) - Date.parse(`${d}T12:00`)) / 864e5);
	if (a.next && a.next <= t) return "follow-up due";
	if (a.stage === "queued" && a.deadline && days(a.deadline) >= -3) return days(a.deadline) > 0 ? "deadline passed" : "deadline soon";
	if (a.stage === "applied" && a.applied && days(a.applied) >= 10) return `applied ${days(a.applied)} days ago: follow up?`;
	return null;
}
