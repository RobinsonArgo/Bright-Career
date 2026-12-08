// Bright Classes and Bright Career are add-ons to Argo-Link: they run only in an Argo-Link vault.
import type { App } from "obsidian";

export const ARGO_LINK = "https://github.com/RobinsonArgo/Argo-Link";

// Argo-Link's installer writes install.json into the vault's scripts folder (.claude for Claude Code, .codex for Codex).
// A vault that runs Argo-Link's scripts from somewhere else can mark itself with argo-link.json instead.
const MARKERS = [".claude/scripts/install.json", ".codex/scripts/install.json", ".claude/argo-link.json", ".codex/argo-link.json"];

export async function hasArgoLink(app: App): Promise<boolean> {
	for (const p of MARKERS) if (await app.vault.adapter.exists(p)) return true;
	return false;
}

/** The AI assistant this vault is set up for: what to call it, the command that opens it (and its Windows form, if that differs), how its skills are typed and where they live, and how it reaches the student's own Chrome. */
export interface Assistant { name: string; app: string; command: string; windows?: string; skill: string; skills: string; browser: string }

// Both assistants work in the Chrome the student already uses, so job sites are already signed in.
// Claude: Claude in Chrome, turned on for the session. Codex: a "chrome" browser server, Playwright joined to the running Chrome by its extension.
const PLAYWRIGHT_EXTENSION = "https://chromewebstore.google.com/detail/playwright-extension/mmlmfjhmonkocbjadbfplnigmagldckm";
export const CLAUDE: Assistant = {
	name: "Claude", app: "Claude Code", command: "claude --chrome", skill: "/", skills: ".claude/skills",
	browser: "Use the Claude in Chrome tools: they work in the Chrome the student already uses, in a new tab. If those tools aren't there, don't switch to another browser, because it starts signed out. Ask the student to open Chrome, add the Claude extension if it's missing (https://claude.ai/chrome), type `/chrome` here and turn it on, then go on.",
};
export const CODEX: Assistant = {
	name: "Codex", app: "Codex", skill: "$", skills: ".agents/skills",
	command: `codex -c mcp_servers.chrome.command=npx -c "mcp_servers.chrome.args=['-y','@playwright/mcp@latest','--extension']"`,
	windows: "codex -c mcp_servers.chrome.command=cmd -c mcp_servers.chrome.args=['/c','npx','-y','@playwright/mcp@latest','--extension']",
	browser: `Use the \`chrome\` browser tools: they work in the Chrome the student already uses, in a new tab. The first time in a session, Chrome shows a page asking to let Playwright connect: ask the student to click Allow. If the \`chrome\` tools can't connect, the Playwright Extension is missing: ask the student to add it to Chrome from ${PLAYWRIGHT_EXTENSION}, say when it's done, and try again. Only if there are no \`chrome\` tools at all, or the student would rather not add the extension, use the \`playwright\` browser tools instead: that is a separate browser that starts signed out, where the student signs in once and the login is kept.`,
};

/** Codex in a vault with a .codex folder and no .claude folder; Claude everywhere else. */
export async function assistant(app: App): Promise<Assistant> {
	const a = app.vault.adapter;
	return (await a.exists(".codex")) && !(await a.exists(".claude")) ? CODEX : CLAUDE;
}

/** The command to open: the student's own if they typed one, else this vault's assistant ("claude" is the untouched default). */
export function commandFor(ai: Assistant, saved: string, windows = false): string {
	return !saved || saved === "claude" ? (windows && ai.windows) || ai.command : saved;
}

/** What the view shows instead of itself in a vault without Argo-Link. */
export function showNeedsArgoLink(el: HTMLElement, name: string, recheck: () => void, ai: Assistant): void {
	const box = el.createDiv("argo-needed");
	box.createEl("h3", { text: `${name} works with Argo-Link` });
	box.createEl("p", { text: `${name} is an add-on to Argo-Link, which sets up this vault with ${ai.name} and brings in your classes, chats and documents. Install Argo-Link for this vault first, then come back.` });
	const row = box.createDiv("argo-needed-buttons");
	const get = row.createEl("button", { cls: "mod-cta", text: "Get Argo-Link" });
	get.addEventListener("click", () => window.open(ARGO_LINK));
	const again = row.createEl("button", { text: "I installed it: check again" });
	again.addEventListener("click", recheck);
}
