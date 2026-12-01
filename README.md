# YemLabs Agent Studio

YemLabs Agent Studio is a local-first Windows desktop app built with Electron, React, TypeScript and SQLite.

## Project workbench

Open **Workbench**, select a project, and type a task. **Plan** uses your ChatGPT sign-in, a read-only Codex session with shell tools disabled, and the context you attach. **Act** asks for precise text edits. The composer shows an estimate for the typed prompt and terminal excerpt. Codex supplies input and output counts when the run finishes. Earlier replies from this workbench session, project instructions, saved memory, and matching research can also contribute to the model input.

- **Ask Every Step** opens Diff Review before applying a proposal. Select individual hunks or whole files.
- **Auto-Edit Files** applies replacements in attached files. A proposal containing a new file goes to review.
- **Autopilot** can also create text files in existing project folders. All three policies run inside the same workbench file boundary.
- **File checkpoints** use Git for Windows to keep a separate local history. Restore checks the current contents before replacing anything. Registered-project Codex terminals and Studio build actions also take source snapshots. These cover supported text and code files up to 256 KB each and 8 MB total, and omit build output, binaries, dependency folders and hidden files other than project rules. Their changes become available for restore after the session ends. The Studio backup ZIP covers workspace records separately.
- Press **Ctrl+K** for commands, model selection, and reusable prompt recipes. Save a prompt with a placeholder such as **{{feature}}** to fill it in next time.
- Use **@file**, **@git**, or **@terminal** to attach project files, Git status, or terminal output. **Actions → Send last error to Codex** opens the composer for review. Use **Split panes** to watch two terminals side by side.

## Run on Windows

Extract the Windows ZIP and open **YemLabs Agent Studio.exe**. Keep the extracted folder together. Windows x64 is the packaged build target. This development build is unsigned and uses a portable folder.

Open **Terminal** in the sidebar to start PowerShell or Command Prompt. Select a registered project as the starting folder, or use your home folder. Each terminal opens in a tab and keeps running as you navigate Studio. The toolbar can copy selected text or paste from the Windows clipboard. Close a tab to end its session. Closing Studio ends its terminal sessions.

Open a saved project to use **Build**, **Clean**, **Debug**, or **Test** with its Gradle or Maven Windows wrapper. The action runs in the integrated terminal and shows its exit code. **Debug** adds detailed build logs. **Test** runs the project's automated tests.

Use **Resume work** on a saved project to see its latest checkpoint, next step, and most recent completed Studio build. **Resume in Codex** opens the launcher with the project context expanded and an editable prompt for reviewing what to do next.

**Launch Codex** opens a separate tab in that same terminal. It requires an installed official Codex CLI and an existing ChatGPT sign-in. Studio verifies the sign-in first. Codex uses the selected folder, workspace-write permissions, on-request approvals, and the selected agent's Studio instructions. You enter and submit the first prompt yourself.

In the Codex launcher, optionally enable **Obscura** to let Codex inspect public web pages and browser-rendered project previews. Studio adds it to that Codex session and uses Codex's prompt approval setting. Search is disabled. Allow local previews only when needed.

Install Obscura separately from its [official v0.2.7 Windows release](https://github.com/h4ckf0r0day/obscura/releases/tag/v0.2.7). For Windows x64, extract the runtime files together into `%APPDATA%\YemLabs Agent Studio\obscura` so that `obscura.exe` is directly inside that folder. For a custom Studio data folder, use its `obscura` subfolder. Restart Studio and enable Obscura in the Codex launcher.

**Auto Adjust** estimates reasoning effort locally from your task description. In **Agents**, set **Default reasoning** to Auto Adjust, a fixed level, or your usual Codex setting. The launcher shows the effective level and why it was chosen. You can override the agent's preference for one session.

Use **Quick chat** on the overview to start a read-only Codex session without choosing a project. Auto Adjust starts a blank Quick chat at Low. The effort applies to that terminal session. Use Codex's model picker or start another session to change it as the conversation changes. The model remains whatever Codex normally uses.

**Project memory** keeps short, user-written notes in Studio's local database. When you close a Codex project session, Studio offers to save a note with the summary, decisions, files changed, and next steps. You can review, edit, search, or remove notes from **Project memory**. The launcher previews the latest three notes for the selected project; uncheck **Include project memory** to leave them out. Studio does not read or save chat transcripts automatically, and memory is never attached to Quick chat or another project. Do not save passwords, API keys, or secrets.

Each project also has an editable **Project brief**. The launch preview shows the brief and recent notes that will go to the chosen provider. In **Model hub → Gemini → Save Gemini reply**, paste the reply and sources into the Research library and optionally add a short takeaway to the brief.

**Model hub** prepares a task for GPT or Gemini while keeping provider accounts in control. GPT opens Codex in Studio's terminal; the reviewed task is copied for you to paste and send. Gemini opens the Gemini app in your browser with a prepared prompt copied to the clipboard. You manually paste and send it. Optionally include the selected project's latest three memory notes. Provider replies are not captured automatically; save useful results to Research library or Project memory. This uses your existing provider sign-ins and account limits, with no API keys or additional API charges.

## What the MVP does

- Imports the WebDev and SoftDev AGENTS.md files from your YemLabs folders and imports SKILL.md documents from ~/.agents/skills. Importing again adds newly discovered files. Studio stores editable agent copies and read-only skill snapshots with their source paths.
- Creates a subfolder named after a new project and assigns a default agent if selected. In the portable build, the default Projects folder is beside the app folder. Choose a different parent if needed, or select **Use an existing folder** to register a project you already have.
- **Remove project** previews the exact disk folder. For a dedicated project folder, the confirmation moves it to the Windows Recycle Bin and removes its Studio entry. Shared roots, protected folders, and unrelated linked folders can be unregistered. Saved research stays in the library.
- Prepares Gemini research and independent review briefs for you to copy. You choose the material, paste the brief into the provider, and paste back findings with source links. A handoff can also target Codex. Review routing chooses the AI that did not author the implementation.
- Searches saved findings and reuses the latest research with a matching normalized question and project. **Copy context** formats the saved result for a later Codex or Gemini session.
- Saves compact project notes locally and offers the latest three as optional developer context to Codex. The notes are user-written and can be reviewed before launch; full chat transcripts are not collected.
- Finds up to three relevant saved research findings for a project launch using the project, selected agent, brief, and task description. Review the matched findings in the launch preview or turn them off; unrelated findings and independent reviews are excluded. Saved findings are treated as reference material and told to Codex to verify them against the project.
- Stores task routing preferences and recommends alternate workflows when you mark a provider unavailable.
- Refreshes Codex quota windows on demand through the local Codex App Server. The Providers screen links to official Gemini app limits and Gemini Developer API usage separately.
- Keeps paid API requests disabled. Studio has no API key entry, automatic provider submissions, browser-session automation, paid retry path, deployment, or push capability. Sessions opened in external tools remain governed by your account settings and approvals there.

SQLite data is normally under **%APPDATA%\YemLabs Agent Studio\studio.sqlite**. Close the app before manually copying the database. SQLite uses WAL while the app is open.

## Update and keep one backup

Close Studio, double-click **Update Studio.cmd** inside the installed app folder and select the new Studio ZIP. The updater verifies both releases and keeps the latest installed app and one ZIP of the immediately previous version. It leaves the Projects folder and unrelated files alone. If files were added to an old app folder, move them to a project folder before updating.

## Build and test

Use Node.js 24 or newer on Windows. From the source folder, run:

    npm ci
    npm run build
    npm test
    npm run test:desktop
    npm run test:terminal
    npm start

The first Electron run (or explicit `node node_modules/electron/install.js`) downloads the official Windows runtime if it is missing. To package a local Windows ZIP, run `npm run package:windows` after building. Add `-- <empty-folder>` to choose the package output directory.

Desktop tests use isolated data and fixture files. Set `YEMLABS_USE_REAL_IMPORTS=1` to test against the real source files while retaining isolated Studio data.

The terminal test exercises real Windows shells. Set `YEMLABS_TEST_CODEX=1` to check the locally signed-in CLI startup without sending a model prompt. Set `YEMLABS_PACKAGE_EXE` to an extracted executable to test the portable build.

## Integration boundaries

[Codex App Server](https://learn.chatgpt.com/docs/app-server) documents the local JSONL transport, account inspection and quota read. The MVP uses the installed client's managed ChatGPT sign-in for an on-demand read, strips common API-key and custom-endpoint environment overrides, and asks for no model turns. [Sign in with ChatGPT](https://developers.openai.com/siwc/token-sharing-open-source) is the supported direction for a separately distributed authenticated integration. Native chat and session orchestration are future work.

[Gemini Apps limits](https://support.google.com/gemini/answer/16275805) describes Google AI Plus as a Gemini app entitlement. [Gemini API billing](https://ai.google.dev/gemini-api/docs/billing) documents separate project tiers and billing. Gemini API automation remains a future adapter with a separate authentication and verified free-quota design. This release uses the consumer app manually and stores no provider credentials.

Provider metadata and workflow costs are modular. Future provider execution adapters, native chat, Git tooling, deployment tooling, and a signed installer are outside this release.

## License

YemLabs Agent Studio source and original assets are available under the [MIT License](LICENSE). Third-party components retain their own licenses. Obscura is an optional, separately installed project licensed under [Apache 2.0](vendor/obscura/LICENSE-obscura.txt). Get its Windows runtime from the upstream release.

