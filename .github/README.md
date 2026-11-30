# Tutor3

Tutor3 is a fork of [T3 Code](https://github.com/pingdotgg/t3code) `v0.1.13`. It is a separate Mac app. It runs beside the stock T3 Code app and does not share data with it.

- The code is on the `main` branch.
- [FORK.md](../FORK.md) describes each change in full, and how the fork is built.
- Panes and tabs have no switch. Features that show only with two or more panes or tabs have no switch, except where a line below names one.
- The other additions have a switch in Settings > Appearance > Tutor3. Chat density is in Settings > Appearance > Interface. The theme is in Settings > Appearance > Themes.
- Each key can be changed or removed in Settings > Keybindings. A stock T3 Code server does not know the pane and tab keys. With a stock server, a change to one of these keys is kept only in this app or browser.

## Install on a Mac

The build is for a Mac with Apple silicon. It has no Apple developer signature and no auto-update.

1. Get the `.dmg` file. Its name is `T3-Code-<version>-arm64.dmg`, and it holds `Tutor3.app`. The repository has no releases, so [build it from source](#build-from-source). Leave the file in **Downloads**.
2. Run this command in Terminal:

   ```sh
   curl -fsSL https://raw.githubusercontent.com/tutorintelligence/tutor3code/main/scripts/fork/install-tutor3.sh | bash
   ```

   The script looks at the 10 newest `.dmg` files in Downloads and uses the newest one that holds `Tutor3.app`. It quits Tutor3 if it runs, copies the app to **Applications**, removes the download mark, signs the app on this Mac, and starts it. The stock T3 Code app keeps running. For a `.dmg` in another folder, run the script with its path: `curl -fsSL <the URL above> | bash -s -- <path to the .dmg>`.

To update, get the new `.dmg` and run the same command. Threads, environments and settings stay. Threads and environments are in `~/.tutor3`. The Tutor3 settings, the pane layout, the tabs and the claude.ai sign-ins are in `~/Library/Application Support/tutor3`.

After each install, macOS asks whether Tutor3 may use its Keychain item. Click **Always Allow**. The question comes back with the next install, because each build has a new local signature.

Builds before 2026-11-23 kept their data in `~/.t3-panes`. The install script moves it to `~/.tutor3` one time, with the saved sign-ins.

If the script fails, install by hand:

1. Open the `.dmg` and drag **Tutor3** into **Applications**.
2. macOS blocks an app that has no developer signature. Run these two commands in Terminal:

   ```sh
   xattr -dr com.apple.quarantine /Applications/Tutor3.app
   codesign --force --deep --sign - /Applications/Tutor3.app
   ```

3. If an older build ran on this Mac before 2026-11-23, move its data once, with Tutor3 quit:

   ```sh
   mv ~/.t3-panes ~/.tutor3
   mv ~/Library/Application\ Support/t3code-panes ~/Library/Application\ Support/tutor3
   ```

   Sign in to claude.ai again in Tutor3 after a move by hand.

4. Start Tutor3.

## Build from source

You need a Mac with Apple silicon and [Homebrew](https://brew.sh).

1. Install the tools:

   ```sh
   xcode-select --install
   brew install rustup
   export PATH="/opt/homebrew/opt/rustup/bin:$PATH"
   rustup default stable
   rustup target add aarch64-apple-darwin
   curl -fsSL https://vite.plus | bash
   ```

   `vp` supplies the Node version that `package.json` pins (Node 26.13.1) and the pinned pnpm.

2. Get the code and install the packages:

   ```sh
   git clone https://github.com/tutorintelligence/tutor3code.git
   cd tutor3code
   vp i
   ```

3. Build the `.dmg`. Stamp it with the version of the base tag (`0.1.13`). Do not set `GITHUB_REPOSITORY` or `T3CODE_DESKTOP_UPDATE_REPOSITORY`: either one gives the app an auto-update feed. Cargo must be on `PATH`.

   ```sh
   export PATH="/opt/homebrew/opt/rustup/bin:$PATH"
   env -u GITHUB_REPOSITORY -u T3CODE_DESKTOP_UPDATE_REPOSITORY \
     vp run dist:desktop:dmg:arm64 --build-version 0.1.13 --output-dir release
   ```

   Do not add `--signed`. That path needs keys that the fork does not have. The `release` folder is in `.gitignore`.

4. Install the result:

   ```sh
   bash scripts/fork/install-tutor3.sh release/T3-Code-0.1.13-arm64.dmg
   ```

5. Check the app. The first command prints `com.daleross.tutor3`. The second prints nothing, because the app has no update feed.

   ```sh
   defaults read /Applications/Tutor3.app/Contents/Info CFBundleIdentifier
   ls /Applications/Tutor3.app/Contents/Resources/app-update.yml 2>/dev/null
   ```

## Connect it

- **This Mac:** Tutor3 starts its own local server. A provider must be installed and signed in on the Mac, for example Claude Code or Codex.
- **A remote machine:** the machine must run a T3 Code server (a stock server from `0.1.10` to `0.1.13` works). With a server older than `0.1.12`, Tutor3 hides or limits the newer features that such a server does not have. Run `t3 pair` on that machine. Then, in Tutor3, use **Add environment** and enter the host and the pairing code.

## What is different from stock T3 Code 0.1.13

Layout:

- Split panes: split right with Cmd+D and down with Cmd+Shift+D. Each pane has its own thread, draft and input.
- Cmd+D, Cmd+Shift+D and Cmd+T had stock commands. Their new default keys: Cmd+Option+G shows the diff, Cmd+Shift+U starts dictation, and Cmd+Option+T opens a right-panel tab.
- A tab holds at most 12 panes. A pane is at least 200 x 140 px. A pane below 720 px wide has no right panel.
- Each pane has its own terminal drawer for its own thread. The stock terminal keys act on the focused pane.
- Tabs: Cmd+T opens a tab. Each tab holds its own pane layout.
- The pane layout and the tabs are saved across a restart.
- Each pane of a tab with two or more panes has a close button (X). Cmd+W also closes a pane. Cmd+Shift+W closes a pane at once. Cmd+Option+W closes a tab.
- Ctrl+Option+arrow moves the focus between panes.
- With two or more tabs: Cmd+1 to Cmd+8 select a tab, and Cmd+9 selects the last tab. Cmd+Option+Left and Cmd+Option+Right, or Ctrl+Shift+Tab and Ctrl+Tab, select the previous and the next tab. With one tab, Cmd+1 to Cmd+9 stay the stock thread keys. Cmd+Option+1 to Cmd+Option+9 also jump to a thread, while the stock thread key has its default.
- In the Mac app, the tab keys also work while a browser page has focus.
- In a tab with two or more panes, each pane without focus is a little faded, so the pane with focus stands out (switch "Fade panes without focus").
- Double-click a tab to rename it, or right-click it and choose "Rename tab". An empty name gives the tab its automatic name again.
- Drag a tab along the tab bar to reorder the tabs. Escape cancels the drag.
- The same thread can be open in two panes (switch "Open a thread in the current pane when another pane shows it").
- With two or more panes or tabs, a pane whose pull request merged, and whose thread settled, takes a new thread (switch "Free a pane when its thread settles").
- With two or more panes or tabs, a narrow or short pane uses a compact header and input (switch "Compact layout in small panes").
- In a tab of two or more panes, the pane header is shorter in a pane below 720 px high or 640 px wide (setting "Pane header": Auto, Normal or Compact).
- Chat density: Normal, Compact or Very compact, with a separate density for split panes.
- The floating browser preview can become a pane: drag it to a side of a pane, to a tab, or to a new tab (switch "Browser panes").
- Drag a pane by its header to a side of another pane, to a tab, or to a new tab (switch "Drag panes to move them", which also turns off the tab drag).
- Drag a browser tab or a side chat tab out of the right panel: it becomes a pane in the same places. A drop on the empty end of the tab strip opens a new tab after the last tab. Browser panes and the browser tab drag work only in the Mac app.
- A drop between two tabs, or before the first tab, opens a new tab at that place.

Chat and input:

- Ctrl+C stops the turn of the focused pane. A message that was sent a moment ago returns to the input.
- Text that you select in a chat shows in the empty input. Tab puts it there. A right click on it gives "Fill input" and "Append to input".
- The Up key recalls sent messages also after a reconnect or a sleep, and after a return to a pane.
- Cmd+Down scrolls the chat to its end. Cmd+L puts the caret in the input.
- Cmd+PageUp and Cmd+PageDown go to the previous and the next user message.
- A finished turn shows its total working time and the tokens it used.
- Running work shows its token count.
- While a thread still works, the background work bar and the "Worked for" line show the tokens used so far.
- The Context row of the thread details shows, on hover or click, the context used against its limit, how the last model request split into cache, new input, output and reasoning, and how the context grew, turn by turn.
- Repeated pull request update turns fold into one line.
- A watched pull request does not keep its thread in "Working".
- The words "ultracode" and "ultrathink" have a color in the input when the model is a Claude model.
- In an Antigravity thread, a skill written as "/name" shows as a skill chip in the input and in the chat, as a Claude skill does.
- A long paste can collapse into a chip (off by default).

Bars and sidebar:

- The bar under the input stays in each pane after a thread starts, and shows the environment and the branch.
- That bar shows the pull request of the thread: state, number, checks and auto-merge.
- That bar hides the worktree folder when the server gave the folder its name.
- No chat text shows under the input in a pane.
- The sidebar shows the CI status of the pull request of each thread.
- The Mac menu bar shows the number of finished threads that you have not opened. A click lists them.
- A sound can play when a thread finishes (off by default).
- The sidebar footer shows the free memory of each connected machine, and the free disk space of the Mac. The header "Machines" hides it.

New threads and search:

- The new-thread screen has a control to choose the environment.
- The model picker shows the quota of each Claude and Antigravity account. A new thread uses the Claude account with the most quota left. The Usage limits page says why an account shows no limits.
- The command palette (Cmd+K) has a filter by environment and project. Cmd+F opens it.
- A thread can show a preview link, from one URL template for each repository.

Claude artifacts:

- A claude.ai artifact link opens in the app. Each Claude account has its own signed-in browser profile.
- The floating preview of an artifact starts at about 70% of its pane, and has a grip to change its size and a bar on its top edge to move it.
- The thread details list the artifacts of the thread, 5 at a time, newest first. A click opens one. A hover button copies its link.

Look and identity:

- The default theme is "Tutor" (dark). The theme "T3 Code" gives the stock colors.
- The app has its own name, icon and data folder (`~/.tutor3`).

The app looks like stock T3 Code with all of these settings:

- the theme "T3 Code",
- Chat density at Normal,
- each Tutor3 switch off,
- no preview link template,
- one tab with one pane.

It still has its own name, icon and data folder. Some keys still act with one tab and one pane: Cmd+D, Cmd+Shift+D, Cmd+T, Ctrl+C, Cmd+L, Cmd+Down, Cmd+PageUp and Cmd+PageDown.
