<p align="center"><img src="web/logo.svg" width="84" alt=""></p>
<h1 align="center">AI Hub</h1>
<p align="center"><b>Your own AI office on your own PC. You are the boss, the AIs are the team.</b><br>
<a href="README.bn.md">বাংলায় পড়ুন</a></p>

![The office: two teams at work](docs/en/today.png)

Open a group, choose its manager, give it a folder, and say what you need. The manager splits the work, the members talk it over in the group chat and take their parts, another AI checks every piece, and you get a report. Claude, ChatGPT, Gemini and Muse work side by side through their own official tools, on the sign-ins you already have.

By Minhajul Abadin, Raven Communication.

## Install it on Windows

**[Download AIHub-Setup.exe](https://github.com/minhajtanvir1996/AIHub/raw/download/AIHub-Setup.exe)**, for Windows 10 and 11 (64 bit). Nothing else has to be installed first, and no administrator is needed.

![AI Hub in its own window on Windows](docs/windows.png)

1. Double-click the file, choose the language and press **Install**.
2. AI Hub opens in its own window. Later, open it from the icon on the desktop or in the Start menu.
3. Look around with a group that has **Run with the demo AI** switched on. It needs no sign-in.
4. Then open **AI connections** and press **Sign in with your account** for one AI. AI Hub fetches the maker's own tool by itself, the maker's sign-in page opens in your browser, and when you have signed in, one tiny question shows that it works.

Closing the window closes AI Hub. If work is going on, it asks whether the work should go on without the window, or stop.

![The installer](docs/installer.png)

### What Windows will say

The installer is not signed yet. A signature has to be bought, and without one Windows does not know who made the file. So expect this:

- **The browser** may hold the download back with "AIHub-Setup.exe isn't commonly downloaded". In Edge: point at the file in the list of downloads, press the three dots, **Keep**, then **Show more** and **Keep anyway**.
- **Windows** may show a blue box, "Windows protected your PC". Press **More info**, check that the name is AIHub-Setup.exe, then **Run anyway**. The publisher is shown as unknown.
- **Smart App Control**, which is on in some Windows 11 PCs, blocks unsigned programs, and Windows offers no exception for a single one. AI Hub can't be installed there until it is signed. The start.bat way below may be blocked as well.

Keep your protection on. To be sure that you have the right file, compare its SHA-256 with the one on the [download page](https://github.com/minhajtanvir1996/AIHub/tree/download). In PowerShell:

```powershell
Get-FileHash "$HOME\Downloads\AIHub-Setup.exe"
```

The file is built and tested by [GitHub's own machines](.github/workflows/installer.yml) from the code on this page.

### A newer version, and removing it

Download the new AIHub-Setup.exe and double-click it. Your groups, chats and settings stay, also when you used the ZIP before. They are in `%LOCALAPPDATA%\AIHub`, not in the program folder.

To remove AI Hub: Windows Settings, **Apps**, **Installed apps**, AI Hub, **Uninstall**. It asks whether your groups and chats should go too. Press **No** and they stay. Your work folders are never touched.

### Without the installer

1. Install **Node.js LTS** from [nodejs.org](https://nodejs.org/en/download) (version 22.13 or newer).
2. On this page press **Code**, then **Download ZIP**. Right-click the file and choose **Extract All**.
3. Double-click **start.bat** in the folder. AI Hub opens in your browser and runs as long as the black window is open.

For a newer version, close the black window, extract the new ZIP into a new folder and start it there. On Linux or macOS run `./start.sh`.

## What a job looks like

![The plan in the group chat](docs/en/chat-plan.png)

1. You write to the manager in your own words. If something important is missing, the manager asks, at most three questions.
2. The manager splits the work: who does each piece, who checks it, what must be finished first, and what counts as done.
3. The members answer in the chat. If one objects, the manager decides once more.
4. You press **OK, start**, change a name in the plan, or write what should be different.
5. Every member works in a separate copy of your folder. Nobody can break another's work.
6. A different member checks each piece. If it fails, it goes back with the reasons. After three returns AI Hub stops and asks you.
7. Work that passed goes into your folder, with a backup. **Undo** brings the old files back.
8. The manager writes a short report.

![The work board](docs/en/board.png)

## What is in it

- **Today:** what waits for you, what each team is doing right now, and what got done. Every bubble and number comes from real work.
- **Groups:** as many as you like, each with its own team. Start from a ready-made team, a copy of another group, a team you saved, or nothing at all. See [Your own groups](#your-own-groups).
- **Testing by hand:** give the test team a link. They open it in a built-in browser, press the buttons and fill the forms as a person would, and list what works, what is broken and what was not tested, with pictures. One press sends the problems to another team as work.
- **Commands:** members may run programs in the folder you gave. Installing, pushing or anything outside the folder asks you first.
- **Built-in browser:** uses the Chrome or Edge on your PC with its own sign-ins, separate for every group. **I take over** gives you the mouse.
- **Drafts:** emails and posts are prepared for you to read, change, copy and send yourself.
- **Files and preview:** what changed, line by line, with undo, and the site on a desktop or phone screen.
- **When a limit is used up:** the backup AI goes on from the same point, or another member takes over. Without one, the work waits until the limit is back.
- **Company book:** your services, prices and writing style, written once, followed by every team.
- **Journal:** who changed what and when, and what you allowed.
- Bangla and English, day and night colours.

![A test report](docs/en/tests.png)

## Your own groups

![Choosing who works in a group](docs/en/own-team.png)

For every member of a group you decide, for that group only:

- **Name, picture and role**, in your own words
- **Which AI** it runs on, which model, and the backup AI
- **What it is responsible for.** The manager splits the work by this.
- **Your own instructions**, such as what it must never do
- **What it may do:** run commands, search the web, test sites in the browser

One member is the manager, and a deputy can step in when the manager can't answer. The same AI can work in a group several times under different names, up to 40 members. A change in one group never touches another group. **Save as a ready team** keeps a team for the next group, and the page **Members** shows who does what in every group.

## The ready members

Twelve members are ready to start from. Their names are Bangla words that say what they do. Change them as you like inside a group, or make your own.

| | Member | What it does | Hands |
|---|---|---|---|
| <img src="web/avatars/disha.svg" width="76" alt="Disha"> | **Disha** (দিশা)<br>Manager | Listens to the boss, splits the job into small pieces, decides who does what, and ends with a one-page report. | files |
| <img src="web/avatars/tuli.svg" width="76" alt="Tuli"> | **Tuli** (তুলি)<br>UI/UX designer | Decides colours, type, spacing and layout so that things look good and are easy to use, on phones first. | files, commands |
| <img src="web/avatars/rup.svg" width="76" alt="Rup"> | **Rup** (রূপ)<br>Front-end developer | Builds what people see and press: pages, menus, forms and buttons, working on phones and computers. | files, commands |
| <img src="web/avatars/bhit.svg" width="76" alt="Bhit"> | **Bhit** (ভিত)<br>Back-end developer | Builds what works behind the page: servers, databases, sign-in, rules and calculations. | files, commands |
| <img src="web/avatars/nirikh.svg" width="76" alt="Nirikh"> | **Nirikh** (নিরিখ)<br>Tester | Opens the site and tries every button and form as a person would, then writes down what works and what does not, with pictures. | files, commands, browser |
| <img src="web/avatars/prohori.svg" width="76" alt="Prohori"> | **Prohori** (প্রহরী)<br>Code and security checker | Reads other members' code for bugs and holes, runs it, then passes it or sends it back with reasons. | files, commands |
| <img src="web/avatars/sondhan.svg" width="76" alt="Sondhan"> | **Sondhan** (সন্ধান)<br>Researcher and lead finder | Searches the web for possible clients, markets and facts, and keeps a source link beside each one. | files, web |
| <img src="web/avatars/kolom.svg" width="76" alt="Kolom"> | **Kolom** (কলম)<br>Writer | Writes texts for websites, posts and ads in the style of the company book, in Bangla and English. | files |
| <img src="web/avatars/chithi.svg" width="76" alt="Chithi"> | **Chithi** (চিঠি)<br>Email writer | Writes a separate email draft for each possible client. Sending stays with the boss. | files |
| <img src="web/avatars/chhobi.svg" width="76" alt="Chhobi"> | **Chhobi** (ছবি)<br>Graphic designer | Draws posters, banners and icons as SVG and HTML. Does not make photos. | files, commands |
| <img src="web/avatars/hishab.svg" width="76" alt="Hishab"> | **Hishab** (হিসাব)<br>Data analyst | Works through lists, sales and ad numbers and says in simple words what is going on. | files, commands |
| <img src="web/avatars/sohayok.svg" width="76" alt="Sohayok"> | **Sohayok** (সহায়ক)<br>PC helper | Does everyday jobs in the folder the boss gave: sorting and renaming files, small scripts, converting lists. | files, commands, web |

## The AIs

![Signing in to the AIs](docs/en/ai.png)

| AI | Tool it runs through | What it can do here |
|---|---|---|
| Claude | [Claude Code](https://code.claude.com/docs) | files, commands, web, browser |
| ChatGPT | [Codex](https://learn.chatgpt.com/docs/non-interactive-mode) | files, commands, web, browser |
| Gemini | [Antigravity CLI](https://antigravity.google/docs/cli/headless/) | files and texts |
| Muse | [Muse Code](https://dev.meta.ai) | files and commands, not confirmed yet |

One press does the rest: AI Hub runs the maker's own installer from the maker's own address without a window, opens the maker's own sign-in in your browser and waits until the tool says that you are signed in. The terms of each maker apply to its tool. New members start on an AI that is ready on your PC, and a group whose AI is not ready moves to another one with one button.

AI Hub starts the maker's own program on your PC. It never asks for, sees or stores your passwords or sign-in tokens. API keys on your PC are ignored unless you allow them in Settings, so there is no surprise bill. What an AI reads for its work goes to that AI's maker, as it does when you use the tool yourself.

## Safety, built into the code

- The dashboard answers only on this computer, and only to the browser that AI Hub itself opened. The AIs can't press its buttons.
- A group works only in the folder you picked. Whole drives, your home folder and system folders are refused.
- `.env` files are kept away from the AIs unless you allow them.
- With Claude, every command and every file outside the plain reading goes through AI Hub's lock first. Codex runs in its own sandbox.
- Deleting your files, installing software, going online from a command and opening other sites wait for your press.
- AI hands stay off social media, email, sign-in and bank pages.
- Nothing is posted, emailed or paid by an AI.
- **Stop all** ends the programs themselves, not only the picture on the screen.
- There is a limit on returns and on AI runs in one job.

This is a lock on the doors, not a prison. An AI that is allowed to run programs in a folder can write a program that does more than it should, and plain Windows does not fence that in. Give groups only folders you have a copy of, and read what you allow.

## Not there yet

- Work that starts by itself at set times.
- Posting to a Facebook Page or sending email from AI Hub. You copy the draft and send it.
- Moving the mouse and keyboard of the whole PC.
- Browser and commands for Gemini, browser for Muse.
- How much of a plan is left. The makers don't tell other programs, so AI Hub counts only its own use.

## Checked and not checked

Every push is tested on Windows and Linux: the whole path from plan to report, returns, hand-overs, clashes, undo, stop, restart, the lock, and who may reach the dashboard. The real Claude Code program runs in these tests on both, and the real Codex on Linux, with a make-believe model in place of the account. Before the installer is published, the real tools of all four makers are fetched on Windows with the button, up to the page where a person has to sign in. Not checked there: signed-in accounts, so what Gemini and Muse answer for real, and Windows 10.

## For developers

No build step. Node.js with `node:sqlite`, a small local web server, Preact with htm, and playwright-core.

```
npm install
npm test
npm run dev
```

- `server/orchestrator.js`: who works when, checks, returns, hand-overs
- `server/policy.js`: the lock
- `server/engines/`: one file for each AI
- `server/workspace.js`: copies, changes, undo
- `server/browser.js`, `server/mcp.js`: the browser and AI Hub's own tools
- `web/`: the dashboard

Your data is in `%LOCALAPPDATA%\AIHub` and never in this folder, so a new version can simply replace the old one.

The avatars are original drawings made for AI Hub. The fonts are Hind Siliguri and Anek Bangla under the SIL Open Font License. No licence has been chosen for the code yet.
