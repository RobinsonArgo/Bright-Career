# Bright Career

Finds internships and jobs that fit you, keeps an apply list, and hands it to [Claude Code](https://claude.com/claude-code) to fill in each application, while you keep the final say. Tracks your applications, resume, projects and contacts as ordinary notes in your Obsidian vault.

Tell it how long to keep looking: **1 hour, 4 hours, 1 day, 1 week, or always**, and turn it off any time. While it's on, it checks every 30 minutes and scores each new opening against your profile: your degree, the kinds of work you want, your skills, places and terms.


**Bright Career is an add-on to [Argo-Link](https://github.com/RobinsonArgo/Argo-Link).** It's a separate download, but it only runs in a vault Argo-Link set up: Argo-Link brings in your classes, chats and documents. Bright Career puts its own skill (`/career`, or `$career` in a Codex vault) into the vault, so Claude or Codex knows how to set up your profile and fill applications. Install Argo-Link first. It works for any major, not only tech: setup finds employers in your own field and follows the ones with open job lists (Greenhouse, Lever, Ashby, SmartRecruiters), and **Search my job sites** has Claude or Codex read the sites you sign in to yourself (Handshake, LinkedIn, your school's career site), employers' own pages and the web, and add what fits you. It only reads there and never types a password. Press **Set me up from my vault** and your profile (degree, graduation year, the work you want, skills, places, target companies) is filled in from what the vault already knows about you, so searching starts right away; change anything on the Profile tab.
## Tabs

| Tab | What it does |
| --- | --- |
| **Find** | The search switch (Always by default, or Off / 1 hour / 4 hours / 1 day / 1 week, plus Search now) and the openings that fit, best first. Each has a 0–100 score with the reasons. Save it, hide it, or add it to your apply list. **Apply with Claude** works through the list. |
| **Applications** | A board: To apply, Applied, Interviewing, Offer, Closed. Change a stage from the card. It flags applications that need you: a deadline in the next 3 days, a follow-up date that's here, or no news 10 days after applying, with a button to draft a follow-up. |
| **Resume** | Your resume as a Markdown note, shown as a page. Edit it, save it as a PDF, have Claude review it, or tailor a copy for one opening (your main resume stays as it is). |
| **Projects** | Every note with `type: project`, newest first, with its summary, skills and link. Add one, or have Claude find what you've built and write resume bullets. |
| **Contacts** | People (notes with `type: contact`) grouped by company, with how many openings that company has. People to reach out to come first. Claude drafts messages into the note; nothing is sent. |
| **Profile** | What openings are scored against: school, degree, graduation year, internships and/or new grad jobs, terms, kinds of work, skills, places, remote, things to rule out, citizenship and sponsorship, and companies to watch. |

## Where it looks

- **[Simplify's internship and new grad lists](https://github.com/SimplifyJobs)**: thousands of student roles, updated daily.
- **Companies you name**, straight from their job boards. Add them on the Profile tab as `greenhouse:company`, `lever:company` or `ashby:company`. The name is the last part of their jobs page address: `job-boards.greenhouse.io/acme` → `greenhouse:acme`.

No account or API key. Research programs (REUs, national labs, NASA) aren't on these boards; Claude can look for them (see below).

## Applying with Claude

Add openings to your apply list, then press **Apply with Claude**. It opens Claude Code in your vault with one request for the whole list. For each opening, Claude:

1. Reads the posting and checks you qualify (year, degree, citizenship, deadline).
2. Writes a tailored resume and a short cover letter into that application's note, using only what's true in your notes.
3. Fills in the application in your browser.
4. **Stops before submitting** and shows you what it filled in. You check it and submit it yourself (or tell Claude to).

Claude never types a password or sign-in code, or solves a CAPTCHA, even if you offer: what's typed in a chat is kept in its history as plain text. It does the rest of signing in for you. With several applications it opens them all first, presses Sign In wherever Chrome has your password saved, fills in your email on any Create Account page, and gives you one list of the tabs that need you, then carries on with the others. Workday, iCIMS and similar sites keep a separate account for each employer, so the first application to an employer there needs you to make a password (click the password box and Chrome suggests and saves one). It asks before uploading files or answering questions your notes don't cover.

**If the assistant stops answering.** Codex sometimes says "Server is draining; retry after reconnecting" when it updates itself in the background, and both assistants pause at a usage limit. Close that terminal window and press **Apply** again (or run `codex resume --last`). Nothing is lost: each application's note says how far it got, and forms already filled in stay open in Chrome.

**Add to the apply list on its own at** (Profile tab) puts openings that score high enough straight onto the list. You still check and submit each one.

## Searching while Obsidian is closed (Mac)

Obsidian has to be open for the plugin to search. To keep looking while it's closed, the installer offers a background search: a small job that runs every 30 minutes, only while you've turned searching on, and steps aside when Obsidian is open. It shows a notification when it finds openings that fit. To set it up later, or remove it:

```
zsh install-background.sh "/path/to/your vault"
zsh install-background.sh --remove
```

Its log is `~/Library/Logs/bright-career.log`.

## Your notes

An application is a note like this (Bright Career makes it when you add an opening to your apply list):

```markdown
---
type: application
company: "Acme Robotics"
role: "Software Engineering Intern"
stage: applied        # queued, applying, applied, interview, offer, rejected, withdrawn
applied: 2026-12-01
deadline:
next: 2026-12-11      # when to follow up
url: "https://..."
---
```

Contacts use `type: contact` with `company`, `role`, `how`, `last` and `next`. Projects use `type: project` with `summary`, `skills`, `link` and `date`. Folders and the resume note's path are in **Settings → Bright Career**.

## Install

Install [Argo-Link](https://github.com/RobinsonArgo/Argo-Link) first. Then quit Obsidian; the installer finds your vaults and asks which one.

**Mac, one line in Terminal:**
```
curl -fsSL https://raw.githubusercontent.com/RobinsonArgo/Bright-Career/main/install.sh | zsh
```

**Windows, one line in PowerShell** (Start menu → type PowerShell → Enter):
```
irm https://raw.githubusercontent.com/RobinsonArgo/Bright-Career/main/install.ps1 | iex
```

**Or double-click:** download this repo (**Code → Download ZIP**), unzip it, and double-click **Install Bright Career.command** (Mac) or **Install Bright Career.cmd** (Windows). If macOS says it can't verify the file: System Settings → Privacy & Security → **Open Anyway**. If Windows says it protected your PC: **More info → Run anyway**.

With [BRAT](https://github.com/TfTHacker/obsidian42-brat): **BRAT: Add a beta plugin**, paste `RobinsonArgo/Bright-Career`, and turn it on. It updates itself from there.

By hand: put `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/RobinsonArgo/Bright-Career/releases/latest) in `<your vault>/<config folder>/plugins/bright-career/`, then turn it on.

## First steps

1. Open it from the briefcase in the ribbon and go to **Profile**. Fill in what you're studying and the kinds of work you want (or press **Set me up from my vault**: Claude, or Codex in a Codex vault, reads your resume, classes, projects and goals and fills the profile in for you).
2. On **Find**, pick how long to keep looking, or press **Search now**.
3. Make your resume on the **Resume** tab, and add your projects. Claude uses both when it applies.

## Privacy

- Searching downloads public job lists from GitHub and the job boards you name. Your profile is never sent anywhere; scoring happens on your computer.
- Openings are saved in your vault (`raw/Career/openings.json` by default); your profile and settings in this plugin's `data.json`. Neither is encrypted.
- The Claude buttons open Claude Code on your computer and copy the request to your clipboard. Claude Code's own terms apply to what you send it, and it fills applications with your notes, so read what it filled in before you submit.

The search, the Claude buttons and the background search need the desktop app; on a phone it shows what was last found.

## License

MIT
