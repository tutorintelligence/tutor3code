#!/usr/bin/env node
// @effect-diagnostics nodeBuiltinImport:off globalConsole:off

/**
 * Applies the pane fork's edits to upstream files, each as a text anchor and its replacement, so
 * a rebase regenerates the edits instead of merging them. Flags: `--sets A,B,D` and `--check`.
 */
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeUtil from "node:util";

export interface Hunk {
  readonly id: string;
  /** Path from the repository root. */
  readonly file: string;
  /** Must occur exactly once in the file before the edit. */
  readonly anchor: string;
  /** Must occur exactly once in the file after the edit. */
  readonly replacement: string;
}

/**
 * `missing` and `repeated` are errors: upstream rewrote the site, and the anchor needs review.
 * `pending` is an edit that the file does not carry yet.
 */
export type HunkState = "applied" | "pending" | "missing" | "repeated";

export interface HunkResult {
  readonly hunk: Hunk;
  readonly state: HunkState;
}

const CHAT_ROUTE = "apps/web/src/routes/_chat.tsx";
const THREAD_ROUTE_VIEW = "apps/web/src/components/ThreadRouteView.tsx";
const CHAT_VIEW = "apps/web/src/components/ChatView.tsx";
const DIFF_PANEL = "apps/web/src/components/DiffPanel.tsx";
const TIMELINE_VIEWPORT = "apps/web/src/components/chat/timelineViewport.ts";
const RIGHT_PANEL_TABS = "apps/web/src/components/RightPanelTabs.tsx";
const SERVER_STATE = "apps/web/src/state/server.ts";
const COMPOSER_FOCUS_REDIRECT = "apps/web/src/components/chat/composerFocusRedirect.ts";
const PREVIEW_VIEW = "apps/web/src/components/preview/PreviewView.tsx";
const FILE_BROWSER_PANEL = "apps/web/src/components/files/FileBrowserPanel.tsx";
const KEYBINDINGS_SETTINGS = "apps/web/src/components/settings/KeybindingsSettings.tsx";
const APPEARANCE_SETTINGS = "apps/web/src/components/settings/AppearanceSettingsPanel.tsx";
const SETTINGS_SEARCH = "apps/web/src/components/settings/settingsSearch.ts";
const DRAFT_HERO_HEADLINE = "apps/web/src/components/chat/DraftHeroHeadline.tsx";
const RIGHT_PANEL_SURFACE_CONTENT = "apps/web/src/components/chat/RightPanelSurfaceContent.tsx";
const CONTRACTS_KEYBINDINGS = "packages/contracts/src/keybindings.ts";
const SHARED_KEYBINDINGS = "packages/shared/src/keybindings.ts";
const WEB_KEYBINDINGS_TEST = "apps/web/src/keybindings.test.ts";
const DICTATION_SHORTCUT_TEST = "apps/web/src/speech/useDictationShortcut.browser.test.tsx";
const RIGHT_PANEL_TABS_BROWSER_TEST = "apps/web/src/components/RightPanelTabs.browser.test.tsx";
const CHAT_HEADER = "apps/web/src/components/chat/ChatHeader.tsx";
const TIMELINE_USER_MESSAGE_ROW = "apps/web/src/components/chat/TimelineUserMessageRow.tsx";
const COMPOSER_SEND = "apps/web/src/components/chat/useComposerSend.ts";
const THREAD_DETAILS_PR_ROWS = "apps/web/src/components/chat/ThreadDetailsPrRows.tsx";
const THREAD_DETAILS_USAGE = "apps/web/src/components/chat/ThreadDetailsUsage.tsx";
const CHAT_COMPOSER = "apps/web/src/components/chat/ChatComposer.tsx";
const COMPOSER_CONTEXT_PRESENTATION = "apps/web/src/components/composerContextPresentation.tsx";
const SIDEBAR_CHROME = "apps/web/src/components/sidebar/SidebarChrome.tsx";
const DESKTOP_PRELOAD = "apps/desktop/src/preload.ts";
const DESKTOP_IPC_HANDLERS = "apps/desktop/src/ipc/DesktopIpcHandlers.ts";
const CONTRACTS_IPC = "packages/contracts/src/ipc.ts";
const MODEL_PICKER_CONTENT = "apps/web/src/components/chat/ModelPickerContent.tsx";
const USAGE_LIMITS_POOLED = "apps/web/src/components/usage/UsageLimitsPooled.tsx";
const PENDING_BACKGROUND_WORK = "packages/shared/src/orchestrationV2PendingBackgroundWork.ts";
const MESSAGES_TIMELINE_VIEW = "apps/web/src/components/chat/MessagesTimeline.tsx";
const HANDLE_NEW_THREAD = "apps/web/src/hooks/useHandleNewThread.ts";
const SEED_DRAFT_MODEL_SELECTION = "apps/web/src/lib/seedDraftModelSelection.ts";
const APP_INIT = "apps/web/src/appInit.tsx";
const SIDEBAR_THREAD_ROW = "apps/web/src/components/sidebar/SidebarThreadRow.tsx";
const COMPOSER_COMMAND_KEY = "apps/web/src/components/chat/composerCommandKey.ts";
const TIMELINE_WORK_GROUP_ROWS = "apps/web/src/components/chat/TimelineWorkGroupRows.tsx";
const V2_LIFECYCLE_ROW = "apps/web/src/components/chat/V2LifecycleRow.tsx";
const TIMELINE_V2_EVENT_ROW = "apps/web/src/components/chat/TimelineV2EventRow.tsx";
const BRANCH_TOOLBAR = "apps/web/src/components/BranchToolbar.tsx";
const BRANCH_TOOLBAR_ENV_MODE_SELECTOR = "apps/web/src/components/BranchToolbarEnvModeSelector.tsx";
const COMMAND_PALETTE = "apps/web/src/components/CommandPalette.tsx";
const TIMELINE_ASSISTANT_ROWS = "apps/web/src/components/chat/TimelineAssistantRows.tsx";
const CHAT_MARKDOWN = "apps/web/src/components/ChatMarkdown.tsx";
const THREAD_PREVIEW_MINI_PLAYER = "apps/web/src/components/preview/ThreadPreviewMiniPlayer.tsx";
const VITE_CONFIG = "vite.config.ts";
const PREVIEW_RUNTIME = "apps/web/src/browser/previewRuntime.ts";
const PORT_FORWARDS = "apps/web/src/state/portForwards.ts";
const SOURCE_CONTROL_SETTINGS = "apps/web/src/components/settings/SourceControlSettings.tsx";
const PROJECT_SETTINGS_PANEL = "apps/web/src/components/settings/ProjectSettingsPanel.tsx";
const LABS_SETTINGS_PANEL = "apps/web/src/components/settings/LabsSettingsPanel.tsx";
const ISSUE_TRACKER_SETTINGS = "apps/web/src/components/settings/IssueTrackerSettings.tsx";
const LINKED_THREAD_VIEW = "apps/web/src/state/linkedThreadView.ts";
const QUEUED_RUN_EDIT = "apps/web/src/components/chat/useQueuedRunEdit.ts";
const THREAD_ACTIVITY_BANNERS = "apps/web/src/components/chat/ThreadActivityBanners.tsx";
const REOPEN_CLOSED_VIEW_SHORTCUT = "apps/web/src/components/ReopenClosedViewShortcut.tsx";
const PREVIEW_MANAGER = "apps/desktop/src/preview/Manager.ts";
const THREAD_DETAILS_PANEL = "apps/web/src/components/chat/ThreadDetailsPanel.tsx";
const THREAD_DETAILS_CARD = "apps/web/src/components/chat/ThreadDetailsCard.tsx";
const SKILL_INLINE_TEXT = "apps/web/src/components/chat/SkillInlineText.tsx";
const COMPOSER_EDITOR_MENTIONS = "apps/web/src/composer-editor-mentions.ts";
const COMPOSER_RICH_TEXT_DOC = "apps/web/src/composer-rich-text-doc.ts";
const WEB_FAKE_ENVIRONMENT = "apps/web/test/fakeEnvironment.ts";
const WEB_VITE_CONFIG = "apps/web/vite.config.ts";
const CLIENT_RUNTIME_ENDPOINT = "packages/client-runtime/src/environment/endpoint.ts";
const CLIENT_RUNTIME_RPC_HTTP = "packages/client-runtime/src/rpc/http.ts";
const CLIENT_RUNTIME_ASSETS = "packages/client-runtime/src/state/assets.ts";
const CLIENT_RUNTIME_WEBHOOK = "packages/client-runtime/src/webhookAddress.ts";
const CLIENT_RUNTIME_RESOLVER = "packages/client-runtime/src/connection/resolver.ts";
const CLIENT_RUNTIME_REMOTE_AUTH = "packages/client-runtime/src/authorization/remote.ts";
const CLIENT_RUNTIME_SUPERVISOR = "packages/client-runtime/src/connection/supervisor.ts";
const CLIENT_RUNTIME_REGISTRY = "packages/client-runtime/src/connection/registry.ts";
const CLIENT_RUNTIME_CONN_LAYER = "packages/client-runtime/src/connection/layer.ts";
const WEB_PRIMARY_TARGET = "apps/web/src/environments/primary/target.ts";
const WEB_CONNECTION_RUNTIME = "apps/web/src/connection/runtime.ts";
const WEB_INDEX_HTML = "apps/web/index.html";
const WEB_INDEX_CSS = "apps/web/src/index.css";
const APP_ROUTE_MODAL = "apps/web/src/components/AppRouteModal.tsx";
const WEB_MANIFEST = "apps/web/public/manifest.webmanifest";

export const HUNK_SETS: Readonly<Record<string, ReadonlyArray<Hunk>>> = {
  // The pane host takes the place of the one thread view.
  A: [
    {
      id: "A1",
      file: CHAT_ROUTE,
      anchor: `import { ThreadRouteView } from "../components/ThreadRouteView";\n`,
      replacement: `import { PaneHost } from "../panes/PaneHost";\n`,
    },
    {
      id: "A2",
      file: CHAT_ROUTE,
      anchor: `<ThreadRouteView target={shownTarget} background={modalOpen} />`,
      replacement: `<PaneHost target={shownTarget} background={modalOpen} />`,
    },
  ],
  // A thread view in a pane: the host owns the inset, and a passive pane is a background thread.
  B: [
    {
      id: "B1",
      file: THREAD_ROUTE_VIEW,
      anchor: `import { Link, Navigate, useNavigate } from "@tanstack/react-router";\n`,
      replacement: `import { Link } from "@tanstack/react-router";\nimport { Navigate, useNavigate } from "../panes/paneNavigation";\n`,
    },
    {
      id: "B2",
      file: THREAD_ROUTE_VIEW,
      anchor: `import { SidebarInset } from "./ui/sidebar";\n`,
      replacement: `import { PaneCellInset, usePanePassive } from "../panes/paneContext";\n`,
    },
    {
      id: "B3",
      file: THREAD_ROUTE_VIEW,
      anchor: `  const navigate = useNavigate();\n`,
      replacement: `  const navigate = useNavigate();\n  const panePassive = usePanePassive();\n`,
    },
    {
      id: "B4",
      file: THREAD_ROUTE_VIEW,
      anchor: `    <SidebarInset\n`,
      replacement: `    <PaneCellInset\n`,
    },
    {
      id: "B5",
      file: THREAD_ROUTE_VIEW,
      anchor: `<BackgroundThreadContext value={background}>`,
      replacement: `<BackgroundThreadContext value={background || panePassive}>`,
    },
    {
      id: "B6",
      file: THREAD_ROUTE_VIEW,
      anchor: `    </SidebarInset>\n`,
      replacement: `    </PaneCellInset>\n`,
    },
  ],
  // Window-level listeners of a chat view stand down in a passive pane.
  C: [
    {
      id: "C1",
      file: CHAT_VIEW,
      anchor: `    () => (embedded ? undefined : subscribeSnapShotComposerFocus(focusComposerStable)),\n    [embedded, focusComposerStable],\n`,
      replacement: `    () =>\n      embedded || backgroundThread\n        ? undefined\n        : subscribeSnapShotComposerFocus(focusComposerStable),\n    [embedded, backgroundThread, focusComposerStable],\n`,
    },
    {
      id: "C2",
      file: CHAT_VIEW,
      anchor: `      embedded ||\n      !activeThread?.id ||\n      terminalUiState.terminalOpen ||\n`,
      replacement: `      embedded ||\n      backgroundThread ||\n      !activeThread?.id ||\n      terminalUiState.terminalOpen ||\n`,
    },
    {
      id: "C3",
      file: CHAT_VIEW,
      anchor: `    activeThread?.id,\n    embedded,\n    focusComposerStable,\n`,
      replacement: `    activeThread?.id,\n    embedded,\n    backgroundThread,\n    focusComposerStable,\n`,
    },
    {
      id: "C4",
      file: CHAT_VIEW,
      anchor: `    isServerThread,\n    embedded,\n    diffAvailable,\n`,
      replacement: `    isServerThread,\n    embedded: embedded || backgroundThread || paneNarrow,\n    diffAvailable,\n`,
    },
    {
      id: "C5",
      file: CHAT_VIEW,
      anchor: `    if (embedded || backgroundThread) return;\n    return window.desktopBridge?.onMenuAction(`,
      replacement: `    if (embedded || backgroundThread || paneNarrow) return;\n    return window.desktopBridge?.onMenuAction(`,
    },
    {
      id: "C6",
      file: CHAT_VIEW,
      anchor: `    backgroundThread,\n    toggleRightPanelStable,\n    toggleRightPanelMaximizedStable,\n    closeActiveRightPanelSurfaceStable,\n  ]);\n`,
      replacement: `    backgroundThread,\n    paneNarrow,\n    toggleRightPanelStable,\n    toggleRightPanelMaximizedStable,\n    closeActiveRightPanelSurfaceStable,\n  ]);\n`,
    },
    {
      id: "C7",
      file: CHAT_VIEW,
      anchor: `  usePasteToFocusComposer(embedded ? null : activeThreadId, composerRef);\n`,
      replacement: `  usePasteToFocusComposer(embedded || backgroundThread ? null : activeThreadId, composerRef);\n`,
    },
    {
      id: "C8",
      file: CHAT_VIEW,
      anchor: `{embedded ? null : <LinkPullRequestDialogHost />}`,
      replacement: `{embedded || backgroundThread ? null : <LinkPullRequestDialogHost />}`,
    },
    // A pane too narrow for the panel beside the chat column has no right panel: no toggle, no
    // panel, no panel keys. The stored panel state stays, so the panel returns in a wide pane.
    // Stock decides its narrow layout from the window width, which a pane does not have.
    {
      id: "C9",
      file: CHAT_VIEW,
      anchor: `import { DraftHeroHeadline } from "./chat/DraftHeroHeadline";\n`,
      replacement: `import { DraftHeroHeadline } from "./chat/DraftHeroHeadline";\nimport { panePanelShortcuts, usePaneNarrow, usePaneScrollToEnd } from "../panes/paneContext";\nimport { paneNarrowSideChatReason } from "../panes/paneNarrowPanel";\n`,
    },
    {
      id: "C10",
      file: CHAT_VIEW,
      anchor: `  const rightPanelOpen = rightPanelState.isOpen;\n`,
      replacement: `  const paneNarrow = usePaneNarrow(activeThreadRef);\n  const rightPanelOpen = rightPanelState.isOpen && !paneNarrow;\n`,
    },
    {
      id: "C11",
      file: CHAT_VIEW,
      anchor: `    enabled: settings.proactivePanelsEnabled && !shouldUsePlanSidebarSheet && !embedded,\n`,
      replacement: `    enabled:\n      settings.proactivePanelsEnabled && !shouldUsePlanSidebarSheet && !embedded && !paneNarrow,\n`,
    },
    {
      id: "C12",
      file: CHAT_VIEW,
      anchor: `      showThreadPanelControl={!inlineRightPanelOwnsTitleBar}\n`,
      replacement: `      showThreadPanelControl={!inlineRightPanelOwnsTitleBar}\n      showRightPanelControl={!paneNarrow}\n`,
    },
    // A new thread that a pane asks for after it lost focus, such as the follow-up draft of "send
    // and new thread", opens in that pane. Through the URL it would open in the focused pane.
    {
      id: "C13",
      file: CHAT_VIEW,
      anchor: `import { useNewThreadHandler } from "../hooks/useHandleNewThread";\n`,
      replacement: `import { useNewThreadHandler } from "../hooks/useHandleNewThread";\nimport { usePaneNewThreadHandler } from "../panes/paneNavigation";\n`,
    },
    {
      id: "C14",
      file: CHAT_VIEW,
      anchor: `  const handleNewThread = useNewThreadHandler();\n`,
      replacement: `  const handleNewThread = usePaneNewThreadHandler(useNewThreadHandler());\n`,
    },
    // The right-panel keys of a narrow pane do nothing (see C9 to C12).
    {
      id: "C15",
      file: CHAT_VIEW,
      anchor: `      ...rightPanelShortcuts,\n`,
      replacement: `      ...panePanelShortcuts(rightPanelShortcuts, paneNarrow),\n`,
    },
    // A side chat is a right-panel surface. `/side` in a narrow pane gives the reason and sends
    // nothing: stock would start the side chat and its turn where no panel shows it.
    {
      id: "C17",
      file: CHAT_VIEW,
      anchor: `                ? gt("Available once the thread's worktree is set up.")\n                : null;\n`,
      replacement: `                ? gt("Available once the thread's worktree is set up.")\n                : paneNarrowSideChatReason(paneNarrow);\n`,
    },
    // A pane focus move changes the window location. Only the focused pane reads it.
    {
      id: "C16",
      file: CHAT_VIEW,
      anchor: `import { useLocation, useNavigate } from "@tanstack/react-router";\n`,
      replacement: `import { useNavigate } from "@tanstack/react-router";\nimport { useLocation } from "../panes/paneNavigation";\n`,
    },
  ],
  // The route-bound diff panel reads its own pane's thread, not the route's. The edit is at the
  // one caller: the hook file must stay free of pane imports for hooks/useHandleNewThread.test.ts.
  D: [
    {
      id: "D1",
      file: DIFF_PANEL,
      anchor: `import { useThreadRouteRef } from "../hooks/useThreadRouteTarget";\n`,
      replacement: `import { useThreadRouteRef } from "../hooks/useThreadRouteTarget";\nimport { usePaneThreadRef } from "../panes/paneContext";\n`,
    },
    {
      id: "D2",
      file: DIFF_PANEL,
      anchor: `  const routeThreadRef = useThreadRouteRef();\n`,
      replacement: `  const routeThreadRef = usePaneThreadRef(useThreadRouteRef());\n`,
    },
  ],
  // A scroll key with focus on the body scrolls the focused pane's timeline only.
  E: [
    {
      id: "E1",
      file: TIMELINE_VIEWPORT,
      anchor: `import { isInSideChatPane } from "../../lib/sideChatPane";\n`,
      replacement: `import { isInSideChatPane } from "../../lib/sideChatPane";\nimport { isInPassivePane } from "../../panes/paneDom";\n`,
    },
    {
      id: "E2",
      file: TIMELINE_VIEWPORT,
      anchor: `          isInSideChatPane(scrollNode))) ||\n`,
      replacement: `          isInSideChatPane(scrollNode) ||\n          isInPassivePane(scrollNode))) ||\n`,
    },
  ],
  // The new-surface key and the launcher's letter keys act in the focused pane's right panel only.
  F: [
    {
      id: "F1",
      file: RIGHT_PANEL_TABS,
      anchor: `import { surfaceShortcutKey } from "~/lib/surfaceShortcutKey";\n`,
      replacement: `import { surfaceShortcutKey } from "~/lib/surfaceShortcutKey";\nimport { usePanePassive } from "../panes/paneContext";\nimport { isInPassivePane } from "../panes/paneDom";\n`,
    },
    {
      id: "F2",
      file: RIGHT_PANEL_TABS,
      anchor: `    if (event.defaultPrevented || event.isComposing) return;\n    if (\n      resolveShortcutCommand(event, props.keybindings, {\n`,
      replacement: `    if (event.defaultPrevented || event.isComposing || isInPassivePane(tabListRef.current)) return;\n    if (\n      resolveShortcutCommand(event, props.keybindings, {\n`,
    },
    {
      id: "F3",
      file: RIGHT_PANEL_TABS,
      anchor: `  const handleShortcut = useEffectEvent((event: KeyboardEvent) => {\n    const action = surfaceShortcutActionForKey(availableActions, event);\n    if (!action) return;\n`,
      replacement: `  const panePassive = usePanePassive();\n  const handleShortcut = useEffectEvent((event: KeyboardEvent) => {\n    const action = surfaceShortcutActionForKey(availableActions, event);\n    if (!action || panePassive) return;\n`,
    },
    {
      id: "F4",
      file: RIGHT_PANEL_TABS,
      anchor: `    if (action === "rightPanel.new" && !addSurfaceMenuBlocked()) setAddSurfaceMenuOpen(true);\n`,
      replacement: `    if (\n      action === "rightPanel.new" &&\n      !addSurfaceMenuBlocked() &&\n      !isInPassivePane(tabListRef.current)\n    )\n      setAddSurfaceMenuOpen(true);\n`,
    },
  ],
  // Every reader of the merged keybinding list gets the stock keys that the pane keys moved, and
  // the pane keys that this browser keeps for a stock server.
  G: [
    {
      id: "G1",
      file: SERVER_STATE,
      anchor: `import { connectionAtomRuntime } from "../connection/runtime";\n`,
      replacement: `import { connectionAtomRuntime } from "../connection/runtime";\nimport { withPaneKeybindings } from "../panes/paneKeybindings";\nimport { paneLocalKeysAtom, withPaneLocalKeys } from "../panes/paneLocalKeys";\n`,
    },
    {
      id: "G2",
      file: SERVER_STATE,
      anchor: `    mergeWithDefaultKeybindings(get(customAtom) ?? []),\n`,
      replacement: `    withPaneKeybindings(\n      mergeWithDefaultKeybindings(withPaneLocalKeys(get(customAtom) ?? [], get(paneLocalKeysAtom))),\n    ),\n`,
    },
  ],
  // The pane and tab commands are keybinding commands, so the bundled server accepts them.
  H: [
    {
      id: "H1",
      file: CONTRACTS_KEYBINDINGS,
      anchor: `import { ForwardCompatibleArray, TrimmedString } from "./baseSchemas.ts";\n`,
      replacement: `import { ForwardCompatibleArray, TrimmedString } from "./baseSchemas.ts";\nimport { PANE_KEYBINDING_COMMANDS } from "./paneKeybindings.ts";\n`,
    },
    {
      id: "H2",
      file: CONTRACTS_KEYBINDINGS,
      anchor: `  ...THREAD_KEYBINDING_COMMANDS,\n] as const;\n`,
      replacement: `  ...THREAD_KEYBINDING_COMMANDS,\n  ...PANE_KEYBINDING_COMMANDS,\n] as const;\n`,
    },
  ],
  // The pane defaults are the last defaults: a later rule wins its chord and supplies the label.
  I: [
    {
      id: "I1",
      file: SHARED_KEYBINDINGS,
      anchor: `} from "@t3tools/contracts";\n\nexport {\n  EVENT_CODE_SHORTCUT_KEYS,\n`,
      replacement: `} from "@t3tools/contracts";\nimport { PANE_DEFAULT_KEYBINDINGS } from "./paneKeybindings.ts";\n\nexport {\n  EVENT_CODE_SHORTCUT_KEYS,\n`,
    },
    {
      id: "I2",
      file: SHARED_KEYBINDINGS,
      anchor: `command: "usage.period.quarter", when: "usagePageOpen" },\n];\n`,
      replacement: `command: "usage.period.quarter", when: "usagePageOpen" },\n  ...PANE_DEFAULT_KEYBINDINGS,\n];\n`,
    },
  ],
  // Type-to-focus of the focused pane ignores the launcher and the maximized panel of a passive
  // pane.
  K: [
    {
      id: "K1",
      file: COMPOSER_FOCUS_REDIRECT,
      anchor: `import { surfaceShortcutKey } from "~/lib/surfaceShortcutKey";\n`,
      replacement: `import { surfaceShortcutKey } from "~/lib/surfaceShortcutKey";\nimport { isInPassivePane } from "../../panes/paneDom";\n`,
    },
    {
      id: "K2",
      file: COMPOSER_FOCUS_REDIRECT,
      anchor: `  const launcherKeys = document\n    .querySelector(\`[\${SURFACE_LAUNCHER_KEYS_ATTRIBUTE}]\`)\n    ?.getAttribute(`,
      replacement: `  const launcherKeys = Array.from(document.querySelectorAll(\`[\${SURFACE_LAUNCHER_KEYS_ATTRIBUTE}]\`))\n    .find((launcher) => !isInPassivePane(launcher))\n    ?.getAttribute(`,
    },
    {
      id: "K3",
      file: COMPOSER_FOCUS_REDIRECT,
      anchor: `  if (document.querySelector('[data-chat-column-maximized-away="true"]')) return false;\n`,
      replacement: `  if (\n    Array.from(document.querySelectorAll('[data-chat-column-maximized-away="true"]')).some(\n      (column) => !isInPassivePane(column),\n    )\n  )\n    return false;\n`,
    },
  ],
  // A preview action or a desktop preview menu action runs in the focused pane only.
  L: [
    {
      id: "L1",
      file: PREVIEW_VIEW,
      anchor: `import { subscribePreviewAction } from "./previewActionBus";\n`,
      replacement: `import { subscribePreviewAction } from "./previewActionBus";\nimport { isInPassivePane } from "../../panes/paneDom";\n`,
    },
    {
      id: "L2",
      file: PREVIEW_VIEW,
      anchor: `    (action: Parameters<Parameters<typeof subscribePreviewAction>[0]>[0]) => {\n      switch (action) {\n`,
      replacement: `    (action: Parameters<Parameters<typeof subscribePreviewAction>[0]>[0]) => {\n      if (isInPassivePane(urlInputRef.current)) return;\n      switch (action) {\n`,
    },
    {
      id: "L3",
      file: FILE_BROWSER_PANEL,
      anchor: `import { type PreviewAction, subscribePreviewAction } from "../preview/previewActionBus";\n`,
      replacement: `import { type PreviewAction, subscribePreviewAction } from "../preview/previewActionBus";\nimport { isInPassivePane } from "../../panes/paneDom";\n`,
    },
    {
      id: "L4",
      file: FILE_BROWSER_PANEL,
      anchor: `    if (action === "find" && searchInputRef.current?.getClientRects().length) focusSearch();\n`,
      replacement: `    if (isInPassivePane(searchInputRef.current)) return;\n    if (action === "find" && searchInputRef.current?.getClientRects().length) focusSearch();\n`,
    },
  ],
  // Settings lists the keys that work, and sends a pane key only to a server that knows it. For
  // a stock server, this browser keeps the pane keys (paneLocalKeys.ts).
  M: [
    {
      id: "M1",
      file: KEYBINDINGS_SETTINGS,
      anchor: `import { formatShortcutKeyParts, formatShortcutLabel } from "../../keybindings";\n`,
      replacement: `import { formatShortcutKeyParts, formatShortcutLabel } from "../../keybindings";\nimport { paneKeybindingTargets, withoutDeadPaneChords } from "../../panes/paneKeybindings";\nimport {\n  removePaneKeyLocally,\n  savePaneKeyLocally,\n  usePaneLocalKeys,\n} from "../../panes/paneLocalKeys";\n`,
    },
    {
      id: "M2",
      file: KEYBINDINGS_SETTINGS,
      anchor: `  const merged = mergeWithDefaultKeybindings(serverKeybindings ?? []);\n`,
      replacement: `  const merged = withoutDeadPaneChords(\n    mergeWithDefaultKeybindings(usePaneLocalKeys(serverKeybindings ?? [])),\n  );\n`,
    },
    {
      id: "M3",
      file: KEYBINDINGS_SETTINGS,
      anchor: `    void (async () => {\n      const results = await Promise.all(\n        connectedEnvironments.map((target) =>\n          upsertKeybinding(`,
      replacement: `    savePaneKeyLocally(primaryEnvironment.serverConfig?.keybindings, payload);\n    void (async () => {\n      const results = await Promise.all(\n        paneKeybindingTargets(input.command, connectedEnvironments).map((target) =>\n          upsertKeybinding(`,
    },
    {
      id: "M4",
      file: KEYBINDINGS_SETTINGS,
      anchor: `    void (async () => {\n      const results = await Promise.all(\n        connectedEnvironments.map((target) =>\n          removeKeybindingMutation(`,
      replacement: `    removePaneKeyLocally(primaryEnvironment.serverConfig?.keybindings, rowKeybindingTarget(row));\n    void (async () => {\n      const results = await Promise.all(\n        paneKeybindingTargets(row.command, connectedEnvironments).map((target) =>\n          removeKeybindingMutation(`,
    },
  ],
  // Settings > Appearance shows the two density rows after "Chat width", and search finds them.
  "r2-density-settings": [
    {
      id: "r2-density-settings-1",
      file: APPEARANCE_SETTINGS,
      anchor: `import { ThreadDetailsItemsRow } from "./ThreadDetailsItemsRow";\n`,
      replacement: `import { ThreadDetailsItemsRow } from "./ThreadDetailsItemsRow";\nimport { PaneDensitySettingsRows } from "../../panes/PaneDensitySettings";\n`,
    },
    {
      id: "r2-density-settings-2",
      file: APPEARANCE_SETTINGS,
      anchor: `        <ThreadDetailsItemsRow />\n`,
      replacement: `        <PaneDensitySettingsRows />\n        <ThreadDetailsItemsRow />\n`,
    },
    {
      id: "r2-density-settings-3",
      file: SETTINGS_SEARCH,
      anchor: `import type { ResolvedSettingsScope } from "./settingsScope";\n`,
      replacement: `import type { ResolvedSettingsScope } from "./settingsScope";\nimport { PANE_SETTINGS_SEARCH_ITEMS } from "../../panes/paneSettingsSearch";\n`,
    },
    {
      id: "r2-density-settings-4",
      file: SETTINGS_SEARCH,
      anchor: `    searchTerms: [msg("wide full width column layout messages composer monitor")],\n  },\n`,
      replacement: `    searchTerms: [msg("wide full width column layout messages composer monitor")],\n  },\n  ...PANE_SETTINGS_SEARCH_ITEMS,\n`,
    },
  ],
  // "or start without a project" focuses the project picker of its own pane.
  N: [
    {
      id: "N1",
      file: DRAFT_HERO_HEADLINE,
      anchor: `document.querySelector<HTMLElement>("[data-draft-project-trigger]")?.focus();`,
      replacement: `document\n                      .querySelector<HTMLElement>(\n                        '[data-draft-project-trigger]:not([data-pane-focused="false"] *)',\n                      )\n                      ?.focus();`,
    },
  ],
  // The pull request copy-number key copies the pull request of the focused pane's panel.
  O: [
    {
      id: "O1",
      file: RIGHT_PANEL_SURFACE_CONTENT,
      anchor: `import { type RightPanelSurface, useRightPanelStore } from "../../rightPanelStore";\n`,
      replacement: `import { usePanePassive } from "../../panes/paneContext";\nimport { type RightPanelSurface, useRightPanelStore } from "../../rightPanelStore";\n`,
    },
    {
      id: "O2",
      file: RIGHT_PANEL_SURFACE_CONTENT,
      anchor: `  const { surface, threadRef, visible, onCloseSurface } = props;\n`,
      replacement: `  const { surface, threadRef, visible, onCloseSurface } = props;\n  const panePassive = usePanePassive();\n`,
    },
    {
      id: "O3",
      file: RIGHT_PANEL_SURFACE_CONTENT,
      anchor: `shortcutsEnabled={visible && props.activeSurfaceId === surface.id}`,
      replacement: `shortcutsEnabled={visible && !panePassive && props.activeSurfaceId === surface.id}`,
    },
  ],
  // Stock drops the strip under the composer (checkout mode, branch) when a thread starts,
  // unless a setting keeps it. A pane keeps it wherever more than one pane or tab exists.
  "r2-bottombar-context-strip": [
    {
      id: "r2-bottombar-context-strip-1",
      file: CHAT_VIEW,
      anchor: `import { BranchToolbar, type BranchToolbarHandle } from "./BranchToolbar";\n`,
      replacement: `import { BranchToolbar, type BranchToolbarHandle } from "./BranchToolbar";\nimport { usePaneKeepsContextStrip } from "../panes/paneContextStrip";\n`,
    },
    {
      id: "r2-bottombar-context-strip-2",
      file: CHAT_VIEW,
      anchor: `  const showComposerContextStrip =\n    !embedded &&\n    shouldShowComposerContextStrip({\n      isDraftHeroState,\n      persistInActiveThreads: settings.persistComposerContextStrip,\n`,
      replacement: `  const paneKeepsContextStrip = usePaneKeepsContextStrip();\n  const showComposerContextStrip =\n    !embedded &&\n    shouldShowComposerContextStrip({\n      isDraftHeroState,\n      persistInActiveThreads: settings.persistComposerContextStrip || paneKeepsContextStrip,\n`,
    },
  ],
  // The stock "scroll to end" of the chat view goes to the fork's key handler, which runs it for
  // the focused pane on the layout.scrollToEnd key. The import is part of hunk C9.
  "r3-scroll-to-end": [
    {
      id: "r3-scroll-to-end-1",
      file: CHAT_VIEW,
      anchor: `  const scrollToEndSummary =\n`,
      replacement: `  usePaneScrollToEnd(scrollToEnd, !embedded && !backgroundThread);\n  const scrollToEndSummary =\n`,
    },
  ],
  // The chat view gives its stock stop and its stock "Revert and keep changes" to the fork's key
  // handler, which runs them for the focused pane on the layout.stopTurn key. Every name in the
  // call is a stock local of the chat view.
  "r4-stop-turn": [
    {
      id: "r4-stop-turn-1",
      file: CHAT_VIEW,
      anchor: `import { ExpandedImageDialogHost, openExpandedImagePreview } from "./chat/ExpandedImageDialog";\n`,
      replacement: `import { ExpandedImageDialogHost, openExpandedImagePreview } from "./chat/ExpandedImageDialog";\nimport { usePaneStopTurn } from "../panes/usePaneStopTurn";\n`,
    },
    {
      id: "r4-stop-turn-2",
      file: CHAT_VIEW,
      anchor: `  const onCompactContext = () => {\n`,
      replacement: `  usePaneStopTurn(\n    {\n      environmentId,\n      routeThreadRef,\n      routeThreadKey,\n      serverProjection,\n      activeThread,\n      activeRunningTurnId,\n      activeActivityRun,\n      canInterruptRunningThread,\n      onInterruptStable,\n      promptRef,\n      composerRef,\n      composerDraftTarget,\n      setThreadError,\n      phase,\n      isSendBusy,\n      sendInFlightRef,\n      optimisticUserMessages,\n      supportsConversationRollback,\n      activeEnvironmentUnavailable,\n      serverVisibleTurnItems,\n      timelineEntries,\n      turnDiffSummaries,\n      availableRevertTurnCounts,\n      threadStartCheckpointAvailable,\n    },\n    !embedded && !backgroundThread,\n  );\n  const onCompactContext = () => {\n`,
    },
  ],
  // The Tutor theme is the default look. The call runs before the stock adoption of the
  // environment default theme, so a default theme of the environment still wins.
  "r5-tutor-theme": [
    {
      id: "r5-tutor-theme-1",
      file: APP_INIT,
      anchor: `import { startDefaultThemeAdoption } from "./hooks/useDefaultTheme";\n`,
      replacement: `import { startDefaultThemeAdoption } from "./hooks/useDefaultTheme";\nimport { adoptTutorTheme } from "./panes/tutorTheme";\n`,
    },
    {
      id: "r5-tutor-theme-2",
      file: APP_INIT,
      anchor: `  startDefaultThemeAdoption();\n`,
      replacement: `  adoptTutorTheme();\n  startDefaultThemeAdoption();\n`,
    },
  ],
  // The chat view gives its timeline list, its stock "load earlier turns" and its stock viewport
  // callback to the fork's key handler, for the layout.previousMessage and layout.nextMessage
  // keys. Every name in the call is a stock local of the chat view.
  "r5-message-jump": [
    {
      id: "r5-message-jump-1",
      file: CHAT_VIEW,
      anchor: `import type { MessagesTimelineHistoryControls } from "./chat/MessagesTimeline";\n`,
      replacement: `import type { MessagesTimelineHistoryControls } from "./chat/MessagesTimeline";\nimport { usePaneMessageJump } from "../panes/usePaneMessageJump";\n`,
    },
    {
      id: "r5-message-jump-2",
      file: CHAT_VIEW,
      anchor: `  const { onResume, isResuming } = useComposerResume({\n`,
      replacement: `  const attachPaneTimelineViewport = usePaneMessageJump(\n    {\n      legendListRef,\n      threadHistoryControls,\n      routeThreadKey,\n      scrollToEnd,\n      attachTimelineViewport,\n    },\n    !embedded && !backgroundThread,\n  );\n  const { onResume, isResuming } = useComposerResume({\n`,
    },
    {
      id: "r5-message-jump-3",
      file: CHAT_VIEW,
      anchor: `                  onViewportAttach={attachTimelineViewport}\n`,
      replacement: `                  onViewportAttach={attachPaneTimelineViewport}\n`,
    },
  ],
  // The meta line of a sidebar row shows the CI lanes and the auto-merge state of the open pull
  // request, after the stock pull request badge.
  "r6-ci-status": [
    {
      id: "r6-ci-status-1",
      file: SIDEBAR_THREAD_ROW,
      anchor: `import type { SidebarThreadSummary } from "../../types";\n`,
      replacement: `import type { SidebarThreadSummary } from "../../types";\nimport { ThreadCiStatus } from "../../panes/ThreadCiStatus";\n`,
    },
    {
      id: "r6-ci-status-2",
      file: SIDEBAR_THREAD_ROW,
      anchor: `      {terminalStatusIcon}\n      {prBadge}\n`,
      replacement: `      {terminalStatusIcon}\n      {prBadge}\n      <ThreadCiStatus thread={thread} />\n`,
    },
  ],
  // A pull request watch does not hold its thread in the Tutor3 client (setting
  // releaseWatchedPullRequests). The shared rule reads a switch that only the client turns off,
  // so the bundled server keeps the stock rule.
  "r7-pr-watch-hold": [
    {
      id: "r7-pr-watch-hold-1",
      file: PENDING_BACKGROUND_WORK,
      anchor: `import { resolveT3McpToolId } from "./t3McpToolPresentation.ts";\n`,
      replacement: `import { awaitedTaskHolds, pullRequestWatchHoldsThread } from "./panePullRequestWatchHold.ts";\nimport { resolveT3McpToolId } from "./t3McpToolPresentation.ts";\n\nexport { setPullRequestWatchHoldsThread } from "./panePullRequestWatchHold.ts";\n`,
    },
    {
      id: "r7-pr-watch-hold-2",
      file: PENDING_BACKGROUND_WORK,
      anchor: `    (task) => task.awaited === true || backgroundWorkKindHoldsCompletion(task.kind),\n`,
      replacement: `    (task) => awaitedTaskHolds(task) || backgroundWorkKindHoldsCompletion(task.kind),\n`,
    },
    {
      id: "r7-pr-watch-hold-3",
      file: PENDING_BACKGROUND_WORK,
      anchor: `            ...(link.watch.checksPending === false &&\n            link.watch.until !== "merged" &&\n            link.snapshot?.state !== "merged"\n              ? {}\n`,
      replacement: `            ...(!pullRequestWatchHoldsThread() ||\n            (link.watch.checksPending === false &&\n              link.watch.until !== "merged" &&\n              link.snapshot?.state !== "merged")\n              ? {}\n`,
    },
    {
      id: "r7-pr-watch-hold-4",
      file: APP_INIT,
      anchor: `import { startThreadNotifications } from "./components/ThreadNotificationCoordinator";\n`,
      replacement: `import { startThreadNotifications } from "./components/ThreadNotificationCoordinator";\nimport { startPullRequestWatchHoldSetting } from "./panes/pullRequestWatchHold";\n`,
    },
    {
      id: "r7-pr-watch-hold-5",
      file: APP_INIT,
      anchor: `  startModelPreferencesMigration();\n`,
      replacement: `  startPullRequestWatchHoldSetting();\n  startModelPreferencesMigration();\n`,
    },
  ],
  // The chat shows the quiet update turns of a pull request watch as one line (setting
  // foldPullRequestUpdates). The fork hook takes the stock rows and gives back rows, so the
  // list, the minimap and the scroll code read one array.
  "r7-pr-watch-fold": [
    {
      id: "r7-pr-watch-fold-1",
      file: MESSAGES_TIMELINE_VIEW,
      anchor: `import { useStableHandoffRuns, useIncrementalTimelineRows, useStableRows } from "./useTimelineRows";\n`,
      replacement: `import { useStableHandoffRuns, useIncrementalTimelineRows, useStableRows } from "./useTimelineRows";\nimport { usePullRequestUpdateFold } from "../../panes/usePullRequestUpdateFold";\n`,
    },
    {
      id: "r7-pr-watch-fold-2",
      file: MESSAGES_TIMELINE_VIEW,
      anchor: `  const rows = useStableRows(rawRows, listIdentityKey);\n`,
      replacement: `  const rows = usePullRequestUpdateFold(\n    useStableRows(rawRows, listIdentityKey),\n    turnDiffSummaries,\n    visibleExpandedRunIds,\n    activeFindMatch?.entryId ?? null,\n  );\n`,
    },
  ],
  // The timeline shows the tokens of running work (setting showWorkTokens): beside the stock
  // "Working for" label, in the row of a subagent, and as a total on a subagent group line.
  "r7-work-tokens": [
    {
      id: "r7-work-tokens-1",
      file: TIMELINE_WORK_GROUP_ROWS,
      anchor: `import { TimelineRowTimestamp, ActivityShimmerOverlay } from "./TimelineRowParts";\n`,
      replacement: `import { TimelineRowTimestamp, ActivityShimmerOverlay } from "./TimelineRowParts";\nimport { RunningTurnTokens } from "../../panes/WorkTokenLabels";\n`,
    },
    {
      id: "r7-work-tokens-2",
      file: TIMELINE_WORK_GROUP_ROWS,
      anchor: `          {shimmer ? <ActivityShimmerOverlay>{label}</ActivityShimmerOverlay> : null}\n        </span>\n`,
      replacement: `          {shimmer ? <ActivityShimmerOverlay>{label}</ActivityShimmerOverlay> : null}\n        </span>\n        <RunningTurnTokens />\n`,
    },
    {
      id: "r7-work-tokens-3",
      file: V2_LIFECYCLE_ROW,
      anchor: `import { T3Wordmark } from "../T3Wordmark";\n`,
      replacement: `import { T3Wordmark } from "../T3Wordmark";\nimport { SubagentWorkTokens } from "../../panes/WorkTokenLabels";\n`,
    },
    {
      id: "r7-work-tokens-4",
      file: V2_LIFECYCLE_ROW,
      anchor: `      <span className="shrink-0 text-xs text-muted-foreground tabular-nums">\n        {props.event ? props.event.timestamp : <SubagentElapsed agent={timing} />}\n`,
      replacement: `      <SubagentWorkTokens parentRef={props.parentRef} subagentId={props.subagentId} />\n      <span className="shrink-0 text-xs text-muted-foreground tabular-nums">\n        {props.event ? props.event.timestamp : <SubagentElapsed agent={timing} />}\n`,
    },
    {
      id: "r7-work-tokens-5",
      file: TIMELINE_V2_EVENT_ROW,
      anchor: `import { subagentGroupTiming } from "./TimelineV2EventRow.logic";\n`,
      replacement: `import { subagentGroupTiming } from "./TimelineV2EventRow.logic";\nimport { SubagentGroupWorkTokens } from "../../panes/WorkTokenLabels";\n`,
    },
    {
      id: "r7-work-tokens-6",
      file: TIMELINE_V2_EVENT_ROW,
      anchor: `              {statusSummary}\n`,
      replacement: `              {statusSummary}\n              <SubagentGroupWorkTokens\n                environmentId={ctx.activeThreadEnvironmentId}\n                agents={agents}\n              />\n`,
    },
  ],
  // The strip under the composer shows the pull request of its thread with the CI state, as its
  // last item (setting showPullRequestChip). The strip is the composer layout of the toolbar.
  "r7-pane-pr-chip": [
    {
      id: "r7-pane-pr-chip-1",
      file: BRANCH_TOOLBAR,
      anchor: `import { ComposerContextLabel } from "./ComposerContextLabel";\n`,
      replacement: `import { ComposerContextLabel } from "./ComposerContextLabel";\nimport { PullRequestChip } from "../panes/PullRequestChip";\n`,
    },
    {
      id: "r7-pane-pr-chip-2",
      file: BRANCH_TOOLBAR,
      anchor: `      {trailing}\n`,
      replacement: `      {trailing}\n      <PullRequestChip environmentId={environmentId} threadId={threadId} />\n`,
    },
  ],
  // The filter by environment and project of the command palette: the key of the stock find
  // command opens it while the palette is open, and a button in the search field does the same.
  "r7-palette-filter": [
    {
      id: "r7-palette-filter-1",
      file: COMMAND_PALETTE,
      anchor: `  useCommandPaletteThreadItems,\n} from "./CommandPaletteThreadItems";\n`,
      replacement: `  useCommandPaletteThreadItems,\n} from "./CommandPaletteThreadItems";\nimport { usePaletteFilter } from "../panes/usePaletteFilter";\n`,
    },
    {
      id: "r7-palette-filter-2",
      file: COMMAND_PALETTE,
      anchor: `    isSearchFailed: isThreadSearchFailed,\n  } = useCommandPaletteThreadItems({ activeThread: activeThread ?? null, threadSearchQuery });\n`,
      replacement: `    isSearchFailed: isThreadSearchFailed,\n    paletteFilter,\n  } = usePaletteFilter(\n    useCommandPaletteThreadItems({ activeThread: activeThread ?? null, threadSearchQuery }),\n    { available: paletteMode === "root", projectGroups },\n  );\n`,
    },
    {
      id: "r7-palette-filter-3",
      file: COMMAND_PALETTE,
      anchor: `    projectSearchItems: projectSearchItems,\n`,
      replacement: `    projectSearchItems: paletteFilter.narrow(projectSearchItems),\n`,
    },
    {
      id: "r7-palette-filter-4",
      file: COMMAND_PALETTE,
      anchor: `      inputAccessory={inputAccessory}\n`,
      replacement: `      inputAccessory={inputAccessory ?? paletteFilter.accessory}\n`,
    },
    {
      id: "r7-palette-filter-5",
      file: COMMAND_PALETTE,
      anchor: `        onKeyDown: handleKeyDown,\n`,
      replacement: `        onKeyDown: (event) => {\n          if (!paletteFilter.takeKey(event)) handleKeyDown(event);\n        },\n        ...paletteFilter.inputProps,\n`,
    },
  ],
  // The music control: one button after the Usage button of the sidebar footer, and two desktop
  // bridge methods that run fixed AppleScript for the Spotify app. macOS shows its permission
  // question for Apple events only to an app whose Info.plist says why it sends them.
  "r7-music-control": [
    {
      id: "r7-music-control-1",
      file: SIDEBAR_CHROME,
      anchor: `            onClick={handleUsageClick}\n          />\n`,
      replacement: `            onClick={handleUsageClick}\n          />\n          <ForkSidebarUtilityItems />\n`,
    },
    {
      id: "r7-music-control-2",
      file: CONTRACTS_IPC,
      anchor: `} from "./desktopAppActivation.ts";\n`,
      replacement: `} from "./desktopAppActivation.ts";\nimport type { SpotifyCommand, SpotifyCommandResult, SpotifyStateResult } from "./forkSpotify.ts";\n\nexport type * from "./forkSpotify.ts";\n`,
    },
    {
      id: "r7-music-control-3",
      file: CONTRACTS_IPC,
      anchor: `  getLocalEnvironmentBearerToken: () => Promise<string>;\n`,
      replacement: `  /** Fork: the Spotify app of the app's own Mac, through AppleScript. */\n  getSpotifyState?: () => Promise<SpotifyStateResult>;\n  sendSpotifyCommand?: (command: SpotifyCommand) => Promise<SpotifyCommandResult>;\n  getLocalEnvironmentBearerToken: () => Promise<string>;\n`,
    },
    {
      id: "r7-music-control-4",
      file: DESKTOP_PRELOAD,
      anchor: `import * as IpcChannels from "./ipc/channels.ts";\n`,
      replacement: `import * as IpcChannels from "./ipc/channels.ts";\nimport * as MusicChannels from "./ipc/forkChannels.ts";\n`,
    },
    {
      id: "r7-music-control-5",
      file: DESKTOP_PRELOAD,
      anchor: `  getClientSettings: () => ipcRenderer.invoke(IpcChannels.GET_CLIENT_SETTINGS_CHANNEL),\n`,
      replacement: `  getSpotifyState: () => ipcRenderer.invoke(MusicChannels.GET_SPOTIFY_STATE_CHANNEL),\n  sendSpotifyCommand: (command) =>\n    ipcRenderer.invoke(MusicChannels.SEND_SPOTIFY_COMMAND_CHANNEL, command),\n  getClientSettings: () => ipcRenderer.invoke(IpcChannels.GET_CLIENT_SETTINGS_CHANNEL),\n`,
    },
    {
      id: "r7-music-control-6",
      file: DESKTOP_IPC_HANDLERS,
      anchor: `import * as PreviewIpc from "./methods/preview.ts";\n`,
      replacement: `import { getSpotifyState, sendSpotifyCommand } from "./methods/forkSpotify.ts";\nimport * as PreviewIpc from "./methods/preview.ts";\n`,
    },
    {
      id: "r7-music-control-7",
      file: DESKTOP_IPC_HANDLERS,
      anchor: `  yield* ipc.handle(getLocalEnvironmentBearerToken);\n`,
      replacement: `  yield* ipc.handle(getSpotifyState);\n  yield* ipc.handle(sendSpotifyCommand);\n  yield* ipc.handle(getLocalEnvironmentBearerToken);\n`,
    },
  ],
  // The bottom bar shows no folder item for a worktree that the server named (setting
  // hideWorktreeFolder). The fork gives that item an empty label, and worktreeLabel.css hides it.
  "r7-worktree-label": [
    {
      id: "r7-worktree-label-1",
      file: BRANCH_TOOLBAR_ENV_MODE_SELECTOR,
      anchor: `import { PreviousWorktreeItemContent } from "./PreviousWorktreeItemContent";\n`,
      replacement: `import { PreviousWorktreeItemContent } from "./PreviousWorktreeItemContent";\nimport { paneWorktreeLabel } from "../panes/worktreeLabel";\n`,
    },
    {
      id: "r7-worktree-label-2",
      file: BRANCH_TOOLBAR_ENV_MODE_SELECTOR,
      anchor: `            : resolveLockedWorkspaceLabel(activeWorktreePath, effectiveEnvMode, m)}\n        </ComposerContextLabel>\n`,
      replacement: `            : paneWorktreeLabel(\n                resolveLockedWorkspaceLabel(activeWorktreePath, effectiveEnvMode, m),\n              )}\n        </ComposerContextLabel>\n`,
    },
  ],
  // The footer of the last agent message of a finished turn shows the working time of the turn,
  // after the stock time (setting showWorkedTime).
  "r7-worked-time": [
    {
      id: "r7-worked-time-1",
      file: TIMELINE_ASSISTANT_ROWS,
      anchor: `import { SharedTooltipTrigger } from "../ui/shared-tooltip";\n`,
      replacement: `import { SharedTooltipTrigger } from "../ui/shared-tooltip";\nimport { WorkedTimeLabel } from "../../panes/WorkedTimeLabel";\n`,
    },
    {
      id: "r7-worked-time-2",
      file: TIMELINE_ASSISTANT_ROWS,
      anchor: `          {formatDayAwareTimestamp(message.updatedAt, ctx.timestampFormat, undefined, undefined, m)}\n        </SharedTooltipTrigger>\n      )}\n`,
      replacement: `          {formatDayAwareTimestamp(message.updatedAt, ctx.timestampFormat, undefined, undefined, m)}\n        </SharedTooltipTrigger>\n      )}\n      <WorkedTimeLabel message={message} />\n`,
    },
  ],
  // A Claude artifact link of a chat opens in the app's browser, in the browser profile of the
  // thread's Claude account (setting artifactLinksInApp, FORK.md "Artifact links").
  "r7-artifact-links": [
    {
      id: "r7-artifact-links-1",
      file: CHAT_MARKDOWN,
      anchor: `import { useOpenLink } from "../browser/useOpenLink";\n`,
      replacement: `import { useOpenLink } from "../browser/useOpenLink";\nimport { artifactLinkProfile, openArtifactLinkInApp } from "../panes/openArtifactLink";\n`,
    },
    {
      id: "r7-artifact-links-2",
      file: CHAT_MARKDOWN,
      anchor: `            if (event.defaultPrevented) return;\n            if (\n              resolveLinkTarget({\n`,
      replacement: `            if (event.defaultPrevented) return;\n            if (openArtifactLinkInApp(event, href, threadRef)) return;\n            if (\n              resolveLinkTarget({\n`,
    },
    {
      id: "r7-artifact-links-3",
      file: CHAT_MARKDOWN,
      anchor: `    return openUrlInPreview({ threadRef, url, openPreview }).then((result) => {\n`,
      replacement: `    return openUrlInPreview({\n      threadRef,\n      url,\n      openPreview,\n      ...artifactLinkProfile(threadRef, url),\n    }).then((result) => {\n`,
    },
  ],
  // The composer gives its selected provider to the fork's editor wrapper, which styles the
  // words "ultracode" and "ultrathink" for a Claude provider (setting styleClaudeKeywords). The
  // prop is one of the wrapper, so this set needs the import of the set r3-paste-collapse.
  "r7-ultracode-style": [
    {
      id: "r7-ultracode-style-1",
      file: CHAT_COMPOSER,
      anchor: `                    literalText={isLiteralPendingAnswer}\n`,
      replacement: `                    literalText={isLiteralPendingAnswer}\n                    keywordProvider={selectedProvider}\n`,
    },
  ],
  // The stock floating preview mounts one fork element in its button row: the larger first size,
  // the page size that follows the frame, the buttons and the drag that open a browser pane
  // (settings largeFloatingPreview and browserPanes, FORK.md "Browser pane").
  "r8-browser-pane": [
    {
      id: "r8-browser-pane-1",
      file: THREAD_PREVIEW_MINI_PLAYER,
      anchor: `import { showPreviewPopup } from "./showPreviewPopup";\n`,
      replacement: `import { showPreviewPopup } from "./showPreviewPopup";\nimport { FloatingPreviewExtras } from "../../panes/FloatingPreviewExtras";\n`,
    },
    {
      id: "r8-browser-pane-2",
      file: THREAD_PREVIEW_MINI_PLAYER,
      anchor: `              {pillActions}\n`,
      replacement: `              {pillActions}\n              <FloatingPreviewExtras threadRef={threadRef} miniPlayer={miniPlayer} />\n`,
    },
  ],
  // The stock "Context" row of the thread details renders through the fork, which opens a
  // breakdown of the context on hover and on click (setting showContextBreakdown, FORK.md
  // "Context breakdown"). The fork gets the stock row component and renders it unchanged.
  "r9-context-breakdown": [
    {
      id: "r9-context-breakdown-1",
      file: THREAD_DETAILS_USAGE,
      anchor: `import { ThreadDetailsSection } from "./ThreadDetailsSection";\n`,
      replacement: `import { ThreadDetailsSection } from "./ThreadDetailsSection";\nimport { ContextBreakdownRow } from "../../panes/ContextBreakdown";\n`,
    },
    {
      id: "r9-context-breakdown-2",
      file: THREAD_DETAILS_USAGE,
      anchor: `        <UsageRow\n          label={gt("Context", { $context: "context window row label" })}\n`,
      replacement: `        <ContextBreakdownRow\n          row={UsageRow}\n          usage={usage}\n          label={gt("Context", { $context: "context window row label" })}\n`,
    },
  ],
  // Upstream tests of the defaults: dictation moved from mod+shift+d, the split-down key, to
  // mod+shift+u.
  J: [
    {
      id: "J1",
      file: WEB_KEYBINDINGS_TEST,
      anchor: `        context: { terminalFocus: false },\n      }),\n      "composer.dictation",\n`,
      replacement: `        context: { terminalFocus: false },\n      }),\n      "layout.splitDown",\n`,
    },
    {
      id: "J2",
      file: DICTATION_SHORTCUT_TEST,
      anchor: `      key: "D",\n      code: "KeyD",\n`,
      replacement: `      key: "U",\n      code: "KeyU",\n`,
    },
    {
      id: "J3",
      file: DICTATION_SHORTCUT_TEST,
      anchor: `{ code: "KeyD" }));\n  press();\n  window.dispatchEvent(new KeyboardEvent("keyup", { code: "KeyD" }));\n`,
      replacement: `{ code: "KeyU" }));\n  press();\n  window.dispatchEvent(new KeyboardEvent("keyup", { code: "KeyU" }));\n`,
    },
    {
      id: "J4",
      file: RIGHT_PANEL_TABS_BROWSER_TEST,
      anchor: `        key: "t",\n        ctrlKey: true,\n`,
      replacement: `        key: "t",\n        ctrlKey: true,\n        altKey: true,\n`,
    },
  ],
  // The preview link of a thread, in the chat header and under its pull request row.
  "r3-thread": [
    {
      id: "r3-thread-1",
      file: CHAT_HEADER,
      anchor: `import { GuestShareIndicator } from "./GuestShareControls";\n`,
      replacement: `import { GuestShareIndicator } from "./GuestShareControls";\nimport { ThreadPreviewLinkButton } from "../../panes/ThreadPreviewLink";\n`,
    },
    {
      id: "r3-thread-2",
      file: CHAT_HEADER,
      anchor: `      {isServerThread ? <GuestShareIndicator threadRef={activeThreadRef} /> : null}\n`,
      replacement: `      {isServerThread ? <ThreadPreviewLinkButton threadRef={activeThreadRef} /> : null}\n      {isServerThread ? <GuestShareIndicator threadRef={activeThreadRef} /> : null}\n`,
    },
    {
      id: "r3-thread-3",
      file: THREAD_DETAILS_PR_ROWS,
      anchor: `import { ThreadDetailsPrRow } from "./ThreadDetailsPrRow";\n`,
      replacement: `import { ThreadDetailsPrRow } from "./ThreadDetailsPrRow";\nimport { ThreadPreviewLinkRow } from "../../panes/ThreadPreviewLink";\n`,
    },
    {
      id: "r3-thread-4",
      file: THREAD_DETAILS_PR_ROWS,
      anchor: `  const currentRow = <ThreadDetailsPrRow {...row} onStopWatching={stopWatching(currentLink)} />;\n`,
      replacement: `  const currentRow = (\n    <>\n      <ThreadDetailsPrRow {...row} onStopWatching={stopWatching(currentLink)} />\n      <ThreadPreviewLinkRow threadRef={threadRef} />\n    </>\n  );\n`,
    },
  ],
  // "Collapse long pastes": the chat composer mounts the fork's editor wrapper, and the stock
  // chip registry draws the chip of a collapsed paste.
  "r3-paste-collapse": [
    {
      id: "r3-paste-collapse-1",
      file: CHAT_COMPOSER,
      anchor: `  ComposerPromptEditorTiptap as ComposerPromptEditor,\n} from "../ComposerPromptEditorTiptap";\n`,
      replacement: `} from "../ComposerPromptEditorTiptap";\nimport { PasteCollapseEditor as ComposerPromptEditor } from "../../panes/PasteCollapseEditor";\n`,
    },
    {
      id: "r3-paste-collapse-2",
      file: COMPOSER_CONTEXT_PRESENTATION,
      anchor: `import { ComposerContextActionsContext } from "./composerContextActions";\n`,
      replacement: `import { ComposerContextActionsContext } from "./composerContextActions";\nimport { renderPasteCollapseChip } from "../panes/PasteCollapseChip";\n`,
    },
    {
      id: "r3-paste-collapse-3",
      file: COMPOSER_CONTEXT_PRESENTATION,
      anchor: `  fallback: (_kind, _entry, context) => <UnresolvedContextChip label={context.label} />,\n`,
      replacement: `  fallback: (kind, _entry, context) =>\n    renderPasteCollapseChip(kind, context.label) ?? <UnresolvedContextChip label={context.label} />,\n`,
    },
  ],
  // The sidebar footer shows free disk space and memory of each connected environment. The
  // stock server reports memory only, so the desktop app reads the disk of its own machine.
  "r3-environment-resources": [
    {
      id: "r3-environment-resources-1",
      file: SIDEBAR_CHROME,
      anchor: `import { SidebarThreadUndoNotice } from "./SidebarThreadUndoNotice";\n`,
      replacement: `import { SidebarThreadUndoNotice } from "./SidebarThreadUndoNotice";\nimport { ForkSidebarFooter, ForkSidebarUtilityItems } from "../../panes/ForkSidebarFooter";\n`,
    },
    {
      id: "r3-environment-resources-2",
      file: SIDEBAR_CHROME,
      anchor: `      <SidebarUtilityMenu />\n    </SidebarFooter>\n`,
      replacement: `      <ForkSidebarFooter />\n      <SidebarUtilityMenu />\n    </SidebarFooter>\n`,
    },
    {
      id: "r3-environment-resources-3",
      file: CONTRACTS_IPC,
      anchor: `  getHostEnvironmentId?: () => Promise<string | null>;\n`,
      replacement: `  getHostEnvironmentId?: () => Promise<string | null>;\n  /** Fork: the volume that holds the home directory of the app's own machine. */\n  getHostDiskSpace?: () => Promise<{ availableBytes: number; totalBytes: number } | null>;\n`,
    },
    {
      id: "r3-environment-resources-4",
      file: DESKTOP_PRELOAD,
      anchor: `import { mergeLegacyLocalStorage } from "./legacyLocalStorageMerge.ts";\n`,
      replacement: `import { mergeLegacyLocalStorage } from "./legacyLocalStorageMerge.ts";\nimport { GET_HOST_DISK_SPACE_CHANNEL } from "./ipc/forkChannels.ts";\n`,
    },
    {
      id: "r3-environment-resources-5",
      file: DESKTOP_PRELOAD,
      anchor: `  getHostEnvironmentId: () => ipcRenderer.invoke(IpcChannels.GET_HOST_ENVIRONMENT_ID_CHANNEL),\n`,
      replacement: `  getHostEnvironmentId: () => ipcRenderer.invoke(IpcChannels.GET_HOST_ENVIRONMENT_ID_CHANNEL),\n  getHostDiskSpace: () => ipcRenderer.invoke(GET_HOST_DISK_SPACE_CHANNEL),\n`,
    },
    {
      id: "r3-environment-resources-6",
      file: DESKTOP_IPC_HANDLERS,
      anchor: `} from "./methods/localEnvironment.ts";\n`,
      replacement: `} from "./methods/localEnvironment.ts";\nimport { getHostDiskSpace } from "./methods/forkHostDisk.ts";\n`,
    },
    {
      id: "r3-environment-resources-7",
      file: DESKTOP_IPC_HANDLERS,
      anchor: `  yield* ipc.handle(getHostEnvironmentId);\n`,
      replacement: `  yield* ipc.handle(getHostEnvironmentId);\n  yield* ipc.handle(getHostDiskSpace);\n`,
    },
  ],
  // The model picker lists the quota of each Claude account, and the two stock flows that give
  // a draft its first model ask the fork for the account with the most quota left.
  "r3-account-quota": [
    {
      id: "r3-account-quota-1",
      file: MODEL_PICKER_CONTENT,
      anchor: `import { ModelPickerSidebar } from "./ModelPickerSidebar";\n`,
      replacement: `import { ModelPickerSidebar } from "./ModelPickerSidebar";\nimport { AccountQuotaList } from "../../panes/AccountQuotaList";\n`,
    },
    {
      id: "r3-account-quota-2",
      file: MODEL_PICKER_CONTENT,
      anchor: `            {props.listFooter}\n`,
      replacement: `            <AccountQuotaList\n              instanceEntries={instanceEntries}\n              activeInstanceId={props.activeInstanceId}\n              model={props.model}\n            />\n            {props.listFooter}\n`,
    },
    {
      id: "r3-account-quota-3",
      file: HANDLE_NEW_THREAD,
      anchor: `import { resolveNewThreadModelSelection } from "@t3tools/shared/usageLimits";\n`,
      replacement: `import { resolveNewThreadModelSelection } from "@t3tools/shared/usageLimits";\nimport { pickNewThreadAccount } from "../panes/newThreadAccount";\n`,
    },
    {
      id: "r3-account-quota-4",
      file: HANDLE_NEW_THREAD,
      anchor: `    const resolveModelSelectionOverride = (destinationDraftId: DraftId) =>\n      resolveNewThreadModelSelectionOverride({\n`,
      replacement: `    const resolveStockModelSelectionOverride = (destinationDraftId: DraftId) =>\n      resolveNewThreadModelSelectionOverride({\n`,
    },
    {
      id: "r3-account-quota-5",
      file: HANDLE_NEW_THREAD,
      anchor: `    const envModeFor = (projectFile: T3ProjectFile | null): DraftThreadEnvMode =>\n`,
      replacement: `    const resolveModelSelectionOverride = (id: DraftId) =>\n      pickNewThreadAccount(resolveStockModelSelectionOverride(id), id, projectRef);\n    const envModeFor = (projectFile: T3ProjectFile | null): DraftThreadEnvMode =>\n`,
    },
    {
      id: "r3-account-quota-6",
      file: SEED_DRAFT_MODEL_SELECTION,
      anchor: `import { hasExplicitComposerModelSelection } from "./chatThreadActions";\n`,
      replacement: `import { hasExplicitComposerModelSelection } from "./chatThreadActions";\nimport { pickNewThreadAccount } from "../panes/newThreadAccount";\n`,
    },
    {
      id: "r3-account-quota-7",
      file: SEED_DRAFT_MODEL_SELECTION,
      anchor: `  const selection = resolution.fallback ? resolution.selection : defaultSelection;\n`,
      replacement: `  const stockSelection = resolution.fallback ? resolution.selection : defaultSelection;\n  const selection = pickNewThreadAccount(stockSelection, draftId, projectRef);\n`,
    },
    {
      id: "r3-account-quota-8",
      file: USAGE_LIMITS_POOLED,
      anchor: `import { PaceIcon, ResetCreditDialog, barColor, usePaceMark, useResetCredit } from "./UsageLimits";\n`,
      replacement: `import { PaceIcon, ResetCreditDialog, barColor, usePaceMark, useResetCredit } from "./UsageLimits";\nimport { ForkLimitReasons } from "../../panes/ForkLimitReasons";\n`,
    },
    {
      id: "r3-account-quota-9",
      file: USAGE_LIMITS_POOLED,
      anchor: `      <LimitNotices notices={notices} />\n`,
      replacement: `      <ForkLimitReasons presentations={presentations} />\n      <LimitNotices notices={notices} />\n`,
    },
  ],
  // Settings > Appearance gets the fork section "Tutor3" after the stock "Interface" section,
  // which holds the density rows. It holds every setting of the sets r3-* above.
  "r3-settings": [
    {
      id: "r3-settings-1",
      file: APPEARANCE_SETTINGS,
      anchor: `import { TypographySection } from "./TypographySettings";\n`,
      replacement: `import { TypographySection } from "./TypographySettings";\nimport { ForkSettingsSection } from "../../panes/ForkSettingsSection";\n`,
    },
    {
      id: "r3-settings-2",
      file: APPEARANCE_SETTINGS,
      anchor: `      </SettingsSection>\n\n      <TypographySection />\n`,
      replacement: `      </SettingsSection>\n\n      <ForkSettingsSection />\n\n      <TypographySection />\n`,
    },
  ],
  // The new thread screen gets the environment control under its headline, and its project
  // picker lists the projects of the draft's environment (FORK.md "Environment of a new thread").
  "r7-draft-environment": [
    {
      id: "r7-draft-environment-1",
      file: DRAFT_HERO_HEADLINE,
      anchor: `import { TriageDraftHero } from "./TriageDraftHero";\n`,
      replacement: `import { TriageDraftHero } from "./TriageDraftHero";\nimport {\n  DraftEnvironmentChoice,\n  useDraftEnvironmentProjects,\n} from "../../panes/DraftEnvironmentChoice";\n`,
    },
    {
      id: "r7-draft-environment-2",
      file: DRAFT_HERO_HEADLINE,
      anchor: `  const menuEntries = projectPickerEntries.filter(\n`,
      replacement: `  const menuEntries = useDraftEnvironmentProjects(projectPickerEntries, activeProjectRef).filter(\n`,
    },
    {
      id: "r7-draft-environment-3",
      file: DRAFT_HERO_HEADLINE,
      anchor: `      {scratchWorkspaceRoot === null ? null : (\n`,
      replacement: `      <DraftEnvironmentChoice\n        draftId={draftId}\n        activeProjectRef={activeProjectRef}\n        entries={projectPickerEntries}\n      />\n      {scratchWorkspaceRoot === null ? null : (\n`,
    },
  ],
  // The Mac menu bar item with the count of unread finished threads, and the sound of a
  // finished thread: one start call of the web client, and one desktop bridge method. The
  // preload line uses the `MusicChannels` import of r7-music-control-4.
  "r9-menubar-sound": [
    {
      id: "r9-menubar-sound-1",
      file: APP_INIT,
      anchor: `import { startThreadVisitedMigration } from "./hooks/useThreadVisitedMigration";\n`,
      replacement: `import { startThreadVisitedMigration } from "./hooks/useThreadVisitedMigration";\nimport { startFinishedThreadSignals } from "./panes/finishedThreadSignals";\n`,
    },
    {
      id: "r9-menubar-sound-2",
      file: APP_INIT,
      anchor: `  startThreadVisitedMigration(appAtomRegistry);\n`,
      replacement: `  startThreadVisitedMigration(appAtomRegistry);\n  startFinishedThreadSignals(appAtomRegistry, router);\n`,
    },
    {
      id: "r9-menubar-sound-3",
      file: CONTRACTS_IPC,
      anchor: `  revealWindow: () => Promise<void>;\n`,
      replacement: `  revealWindow: () => Promise<void>;\n  /** Fork: the Mac menu bar item with the count of unread finished threads. Null removes it. */\n  setMenuBarUnread?: (\n    unread: { count: number; threads: ReadonlyArray<{ key: string; title: string }> } | null,\n  ) => Promise<void>;\n`,
    },
    {
      id: "r9-menubar-sound-4",
      file: DESKTOP_PRELOAD,
      anchor: `  revealWindow: () => ipcRenderer.invoke(IpcChannels.REVEAL_WINDOW_CHANNEL),\n`,
      replacement: `  revealWindow: () => ipcRenderer.invoke(IpcChannels.REVEAL_WINDOW_CHANNEL),\n  setMenuBarUnread: (unread) =>\n    ipcRenderer.invoke(MusicChannels.SET_MENU_BAR_UNREAD_CHANNEL, unread),\n`,
    },
    {
      id: "r9-menubar-sound-5",
      file: DESKTOP_IPC_HANDLERS,
      anchor: `import * as WebLinksIpc from "./methods/webLinks.ts";\n`,
      replacement: `import * as WebLinksIpc from "./methods/webLinks.ts";\nimport { setMenuBarUnread } from "./methods/forkMenuBarMethod.ts";\n`,
    },
    {
      id: "r9-menubar-sound-6",
      file: DESKTOP_IPC_HANDLERS,
      anchor: `  yield* ipc.handle(revealWindow);\n`,
      replacement: `  yield* ipc.handle(revealWindow);\n  yield* ipc.handle(setMenuBarUnread);\n`,
    },
  ],
  // Text selected in a chat shows as the placeholder of its empty input. Tab and a right click
  // use it (setting selectionToInput, FORK.md "Selection to input").
  "r10-selection-input": [
    {
      id: "r10-selection-input-1",
      file: CHAT_COMPOSER,
      anchor: `import { promptSuggestionToAccept, usePromptSuggestion } from "./usePromptSuggestion";\n`,
      replacement: `import { promptSuggestionToAccept, usePromptSuggestion } from "./usePromptSuggestion";\nimport { useSelectionInputOffer } from "../../panes/useSelectionInputOffer";\n`,
    },
    {
      id: "r10-selection-input-2",
      file: CHAT_COMPOSER,
      anchor: `      ? promptSuggestion\n      : null;\n`,
      replacement: `      ? promptSuggestion\n      : null;\n  const selectionInputOffer = useSelectionInputOffer({\n    formRef: composerFormRef,\n    promptRef,\n    prompt,\n    offerable:\n      !speechInput.freezesEditor &&\n      !isComposerApprovalState &&\n      !activePendingProgress &&\n      !projectSelectionRequired &&\n      !showProviderUnavailable,\n    replace: applyPromptReplacementStable,\n  });\n`,
    },
    {
      id: "r10-selection-input-3",
      file: CHAT_COMPOSER,
      anchor: `                              : (offeredPromptSuggestion ?? m(DEFAULT_COMPOSER_PLACEHOLDER))\n`,
      replacement: `                              : (selectionInputOffer ??\n                                offeredPromptSuggestion ??\n                                m(DEFAULT_COMPOSER_PLACEHOLDER))\n`,
    },
    {
      id: "r10-selection-input-4",
      file: CHAT_COMPOSER,
      anchor: `                    placeholderSuffix={\n                      offeredPromptSuggestion !== null ? (\n`,
      replacement: `                    placeholderSuffix={\n                      selectionInputOffer !== null ? (\n                        <span className="ml-2 inline-flex align-[1px]">\n                          <Kbd variant="outline">⇥ Tab</Kbd>\n                        </span>\n                      ) : offeredPromptSuggestion !== null ? (\n`,
    },
  ],
  // The Up key recalls sent messages that a reconnect removed from the loaded timeline, and a
  // recalled message left in the draft continues the recall (setting keepPromptHistory,
  // FORK.md "Input history after a reconnect").
  "r11-prompt-history": [
    {
      id: "r11-prompt-history-1",
      file: CHAT_COMPOSER,
      anchor: `import { composerCommandKeyHandler } from "./composerCommandKey";\n`,
      replacement: `import { composerCommandKeyHandler } from "./composerCommandKey";\nimport { promptHistoryFor, useRememberPromptHistory } from "../../panes/promptHistoryMemory";\n`,
    },
    {
      id: "r11-prompt-history-2",
      file: CHAT_COMPOSER,
      anchor: `  const onComposerCommandKey = (key: string, event: KeyboardEvent, isTaskItem?: boolean) => {\n`,
      replacement: `  useRememberPromptHistory(composerDraftTarget, promptHistoryEntries);\n  const onComposerCommandKey = (key: string, event: KeyboardEvent, isTaskItem?: boolean) => {\n`,
    },
    {
      id: "r11-prompt-history-3",
      file: CHAT_COMPOSER,
      anchor: `      promptHistoryEntries,\n      promptHistoryPositionRef,\n`,
      replacement: `      promptHistoryEntries: promptHistoryFor(composerDraftTarget, promptHistoryEntries),\n      promptHistoryPositionRef,\n`,
    },
    {
      id: "r11-prompt-history-4",
      file: COMPOSER_COMMAND_KEY,
      anchor: `import { composerTargetKey } from "../../composerDraftStore";\n`,
      replacement: `import { composerTargetKey } from "../../composerDraftStore";\nimport { resumePromptHistoryPosition } from "../../panes/promptHistoryMemory";\n`,
    },
    {
      id: "r11-prompt-history-5",
      file: COMPOSER_COMMAND_KEY,
      anchor: `    const position = recalled?.targetKey === promptHistoryTargetKey ? recalled.position : null;\n`,
      replacement: `    const position = resumePromptHistoryPosition(\n      recalled?.targetKey === promptHistoryTargetKey ? recalled.position : null,\n      promptRef.current,\n    );\n`,
    },
  ],
  // A tab of the stock right panel drags out of the panel to the drop zones of the panes: a
  // browser tab becomes a browser pane, a side chat a chat pane (setting browserPanes, FORK.md
  // "Drag right-panel tabs"). A release outside the panel skips the stock reorder.
  "r12-panel-tab-drag": [
    {
      id: "r12-panel-tab-drag-1",
      file: RIGHT_PANEL_TABS,
      anchor: `import { observeResize } from "~/lib/observeResize";\n`,
      replacement: `import { observeResize } from "~/lib/observeResize";\nimport { panelTabLeftPanel, usePanelTabDragId } from "../panes/panelTabDrag";\n`,
    },
    {
      id: "r12-panel-tab-drag-2",
      file: RIGHT_PANEL_TABS,
      anchor: `    if (!over || active.id === over.id) return;\n`,
      replacement: `    if (panelTabLeftPanel() || !over || active.id === over.id) return;\n`,
    },
    {
      id: "r12-panel-tab-drag-3",
      file: RIGHT_PANEL_TABS,
      anchor: `  const { listeners, setNodeRef, transform, transition, isDragging } = useSortable({\n`,
      replacement: `  const panelTabDragId = usePanelTabDragId(surface);\n  const { listeners, setNodeRef, transform, transition, isDragging } = useSortable({\n`,
    },
    {
      id: "r12-panel-tab-drag-4",
      file: RIGHT_PANEL_TABS,
      anchor: `      data-active-tab={props.active}\n`,
      replacement: `      data-active-tab={props.active}\n      data-right-panel-surface={panelTabDragId}\n`,
    },
  ],
  // The fork's own copy is English only, so the v0.1.11 rule against untranslated copy skips the
  // pane code (FORK.md "Rebase to a new stable tag").
  "r13-english-copy": [
    {
      id: "r13-english-copy-1",
      file: VITE_CONFIG,
      anchor: `          "packages/client-runtime/src/rpc/**",\n        ],\n        rules: { "t3code/no-untranslated-copy": "error" },\n`,
      replacement: `          "packages/client-runtime/src/rpc/**",\n          "apps/web/src/panes/**",\n        ],\n        rules: { "t3code/no-untranslated-copy": "error" },\n`,
    },
  ],
  // A stock v0.1.10 server has no preview tunnel and no issue trackers. The v0.1.11 client asks
  // for both unless a capability gates it (FORK.md "Rebase to a new stable tag").
  "r14-old-server": [
    {
      id: "r14-old-server-1",
      file: PREVIEW_RUNTIME,
      anchor: `import { tunnelsEnvironmentLoopback } from "./browserTargetResolver";\n`,
      replacement: `import { tunnelsEnvironmentLoopback } from "./browserTargetResolver";\nimport { hasPreviewTunnelRoute } from "../panes/previewTunnelRoute";\n`,
    },
    {
      id: "r14-old-server-2",
      file: PREVIEW_RUNTIME,
      anchor: `    return config !== undefined && allowsPreviewTunnel(config);\n`,
      replacement: `    return config !== undefined && allowsPreviewTunnel(config) && hasPreviewTunnelRoute(config);\n`,
    },
    {
      id: "r14-old-server-3",
      file: PORT_FORWARDS,
      anchor: `import { tunnelsEnvironmentLoopback } from "../browser/browserTargetResolver";\n`,
      replacement: `import { tunnelsEnvironmentLoopback } from "../browser/browserTargetResolver";\nimport { hasPreviewTunnelRoute } from "../panes/previewTunnelRoute";\n`,
    },
    {
      id: "r14-old-server-4",
      file: PORT_FORWARDS,
      anchor: `  readonly serverConfig: Parameters<typeof allowsPreviewTunnel>[0] | null;\n}): boolean =>\n  previewBridge() !== undefined &&\n  tunnelsEnvironmentLoopback(environment.entry.target) &&\n  environment.serverConfig !== null &&\n  allowsPreviewTunnel(environment.serverConfig);\n`,
      replacement: `  readonly serverConfig:\n    | (Parameters<typeof allowsPreviewTunnel>[0] & Parameters<typeof hasPreviewTunnelRoute>[0])\n    | null;\n}): boolean =>\n  previewBridge() !== undefined &&\n  tunnelsEnvironmentLoopback(environment.entry.target) &&\n  environment.serverConfig !== null &&\n  allowsPreviewTunnel(environment.serverConfig) &&\n  hasPreviewTunnelRoute(environment.serverConfig);\n`,
    },
    {
      id: "r14-old-server-5",
      file: SOURCE_CONTROL_SETTINGS,
      anchor: `      {environmentId === null ? null : (\n        <IssueTrackerSettings key={environmentId} environmentId={environmentId} />\n`,
      replacement: `      {environmentId === null ||\n      environment?.serverConfig?.environment.capabilities.issues !== true ? null : (\n        <IssueTrackerSettings key={environmentId} environmentId={environmentId} />\n`,
    },
    {
      id: "r14-old-server-6",
      file: PROJECT_SETTINGS_PANEL,
      anchor: `import { settingsScopeEnvironmentLabels } from "./settingsScopeAxis";\n`,
      replacement: `import { settingsScopeEnvironmentLabels } from "./settingsScopeAxis";\nimport { V012Checkouts } from "../../panes/oldServerGates";\n`,
    },
    {
      id: "r14-old-server-7",
      file: PROJECT_SETTINGS_PANEL,
      anchor: `        <ProjectRepositoriesSettings members={group.memberProjects} />\n        <ProjectWorktreeLayoutSettings members={group.memberProjects} />\n`,
      replacement: `        <V012Checkouts members={group.memberProjects}>\n          {(members) => (\n            <>\n              <ProjectRepositoriesSettings members={members} />\n              <ProjectWorktreeLayoutSettings members={members} />\n            </>\n          )}\n        </V012Checkouts>\n`,
    },
    {
      id: "r14-old-server-8",
      file: LABS_SETTINGS_PANEL,
      anchor: `import { ScopedSwitch } from "./ScopedSwitch";\n`,
      replacement: `import { ScopedSwitch } from "./ScopedSwitch";\nimport { V012SettingsOnly } from "../../panes/oldServerGates";\n`,
    },
    {
      id: "r14-old-server-9",
      file: LABS_SETTINGS_PANEL,
      anchor: `        <WorkflowsRow />\n        <WorkflowSkippedRunsRow />\n`,
      replacement: `        <V012SettingsOnly>\n          <WorkflowsRow />\n          <WorkflowSkippedRunsRow />\n        </V012SettingsOnly>\n`,
    },
    {
      id: "r14-old-server-10",
      file: ISSUE_TRACKER_SETTINGS,
      anchor: `import { SecretInput } from "./SecretInput";\n`,
      replacement: `import { SecretInput } from "./SecretInput";\nimport { singleScopePick } from "../../panes/oldServerGates.logic";\n`,
    },
    {
      id: "r14-old-server-11",
      file: ISSUE_TRACKER_SETTINGS,
      anchor: `  const [picks, setPicks] = useState<Partial<Record<ProjectId, ReadonlyArray<string>>>>({});\n`,
      replacement: `  const [picks, setPicks] = useState<Partial<Record<ProjectId, ReadonlyArray<string>>>>({});\n  const keepsSeveralScopes =\n    useServerConfigs().get(environmentId)?.environment.capabilities.issueTrackerAccounts === true;\n`,
    },
    {
      id: "r14-old-server-12",
      file: ISSUE_TRACKER_SETTINGS,
      anchor: `    const binding = issueTrackerBindingFor(tracker, bound(projectId), scopes);\n`,
      replacement: `    const binding = issueTrackerBindingFor(\n      tracker,\n      bound(projectId),\n      keepsSeveralScopes ? scopes : singleScopePick(bound(projectId), scopes),\n    );\n`,
    },
    {
      id: "r14-old-server-13",
      file: LINKED_THREAD_VIEW,
      anchor: `  if (thread === undefined) return null;\n  const resolved = resolveLinkedThreadOpen({\n`,
      replacement: `  const viaConfig = useEnvironment(viaEnvironmentId)?.serverConfig;\n  const viaStreamsLinkedThreads =\n    viaConfig == null || viaConfig.environment.capabilities.linkThreadStream === true;\n  if (thread === undefined) return null;\n  const resolved = resolveLinkedThreadOpen({\n`,
    },
    {
      id: "r14-old-server-14",
      file: LINKED_THREAD_VIEW,
      anchor: `  const mode = resolved === "direct" ? "direct" : "linked";\n`,
      replacement: `  if (resolved !== "direct" && !viaStreamsLinkedThreads) return null;\n  const mode = resolved === "direct" ? "direct" : "linked";\n`,
    },
    {
      id: "r14-old-server-15",
      file: QUEUED_RUN_EDIT,
      anchor: `import { environmentServerConfigsAtom } from "../../state/server";\n`,
      replacement: `import { environmentServerConfigsAtom } from "../../state/server";\nimport { queuedEditModelBlockReason } from "../../panes/oldServerGates";\n`,
    },
    {
      id: "r14-old-server-16",
      file: QUEUED_RUN_EDIT,
      anchor: `    // The save's result decides the edit's fate, even if the run starts meanwhile.\n`,
      replacement: `    const oldServerBlock = queuedEditModelBlockReason({\n      environmentId,\n      original: editing.originalModelSelection,\n      next:\n        !editing.followsThreadSelection ||\n        useComposerDraftStore.getState().getComposerDraft(draftTarget)?.modelSelectionExplicit\n          ? content.modelSelection\n          : undefined,\n    });\n    if (oldServerBlock !== null) {\n      setThreadError(editing.threadId, oldServerBlock);\n      return;\n    }\n    // The save's result decides the edit's fate, even if the run starts meanwhile.\n`,
    },
  ],
  // Token use while work runs (setting showWorkTokens): the stock background work bar shows the
  // tokens of the work it lists, and the fold line of a turn that still works shows its tokens.
  "r15-live-tokens": [
    {
      id: "r15-live-tokens-1",
      file: THREAD_ACTIVITY_BANNERS,
      anchor: `import { BackgroundWorkDetails } from "./BackgroundWorkDetails";\n`,
      replacement: `import { BackgroundWorkDetails } from "./BackgroundWorkDetails";\nimport { BackgroundWorkTokens } from "../../panes/WorkTokenLabels";\n`,
    },
    {
      id: "r15-live-tokens-2",
      file: THREAD_ACTIVITY_BANNERS,
      anchor: `      <>\n        {startedAtMs === null ? null : (\n`,
      replacement: `      <>\n        <BackgroundWorkTokens\n          environmentId={input.environmentId}\n          threadId={input.threadId}\n          tasks={input.tasks}\n          turnItems={input.turnItems}\n        />\n        {startedAtMs === null ? null : (\n`,
    },
    {
      id: "r15-live-tokens-3",
      file: MESSAGES_TIMELINE_VIEW,
      anchor: `} from "./timelineRowContext";\n`,
      replacement: `} from "./timelineRowContext";\nimport { LiveTurnTokens } from "../../panes/WorkTokenLabels";\n`,
    },
    {
      id: "r15-live-tokens-4",
      file: MESSAGES_TIMELINE_VIEW,
      anchor: `            {row.label}\n            {error ? \` · \${error}\` : ""}\n`,
      replacement: `            {row.label}\n            <LiveTurnTokens runId={row.runId} />\n            {error ? \` · \${error}\` : ""}\n`,
    },
  ],
  // A focused browser page takes every key press. The desktop app sends the tab keys back to
  // the app as menu actions while there are 2+ tabs, and gives the keyboard back to the app.
  "r16-browser-tab-keys": [
    {
      id: "r16-browser-tab-keys-1",
      file: REOPEN_CLOSED_VIEW_SHORTCUT,
      anchor: `import { readIssueListPreferences } from "./issue/issueListPreferences";\n`,
      replacement: `import { readIssueListPreferences } from "./issue/issueListPreferences";\nimport { usePreviewForwardedPaneShortcuts } from "../panes/previewPaneKeys";\n`,
    },
    {
      id: "r16-browser-tab-keys-2",
      file: REOPEN_CLOSED_VIEW_SHORTCUT,
      anchor: `  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- registers forwarded shortcut chords`,
      replacement: `  const paneShortcuts = usePreviewForwardedPaneShortcuts(keybindings);\n  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- registers forwarded shortcut chords`,
    },
    {
      id: "r16-browser-tab-keys-3",
      file: REOPEN_CLOSED_VIEW_SHORTCUT,
      anchor: `      .setForwardedShortcuts(\n        commands.flatMap((command) =>\n          effectiveShortcutsForCommand(keybindings, command, options).map((shortcut) => ({\n            command,\n            shortcut,\n          })),\n        ),\n      )\n`,
      replacement: `      .setForwardedShortcuts([\n        ...commands.flatMap((command) =>\n          effectiveShortcutsForCommand(keybindings, command, options).map((shortcut) => ({\n            command,\n            shortcut,\n          })),\n        ),\n        ...paneShortcuts,\n      ])\n`,
    },
    {
      id: "r16-browser-tab-keys-4",
      file: REOPEN_CLOSED_VIEW_SHORTCUT,
      anchor: `  }, [hasHistory, keybindings, terminalOpen]);\n`,
      replacement: `  }, [hasHistory, keybindings, paneShortcuts, terminalOpen]);\n`,
    },
    {
      id: "r16-browser-tab-keys-5",
      file: PREVIEW_MANAGER,
      anchor: `            forwarded.command === "preview.focusUrl"\n          ) {\n`,
      replacement: `            forwarded.command === "preview.focusUrl" ||\n            forwarded.command.startsWith("layout.")\n          ) {\n`,
    },
  ],
  "r17-thread-artifacts": [
    {
      id: "r17-thread-artifacts-1",
      file: THREAD_DETAILS_PANEL,
      anchor: `import { ThreadRelationshipsPanel } from "./ThreadRelationshipsControl";\n`,
      replacement: `import { ThreadRelationshipsPanel } from "./ThreadRelationshipsControl";\nimport { ThreadArtifactsSection } from "../../panes/ThreadArtifactsSection";\n`,
    },
    {
      id: "r17-thread-artifacts-2",
      file: THREAD_DETAILS_PANEL,
      anchor: `              {visible.usage ? <ThreadDetailsUsage {...props.usage} /> : null}\n`,
      replacement: `              {density === "full" && !props.draftId ? (\n                <ThreadArtifactsSection\n                  environmentId={props.environmentId}\n                  threadId={props.threadId}\n                />\n              ) : null}\n\n              {visible.usage ? <ThreadDetailsUsage {...props.usage} /> : null}\n`,
    },
    {
      id: "r17-thread-artifacts-3",
      file: THREAD_DETAILS_CARD,
      anchor: `"[data-thread-relationships-panel], [data-thread-side-chats-panel], [data-thread-details-pr-list], [data-thread-details-issue-list], [data-thread-automations-panel], [data-thread-details-server-overflow], [data-thread-details-repository-overflow]",`,
      replacement: `"[data-thread-relationships-panel], [data-thread-side-chats-panel], [data-thread-details-pr-list], [data-thread-details-issue-list], [data-thread-automations-panel], [data-thread-details-server-overflow], [data-thread-details-repository-overflow], [data-thread-artifacts-panel]",`,
    },
  ],
  // In an Antigravity thread, a skill typed or picked as "/name" shows as a skill chip in the
  // composer and the chat (setting antigravitySkillChips, FORK.md "Antigravity skill chips").
  "r18-antigravity-skill-chips": [
    {
      id: "r18-antigravity-skill-chips-1",
      file: CHAT_COMPOSER,
      anchor: `  resolveProviderSlashCommandsForCwd,\n} from "@t3tools/client-runtime/providerSkills";\n`,
      replacement: `  resolveProviderSlashCommandsForCwd,\n} from "@t3tools/client-runtime/providerSkills";\nimport { useAntigravityComposerSkillChips } from "../../panes/antigravitySkillChips";\n`,
    },
    {
      id: "r18-antigravity-skill-chips-2",
      file: CHAT_COMPOSER,
      anchor: `  const selectedProviderSlashCommands = selectedProviderStatus\n`,
      replacement: `  const composerChipSkills = useAntigravityComposerSkillChips(\n    environmentId,\n    selectedProviderSkills,\n    selectedProviderStatus,\n    providerStatuses,\n    gitCwd,\n  );\n  const selectedProviderSlashCommands = selectedProviderStatus\n`,
    },
    {
      id: "r18-antigravity-skill-chips-3",
      file: CHAT_COMPOSER,
      anchor: `                      prompt={prompt}\n                      skills={selectedProviderSkills}\n`,
      replacement: `                      prompt={prompt}\n                      skills={composerChipSkills}\n`,
    },
    {
      id: "r18-antigravity-skill-chips-4",
      file: CHAT_COMPOSER,
      anchor: `                    importContextFragment={importContextFragmentStable}\n                    skills={selectedProviderSkills}\n`,
      replacement: `                    importContextFragment={importContextFragmentStable}\n                    skills={composerChipSkills}\n`,
    },
    {
      id: "r18-antigravity-skill-chips-5",
      file: CHAT_VIEW,
      anchor: `  resolveProvidersForCwd,\n} from "@t3tools/client-runtime/providerSkills";\n`,
      replacement: `  resolveProvidersForCwd,\n} from "@t3tools/client-runtime/providerSkills";\nimport { useAntigravitySkillChips } from "../panes/antigravitySkillChips";\n`,
    },
    {
      id: "r18-antigravity-skill-chips-6",
      file: CHAT_VIEW,
      anchor: `  const timelineSkills = activeProviderStatus\n    ? resolveProviderSkillsForCwd(activeProviderStatus, gitCwd)\n    : EMPTY_PROVIDER_SKILLS;\n`,
      replacement: `  const timelineSkills = useAntigravitySkillChips(\n    activeProviderStatus\n      ? resolveProviderSkillsForCwd(activeProviderStatus, gitCwd)\n      : EMPTY_PROVIDER_SKILLS,\n    activeProviderStatus,\n    providerStatuses,\n    gitCwd,\n  );\n`,
    },
    {
      id: "r18-antigravity-skill-chips-7",
      file: SKILL_INLINE_TEXT,
      anchor: `import { matchInlineSkills } from "@t3tools/shared/inlineSkills";\n`,
      replacement: `import { matchInlineSkills } from "@t3tools/shared/inlineSkills";\nimport { matchSlashSkills } from "../../panes/antigravitySkillChips";\n`,
    },
    {
      id: "r18-antigravity-skill-chips-8",
      file: SKILL_INLINE_TEXT,
      anchor: `  for (const { start, end, skill, rawText } of matchInlineSkills(props.text, props.skills)) {\n`,
      replacement: `  for (const { start, end, skill, rawText } of [\n    ...matchInlineSkills(props.text, props.skills),\n    ...matchSlashSkills(props.text, props.skills),\n  ]) {\n`,
    },
    {
      id: "r18-antigravity-skill-chips-9",
      file: COMPOSER_EDITOR_MENTIONS,
      anchor: `} from "@t3tools/shared/composerInlineTokens";\n`,
      replacement: `} from "@t3tools/shared/composerInlineTokens";\nimport { withSlashSkillTokens } from "./panes/antigravitySkillChips";\n`,
    },
    {
      id: "r18-antigravity-skill-chips-10",
      file: COMPOSER_EDITOR_MENTIONS,
      anchor: `  const inlineTokens = collectComposerInlineTokens(text, { findMath: markdownMathRanges });\n`,
      replacement: `  const inlineTokens = withSlashSkillTokens(\n    text,\n    collectComposerInlineTokens(text, { findMath: markdownMathRanges }),\n  );\n`,
    },
    {
      id: "r18-antigravity-skill-chips-11",
      file: COMPOSER_RICH_TEXT_DOC,
      anchor: `import { composerMathRanges } from "@t3tools/shared/composerInlineTokens";\n`,
      replacement: `import { composerMathRanges } from "@t3tools/shared/composerInlineTokens";\nimport { skillChipSource } from "./panes/antigravitySkillChips";\n`,
    },
    {
      id: "r18-antigravity-skill-chips-12",
      file: COMPOSER_RICH_TEXT_DOC,
      anchor: '      return name ? `$${name}` : "";\n',
      replacement: `      return name ? skillChipSource(name) : "";\n`,
    },
  ],
  // The test harness of the pane tests. v0.1.13 dropped three helpers of the fake environment and
  // the "renders" project that test/panes.renders.tsx runs in (with test/renderCounter.ts).
  "r19-test-harness": [
    {
      id: "r19-test-harness-1",
      file: WEB_FAKE_ENVIRONMENT,
      anchor: `function userItem(threadId: ThreadId, runId: RunId, id: string, ordinal: number, text: string) {\n`,
      replacement: `export function userItem(\n  threadId: ThreadId,\n  runId: RunId,\n  id: string,\n  ordinal: number,\n  text: string,\n) {\n`,
    },
    {
      id: "r19-test-harness-2",
      file: WEB_FAKE_ENVIRONMENT,
      anchor: `/** Delivers one domain event, such as a run or turn-item update, to the thread's subscription. */\n`,
      replacement: `/** Whether the app holds a live subscription to the thread, so events reach it. */\nexport function isThreadSubscribed(threadId: ThreadId): boolean {\n  return threadSubscribers.has(threadId);\n}\n\nexport function runningRun(threadId: ThreadId, id: string, ordinal: number, userMessageId: string) {\n  return {\n    ...run(threadId, RunId.make(id), ordinal, userMessageId),\n    status: "running" as const,\n    completedAt: null,\n  };\n}\n\n/** Delivers one domain event, such as a run or turn-item update, to the thread's subscription. */\n`,
    },
    {
      id: "r19-test-harness-3",
      file: WEB_VITE_CONFIG,
      anchor: `} satisfies TestProjectInlineConfiguration;\n\nfunction resolveDevProxyTarget(\n`,
      replacement: `} satisfies TestProjectInlineConfiguration;\n\n// The render counts of the fork's split panes. Run with \`--project renders\`.\nconst renderScenariosProject = {\n  ...browserTestProject,\n  test: {\n    ...browserTestProject.test,\n    name: "renders",\n    include: ["test/*.renders.tsx"],\n    // A scenario mounts the whole app, which outlasts 15s on a loaded machine.\n    hookTimeout: 60_000,\n    testTimeout: 60_000,\n    setupFiles: ["./test/renderCounter.ts", ...browserTestProject.test.setupFiles],\n    browser: {\n      ...browserTestProject.test.browser,\n      // Vitest names each instance in place, so a shared array would clash with the browser project.\n      instances: [{ browser: "chromium" }],\n    },\n  },\n} satisfies TestProjectInlineConfiguration;\n\nfunction resolveDevProxyTarget(\n`,
    },
    {
      id: "r19-test-harness-4",
      file: WEB_VITE_CONFIG,
      anchor: `      projects: [defineProject(unitTestProject), defineProject(browserTestProject)],\n`,
      replacement: `      projects: [\n        defineProject(unitTestProject),\n        defineProject(browserTestProject),\n        defineProject(renderScenariosProject),\n      ],\n`,
    },
  ],
  // With more than one pane, two panes can float the same device. Each pane's player gets its own
  // stream view: v0.1.13 dropped the thread from the view id, and one canvas cannot be in two panes.
  "r20-pane-device-stream": [
    {
      id: "r20-pane-device-stream-1",
      file: THREAD_PREVIEW_MINI_PLAYER,
      anchor: `import { deviceScreenKey, deviceStreamScreenAtom } from "../device/deviceStreamSession";\n`,
      replacement: `import { deviceScreenKey, deviceStreamScreenAtom } from "../device/deviceStreamSession";\nimport { usePaneDeviceViewScope } from "../../panes/paneContext";\n`,
    },
    {
      id: "r20-pane-device-stream-2",
      file: THREAD_PREVIEW_MINI_PLAYER,
      anchor: `  source: Extract<PreviewMiniPlayerSource, { kind: "device" }>,\n) =>\n  \`preview-mini-player\\u0000\${deviceScreenKey(threadRef.environmentId, source.hostId, source.deviceId)}\`;\n`,
      replacement: `  source: Extract<PreviewMiniPlayerSource, { kind: "device" }>,\n  paneScope = "",\n) =>\n  \`preview-mini-player\\u0000\${paneScope}\${deviceScreenKey(threadRef.environmentId, source.hostId, source.deviceId)}\`;\n`,
    },
    {
      id: "r20-pane-device-stream-3",
      file: THREAD_PREVIEW_MINI_PLAYER,
      anchor: `  const sourceKey = source ? previewMiniPlayerSourceKey(source) : null;\n  const screen = useAtomValue(\n    threadRef && source?.kind === "device"\n      ? deviceStreamScreenAtom(miniPlayerDeviceViewId(threadRef, source))\n`,
      replacement: `  const sourceKey = source ? previewMiniPlayerSourceKey(source) : null;\n  const paneScope = usePaneDeviceViewScope();\n  const screen = useAtomValue(\n    threadRef && source?.kind === "device"\n      ? deviceStreamScreenAtom(miniPlayerDeviceViewId(threadRef, source, paneScope))\n`,
    },
    {
      id: "r20-pane-device-stream-4",
      file: THREAD_PREVIEW_MINI_PLAYER,
      anchor: `  const viewId = miniPlayerDeviceViewId(threadRef, source);\n`,
      replacement: `  const viewId = miniPlayerDeviceViewId(threadRef, source, usePaneDeviceViewScope());\n`,
    },
  ],
  // Optional host runtime config, path-prefixed reverse-proxy endpoints, hash routing, VITE_BASE_PATH,
  // and proactive make-before-break WebSocket rollover (inert when unconfigured).
  "r21-host-config": [
    {
      id: "r21-host-config-endpoint",
      file: CLIENT_RUNTIME_ENDPOINT,
      anchor: `export const environmentEndpointUrl = (httpBaseUrl: string, pathname: string): string => {\n  const url = new URL(httpBaseUrl);\n  url.pathname = pathname;\n  url.search = "";\n  url.hash = "";\n  return url.toString();\n};\n`,
      replacement: `const trimTrailingSlash = (pathname: string): string =>\n  pathname.length > 1 ? pathname.replace(/\\/+$/, "") : pathname === "/" ? "" : pathname;\n\nexport const normalizeBasePathUrl = (baseUrl: string): string => {\n  const url = new URL(baseUrl);\n  const prefix = trimTrailingSlash(url.pathname);\n  url.pathname = prefix === "" ? "/" : prefix;\n  url.search = "";\n  url.hash = "";\n  return url.toString();\n};\n\nexport const joinEndpointPath = (baseUrl: string, relativeOrAbsolutePath: string): string => {\n  if (/^[a-zA-Z][a-zA-Z\\d+\\-.]*:/.test(relativeOrAbsolutePath)) {\n    return new URL(relativeOrAbsolutePath).toString();\n  }\n  const base = new URL(baseUrl);\n  const prefix = trimTrailingSlash(base.pathname);\n  const resolved = new URL(relativeOrAbsolutePath, \`\${base.origin}/\`);\n  base.pathname = \`\${prefix}\${resolved.pathname}\`;\n  base.search = resolved.search;\n  base.hash = resolved.hash;\n  return base.toString();\n};\n\nexport const resolveWebSocketEndpointUrl = (wsBaseUrl: string): URL => {\n  const url = new URL(wsBaseUrl);\n  const prefix = trimTrailingSlash(url.pathname);\n  if (prefix === "") {\n    url.pathname = "/ws";\n  } else if (!prefix.endsWith("/ws")) {\n    url.pathname = \`\${prefix}/ws\`;\n  } else {\n    url.pathname = prefix;\n  }\n  return url;\n};\n\nexport const environmentEndpointUrl = (httpBaseUrl: string, pathname: string): string => {\n  const url = new URL(joinEndpointPath(httpBaseUrl, pathname));\n  url.search = "";\n  url.hash = "";\n  return url.toString();\n};\n`,
    },
    {
      id: "r21-host-config-rpc-http-1",
      file: CLIENT_RUNTIME_RPC_HTTP,
      anchor: `import * as HttpApiClient from "effect/http-api/HttpApiClient";\n`,
      replacement: `import * as HttpApiClient from "effect/http-api/HttpApiClient";\nimport { normalizeBasePathUrl } from "../environment/endpoint.ts";\n`,
    },
    {
      id: "r21-host-config-rpc-http-2",
      file: CLIENT_RUNTIME_RPC_HTTP,
      anchor: `const remoteApiBaseUrl = (httpBaseUrl: string): string => {\n  const url = new URL(httpBaseUrl);\n  url.pathname = "/";\n  url.search = "";\n  url.hash = "";\n  return url.toString();\n};\n`,
      replacement: `const remoteApiBaseUrl = (httpBaseUrl: string): string => normalizeBasePathUrl(httpBaseUrl);\n`,
    },
    {
      id: "r21-host-config-assets-1",
      file: CLIENT_RUNTIME_ASSETS,
      anchor: `import * as EnvironmentSupervisor from "../connection/supervisor.ts";\n`,
      replacement: `import * as EnvironmentSupervisor from "../connection/supervisor.ts";\nimport { joinEndpointPath } from "../environment/endpoint.ts";\n`,
    },
    {
      id: "r21-host-config-assets-2",
      file: CLIENT_RUNTIME_ASSETS,
      anchor: `export function resolveAssetUrl(httpBaseUrl: string, relativeUrl: string): string | null {\n  try {\n    return new URL(relativeUrl, httpBaseUrl).toString();\n  } catch {\n    return null;\n  }\n}\n`,
      replacement: `export function resolveAssetUrl(httpBaseUrl: string, relativeUrl: string): string | null {\n  try {\n    return joinEndpointPath(httpBaseUrl, relativeUrl);\n  } catch {\n    return null;\n  }\n}\n`,
    },
    {
      id: "r21-host-config-assets-3",
      file: CLIENT_RUNTIME_ASSETS,
      anchor: `    return { ...asset, relativeUrl: new URL(asset.relativeUrl, local.httpBaseUrl).href };\n`,
      replacement: `    return { ...asset, relativeUrl: joinEndpointPath(local.httpBaseUrl, asset.relativeUrl) };\n`,
    },
    {
      id: "r21-host-config-webhook-1",
      file: CLIENT_RUNTIME_WEBHOOK,
      anchor: `export interface WebhookAddress {\n`,
      replacement: `import { joinEndpointPath } from "./environment/endpoint.ts";\n\nexport interface WebhookAddress {\n`,
    },
    {
      id: "r21-host-config-webhook-2",
      file: CLIENT_RUNTIME_WEBHOOK,
      anchor: `  const url = new URL(endpoint.path, httpBaseUrl);\n`,
      replacement: `  const url = new URL(joinEndpointPath(httpBaseUrl, endpoint.path));\n`,
    },
    {
      id: "r21-host-config-resolver-1",
      file: CLIENT_RUNTIME_RESOLVER,
      anchor: `import * as RemoteEnvironmentAuthorization from "../authorization/service.ts";\n`,
      replacement: `import * as RemoteEnvironmentAuthorization from "../authorization/service.ts";\nimport { resolveWebSocketEndpointUrl } from "../environment/endpoint.ts";\n`,
    },
    {
      id: "r21-host-config-resolver-2",
      file: CLIENT_RUNTIME_RESOLVER,
      anchor: `  const url = new URL(target.wsBaseUrl);\n  if (url.pathname === "" || url.pathname === "/") {\n    url.pathname = "/ws";\n  }\n`,
      replacement: `  const url = resolveWebSocketEndpointUrl(target.wsBaseUrl);\n`,
    },
    {
      id: "r21-host-config-remote-auth-1",
      file: CLIENT_RUNTIME_REMOTE_AUTH,
      anchor: `import { environmentEndpointUrl } from "../environment/endpoint.ts";\n`,
      replacement: `import {\n  environmentEndpointUrl,\n  resolveWebSocketEndpointUrl,\n} from "../environment/endpoint.ts";\n`,
    },
    {
      id: "r21-host-config-remote-auth-2",
      file: CLIENT_RUNTIME_REMOTE_AUTH,
      anchor: `function rpcSocketUrl(wsBaseUrl: string): URL {\n  const url = new URL(wsBaseUrl);\n  if (url.pathname === "" || url.pathname === "/") {\n    url.pathname = "/ws";\n  }\n  return url;\n}\n`,
      replacement: `function rpcSocketUrl(wsBaseUrl: string): URL {\n  return resolveWebSocketEndpointUrl(wsBaseUrl);\n}\n`,
    },
    {
      id: "r21-host-config-supervisor-1",
      file: CLIENT_RUNTIME_SUPERVISOR,
      anchor: `export interface EnvironmentSupervisorOptions {\n  readonly initiallyDesired?: boolean;\n`,
      replacement: `export interface EnvironmentSupervisorOptions {\n  readonly initiallyDesired?: boolean;\n  /** Optional proactive make-before-break WebSocket rollover interval in milliseconds. */\n  readonly wsRolloverMs?: number;\n`,
    },
    {
      id: "r21-host-config-supervisor-2",
      file: CLIENT_RUNTIME_SUPERVISOR,
      anchor: `    const synchronizedRoutes = yield* Ref.make(0);\n    const establishment = yield* Effect.raceAllFirst([\n      Effect.exit(\n        establishTracedConnection(\n          attempt,\n          nextGeneration,\n          lastFailure,\n          pendingRetry,\n          synchronizedRoutes,\n        ),\n      ).pipe(\n`,
      replacement: `    const synchronizedRoutes = yield* Ref.make(0);\n    const attemptScope = yield* Scope.Scope;\n    let activeLeaseScope: Scope.Closeable = yield* Scope.fork(attemptScope);\n    const establishment = yield* Effect.raceAllFirst([\n      Effect.exit(\n        establishTracedConnection(\n          attempt,\n          nextGeneration,\n          lastFailure,\n          pendingRetry,\n          synchronizedRoutes,\n        ).pipe(Scope.provide(activeLeaseScope)),\n      ).pipe(\n`,
    },
    {
      id: "r21-host-config-supervisor-3",
      file: CLIENT_RUNTIME_SUPERVISOR,
      anchor: `    const connectedExit = yield* Effect.raceFirst(\n      connectedLease.session.closed.pipe(\n        Effect.mapError((error): TracedAttemptFailure => ({\n          error,\n          attemptSpan: active.attemptSpan,\n        })),\n      ),\n      monitorConnectedLease(connectedLease).pipe(\n        Effect.mapError((error): TracedAttemptFailure => ({\n          error,\n          attemptSpan: active.attemptSpan,\n        })),\n      ),\n    ).pipe(Effect.exit);\n`,
      replacement: `    const rolloverIntervalMs =\n      options?.wsRolloverMs !== undefined &&\n      Number.isFinite(options.wsRolloverMs) &&\n      options.wsRolloverMs > 0\n        ? options.wsRolloverMs\n        : undefined;\n    let currentLease = connectedLease;\n    let nextRolloverDelayMs = rolloverIntervalMs;\n    let connectedExit: Exit.Exit<boolean, TracedAttemptFailure>;\n    for (;;) {\n      const cycleExit = yield* Effect.raceAllFirst([\n        currentLease.session.closed.pipe(\n          Effect.mapError((error): TracedAttemptFailure => ({\n            error,\n            attemptSpan: active.attemptSpan,\n          })),\n        ),\n        monitorConnectedLease(currentLease).pipe(\n          Effect.mapError((error): TracedAttemptFailure => ({\n            error,\n            attemptSpan: active.attemptSpan,\n          })),\n        ),\n        nextRolloverDelayMs !== undefined\n          ? Effect.sleep(Duration.millis(nextRolloverDelayMs)).pipe(Effect.as("rollover" as const))\n          : Effect.never,\n      ]).pipe(Effect.exit);\n\n      if (Exit.isFailure(cycleExit)) {\n        connectedExit = Exit.failCause(cycleExit.cause);\n        break;\n      }\n      if (cycleExit.value !== "rollover") {\n        connectedExit = Exit.succeed(cycleExit.value);\n        break;\n      }\n\n      // Proactive make-before-break rollover: open a replacement session while keeping\n      // the existing lease live and \`phase: "connected"\`, then swap atomically.\n      const nextScope = yield* Scope.fork(attemptScope);\n      const rolloverResult = yield* Effect.raceFirst(\n        driver\n          .connect(yield* attemptEntry, () => Effect.void)\n          .pipe(\n            Scope.provide(nextScope),\n            Effect.timeoutOption(establishmentTimeout),\n            Effect.exit,\n            Effect.map((exit) => ({ _tag: "Rollover" as const, exit })),\n          ),\n        currentLease.session.closed.pipe(\n          Effect.mapError((error): TracedAttemptFailure => ({\n            error,\n            attemptSpan: active.attemptSpan,\n          })),\n        ),\n      ).pipe(Effect.exit);\n\n      if (Exit.isFailure(rolloverResult)) {\n        yield* Scope.close(nextScope, Exit.void);\n        connectedExit = Exit.failCause(rolloverResult.cause);\n        break;\n      }\n\n      const rolloverIntent = yield* Ref.get(intent);\n      if (\n        !rolloverIntent.desired ||\n        Exit.isFailure(rolloverResult.value.exit) ||\n        Option.isNone(rolloverResult.value.exit.value)\n      ) {\n        yield* Scope.close(nextScope, Exit.void);\n        if (!rolloverIntent.desired) {\n          connectedExit = Exit.succeed(false);\n          break;\n        }\n        nextRolloverDelayMs = Math.min(15_000, rolloverIntervalMs!);\n        continue;\n      }\n\n      const replacementLease = rolloverResult.value.exit.value.value;\n      const latestRoutes = yield* currentRoutes;\n      const replacementRouteId = connectionRouteId(replacementLease.prepared.target);\n      generation += 1;\n      const replacementConnectedLease: ConnectedLease = {\n        ...replacementLease,\n        activeRoute: latestRoutes.find(\n          (route) => connectionRouteId(route.target) === replacementRouteId,\n        ),\n        generation,\n      };\n      yield* SubscriptionRef.set(prepared, Option.some(replacementConnectedLease.prepared));\n      yield* SubscriptionRef.set(session, Option.some(replacementConnectedLease.session));\n      yield* setState({\n        desired: true,\n        network: rolloverIntent.network,\n        phase: "connected",\n        stage: null,\n        attempt,\n        generation,\n        lastFailure: null,\n        retryAt: null,\n        refusedRouteIds,\n      });\n      const previousScope = activeLeaseScope;\n      activeLeaseScope = nextScope;\n      currentLease = replacementConnectedLease;\n      nextRolloverDelayMs = rolloverIntervalMs;\n      // Grace period lets in-flight RPCs on the previous socket finish cleanly.\n      yield* Effect.sleep("1 second").pipe(\n        Effect.ensuring(Scope.close(previousScope, Exit.void)),\n        Effect.ignore,\n        Effect.forkIn(attemptScope),\n      );\n    }\n`,
    },
    {
      id: "r21-host-config-registry-1",
      file: CLIENT_RUNTIME_REGISTRY,
      anchor: `/** @public */\nexport const make = Effect.gen(function* () {\n`,
      replacement: `export interface EnvironmentRegistryOptions {\n  readonly wsRolloverMs?: number;\n}\n\n/** @public */\nexport const makeWithOptions = Effect.fn("EnvironmentRegistry.make")(function* (\n  options: EnvironmentRegistryOptions = {},\n) {\n`,
    },
    {
      id: "r21-host-config-registry-2",
      file: CLIENT_RUNTIME_REGISTRY,
      anchor: `            initiallyDesired: entry.enabled && entry.unsupportedReason === undefined,\n            learnRoutes: (input) => learnRoutes({ environmentId, ...input }),\n`,
      replacement: `            initiallyDesired: entry.enabled && entry.unsupportedReason === undefined,\n            ...(options.wsRolloverMs !== undefined ? { wsRolloverMs: options.wsRolloverMs } : {}),\n            learnRoutes: (input) => learnRoutes({ environmentId, ...input }),\n`,
    },
    {
      id: "r21-host-config-registry-3",
      file: CLIENT_RUNTIME_REGISTRY,
      anchor: `});\n\nexport const layer = Layer.effect(EnvironmentRegistry, make);\n`,
      replacement: `});\n\n/** @public */\nexport const make = makeWithOptions();\n\nexport const layerWithOptions = (options: EnvironmentRegistryOptions = {}) =>\n  Layer.effect(EnvironmentRegistry, makeWithOptions(options));\n\nexport const layer = layerWithOptions();\n`,
    },
    {
      id: "r21-host-config-conn-layer",
      file: CLIENT_RUNTIME_CONN_LAYER,
      anchor: `export function layerWithOptions(options: RpcSession.RpcSessionOptions) {\n  const layerDriver = ConnectionDriver.layer.pipe(\n    Layer.provide(Layer.mergeAll(ConnectionResolver.layer, RpcSession.layer(options))),\n  );\n  const layerRegistry = EnvironmentRegistry.layer.pipe(Layer.provide(layerDriver));\n`,
      replacement: `export interface ConnectionLayerOptions extends RpcSession.RpcSessionOptions {\n  readonly wsRolloverMs?: number;\n}\n\nexport function layerWithOptions(options: ConnectionLayerOptions) {\n  const { wsRolloverMs, ...sessionOptions } = options;\n  const layerDriver = ConnectionDriver.layer.pipe(\n    Layer.provide(Layer.mergeAll(ConnectionResolver.layer, RpcSession.layer(sessionOptions))),\n  );\n  const layerRegistry = EnvironmentRegistry.layerWithOptions(\n    wsRolloverMs !== undefined ? { wsRolloverMs } : {},\n  ).pipe(Layer.provide(layerDriver));\n`,
    },
    {
      id: "r21-host-config-target-1",
      file: WEB_PRIMARY_TARGET,
      anchor: `import { PRIMARY_LOCAL_ENVIRONMENT_ID, type DesktopEnvironmentBootstrap } from "@t3tools/contracts";\nimport * as Schema from "effect/Schema";\n\nimport { isLocalEnvironmentDisabled } from "../../localEnvironment";\n`,
      replacement: `import { joinEndpointPath } from "@t3tools/client-runtime/environment";\nimport { PRIMARY_LOCAL_ENVIRONMENT_ID, type DesktopEnvironmentBootstrap } from "@t3tools/contracts";\nimport * as Schema from "effect/Schema";\n\nimport { readHostRuntimeConfig } from "../../hostConfig";\nimport { isLocalEnvironmentDisabled } from "../../localEnvironment";\n`,
    },
    {
      id: "r21-host-config-target-2",
      file: WEB_PRIMARY_TARGET,
      anchor: `function resolveConfiguredPrimaryTarget(): PrimaryEnvironmentTarget | null {\n  const configuredHttpBaseUrl = import.meta.env.VITE_HTTP_URL?.trim() || undefined;\n  const configuredWsBaseUrl = import.meta.env.VITE_WS_URL?.trim() || undefined;\n`,
      replacement: `function resolveConfiguredPrimaryTarget(): PrimaryEnvironmentTarget | null {\n  const hostConfig = readHostRuntimeConfig();\n  const configuredHttpBaseUrl =\n    hostConfig?.httpBaseUrl || import.meta.env.VITE_HTTP_URL?.trim() || undefined;\n  const configuredWsBaseUrl =\n    hostConfig?.wsBaseUrl || import.meta.env.VITE_WS_URL?.trim() || undefined;\n`,
    },
    {
      id: "r21-host-config-target-3",
      file: WEB_PRIMARY_TARGET,
      anchor: `  const url = parseTargetUrl({\n    rawValue: resolveHttpRequestBaseUrl(primaryTarget),\n    source: primaryTarget.source,\n    urlKind: "http-base-url",\n  });\n  url.pathname = pathname;\n`,
      replacement: `  const baseUrl = parseTargetUrl({\n    rawValue: resolveHttpRequestBaseUrl(primaryTarget),\n    source: primaryTarget.source,\n    urlKind: "http-base-url",\n  });\n  const url = new URL(joinEndpointPath(baseUrl.toString(), pathname));\n`,
    },
    {
      id: "r21-host-config-app-init-1",
      file: APP_INIT,
      anchor: `import { isElectron } from "./env";\n`,
      replacement: `import { isElectron } from "./env";\nimport { useHashHistoryForHost } from "./hostConfig";\n`,
    },
    {
      id: "r21-host-config-app-init-2",
      file: APP_INIT,
      anchor: `  // Electron loads the app from a file-backed shell, so hash history avoids path resolution issues.\n  const router = getRouter(isElectron ? createHashHistory() : createBrowserHistory());\n`,
      replacement: `  // Electron loads the app from a file-backed shell, and embedded hosts can opt into hash routing.\n  const router = getRouter(\n    isElectron || useHashHistoryForHost() ? createHashHistory() : createBrowserHistory(),\n  );\n`,
    },
    {
      id: "r21-host-config-runtime-1",
      file: WEB_CONNECTION_RUNTIME,
      anchor: `import { isGuestPage } from "../guestPage";\n`,
      replacement: `import { isGuestPage } from "../guestPage";\nimport { readHostWsRolloverMs } from "../hostConfig";\n`,
    },
    {
      id: "r21-host-config-runtime-2",
      file: WEB_CONNECTION_RUNTIME,
      anchor: `const layerProvidedClientConnection = layerSnapshotLoader.pipe(\n  Layer.provideMerge(\n    Connection.layerWithOptions({\n      environmentThemes: true,\n      usageLimitSources: true,\n      usageLimitsCommand: true,\n    }),\n  ),\n`,
      replacement: `const configuredWsRolloverMs = readHostWsRolloverMs();\n\nconst layerProvidedClientConnection = layerSnapshotLoader.pipe(\n  Layer.provideMerge(\n    Connection.layerWithOptions({\n      environmentThemes: true,\n      usageLimitSources: true,\n      usageLimitsCommand: true,\n      ...(configuredWsRolloverMs !== undefined ? { wsRolloverMs: configuredWsRolloverMs } : {}),\n    }),\n  ),\n`,
    },
    {
      id: "r21-host-config-vite-1",
      file: WEB_VITE_CONFIG,
      anchor: `const configuredHttpUrl = isSingleOriginDev ? undefined : process.env.VITE_HTTP_URL?.trim();\n`,
      replacement: `const configuredHttpUrl = isSingleOriginDev ? undefined : process.env.VITE_HTTP_URL?.trim();\nconst configuredBasePath = process.env.VITE_BASE_PATH?.trim() || undefined;\n`,
    },
    {
      id: "r21-host-config-vite-2",
      file: WEB_VITE_CONFIG,
      anchor: `  return {\n    run: {\n`,
      replacement: `  return {\n    ...(configuredBasePath ? { base: configuredBasePath } : {}),\n    run: {\n`,
    },
  ],
  // Standardized Tutor³ exponent mark in the top-left sidebar corner + loading splash, and
  // the live 1-6 account usage pace meter + popover in the freed sidebar header space.
  "r22-sidebar-usage-and-brand": [
    {
      id: "r22-sidebar-chrome-1",
      file: SIDEBAR_CHROME,
      anchor: `import { T3Wordmark } from "../T3Wordmark";\n`,
      replacement: `import { SidebarUsageHeader } from "../../panes/SidebarUsageMeter";\nimport { Tutor3Mark } from "../../panes/Tutor3Mark";\n`,
    },
    {
      id: "r22-sidebar-chrome-2",
      file: SIDEBAR_CHROME,
      anchor: `      <div className="relative z-10 flex h-8 min-w-0 flex-1 flex-wrap content-start items-center gap-x-2 overflow-hidden py-0.5">\n`,
      replacement: `      <div className="relative z-10 flex h-8 min-w-0 shrink-0 flex-wrap content-start items-center gap-x-2 overflow-hidden py-0.5">\n`,
    },
    {
      id: "r22-sidebar-chrome-3",
      file: SIDEBAR_CHROME,
      anchor: `        {pillLabel ? (\n          <div className="ml-1 flex h-7 items-center">\n            <Badge data-environment-identification="pill" size="sm" variant="secondary">\n              {pillLabel}\n            </Badge>\n          </div>\n        ) : null}\n      </div>\n    </div>\n  );\n});\n`,
      replacement: `        {pillLabel ? (\n          <div className="ml-1 flex h-7 items-center">\n            <Badge data-environment-identification="pill" size="sm" variant="secondary">\n              {pillLabel}\n            </Badge>\n          </div>\n        ) : null}\n      </div>\n      <SidebarUsageHeader onBackdrop={backdropVariant !== null} />\n    </div>\n  );\n});\n`,
    },
    {
      id: "r22-sidebar-chrome-4",
      file: SIDEBAR_CHROME,
      anchor: `function SidebarBrandMark({ onBackdrop }: { onBackdrop: boolean }) {\n  return (\n    <span className="inline-flex min-w-0 items-baseline gap-1 text-sm font-medium tracking-tight">\n      <T3Wordmark aria-label="T3" className="h-[1cap] w-auto shrink-0" />\n      <span\n        className={cn(\n          "truncate [text-box:trim-both_cap_alphabetic] supports-[text-box:trim-both_cap_alphabetic]:py-1",\n          onBackdrop ? "text-white/70" : "text-muted-foreground",\n        )}\n      >\n        {/* oxlint-disable-next-line t3code/no-untranslated-copy -- product wordmark */}\n        {"Code"}\n      </span>\n    </span>\n  );\n}\n`,
      replacement: `function SidebarBrandMark({ onBackdrop: _onBackdrop }: { onBackdrop: boolean }) {\n  return (\n    <span className="inline-flex shrink-0 items-center">\n      <Tutor3Mark className="shrink-0" />\n    </span>\n  );\n}\n`,
    },
    {
      id: "r22-index-html-1",
      file: WEB_INDEX_HTML,
      anchor: `    <title>T3 Code</title>\n  </head>\n  <body>\n    <div id="root">\n      <div id="boot-shell">\n        <div id="boot-shell-card" aria-label="T3 Code splash screen">\n          <img id="boot-shell-logo" src="/apple-touch-icon.png" alt="T3 Code" />\n`,
      replacement: `    <title>Tutor3</title>\n  </head>\n  <body>\n    <div id="root">\n      <div id="boot-shell">\n        <div id="boot-shell-card" aria-label="Tutor3 splash screen">\n          <img id="boot-shell-logo" src="/apple-touch-icon.png" alt="Tutor3" />\n`,
    },
    {
      id: "r22-manifest-1",
      file: WEB_MANIFEST,
      anchor: `  "name": "T3 Code",\n  "short_name": "T3 Code",\n`,
      replacement: `  "name": "Tutor3",\n  "short_name": "Tutor3",\n`,
    },
  ],
  // "PR stacks in thread details": the pull requests of a thread group by stack, and each open
  // pull request and each stack gets a merge menu that sends /merge safe|auto <n> to the thread.
  "r23-pr-stack-merge": [
    {
      id: "r23-pr-stack-merge-1",
      file: THREAD_DETAILS_PR_ROWS,
      anchor: `import { pipe } from "effect/Function";\nimport { ThreadDetailsMoreButton } from "./ThreadDetailsControl";\n`,
      replacement: `import { pipe } from "effect/Function";\nimport { ThreadPrStackRows } from "../../panes/ThreadPrStackRows";\n`,
    },
    {
      id: "r23-pr-stack-merge-2",
      file: THREAD_DETAILS_PR_ROWS,
      anchor: `  if (rest.length === 0) return currentRow;

  return (
    <>
      {currentRow}
      {expanded ? (
        <div data-thread-details-pr-list className="flex flex-col">
          {rest.map((link) => (
            <ThreadDetailsPrLinkRow
              key={threadPullRequestKeyOf(link)}
              environmentId={row.environmentId}
              link={link}
              onOpen={(event) => onOpenLink(event, link.url)}
              onActed={row.onActed}
              onStopWatching={stopWatching(link)}
              composerTarget={row.composerTarget}
            />
          ))}
        </div>
      ) : null}
      <ThreadDetailsMoreButton
        expanded={expanded}
        remaining={rest.length}
        onToggle={() => setExpanded(!expanded)}
      />
    </>
  );
}
`,
      replacement: `  return (
    <ThreadPrStackRows
      threadRef={threadRef}
      links={links}
      currentLink={currentLink}
      currentNumber={row.number}
      currentOpen={row.pr === null || row.pr.state === "open"}
      currentRow={currentRow}
      rest={rest}
      expanded={expanded}
      onToggle={() => setExpanded(!expanded)}
      renderLink={(link) => (
        <ThreadDetailsPrLinkRow
          environmentId={row.environmentId}
          link={link}
          onOpen={(event) => onOpenLink(event, link.url)}
          onActed={row.onActed}
          onStopWatching={stopWatching(link)}
          composerTarget={row.composerTarget}
        />
      )}
    />
  );
}
`,
    },
  ],
  // "Working line at the bottom": a copy of the "Working for ..." line and its tokens at the end
  // of the timeline while a turn runs.
  "r24-bottom-working-line": [
    {
      id: "r24-bottom-working-line-1",
      file: CHAT_VIEW,
      anchor: `import { useAntigravitySkillChips } from "../panes/antigravitySkillChips";
`,
      replacement: `import { useAntigravitySkillChips } from "../panes/antigravitySkillChips";
import { BottomWorkingLine } from "../panes/BottomWorkingLine";
`,
    },
    {
      id: "r24-bottom-working-line-2",
      file: CHAT_VIEW,
      anchor: `    pendingHandoff === null &&
    !hasThreadNow &&
`,
      replacement: `    pendingHandoff === null &&
    !(isWorking && activeWorkStartedAt !== null) &&
    !hasThreadNow &&
`,
    },
    {
      id: "r24-bottom-working-line-3",
      file: CHAT_VIEW,
      anchor: `        {hasQueuedTurns ? queuedRunsControl : null}
      </>
    );
`,
      replacement: `        {hasQueuedTurns ? queuedRunsControl : null}
        <BottomWorkingLine
          threadRef={activeThreadRef}
          startedAt={isWorking ? activeWorkStartedAt : null}
        />
      </>
    );
`,
    },
  ],
  // "Antigravity question queue": in an Antigravity thread with a question open, a sent message
  // queues behind the run, since agy rejects a steer then and a stock server stays wedged.
  "r25-antigravity-question-queue": [
    {
      id: "r25-antigravity-question-queue-1",
      file: COMPOSER_SEND,
      anchor: `import { type ComposerDispatchMode } from "@t3tools/client-runtime/state/composer-dispatch";
`,
      replacement: `import { type ComposerDispatchMode } from "@t3tools/client-runtime/state/composer-dispatch";
import { antigravityQuestionDispatchMode } from "../../panes/antigravityQuestionQueue";
`,
    },
    {
      id: "r25-antigravity-question-queue-2",
      file: COMPOSER_SEND,
      anchor: `      phase,
      dispatchMode,
      freshContext: freshArm !== undefined,
`,
      replacement: `      phase,
      dispatchMode: antigravityQuestionDispatchMode(
        dispatchMode,
        ctxSelectedProvider,
        activePendingUserInput !== null,
      ),
      freshContext: freshArm !== undefined,
`,
    },
  ],
  // "Steer keeps earlier questions": a message sent while a turn runs tells the agent to answer
  // any earlier question of the turn too, labelled; the user bubble hides that note.
  "r26-steer-note": [
    {
      id: "r26-steer-note-1",
      file: COMPOSER_SEND,
      anchor: `import { antigravityQuestionDispatchMode } from "../../panes/antigravityQuestionQueue";
`,
      replacement: `import { antigravityQuestionDispatchMode } from "../../panes/antigravityQuestionQueue";
import { withSteerNote } from "../../panes/steerNote";
`,
    },
    {
      id: "r26-steer-note-2",
      file: COMPOSER_SEND,
      anchor: `      effort: ctxSelectedPromptEffort,
      text: messageTextForSend || ATTACHMENT_ONLY_BOOTSTRAP_PROMPT,
    });
`,
      replacement: `      effort: ctxSelectedPromptEffort,
      text: withSteerNote(
        messageTextForSend || ATTACHMENT_ONLY_BOOTSTRAP_PROMPT,
        phase === "running" && !shouldQueueBehindActiveRun && turnDispatchMode !== "restart",
      ),
    });
`,
    },
    {
      id: "r26-steer-note-3",
      file: TIMELINE_USER_MESSAGE_ROW,
      anchor: `import { SharedTooltipTrigger } from "../ui/shared-tooltip";
`,
      replacement: `import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { withoutSteerNote } from "../../panes/steerNote";
`,
    },
    {
      id: "r26-steer-note-4",
      file: TIMELINE_USER_MESSAGE_ROW,
      anchor: `  const userMessage = resolveUserMessagePresentation(row.message);
`,
      replacement: `  const userMessage = resolveUserMessagePresentation(withoutSteerNote(row.message));
`,
    },
  ],
  // "Safe areas in a host frame": WebKit gives a frame the screen's safe-area insets, and its host
  // keeps it below the status bar. A framed document owns no top inset: each use of it reads one
  // variable, 0 in a frame. The phone drawer also shows the Tutor³ mark.
  "r27-embedded-safe-area": [
    {
      id: "r27-embedded-safe-area-1",
      file: WEB_INDEX_HTML,
      anchor: `    <script>\n      (() => {\n        const LIGHT_BACKGROUND = "#ffffff";\n`,
      replacement: `    <script>\n      (() => {\n        // index.css gives a framed document no top safe-area inset.\n        if (window.self !== window.top) document.documentElement.dataset.framed = "true";\n        const LIGHT_BACKGROUND = "#ffffff";\n`,
    },
    {
      id: "r27-embedded-safe-area-2",
      file: WEB_INDEX_CSS,
      anchor: `html,\nbody {\n  min-height: calc(100svh + env(safe-area-inset-top));\n  overscroll-behavior: none;\n}\n`,
      replacement: `/* The top safe-area inset this document owns. A host keeps a frame below the status bar, though\n   WebKit still gives the framed document the screen's inset. */\n:root {\n  --safe-area-inset-top: env(safe-area-inset-top, 0px);\n}\n\nhtml[data-framed] {\n  --safe-area-inset-top: 0px;\n}\n\nhtml,\nbody {\n  min-height: calc(100svh + var(--safe-area-inset-top));\n  overscroll-behavior: none;\n}\n`,
    },
    {
      id: "r27-embedded-safe-area-3",
      file: WEB_INDEX_CSS,
      anchor: `  overscroll-behavior-y: none;\n  padding-top: max(env(safe-area-inset-top), 0px);\n`,
      replacement: `  overscroll-behavior-y: none;\n  padding-top: var(--safe-area-inset-top);\n`,
    },
    {
      id: "r27-embedded-safe-area-4",
      file: WEB_INDEX_CSS,
      anchor: `@utility pt-safe {\n  padding-top: max(env(safe-area-inset-top), 0px);\n}\n`,
      replacement: `@utility pt-safe {\n  padding-top: var(--safe-area-inset-top);\n}\n`,
    },
    {
      id: "r27-embedded-safe-area-5",
      file: SIDEBAR_CHROME,
      anchor: `      <div className="relative top-[calc(var(--workspace-controls-top)-env(safe-area-inset-top))] z-10 `,
      replacement: `      <div className="relative top-[calc(var(--workspace-controls-top)-var(--safe-area-inset-top))] z-10 `,
    },
    {
      id: "r27-embedded-safe-area-6",
      file: APP_ROUTE_MODAL,
      anchor: "`max(env(safe-area-inset-top), ${nativeTitlebarHeight}px)`",
      replacement: "`max(var(--safe-area-inset-top), ${nativeTitlebarHeight}px)`",
    },
    {
      id: "r27-embedded-safe-area-7",
      file: SIDEBAR_CHROME,
      anchor: `        "relative z-10 ml-[var(--workspace-titlebar-content-left)] hidden h-7 w-fit min-w-0 shrink-0 items-center overflow-hidden rounded-md outline-hidden ring-ring focus-visible:ring-2 focus-visible:ring-inset md:flex",\n`,
      replacement: `        "relative z-10 ml-1.5 flex h-7 w-fit min-w-0 shrink-0 items-center overflow-hidden rounded-md outline-hidden ring-ring focus-visible:ring-2 focus-visible:ring-inset md:ml-[var(--workspace-titlebar-content-left)]",\n`,
    },
  ],
};

function countOccurrences(text: string, part: string): number {
  return text.split(part).length - 1;
}

export function hunkState(content: string, hunk: Hunk): HunkState {
  const replacements = countOccurrences(content, hunk.replacement);
  if (replacements > 1) return "repeated";
  const anchors = countOccurrences(content, hunk.anchor);
  if (replacements === 1) {
    // An anchor that is not part of the replacement means the old and the new text both exist.
    return anchors === countOccurrences(hunk.replacement, hunk.anchor) ? "applied" : "repeated";
  }
  if (anchors === 0) return "missing";
  return anchors === 1 ? "pending" : "repeated";
}

/** Applies each pending hunk. A hunk in an error state leaves the content as it is. */
export function applyHunks(
  content: string,
  hunks: ReadonlyArray<Hunk>,
): { readonly content: string; readonly results: ReadonlyArray<HunkResult> } {
  let next = content;
  const results = hunks.map((hunk): HunkResult => {
    const state = hunkState(next, hunk);
    if (state === "pending") next = next.replace(hunk.anchor, () => hunk.replacement);
    return { hunk, state };
  });
  return { content: next, results };
}

function selectHunks(setNames: ReadonlyArray<string>): ReadonlyArray<Hunk> {
  return setNames.flatMap((name) => {
    const hunks = HUNK_SETS[name];
    if (hunks === undefined) {
      throw new Error(
        `Unknown hunk set "${name}". Known sets: ${Object.keys(HUNK_SETS).join(", ")}`,
      );
    }
    return hunks;
  });
}

// A tree that is checked must carry every edit. Not 1: that code means an anchor needs review.
const PENDING_EXIT_CODE = 2;

/**
 * Returns the process exit code. Writes nothing when any hunk is in an error state. In check
 * mode a pending hunk fails the check, so the check cannot pass on a tree with no edits.
 */
export function run(input: {
  readonly root: string;
  readonly sets: ReadonlyArray<string>;
  readonly check: boolean;
  readonly log: (line: string) => void;
}): number {
  const hunksByFile = Map.groupBy(selectHunks(input.sets), (hunk) => hunk.file);
  const writes: Array<{ readonly path: string; readonly content: string }> = [];
  const allResults: Array<HunkResult> = [];
  for (const [file, hunks] of hunksByFile) {
    const path = NodePath.join(input.root, file);
    const before = NodeFS.readFileSync(path, "utf8");
    const { content, results } = applyHunks(before, hunks);
    allResults.push(...results);
    if (content !== before) writes.push({ path, content });
  }
  const isError = (state: HunkState) => state === "missing" || state === "repeated";
  const errors = allResults.filter(({ state }) => isError(state)).length;
  const pending = allResults.filter(({ state }) => state === "pending").length;
  // A pending hunk is written only by a run with no error and no check.
  const writing = errors === 0 && !input.check;
  for (const { hunk, state } of allResults) {
    input.log(
      `${hunk.id}  ${state === "pending" && writing ? "applied now" : state}  ${hunk.file}`,
    );
    if (isError(state)) input.log(`    anchor ${state}: ${JSON.stringify(hunk.anchor)}`);
  }
  if (errors > 0) {
    input.log(`${errors} hunk(s) need review. Nothing was written.`);
    return 1;
  }
  if (!input.check) {
    for (const write of writes) NodeFS.writeFileSync(write.path, write.content);
    return 0;
  }
  if (pending > 0) {
    input.log(`${pending} hunk(s) are pending. Run the script with no --check to apply them.`);
    return PENDING_EXIT_CODE;
  }
  return 0;
}

if (import.meta.main) {
  const { values } = NodeUtil.parseArgs({
    args: process.argv.slice(2),
    options: {
      check: { type: "boolean", default: false },
      sets: { type: "string" },
    },
  });
  process.exitCode = run({
    root: NodePath.resolve(import.meta.dirname, "../.."),
    sets: values.sets === undefined ? Object.keys(HUNK_SETS) : values.sets.split(","),
    check: values.check,
    log: (line) => console.log(line),
  });
}
