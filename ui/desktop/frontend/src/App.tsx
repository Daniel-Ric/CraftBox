import { applyTheme, normalizeTheme } from "./theme";
import CaptureSessionBar, { CaptureSessionAction } from "./CaptureSessionBar";
import CaptureDialogs from "./CaptureDialogs";
import CrashReportDialog from "./CrashReportDialog";
import { requestSessionQuit } from "./session-quit";
import FeedbackFlyout from "./FeedbackFlyout";
import DocumentWorkspaces, {
  type DocumentWorkspacesHandle,
} from "./DocumentWorkspaces";
import ActionErrorDialog from "./ActionErrorDialog";
import MinecraftJoinStatus from "./MinecraftJoinStatus";
import WorkspaceStatusBar from "./WorkspaceStatusBar";
import { selectionRoots } from "./collection-selection";
import { useMinecraftJoin } from "./use-minecraft-join";
import { connectionValues } from "./connection-settings";
import { notify, notifyAction, notifySaved } from "./StudioFlyouts";
import FirstStartDialog, {
  accountOnboardingComplete,
  rememberAccountOnboarding,
} from "./FirstStartDialog";
import { useCaptureFlyouts } from "./use-capture-flyouts";
import WorldExportSettingsDialog from "./WorldExportSettingsDialog";
import WorldCopyDialog from "./WorldCopyDialog";
import StudioForm from "@/StudioForm";
import { useLocalPathChecks } from "./path-validation";
import { rangeOrderError } from "./input-rules";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";

import { configureSceneBudget } from "./scene-state";
import {
  useWorkspacePreferences,
  saveWorkspacePreferences,
} from "./workspace-preferences";
import { useReleaseUpdates } from "./use-release-updates";
import { useUpdateInstaller } from "./use-update-installer";
import { workspaceGuide } from "./website-links";
import { useDiscordPresence } from "./use-discord-presence";
import { parseStudioDocument, type StudioDocument } from "./studio-document";
import type { RenderWorld } from "./bridge";
import type { EditorCommand } from "./editor-commands";
import {
  ChevronDown,
  ChevronRight,
  FolderOpen,
  Square,
  Server,
  Copy,
  Check,
  RefreshCw,
  SlidersHorizontal,
  File,
  LoaderCircle,
  AlertCircle,
  Map as MapIcon,
  Flag,
  X,
  Pencil,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { TooltipProvider } from "@/components/ui/tooltip";
import { api, on } from "./bridge";
import type {
  Bootstrap,
  StartupRecovery,
  State,
  Source,
  Option,
  Tile,
  Log,
  ChunkBounds,
} from "./bridge";
import WorldMap from "./WorldMap";
import type { AtlasMapHandle } from "./AtlasMap";
import type { MapEntry, MapViewport } from "./map-view-transition";
import type { WorldSceneHandle } from "./WorldScene";
import { useAtlasTransition } from "./use-atlas-transition";
import WorldComposer from "./WorldComposer";
import {
  dispatchWorkspaceAction,
  type WorkspaceAction,
} from "./workspace-actions";
import DesktopChrome from "./DesktopChrome";
import AssetLibrary from "./AssetLibrary";
import AccountDialog from "./AccountDialog";
import { useAccountProfile } from "./use-account-profile";
import StudioSupportDialogs from "./StudioSupportDialogs";
import ConsoleDock from "./ConsoleDock";
import ExportTasks from "./ExportTasks";
import "./world-capture-tabs.css";
import {
  interfacePreferences,
  type IngameInterfaceSettings,
} from "./ingame-interface";
import SourcePicker from "./SourcePicker";
import { ServerImage } from "./ServerDirectory";
import PreferencesDialog, {
  loadWorkspacePreferences,
  applyWorkspacePreferences,
} from "./PreferencesDialog";
import { NewProjectDialog } from "./StartScreen";
import WelcomeHome from "./WelcomeHome";
import { formatLocale, localization, normalizeLocale, useLocale } from "./i18n";
import {
  loadRecent,
  rememberProject,
  newProjectDefaults,
  withProjectSource,
  withProjectAddress,
  manageRecentProject,
  syncRecentProjectSources,
  type RecentProjectAction,
  type StudioProject,
} from "./start-project";
import { dispatchEditorCommand, idleEditor } from "./editor-commands";
const WorldScene = lazy(() => import("./WorldScene"));

const Marketplace = lazy(() => import("./Marketplace"));
const Archive = lazy(() => import("./ArchiveStudio"));
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
const tileKey = (tile: Tile) => `${tile.worldId ?? ""}:${tile.x},${tile.z}`;

const names: Record<string, string> = {
  worlds: "Worlds",
  packs: "Resource packs",
  skins: "Player skins",
  packets: "Packet Inspector",
  marketplace: "Marketplace",
  bedrock: "Archive",
  render: "Render editor",
  cinematic: "Cinematic editor",
};

const optionLabels: Record<string, string> = {
  capture: "Record packets",
  "client-cache": "Use client cache",
  void: "Generate a void world",
  image: "Save map image",
  "map-art": "Export map art PNGs",
  "save-entities": "Save entities",
  "save-custom-entities": "Record custom entities",
  "save-players": "Save other players as models",
  "save-inventories": "Save inventories",
  "block-updates": "Capture block updates",
  "entity-culling": "Cull removed entities",
  debug: "Debug logs",
  "extra-debug": "Verbose debug logs",
  listen: "Local listening address",
  "exclude-mobs": "Exclude mobs",
  "chunk-radius": "Chunk radius",
  script: "Script file",
};
const primaryFlags = new Set([
  "capture",
  "client-cache",
  "generator",
  "image",
  "save-entities",
  "save-custom-entities",
  "save-inventories",
]);
const optionHelp: Record<string, string> = {
  capture: "Save a replay.",
  "client-cache": "Reuse cached chunks.",
  generator: "Fill areas you did not visit.",
  void: "Empty uncaptured terrain.",
  image: "Export a PNG map.",
  "map-art": "Export item-frame maps and map walls as PNGs.",
  "save-entities": "Save mobs and entities.",
  "save-custom-entities": "Requires Entities. Saves custom models.",
  "save-players": "Save player models and skins.",
  "save-inventories": "Save inventories and containers.",
  "block-updates": "Capture block changes.",
  "entity-culling": "Drop removed entities. Experimental.",
  "replay-join": "Wait for Minecraft before replay.",
  "record-ui": "Save menus and scoreboards.",
  "merge-dimensions": "Save later visits as extra dimensions.",
  debug: "More logs.",
  "extra-debug": "Log every packet to a file.",
  listen: "Local address Minecraft connects to.",
  "exclude-mobs": "Comma-separated mob names.",
  "chunk-radius": "Set view range (chunks).",
  script: "Run a session script.",
};
const connectionNames = [
  "Ready",
  "Preparing",
  "Waiting for Minecraft",
  "Connecting to server",
  "Receiving resources",
  "Connected",
  "Disconnected",
];
function errorText(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}
function notifyFlarialLaunchFailure(error: unknown) {
  notify({
    id: "flarial-launch",
    tone: "warning",
    title: "Could not start Flarial",
    description: errorText(error),
  });
}
const CommandExplorerDialog = lazy(() => import("./CommandExplorerDialog"));
const emptyState: State = {
  revision: 0,
  command: "",
  running: false,
  stopping: false,
  connection: 0,
  listenAddr: "",
  localIP: "",
  worlds: [],
  packs: [],
  skins: [],
  player: [0, 0, 0],
  hasPlayer: false,
  account: "",
  loggedIn: false,
  authCode: "",
  authURI: "",
  authenticating: false,
  updateVersion: "",
  updateProgress: 0,
  error: "",
};

export default function App() {
  useLocale();
  const [recordingWarning, setRecordingWarning] = useState(false),
    [rememberWarning, setRememberWarning] = useState(false);

  useEffect(() => {
    const report = (value: unknown, label: string) => {
      const error = value instanceof Error ? value : undefined;
      void Promise.resolve()
        .then(() =>
          api.ReportFrontendError(
            error?.message || String(value || label),
            error?.stack || label,
          ),
        )
        .catch(() => {});
    };
    const error = (event: ErrorEvent) =>
      report(event.error || event.message, "window.error");
    const rejection = (event: PromiseRejectionEvent) =>
      report(event.reason, "unhandledrejection");
    window.addEventListener("error", error);
    window.addEventListener("unhandledrejection", rejection);
    return () => {
      window.removeEventListener("error", error);
      window.removeEventListener("unhandledrejection", rejection);
    };
  }, []);
  const [worldExportID, setWorldExportID] = useState<string>();
  const [worldCopyID, setWorldCopyID] = useState<string>();
  const workspacePrefs = useWorkspacePreferences();
  const [deletingWorld, setDeletingWorld] = useState<{
    id: string;
    name: string;
    others?: { id: string; name: string }[];
  }>();
  const [deleteBusy, setDeleteBusy] = useState(false),
    [deleteError, setDeleteError] = useState("");
  useEffect(() => applyWorkspacePreferences(loadWorkspacePreferences()), []);
  const [regionEditor, setRegionEditor] = useState(false);
  const [assetCaptureOpen, setAssetCaptureOpen] = useState(false);
  const [regionBounds, setRegionBounds] = useState<ChunkBounds>();
  const [regionCoordinates, setRegionCoordinates] = useState<
    Record<keyof ChunkBounds, string>
  >({ minX: "", minZ: "", maxX: "", maxZ: "" });
  const requestedRegionBounds = Object.values(regionCoordinates).some(
    (value) => !value.trim() || !Number.isFinite(Number(value)),
  )
    ? undefined
    : (Object.fromEntries(
        Object.entries(regionCoordinates).map(([key, value]) => [
          key,
          Math.floor(Number(value) / 16),
        ]),
      ) as ChunkBounds);
  function selectRegion(bounds: ChunkBounds) {
    setRegionBounds(bounds);
    setRegionCoordinates({
      minX: String(bounds.minX * 16),
      minZ: String(bounds.minZ * 16),
      maxX: String(bounds.maxX * 16 + 15),
      maxZ: String(bounds.maxZ * 16 + 15),
    });
  }
  function snapRegionCoordinate(key: keyof ChunkBounds) {
    const value = regionCoordinates[key];
    if (!value.trim() || !Number.isFinite(Number(value))) return;
    const chunk = Math.floor(Number(value) / 16);
    setRegionBounds((previous) => ({
      ...(previous ?? { minX: 0, minZ: 0, maxX: 0, maxZ: 0 }),
      [key]: chunk,
    }));
    setRegionCoordinates((previous) => ({
      ...previous,
      [key]: String(chunk * 16 + (key.startsWith("max") ? 15 : 0)),
    }));
  }
  const [regionName, setRegionName] = useState("");
  const [regionMove, setRegionMove] = useState(true);
  const [regionBusy, setRegionBusy] = useState(false);
  const [regionError, setRegionError] = useState("");
  const [spawnEditor, setSpawnEditor] = useState(false);
  const [spawnValues, setSpawnValues] = useState<[number, number, number]>([
    0, 70, 0,
  ]);
  const [renaming, setRenaming] = useState<{ id: string; name: string }>();
  const [selectedWorldID, setSelectedWorldID] = useState("");
  const [mapMode, setMapMode] = useState<"2d" | "3d">("2d");
  const [compositionOpen, setCompositionOpen] = useState(false);
  const [sceneCentered, setSceneCentered] = useState(false);
  const [mapSceneFocus, setMapSceneFocus] = useState<{
    worldId: string;
    point: [number, number, number];
    entry?: MapEntry;
  }>();
  const liveAtlas = useRef<AtlasMapHandle>(null);
  const liveScene = useRef<WorldSceneHandle>(null);
  const liveAtlasViewport = useRef<{ worldId: string; view: MapViewport }>(undefined);
  const liveAtlasRotation = useRef<{ worldId: string; value: number }>(undefined);
  const worldSessionActive = useRef(false),
    minecraftOpened = useRef<number | undefined>(undefined);
  const [bootstrap, setBootstrap] = useState<Bootstrap>(),
    [state, setState] = useState<State>(emptyState),
    [page, setPage] = useState(() => {
      const prefs = loadWorkspacePreferences();
      const last = localStorage.getItem("craftbox-last-workspace");
      return prefs.rememberWorkspace &&
        [
          "worlds",
          "packs",
          "skins",
          "packets",
          "marketplace",
          "bedrock",
          "render",
          "cinematic",
        ].includes(last || "")
        ? last!
        : prefs.startupPage;
    });
  const [commandExplorerOpen, setCommandExplorerOpen] = useState(false),
    [commandExplorerSession, setCommandExplorerSession] = useState("");
  const accountIdentity = useAccountProfile(
    !!bootstrap && !bootstrap.mapWindow && state.loggedIn,
    state.account,
  );
  const updateInstaller = useUpdateInstaller(
    state.updateProgress,
    state.updateStage || "",
  );
  const releaseUpdates = useReleaseUpdates(
    !!bootstrap &&
      !bootstrap.mapWindow &&
      !updateInstaller.busy &&
      !updateInstaller.ready,
  );
  const updateBusy = updateInstaller.busy;
  useDiscordPresence(!!bootstrap && !bootstrap.mapWindow);
  useCaptureFlyouts(state.worlds, state.packs, !bootstrap?.mapWindow);
  useEffect(() => {
    configureSceneBudget(workspacePrefs.sceneBudgetMB * 1024 * 1024);
  }, [bootstrap, workspacePrefs.sceneBudgetMB]);
  const [startOpen, setStartOpen] = useState(
    () => loadWorkspacePreferences().showWelcome,
  );
  const [startupRecovery, setStartupRecovery] = useState<StartupRecovery>();
  const [initError, setInitError] = useState("");
  const [startupLoaded, setStartupLoaded] = useState(false);
  const [startupReady, setStartupReady] = useState(false);
  const checkedRecovery = useRef(false);
  const safeStartup = useRef(false);
  useEffect(() => {
    if (!bootstrap || bootstrap.mapWindow) return;
    if (safeStartup.current && page === "worlds" && startOpen) return;
    safeStartup.current = false;
    try {
      localStorage.setItem("craftbox-last-workspace", page);
    } catch {}
  }, [bootstrap, page, startOpen]);
  useEffect(() => {
    if (!startupLoaded || startupReady || initError || bootstrap?.mapWindow) return;
    const timer = window.setTimeout(() => setStartupReady(true), 5000);
    return () => window.clearTimeout(timer);
  }, [startupLoaded, startupReady, initError, bootstrap?.mapWindow]);
  useEffect(() => {
    if (!bootstrap || bootstrap.mapWindow) return;
    void api.SetDiagnosticWorkspace(startOpen ? "home" : page, startupReady).catch(() => {});
  }, [bootstrap, page, startOpen, startupReady]);
  const [completedAccountIntroScope, setCompletedAccountIntroScope] = useState<
    string | null
  >(null);
  const linkingAccountIntro = useRef(false);
  const accountIntroScope = bootstrap?.installationId ?? "";
  const accountIntroComplete =
    completedAccountIntroScope === accountIntroScope ||
    accountOnboardingComplete(accountIntroScope);
  const finishAccountIntro = () => {
    rememberAccountOnboarding(accountIntroScope);
    setCompletedAccountIntroScope(accountIntroScope);
    linkingAccountIntro.current = false;
    setStartOpen(true);
  };
  const needsAccountIntro =
    !!bootstrap && !bootstrap.mapWindow && !accountIntroComplete;
  useEffect(() => {
    if (
      bootstrap &&
      !bootstrap.mapWindow &&
      linkingAccountIntro.current &&
      state.loggedIn &&
      !accountIntroComplete
    )
      finishAccountIntro();
  }, [bootstrap, state.loggedIn, accountIntroComplete, accountIntroScope]);
  const [aboutOpen, setAboutOpen] = useState(false),
    [preferenceCategory, setPreferenceCategory] = useState("appearance");
  const returnToStart = useRef(false);
  const modeAddresses = useRef<Record<string, string>>({});
  function restoreCaptureMode(next: string) {
    modeAddresses.current[page] = address;
    const target =
      modeAddresses.current[next] ??
      bootstrap?.captureSettings?.modes?.[next]?.address;
    if (target !== undefined) {
      setAddress(target);
      setSelected(undefined);
    }
  }
  function navigateWorkspace(next: string) {
    if (next === page && !startOpen) return;
    projectGuard.run(() => {
      if (next === "home") {
        setStartOpen(true);
        setPage("worlds");
        return;
      }
      setStartOpen(false);
      restoreCaptureMode(next);
      setPage(next);
    });
  }
  function workspaceAction(next: string, action: WorkspaceAction) {
    projectGuard.run(() => {
      setStartOpen(false);
      restoreCaptureMode(next);
      setPage(next);
      dispatchWorkspaceAction(next, action);
    });
  }
  function showNewProject() {
    if (!startOpen && page === "structures") {
      dispatchWorkspaceAction("structures", "new");
      return;
    }
    if (newProjectOpen) return;
    projectGuard.run(() => {
      returnToStart.current = startOpen;
      setNewProjectOpen(true);
    });
  }
  useEffect(() => {
    const packets = () => navigateWorkspace("packets");
    const marketplace = () => navigateWorkspace("marketplace");
    const content = (e: Event) => {
      const kind = (e as CustomEvent).detail?.kind;
      if (kind === "commands") {
        setCommandExplorerSession((e as CustomEvent).detail.id || "");
        setCommandExplorerOpen(true);
        sessionStorage.removeItem("craftbox:packet-content");
      } else if (["worlds", "packs", "skins"].includes(kind))
        navigateWorkspace(kind);
    };
    window.addEventListener("craftbox:open-marketplace", marketplace);
    window.addEventListener("craftbox:open-packets", packets);
    window.addEventListener("craftbox:open-content", content);
    return () => {
      window.removeEventListener("craftbox:open-marketplace", marketplace);
      window.removeEventListener("craftbox:open-packets", packets);
      window.removeEventListener("craftbox:open-content", content);
    };
  });
  function changeNewProjectOpen(open: boolean) {
    setNewProjectOpen(open);
    if (!open && returnToStart.current) {
      returnToStart.current = false;
      setStartOpen(true);
    }
  }
  const [newProjectOpen, setNewProjectOpen] = useState(false),
    [recent, setRecent] = useState(loadRecent),
    [project, setProject] = useState<StudioProject>();
  const [openedStudio, setOpenedStudio] = useState<{
    world: RenderWorld;
    document: StudioDocument;
    path: string;
  }>();
  const [studioGeneration, setStudioGeneration] = useState(0);
  const [quitOpen, setQuitOpen] = useState(false);
  useEffect(() => on("desktop:close-requested", () => setQuitOpen(true)), []);
  useEffect(() => {
    const apply = (settings: IngameInterfaceSettings) => {
      const preferences = loadWorkspacePreferences();
      saveWorkspacePreferences({
        ...preferences,
        ...interfacePreferences(settings),
      });
    };
    void api
      .GetIngameInterfaceSettings()
      .then(apply)
      .catch(() => {});
    return on<IngameInterfaceSettings>("desktop:ingame-interface", apply);
  }, []);
  useEffect(
    () =>
      on<{
        kind: string;
        id: string;
        name: string;
        object: string;
        runtimeId: number;
        targetType: string;
        states?: Record<string, unknown>;
      }>("desktop:model-pick", (pick) => {
        window.dispatchEvent(
          new CustomEvent("craftbox:open-content", {
            detail: {
              ...pick,
              tabKey: `model:${pick.runtimeId}:${pick.object}:${JSON.stringify(pick.states ?? {})}`,
              view: {
                tab: "preview",
                object: pick.object,
                variant: "",
                picked: true,
                blockStates:
                  pick.targetType === "block" ? pick.states : undefined,
              },
            },
          }),
        );
      }),
    [],
  );
  const documentWorkspaces = useRef<DocumentWorkspacesHandle>(null);
  const projectGuard = { run: (action: () => void) => action(), dialog: null };
  const openingStudio = useRef(false);
  async function openStudio(path?: string) {
    if (!path && page === "structures") {
      dispatchWorkspaceAction("structures", "import-files");
      return;
    }
    if (openingStudio.current) return;
    openingStudio.current = true;
    let pendingId: string | undefined;
    try {
      const result = path
        ? await api.OpenStudioProjectPath(path)
        : await api.OpenStudioProject();
      if (!result.path) return;
      if (result.structure) {
        documentWorkspaces.current?.openStructure(
          result.structure.id,
          result.structure.name,
        );
        setStartOpen(false);
        return;
      }
      if (result.workspaceId) {
        documentWorkspaces.current?.openWorkspace(
          result.document,
          result.workspaceId,
          result.path,
        );
        setStartOpen(false);
        return;
      }
      pendingId = result.world.id;
      const document = parseStudioDocument(result.document);
      const previous = loadRecent().find((entry) => entry.projectPath === result.path);
      const defaults = newProjectDefaults();
      const entry = withProjectSource(
        {
          ...defaults,
          ...previous,
          id: previous?.id ?? crypto.randomUUID(),
          name: previous?.name ?? document.name,
          page: document.editor,
          edge: document.settings.edge,
          aspect: document.settings.aspect,
          look: document.look ?? "",
          duration: document.cinematic?.sequence.duration ?? defaults.duration,
          fps: document.cinematic?.sequence.fps ?? defaults.fps,
          projectPath: result.path,
          updated: Date.now(),
        },
        result.world.id,
        result.world.name,
        result.world.source?.kind,
        result.world.source ?? null,
      );
      const entries = rememberProject(entry);
      setRecent(entries);
      setOpenedStudio({ ...result, document });
      setStudioGeneration((n) => n + 1);
      setProject(entries.find((item) => item.id === entry.id) ?? entry);
      setStartOpen(false);
      setPage(document.editor);
    } catch (e) {
      if (pendingId) {
        try {
          await api.CloseRenderWorld(pendingId);
          await api.ReleaseDocumentTab(pendingId);
        } catch {}
      }
      setError(String(e));
    } finally {
      openingStudio.current = false;
    }
  }
  function studioCommand(command: EditorCommand) {
    if (command === "open-project") projectGuard.run(() => void openStudio());
    else if (command === "save-project" || command === "save-project-as")
      void documentWorkspaces.current
        ?.save(command === "save-project-as")
        .catch((e) => setError(String(e)));
    else if (command === "open-archive" || command === "open-folder")
      documentWorkspaces.current?.openWorld(
        command === "open-folder" ? "folder" : "archive",
      );
    else dispatchEditorCommand(command);
  }
  function launchProject(next: StudioProject, chooseSource = false) {
    projectGuard.run(() => {
      if (next.projectPath) {
        if (documentWorkspaces.current?.focusRecentProject(next)) {
          setRecent(rememberProject(next));
          setStartOpen(false);
          setPage(next.page);
        } else {
          void openStudio(next.projectPath);
        }
        return;
      }
      setOpenedStudio(undefined);
      returnToStart.current = false;
      setStartOpen(false);
      const available = {
        ...next,
        worldId: state.worlds.some((w) => w.id === next.worldId)
          ? next.worldId
          : "",
        openKind:
          next.worldId && !state.worlds.some((w) => w.id === next.worldId)
            ? next.sourceKind
            : next.openKind,
      };
      const named = withProjectSource(
        available,
        available.worldId,
        state.worlds.find((w) => w.id === available.worldId)?.name,
      );
      const entries = rememberProject({ ...named, worldId: next.worldId });
      setProject({
        ...named,
        name: entries.find((p) => p.id === named.id)?.name ?? named.name,
      });
      setStudioGeneration((n) => n + 1);
      setRecent(entries);
      if (!["render", "cinematic"].includes(next.page))
        setAddress(next.address || "");
      setPage(next.page);
      if (chooseSource && ["worlds", "packs", "skins"].includes(next.page)) {
        setSourceKind("custom");
        setSourceOpen(true);
      }
    });
  }
  function manageProject(id: string, action: RecentProjectAction) {
    try {
      const next = manageRecentProject(id, action);
      setRecent(next);
      const current = next.find((p) => p.id === project?.id);
      if (current && id === project?.id) setProject(current);
    } catch (e) {
      setError(errorText(e));
    }
  }
  function openFromStart(kind: "archive" | "folder") {
    launchProject({
      ...newProjectDefaults(),
      id: crypto.randomUUID(),
      name: "",
      nameMode: "auto",
      openKind: kind,
      updated: Date.now(),
    });
  }
  const [values, setValues] = useState<Record<string, Record<string, string>>>(
      {},
    ),
    [address, setAddress] = useState(""),
    [selected, setSelected] = useState<Source>();
  const [advanced, setAdvanced] = useState(false),
    [sourceKind, setSourceKind] = useState("custom"),
    [sourceOpen, setSourceOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [logsOpen, setLogsOpen] = useState(false),
    [logs, setLogs] = useState<Log[]>([]),
    [tiles, setTiles] = useState<Map<string, Tile>>(new globalThis.Map());
  const [mapGeneration, setMapGeneration] = useState(0);
  const [helpOpen, setHelpOpen] = useState(false),
    [settingsOpen, setSettingsOpen] = useState(false);
  const [editorStatus, setEditorStatus] = useState(idleEditor);
  useEffect(() => {
    const show = () => {
      setPreferenceCategory("version");
      setSettingsOpen(true);
    };
    window.addEventListener("craftbox:show-updates", show);
    return () => window.removeEventListener("craftbox:show-updates", show);
  }, []);
  useEffect(() => {
    if (aboutOpen && !updateInstaller.ready && !updateInstaller.busy)
      void releaseUpdates.check();
  }, [aboutOpen, releaseUpdates.check]);
  const [theme, setThemeValue] = useState(
      normalizeTheme(document.documentElement.dataset.theme),
    );
  const setTheme = useCallback((value: string) => setThemeValue(normalizeTheme(value)), []);
  const mounted = useRef(true);
  const hydrationSequence = useRef(0);
  const pending = useRef({
    active: true,
    state: undefined as State | undefined,
    tiles: new globalThis.Map<string, Tile>(),
    reset: false,
    logs: [] as Log[],
  });
  function applyState(value: State) {
    setState((previous) =>
      (value.revision ?? 0) < (previous.revision ?? 0) ? previous : value,
    );
  }
  function addTiles(items: Tile[]) {
    if (pending.current.active)
      items.forEach((tile) => pending.current.tiles.set(tileKey(tile), tile));
    setTiles((previous) => {
      const next = new globalThis.Map(previous);
      items.forEach((tile) => next.set(tileKey(tile), tile));
      return next;
    });
  }
  async function load() {
    const sequence = ++hydrationSequence.current;
    pending.current = {
      active: true,
      state: undefined,
      tiles: new globalThis.Map(),
      reset: false,
      logs: [],
    };
    setInitError("");
    try {
      const data = await api.GetBootstrap();
      let workspace = page;
      if (!data.mapWindow && !checkedRecovery.current) {
        const recovery = await api.GetStartupRecovery().catch(() => undefined);
        if (!mounted.current || sequence !== hydrationSequence.current) return;
        checkedRecovery.current = true;
        if (recovery?.safeStart) {
          safeStartup.current = true;
          workspace = "worlds";
          setPage("worlds");
          setStartOpen(true);
        }
        if (recovery && (recovery.safeStart || recovery.sessionIds.length))
          setStartupRecovery(recovery);
      }
      configureSceneBudget(data.sceneBudgetBytes);
      if (!mounted.current || sequence !== hydrationSequence.current) return;
      setBootstrap(data);
      setAddress(
        (old) => old || data.captureSettings?.modes?.[workspace]?.address || "",
      );
      if (data.mapWindow && data.theme) setTheme(data.theme);
      if (data.mapWindow && data.language)
        await localization.setLocale(normalizeLocale(data.language)).catch(() => {});
      applyState(pending.current.state ?? data.state);
      setValues((old) =>
        Object.fromEntries(
          data.commands.map((cmd) => [
            cmd.name,
            Object.fromEntries(
              cmd.options
                .filter((o) => o.type !== "connectInfo")
                .map((o) => [
                  o.flag,
                  old[cmd.name]?.[o.flag] ??
                    data.captureSettings?.modes?.[cmd.name]?.options?.[
                      o.flag
                    ] ??
                    o.default ??
                    "",
                ]),
            ),
          ]),
        ),
      );
      const [map, history] = await Promise.all([
        api.GetMapTiles(),
        api.GetLogs(),
      ]);
      if (mounted.current && sequence === hydrationSequence.current) {
        const buffer = pending.current;
        setTiles(
          new globalThis.Map([
            ...(buffer.reset ? [] : map.map((t) => [tileKey(t), t] as const)),
            ...buffer.tiles.entries(),
          ]),
        );
        const merged = new globalThis.Map(
          [...history, ...buffer.logs].map((log) => [
            log.id ?? `${log.time}:${log.source}:${log.message}`,
            log,
          ]),
        );
        setLogs([...merged.values()].slice(-2000));
        if (buffer.state) applyState(buffer.state);
        buffer.active = false;
        setStartupLoaded(true);
      }
    } catch (e) {
      if (mounted.current && sequence === hydrationSequence.current)
        setInitError(errorText(e));
    }
  }
  useEffect(() => {
    mounted.current = true;
    const unsubscribe = [
      on<string>("desktop:theme", setTheme),
      on<string>("desktop:language", (language) => {
        void localization.setLocale(normalizeLocale(language)).catch(() => {});
      }),
      on<State>("desktop:state", (value) => {
        if (pending.current.active) pending.current.state = value;
        applyState(value);
      }),
      on<Tile[]>("desktop:tiles", addTiles),
      on<string | null>("desktop:reset-map", (id) => {
        if (!id) {
          pending.current.reset = true;
          pending.current.tiles.clear();
          setTiles(new globalThis.Map());
        } else {
          for (const [key, tile] of pending.current.tiles) {
            if (tile.worldId === id) pending.current.tiles.delete(key);
          }
          setTiles(
            (previous) =>
              new globalThis.Map(
                [...previous].filter(([, tile]) => tile.worldId !== id),
              ),
          );
        }
        setMapGeneration((v) => v + 1);
      }),
      on<Log>("desktop:log", (entry) => {
        if (pending.current.active) pending.current.logs.push(entry);
        setLogs((previous) => [...previous.slice(-1999), entry]);
      }),
    ];
    void load();
    return () => {
      mounted.current = false;
      hydrationSequence.current++;
      unsubscribe.forEach((off) => off());
    };
  }, []);
  useEffect(() => {
    const normalized = applyTheme(theme);
    if (normalized !== theme) setTheme(normalized);
  }, [theme]);
  useEffect(() => {
    if (!bootstrap || bootstrap.mapWindow) return;
    void api.SetTheme(theme).catch(error => console.error("Could not update the map window theme", error));
  }, [theme, !!bootstrap, bootstrap?.mapWindow]);
  const [flarialClients, setFlarialClients] = useState<string[]>([]);
  const [flarialChannel, setFlarialChannel] = useState("");
  const [flarialLaunchID, setFlarialLaunchID] = useState<number>();
  const flarialLaunching = flarialLaunchID !== undefined && flarialLaunchID === state.captureID;
  const requestedFlarial = useRef("");
  const capturePage = ["worlds", "packs", "skins", "packets"].includes(page);
  useEffect(() => {
    if (!bootstrap || bootstrap.mapWindow || !capturePage || state.running) return;
    let revision = 0;
    const refresh = () => {
      const current = ++revision;
      void api.GetFlarialClients().then((clients) => {
        if (current !== revision) return;
        setFlarialClients(clients);
        setFlarialChannel((channel) => clients.includes(channel) ? channel : "");
      }).catch(() => {});
    };
    refresh();
    window.addEventListener("focus", refresh);
    return () => { revision++; window.removeEventListener("focus", refresh); };
  }, [!!bootstrap, bootstrap?.mapWindow, capturePage, page, state.running]);
  const captureLaunchSettings = useRef<{
    captureID?: number;
    openMinecraft: boolean;
    openMap: boolean;
    flarial?: string;
  }>({ openMinecraft: true, openMap: true });
  const minecraftJoin = useMinecraftJoin(
    state,
    !!bootstrap && !bootstrap.mapWindow,
    api.OpenMinecraft,
  );
  const { join: joinMinecraft } = minecraftJoin;
  const openCaptureFlarial = useCallback(async (captureID: number, channel: string) => {
    setFlarialLaunchID(captureID);
    try {
      await joinMinecraft(() => api.OpenFlarial(captureID, channel));
    } catch (error) {
      notifyFlarialLaunchFailure(error);
    } finally {
      setFlarialLaunchID((current) => current === captureID ? undefined : current);
    }
  }, [joinMinecraft]);
  useEffect(() => {
    if (!bootstrap) return;
    if (
      state.running &&
      captureLaunchSettings.current.captureID !== state.captureID
    ) {
      captureLaunchSettings.current = {
        captureID: state.captureID,
        openMinecraft: workspacePrefs.autoOpenMinecraft,
        openMap: workspacePrefs.autoOpenCaptureMap,
        flarial: requestedFlarial.current,
      };
      requestedFlarial.current = "";
      worldSessionActive.current = false;
    }
    const active = state.running && state.command === "worlds";
    if (
      active &&
      !worldSessionActive.current &&
      !bootstrap?.mapWindow &&
      captureLaunchSettings.current.openMap
    )
      void action(() => api.OpenMapWindow(theme));
    worldSessionActive.current = active;
    if (!state.running) {
      minecraftOpened.current = undefined;
      captureLaunchSettings.current.captureID = undefined;
      return;
    }
    if (
      !bootstrap?.mapWindow &&
      (captureLaunchSettings.current.openMinecraft || captureLaunchSettings.current.flarial) &&
      state.connection === 2 &&
      minecraftJoin.canJoin &&
      state.captureID !== undefined &&
      state.listenAddr &&
      minecraftOpened.current !== state.captureID
    ) {
      minecraftOpened.current = state.captureID;
      const channel = captureLaunchSettings.current.flarial;
      if (channel) void openCaptureFlarial(state.captureID, channel);
      else void minecraftJoin.join().catch((error) => setError(errorText(error)));
    }
  }, [
    state.running,
    state.command,
    state.connection,
    state.listenAddr,
    state.minecraftJoinReady,
    minecraftJoin.canJoin,
    state.captureID,
    state.stopping,
    workspacePrefs.autoOpenMinecraft,
    workspacePrefs.autoOpenCaptureMap,
    bootstrap?.mapWindow,
    openCaptureFlarial,
  ]);
  const lastJoinNotice = useRef("");
  useEffect(() => {
    if (!state.running) {
      lastJoinNotice.current = "";
      return;
    }
    if (bootstrap?.mapWindow || !state.minecraftJoinAddress) return;
    const key = state.expectedJoinAddress + "|" + state.minecraftJoinAddress;
    if (lastJoinNotice.current === key) return;
    lastJoinNotice.current = key;
    notify({
      id: "minecraft-join-hostname",
      tone: state.joinHostnameMatches ? "info" : "warning",
      title: state.joinHostnameMatches
        ? "Minecraft reports the destination hostname"
        : "Minecraft used a different address",
      description:
        state.minecraftJoinAddress +
        (state.joinHostnameMatches
          ? ""
          : " · Reconnect through CraftBox using " +
            state.expectedJoinAddress +
            " instead of a saved localhost or LAN entry."),
    });
  }, [
    state.running,
    state.minecraftJoinAddress,
    state.expectedJoinAddress,
    state.joinHostnameMatches,
    bootstrap?.mapWindow,
  ]);
  useEffect(() => {
    if (state.activeWorldId) setSelectedWorldID(state.activeWorldId);
  }, [state.activeWorldId]);
  useEffect(() => {
    const next = syncRecentProjectSources(state.worlds);
    if (JSON.stringify(next) !== JSON.stringify(recent)) setRecent(next);
    if (project) {
      const source = state.worlds.find((w) => w.id === project.worldId);
      if (source && source.name !== project.sourceName)
        setProject(
          next.find((p) => p.id === project.id) ??
            withProjectSource(project, project.worldId, source.name),
        );
    }
  }, [state.worlds]);
  useEffect(() => {
    if (state.worlds.length === 0) setSelectedWorldID("");
  }, [state.worlds.length]);
  const viewWorldID = state.worlds.some((w) => w.id === selectedWorldID)
    ? selectedWorldID
    : state.worlds.some((w) => w.id === state.activeWorldId)
      ? (state.activeWorldId ?? "")
      : (state.worlds.at(-1)?.id ?? "");
  const selectedWorld = state.worlds.find((world) => world.id === viewWorldID);
  const liveTransition = useAtlasTransition(`${viewWorldID}:${mapGeneration}`);
  function openLive3D(point = liveAtlas.current?.center()) {
    if (mapMode === "3d") return;
    const frame = liveAtlas.current?.transitionFrame(point);
    const entry = liveTransition.begin(frame);
    if (frame) liveAtlasRotation.current = { worldId: viewWorldID, value: frame.rotation };
    setMapSceneFocus(point && frame ? { worldId: viewWorldID, point, entry } : undefined);
    if (point && frame) setSceneCentered(false);
    setRegionEditor(false);
    setSpawnEditor(false);
    setMapMode("3d");
  }
  function openLive2D() {
    if (mapMode === "2d") return;
    const rotation = liveAtlasRotation.current?.worldId === viewWorldID ? liveAtlasRotation.current.value : 0;
    if (liveScene.current?.exitToMap(rotation, (canvas, view) => {
      liveTransition.hold(canvas);
      liveAtlasViewport.current = { worldId: viewWorldID, view };
      setMapMode("2d");
    })) return;
    liveTransition.clear();
    setMapMode("2d");
  }
  const canEditWorld =
    !!selectedWorld &&
    (selectedWorld.state === "finished" ||
      (state.running &&
        (selectedWorld.id === state.activeWorldId ||
          selectedWorld.parentId === state.activeWorldId)));
  async function editWorld(request: {
    worldId: string;
    name?: string;
    spawn?: [number, number, number];
  }) {
    setRegionBusy(true);
    setRegionError("");
    try {
      await api.EditWorld(request);
      setRenaming(undefined);
      setSpawnEditor(false);
    } catch (error) {
      setRegionError(errorText(error));
    } finally {
      setRegionBusy(false);
    }
  }
  useEffect(() => {
    setSpawnEditor(false);
    setRegionEditor(false);
    setRegionBounds(undefined);
    setRegionCoordinates({ minX: "", minZ: "", maxX: "", maxZ: "" });
    setRegionError("");
  }, [viewWorldID]);
  useEffect(() => {
    if (!regionEditor) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setRegionEditor(false);
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [regionEditor]);
  const canEditRegion =
    state.running &&
    state.command === "worlds" &&
    viewWorldID === state.activeWorldId &&
    !selectedWorld?.parentId;
  async function createRegion() {
    if (!regionName.trim() || regionBusy || !requestedRegionBounds) return;
    const bounds = requestedRegionBounds;
    setRegionBusy(true);
    setRegionError("");
    try {
      const region = await api.CreateWorldRegion({
        worldId: viewWorldID,
        name: regionName.trim(),
        bounds,
        move: regionMove,
      });
      setSelectedWorldID(region.id);
      setRegionEditor(false);
      setRegionName("");
      setRegionBounds(undefined);
    } catch (error) {
      setRegionError(errorText(error));
    } finally {
      setRegionBusy(false);
    }
  }
  const visibleTiles = useMemo(
    () =>
      new globalThis.Map(
        [...tiles].filter(([, tile]) => (tile.worldId ?? "") === viewWorldID),
      ),
    [tiles, viewWorldID],
  );
  async function action(fn: () => Promise<unknown>) {
    try {
      await fn();
    } catch (e) {
      setError(errorText(e));
      void Promise.resolve()
        .then(() =>
          api.ReportFrontendError(
            errorText(e),
            e instanceof Error
              ? e.stack || "Handled workspace action"
              : "Handled workspace action",
          ),
        )
        .catch(() => {});
    }
  }
  function openReplaySource() {
    void action(async () => {
      const file = await api.PickReplayFile();
      if (!file) return;
      setAddress(file);
      setSelected(undefined);
      setSourceOpen(false);
    });
  }
  const cmd = bootstrap?.commands.find((c) => c.name === page),
    options = cmd?.options ?? [],
    current = values[page] ?? {};
  const pathOptions = options.filter((o) => o.fileType?.startsWith("file"));
  const pathChecks = useLocalPathChecks(
    pathOptions.map((o) => ({
      id: `option-${page}-${o.flag}`,
      value: current[o.flag] ?? o.default,
      kind: "file",
    })),
    !state.running,
  );
  const pathsReady = Object.values(pathChecks).every(
    (p) => !p.pending && !p.error,
  );
  const hasAddress = options.some((o) => o.type === "connectInfo"),
    ready = Boolean(
      bootstrap &&
      !state.running &&
      !state.authenticating &&
      !busy &&
      pathsReady &&
      (!hasAddress || address.trim()) &&
      (!state.account || state.loggedIn || address.endsWith(".pcap2")),
    );
  function setOption(flag: string, value: string) {
    if (
      flag === "capture" &&
      value === "false" &&
      localStorage.getItem("craftbox:recording-warning") !== "dismissed"
    ) {
      setRecordingWarning(true);
      return;
    }

    setValues((previous) => ({
      ...previous,
      [page]: { ...previous[page], [flag]: value },
    }));
  }
  useEffect(() => {
    if (
      !bootstrap ||
      state.running ||
      !["worlds", "packs", "skins", "packets"].includes(page)
    )
      return;
    const timer = setTimeout(() => {
      void api
        .SaveCaptureSettings({
          command: page,
          target: address,
          values: values[page] ?? {},
        })
        .catch(() => {});
    }, 500);
    return () => clearTimeout(timer);
  }, [bootstrap, page, address, values, state.running]);
  async function answerStories(answer: number) {
    try {
      await api.AnswerRealmStories(answer);
      setState((previous) => ({ ...previous, storiesRealm: "" }));
    } catch (error) {
      setError(errorText(error));
    }
  }
  const flarialStart = address.toLowerCase().endsWith(".pcap2") ? undefined : {
    clients: flarialClients,
    selected: flarialClients.includes(flarialChannel) ? flarialChannel : "",
    onChange: setFlarialChannel,
  };
  async function start() {
    if (!ready || busy) return;
    setBusy(true);
    setError("");
    try {
      await api.SaveCaptureSettings({
        command: page,
        target: address.trim(),
        values: current,
      });
      requestedFlarial.current = flarialStart?.selected ?? "";
      const request = {
        command: page,
        target: selected?.id ?? address.trim(),
        values: {
          ...connectionValues(options, current, workspacePrefs),
          ...(["packets"].includes(page) ? { capture: "false" } : {}),
        },
      };
      if (requestedFlarial.current) {
        const channel = requestedFlarial.current;
        const blocker = await api.StartFlarialCapture(request, channel);
        if (blocker) {
          requestedFlarial.current = "";
          notifyFlarialLaunchFailure(blocker);
          return;
        }
      } else {
        await api.StartCommand(request);
      }
      if (project && project.page === page) {
        const next = withProjectAddress(project, address, selected?.name);
        const entries = rememberProject(next);
        setProject(entries.find((p) => p.id === next.id) ?? next);
        setRecent(entries);
      }
    } catch (e) {
      requestedFlarial.current = "";
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      notifyAction("Copied to clipboard");
    } catch (e) {
      setError(errorText(e));
    }
  }
  function field(option: Option) {
    const title = option.name || optionLabels[option.flag] || option.flag,
      id = `option-${page}-${option.flag}`,
      value =
        (option.flag === "listen"
          ? connectionValues(options, current, workspacePrefs).listen
          : current[option.flag]) ?? option.default;
    return (
      <div
        className={option.type === "bool" ? "option-row" : "field-row"}
        key={option.flag}
      >
        <div>
          <Label htmlFor={id}>{title || option.flag}</Label>
          {(optionHelp[option.flag] || option.description) && (
            <p>{optionHelp[option.flag] || option.description}</p>
          )}
        </div>
        {option.choices?.length ? (
          <Select
            value={value}
            onValueChange={(choice) => {
              if (choice) setOption(option.flag, choice);
            }}
            disabled={state.running}
          >
            <SelectTrigger id={id}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {option.choices.map((choice) => (
                <SelectItem key={choice} value={choice}>
                  {choice}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : option.type === "bool" ? (
          <Switch
            id={id}
            checked={value === "true"}
            onCheckedChange={(checked) =>
              setOption(option.flag, String(checked))
            }
            disabled={state.running}
          />
        ) : (
          <div className="field-input">
            <Input
              id={id}
              value={value}
              type={option.type === "int" ? "number" : "text"}
              step={option.type === "int" ? 1 : undefined}
              placeholder={option.default || title}
              pending={pathChecks[id]?.pending}
              error={pathChecks[id]?.error}
              onChange={(e) => setOption(option.flag, e.target.value)}
              disabled={state.running}
            />
            {option.fileType?.startsWith("file") && (
              <Button
                variant="outline"
                aria-label={`${title} select`}
                disabled={state.running}
                onClick={() =>
                  void action(async () => {
                    const path = await api.PickFile();
                    if (path) setOption(option.flag, path);
                  })
                }
              >
                <File />
              </Button>
            )}
          </div>
        )}
      </div>
    );
  }
  const deleteDialog = (
    <Dialog
      open={!!deletingWorld}
      onOpenChange={(open) => {
        if (!open && !deleteBusy) setDeletingWorld(undefined);
      }}
    >
      <DialogContent
        resizable={false}
        tone="warning"
        className="capture-delete-dialog"
        showCloseButton={!deleteBusy}
      >
        <DialogHeader>
          <DialogTitle>
            {deletingWorld?.others?.length
              ? `Delete ${deletingWorld.others.length + 1} captures?`
              : "Delete capture?"}
          </DialogTitle>
          <DialogDescription>{deletingWorld?.name}</DialogDescription>
        </DialogHeader>
        <div className="capture-delete-body">
          <strong>{deletingWorld?.name}</strong>
          {deletingWorld?.others?.map((world) => (
            <p key={world.id} translate="no">{world.name}</p>
          ))}
          <p>Deletes this recording and its files.</p>
          {(deletingWorld?.id === state.activeWorldId ||
            deletingWorld?.others?.some(
              (world) => world.id === state.activeWorldId,
            )) && (
            <p>Capture resumes in the next world. The connection stays open.</p>
          )}
          {state.worlds.some((w) => w.parentId === deletingWorld?.id) && (
            <p>Includes all child regions.</p>
          )}
          {deleteError && (
            <FeedbackFlyout title="CraftBox">{deleteError}</FeedbackFlyout>
          )}
        </div>
        <DialogFooter>
          <Button
            variant="outline"
            disabled={deleteBusy}
            onClick={() => setDeletingWorld(undefined)}
          >
            Cancel
          </Button>
          <Button
            variant="destructive"
            disabled={deleteBusy}
            onClick={() =>
              void (async () => {
                if (!deletingWorld) return;
                setDeleteBusy(true);
                setDeleteError("");
                const targets = [
                  deletingWorld,
                  ...(deletingWorld.others ?? []),
                ];
                let completed = 0;
                try {
                  for (const target of targets) {
                    await api.DeleteCapturedWorld(target.id);
                    completed++;
                  }
                  setDeletingWorld(undefined);
                } catch (e) {
                  const remaining = targets.slice(completed);
                  if (remaining.length)
                    setDeletingWorld({
                      ...remaining[0],
                      others: remaining.slice(1),
                    });
                  setDeleteError(errorText(e));
                } finally {
                  setDeleteBusy(false);
                }
              })()
            }
          >
            {deleteBusy ? "Deleting…" : "Delete"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
  if (bootstrap?.mapWindow)
    return (
      <TooltipProvider>
        <main className="world-window" aria-label="World maps" role="region">
          <DialogHeader className="world-map-dialog-header">
            <div className="world-map-dialog-title">
              <MapIcon />
              <div className="capture-map-identity">
                <h1>{selectedWorld?.name ?? "World map"}</h1>
                <span>{selectedWorld ? "Captured terrain" : "Live capture workspace"}</span>
              </div>
              <Badge variant="outline" className="capture-map-connection" role="status" data-connected={state.connection === 5}>
                <span className="live-dot" />
                {connectionNames[state.connection] ?? "Preparing session"}
              </Badge>
            </div>
            <div className="capture-map-actions" role="toolbar" aria-label="World map actions">
              <div className="map-mode-switch" role="group" aria-label="View">
                <Button
                  variant={mapMode === "2d" ? "secondary" : "ghost"}
                  aria-pressed={mapMode === "2d"}
                  onClick={openLive2D}
                >
                  2D
                </Button>
                <Button
                  variant={mapMode === "3d" ? "secondary" : "ghost"}
                  aria-pressed={mapMode === "3d"}
                  onClick={() => openLive3D()}
                >
                  3D
                </Button>
              </div>
              <Button
                variant="outline"
                disabled={!canEditRegion || regionBusy}
                aria-pressed={regionEditor}
                onClick={() => {
                  setRegionEditor((v) => !v);
                  setMapMode("2d");
                  setSpawnEditor(false);
                  setRegionError("");
                }}
              >
                <Square />
                Select region
              </Button>
              <Button
                variant="outline"
                disabled={!canEditWorld || regionBusy}
                aria-pressed={spawnEditor}
                onClick={() => {
                  setRegionEditor(false);
                  setSpawnEditor((v) => !v);
                  setMapMode("2d");
                  setRegionError("");
                  setSpawnValues(
                    selectedWorld?.spawn ??
                      (selectedWorld?.player?.map(Math.floor) as [
                        number,
                        number,
                        number,
                      ]) ?? [0, 70, 0],
                  );
                }}
              >
                <Flag />
                Spawn point
              </Button>
              <span className="capture-map-summary">
                {selectedWorld ? `${selectedWorld.chunks.toLocaleString(formatLocale())} chunks` : "No world selected"}
              </span>
              <Button
                variant="outline"
                disabled={!state.worlds.length}
                onClick={() => setCompositionOpen(true)}
              >
                Merge worlds…
              </Button>
            </div>
          </DialogHeader>
          {compositionOpen && (
            <WorldComposer
              open
              onOpenChange={setCompositionOpen}
              worlds={state.worlds}
              currentWorldId={viewWorldID}
              selection={regionBounds}
              tiles={tiles}
              onCreated={(world) => {
                setSelectedWorldID(world.id);
                setMapMode("2d");
              }}
            />
          )}
          <Dialog
            open={!!renaming}
            onOpenChange={(open) => {
              if (!open) setRenaming(undefined);
            }}
          >
            <DialogContent resizable={false}>
              <DialogHeader>
                <DialogTitle>Rename world</DialogTitle>
                <DialogDescription>
                  This name will be saved in the world.
                </DialogDescription>
              </DialogHeader>
              <StudioForm
                id="rename-world-form"
                className="studio-dialog-body rename-world-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (renaming)
                    void editWorld({
                      worldId: renaming.id,
                      name: renaming.name,
                    });
                }}
              >
                <Label htmlFor="rename-world">World name</Label>
                <Input
                  id="rename-world"
                  required
                  autoFocus
                  maxLength={80}
                  value={renaming?.name ?? ""}
                  onChange={(event) =>
                    setRenaming((old) =>
                      old ? { ...old, name: event.target.value } : old,
                    )
                  }
                />
                {regionError && (
                  <FeedbackFlyout title="CraftBox">
                    {regionError}
                  </FeedbackFlyout>
                )}
              </StudioForm>
              <DialogFooter>
                <Button
                  variant="outline"
                  onClick={() => setRenaming(undefined)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  form="rename-world-form"
                  disabled={regionBusy || !renaming?.name.trim()}
                >
                  Save name
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
          <Tabs
            className="world-map-tabs"
            data-empty={!state.worlds.length}
            value={viewWorldID || "current"}
            onValueChange={(value) => setSelectedWorldID(String(value))}
          >
            <TabsList
              className="world-map-tab-list"
              variant="line"
              aria-label="Captured worlds"
            >
              {state.worlds.length ? (
                state.worlds.map((world, index) => (
                  <div className="world-capture-tab" key={world.id || index}>
                    <TabsTrigger
                      key={world.id || index}
                      value={world.id || "current"}
                      data-tooltip="Double-click to rename"
                      onDoubleClick={() => {
                        setSelectedWorldID(world.id);
                        setRegionError("");
                        setRenaming({ id: world.id, name: world.name });
                      }}
                    >
                      <span translate="no">{world.name}</span> · {index + 1}
                    </TabsTrigger>
                    {world.id && (
                      <button
                        className="world-capture-rename"
                        type="button"
                        aria-label={`Rename capture ${world.name}`}
                        data-tooltip="Rename capture"
                        disabled={
                          !(
                            world.state === "finished" ||
                            (state.running &&
                              (world.id === state.activeWorldId ||
                                world.parentId === state.activeWorldId))
                          )
                        }
                        onClick={() => {
                          setSelectedWorldID(world.id);
                          setRegionError("");
                          setRenaming({ id: world.id, name: world.name });
                        }}
                      >
                        <Pencil size={12} />
                      </button>
                    )}
                    {world.id && (
                      <button
                        className="world-capture-close"
                        type="button"
                        aria-label={`Delete capture ${world.name}`}
                        data-tooltip="Delete capture"
                        onClick={(event) => {
                          event.stopPropagation();
                          setDeleteError("");
                          setDeletingWorld({ id: world.id, name: world.name });
                        }}
                      >
                        <X size={12} />
                      </button>
                    )}
                  </div>
                ))
              ) : (
                <TabsTrigger value="current">Current world</TabsTrigger>
              )}
            </TabsList>
            <TabsContent
              value={viewWorldID || "current"}
              className="world-map-tab-panel"
            >
              <div
                className={`map-editor-layout${regionEditor || spawnEditor ? " editing" : ""}`}
              >
                {mapMode === "3d" ? (
                  <Suspense
                    fallback={<div role="status">Loading 3D view …</div>}
                  >
                    <WorldScene
                      ref={liveScene}
                      key={`${viewWorldID}:${mapGeneration}`}
                      worldId={viewWorldID}
                      name={selectedWorld?.name ?? "Current world"}
                      capturePoints={selectedWorld?.capturePoints}
                      player={selectedWorld?.player ?? state.player}
                      hasPlayer={selectedWorld?.hasPlayer ?? state.hasPlayer}
                      initialCentered={sceneCentered}
                      initialFocus={
                        mapSceneFocus?.worldId === viewWorldID
                          ? mapSceneFocus.point
                          : undefined
                      }
                      onCenteredChange={setSceneCentered}
                      mapEntry={mapSceneFocus?.worldId === viewWorldID ? mapSceneFocus.entry : undefined}
                      onEntryFrame={() => {
                        liveTransition.reveal();
                        setMapSceneFocus((focus) => focus?.entry ? { ...focus, entry: undefined } : focus);
                      }}
                    />
                  </Suspense>
                ) : (
                  <WorldMap
                    ref={liveAtlas}
                    initialViewport={liveAtlasViewport.current?.worldId === viewWorldID ? liveAtlasViewport.current.view : undefined}
                    onTerrainFrame={liveTransition.reveal}
                    emptyDescription="Start a world capture in the main CraftBox window. Terrain appears here as chunks arrive."
                    capturePoints={selectedWorld?.capturePoints}
                    key={`${viewWorldID}:${mapGeneration}`}
                    tiles={visibleTiles}
                    worldId={viewWorldID}
                    name={selectedWorld?.name ?? "World map"}
                    onRequestRegion={
                      canEditRegion
                        ? () => {
                            setRegionEditor(true);
                            setSpawnEditor(false);
                          }
                        : undefined
                    }
                    onOpen3D={openLive3D}
                    player={selectedWorld?.player ?? state.player}
                    hasPlayer={selectedWorld?.hasPlayer ?? state.hasPlayer}
                    selecting={regionEditor && !regionBusy}
                    selection={regionEditor ? regionBounds : undefined}
                    onSelectionChange={selectRegion}
                    onSelectionClear={() => {
                      setRegionBounds(undefined);
                      setRegionCoordinates({
                        minX: "",
                        maxX: "",
                        minZ: "",
                        maxZ: "",
                      });
                    }}
                    pickingSpawn={spawnEditor && !regionBusy}
                    spawn={spawnEditor ? spawnValues : selectedWorld?.spawn}
                    onSpawnPick={(x, z) =>
                      setSpawnValues((old) => [x, old[1], z])
                    }
                  />
                )}
                <div ref={liveTransition.overlay} className="map-transition-layer" aria-hidden="true" />
                {spawnEditor && (
                  <aside
                    className="region-editor"
                    aria-label="Edit spawn point"
                  >
                    <h2>Spawn point</h2>
                    <p>Click the terrain or enter coordinates.</p>
                    <StudioForm
                      onSubmit={(event) => {
                        event.preventDefault();
                        void editWorld({
                          worldId: viewWorldID,
                          spawn: spawnValues,
                        });
                      }}
                    >
                      {(["X", "Y", "Z"] as const).map((label, i) => (
                        <div key={label}>
                          <Label htmlFor={`spawn-${label}`}>{label}</Label>
                          <Input
                            id={`spawn-${label}`}
                            type="number"
                            step={1}
                            min={i === 1 ? -32768 : -30000000}
                            max={i === 1 ? 32767 : 30000000}
                            required
                            value={spawnValues[i]}
                            onChange={(event) =>
                              setSpawnValues(
                                (old) =>
                                  old.map((v, j) =>
                                    j === i ? Number(event.target.value) : v,
                                  ) as [number, number, number],
                              )
                            }
                          />
                        </div>
                      ))}
                      {regionError && (
                        <FeedbackFlyout title="CraftBox">
                          {regionError}
                        </FeedbackFlyout>
                      )}
                      <Button type="submit" disabled={regionBusy}>
                        Save spawn point
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => setSpawnEditor(false)}
                      >
                        Cancel
                      </Button>
                    </StudioForm>
                  </aside>
                )}
                {regionEditor && (
                  <aside
                    className="region-editor"
                    aria-label="Edit world region"
                  >
                    <h2>Create a separate world</h2>
                    <p>
                      Drag a rectangle · Hold the middle mouse button to pan.
                    </p>
                    <StudioForm
                      onSubmit={(event) => {
                        event.preventDefault();
                        void createRegion();
                      }}
                    >
                      <Label htmlFor="region-name">World name</Label>
                      <Input
                        id="region-name"
                        required
                        value={regionName}
                        maxLength={80}
                        placeholder="e.g. SkyWars island"
                        disabled={regionBusy}
                        onChange={(event) => setRegionName(event.target.value)}
                      />
                      <div className="region-coordinates">
                        {(
                          [
                            ["minX", "X min"],
                            ["maxX", "X max"],
                            ["minZ", "Z min"],
                            ["maxZ", "Z max"],
                          ] as const
                        ).map(([key, label]) => (
                          <div key={key}>
                            <Label htmlFor={`region-${key}`}>{label}</Label>
                            <Input
                              id={`region-${key}`}
                              type="number"
                              step={1}
                              min={-30000000}
                              max={30000000}
                              error={
                                key.endsWith("X")
                                  ? rangeOrderError(
                                      regionCoordinates.minX,
                                      regionCoordinates.maxX,
                                    )
                                  : rangeOrderError(
                                      regionCoordinates.minZ,
                                      regionCoordinates.maxZ,
                                    )
                              }
                              disabled={regionBusy}
                              value={regionCoordinates[key]}
                              onChange={(event) =>
                                setRegionCoordinates((previous) => ({
                                  ...previous,
                                  [key]: event.target.value,
                                }))
                              }
                              onBlur={() => snapRegionCoordinate(key)}
                            />
                          </div>
                        ))}
                      </div>
                      <p className="region-size">
                        {regionBounds
                          ? `${regionBounds.maxX - regionBounds.minX + 1} × ${regionBounds.maxZ - regionBounds.minZ + 1} Chunks`
                          : "No region selected"}{" "}
                        · full world height
                      </p>
                      <div className="region-move">
                        <Switch
                          id="region-move"
                          checked={regionMove}
                          disabled={regionBusy}
                          onCheckedChange={setRegionMove}
                        />
                        <Label htmlFor="region-move">
                          Move out of source world
                        </Label>
                      </div>
                      <p>
                        {regionMove
                          ? "Keep only in the new world."
                          : "Create an additional copy."}
                      </p>
                      {regionError && (
                        <FeedbackFlyout title="CraftBox">
                          {regionError}
                        </FeedbackFlyout>
                      )}
                      <Button
                        type="submit"
                        disabled={
                          regionBusy ||
                          !regionName.trim() ||
                          !requestedRegionBounds ||
                          requestedRegionBounds.minX >
                            requestedRegionBounds.maxX ||
                          requestedRegionBounds.minZ >
                            requestedRegionBounds.maxZ
                        }
                      >
                        {regionBusy ? (
                          <LoaderCircle className="spin" />
                        ) : (
                          <Check />
                        )}
                        Create world from selection
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        disabled={regionBusy}
                        onClick={() => setRegionEditor(false)}
                      >
                        Cancel
                      </Button>
                    </StudioForm>
                  </aside>
                )}
              </div>
            </TabsContent>
          </Tabs>
          {deleteDialog}
          <div className="world-map-dialog-footer">
            <ExportTasks />
            <span>
              {mapMode === "3d"
                ? "Drag to orbit · WASD to fly"
                : regionEditor ? "Select the capture area on the map" : spawnEditor ? "Click the map to place the spawn point" : "2D terrain"}
            </span>
            <span className="map-session-status" data-connected={state.connection === 5}>
              <span className="live-dot" />
              {selectedWorld?.state === "finished"
                ? "Saved"
                : state.running
                  ? "Session running in the background"
                  : selectedWorld ? "Captured world" : "Waiting for a capture"}
            </span>
          </div>
        </main>
      </TooltipProvider>
    );
  const diagnostics = `CraftBox ${bootstrap?.version ?? "—"}\nMinecraft ${bootstrap?.minecraft ?? "—"}\nWorkspace: ${page}\nSession: ${state.command}\nConnection: ${connectionNames[state.connection] ?? state.connection}\nRunning: ${state.running}\nWorlds: ${state.worlds.length}\nPacks: ${state.packs.length}\nSkins: ${state.skins.length}`;
  return (
    <TooltipProvider>
      <div
        className={`workspace desktop-workspace${page !== "worlds" ? " workbench-view" : ""}${startOpen && bootstrap && !initError ? " welcome-workspace" : ""}`}
        data-workspace={page}
      >
        {projectGuard.dialog}
        <DesktopChrome
          onNew={showNewProject}
          page={startOpen ? "home" : page}
          onPage={navigateWorkspace}
          onCommand={studioCommand}
          onWorkspaceAction={workspaceAction}
          onAccount={() => setAccountOpen(true)}
          onSettings={() => {
            setPreferenceCategory("appearance");
            setSettingsOpen(true);
          }}
          onLogs={() => setLogsOpen((v) => !v)}
          onOpenLogFolder={() => void action(() => api.OpenLogFolder())}
          onOpenCraftBoxFolder={(folder) => void action(() => api.OpenCraftBoxFolder(folder))}
          onOpenResultFolder={(path) => void action(() => api.OpenResultFolder(path))}
          onCommandExplorer={() => setCommandExplorerOpen(true)}
          onHelp={() => setHelpOpen(true)}
          onOpenGuide={() => void action(() => api.OpenURL(workspaceGuide(page)))}
          onAbout={() => setAboutOpen(true)}
          onUpdates={() => {
            setPreferenceCategory("version");
            setSettingsOpen(true);
          }}
          onTheme={setTheme}
          theme={theme}
          account={state.loggedIn ? state.account || localization.text("Microsoft account") : ""}
          accountGamertag={accountIdentity.profile?.gamertag}
          accountAvatarURL={accountIdentity.profile?.avatarURL}
          accountLoading={
            (!bootstrap && !initError) ||
            (accountIdentity.loading && !accountIdentity.profile?.gamertag)
          }
          running={state.running}
          status={
            state.running
              ? (connectionNames[state.connection] ?? "Session running")
              : "Ready"
          }
          logsOpen={logsOpen}
          editor={editorStatus}
        />
        <MinecraftJoinStatus
          phase={minecraftJoin.phase}
          address={state.listenAddr}
          launching={minecraftJoin.launching}
          onRetry={() => void action(minecraftJoin.join)}
          onCopy={(address) => void copy(address)}
        />
        <div
          className={`main-area${!startOpen && assetCaptureOpen && ["packs", "skins", "packets"].includes(page) ? " asset-capture-layout" : ""}`}
          data-home={startOpen && bootstrap && !initError ? "true" : undefined}
        >
          {startOpen && bootstrap && !initError && (
            <WelcomeHome recent={recent} worlds={state.worlds} onNew={showNewProject}
              onCapture={() => projectGuard.run(() => {
                setStartOpen(false);
                restoreCaptureMode("worlds");
                setPage("worlds");
                setSourceKind("custom");
                setSourceOpen(true);
              })}
              onOpen={openFromStart} onOpenProject={() => studioCommand("open-project")}
              onResume={launchProject} onRecentAction={manageProject} />
          )}
          {bootstrap && !initError && (
            <DocumentWorkspaces
              ref={documentWorkspaces}
              page={page}
              state={state}
              project={project}
              opened={openedStudio}
              generation={studioGeneration}
              source={selected?.name || address}
              onSource={() => {
                if (["packs", "skins", "packets"].includes(page))
                  setAssetCaptureOpen(true);
                setSourceKind("custom");
                setSourceOpen(true);
              }}
              onOpen={() => void openStudio()}
              onNew={showNewProject}
              onNavigate={navigateWorkspace}
              onStatus={setEditorStatus}
              onProjectChanged={(next) => {
                const entries = rememberProject(next);
                setRecent(entries);
                if (project?.id === next.id)
                  setProject(entries.find((p) => p.id === next.id) ?? next);
              }}
            />
          )}
          {initError ? (
            <div className="startup-error">
              <AlertCircle />
              <h1>Desktop connection unavailable</h1>
              <p>{initError}</p>
              <Button onClick={() => void load()}>
                <RefreshCw />
                Reconnect
              </Button>
            </div>
          ) : !bootstrap ? (
            <div className="startup-error">
              <LoaderCircle className="spin" />
              <p>Loading workspace …</p>
            </div>
          ) : page === "bedrock" ? (
            <Suspense
              fallback={<div className="startup-error">Loading Archive...</div>}
            >
              <Archive />
            </Suspense>
          ) : page === "marketplace" ? (
            <Suspense
              fallback={
                <div className="startup-error">Loading Marketplace...</div>
              }
            >
              <Marketplace
                loggedIn={state.loggedIn}
                account={state.account}
                onLogin={() => setAccountOpen(true)}
              />
            </Suspense>
          ) : ["render", "cinematic", "structures"].includes(page) ||
            (["packs", "skins", "packets"].includes(page) &&
              !assetCaptureOpen) ? null : page === "settings" ? null : (
            <div
              className={`page-body asset-workspace asset-${page} ${assetCaptureOpen && ["packs", "skins", "packets"].includes(page) ? "asset-capture-open" : ""}`}
            >
              <div className="configuration-grid">
                {(["skins", "packs", "packets"].includes(page)) && (
                  <Button
                    variant="ghost"
                    onClick={() => setAssetCaptureOpen(false)}
                  >
                    Close capture settings
                  </Button>
                )}
                <section className="configuration">
                  <div className="section-heading">
                    <Server size={18} />
                    <h2>Select source</h2>
                  </div>
                  <p className="section-description">
                    Servers, worlds and replays.
                  </p>
                  <Label htmlFor="server-address">Selected source</Label>
                  <Input
                    id="server-address"
                    aria-label="Server address"
                    readOnly
                    value={selected?.name || address}
                    placeholder="No source selected"
                  />
                  {selected && (
                    <div className="source-summary-details server-selection">
                      <ServerImage src={selected.card?.image} className="server-cover" />
                      <div>
                      {selected.card?.motd && <strong translate="no">{selected.card.motd}</strong>}
                      {selected.probe?.reachable
                        ? "NetherNet reachable"
                        : (selected.route ?? "Connection not checked")}
                      {selected.players !== undefined && selected.experienceId
                        ? ` · ${selected.players.toLocaleString(formatLocale())} players`
                        : selected.probe?.players !== undefined
                        ? ` · ${selected.probe.players} / ${selected.probe.maxPlayers ?? "?"} players`
                        : ""}
                      </div>
                    </div>
                  )}
                  <div className="source-summary-actions">
                    <Button
                      variant="outline"
                      disabled={state.running}
                      onClick={() => {
                        setSourceKind("custom");
                        setSourceOpen(true);
                      }}
                    >
                      <Server />
                      {address ? "Change source" : "Choose source"}
                    </Button>
                    <Button
                      variant="outline"
                      title="Open captured session (.pcap2)"
                      disabled={state.running}
                      onClick={openReplaySource}
                    >
                      <FolderOpen />
                      Open replay
                    </Button>
                  </div>
                  {state.running && state.listenAddr && (
                    <div className="source-shortcuts">
                      <Label htmlFor="minecraft-join-endpoint">
                        Minecraft connection
                      </Label>
                      <Input
                        id="minecraft-join-endpoint"
                        readOnly
                        value={state.listenAddr}
                        title={state.listenAddr}
                      />
                      <div className="source-summary-actions">
                        {captureLaunchSettings.current.flarial && state.captureID && (
                          <Button variant="outline" disabled={!minecraftJoin.canJoin || minecraftJoin.launching || flarialLaunching}
                            onClick={() => void openCaptureFlarial(state.captureID!, captureLaunchSettings.current.flarial!)}>
                            Start Flarial again
                          </Button>
                        )}
                        <Button
                          variant="outline"
                          disabled={
                            !minecraftJoin.canJoin || minecraftJoin.launching || flarialLaunching
                          }
                          onClick={() => void action(minecraftJoin.join)}
                        >
                          {minecraftJoin.phase === "delayed"
                            ? "Retry join"
                            : "Open Minecraft"}
                        </Button>
                        <Button
                          variant="outline"
                          size="icon"
                          aria-label="Copy Minecraft connection"
                          onClick={() => void copy(state.listenAddr)}
                        >
                          <Copy />
                        </Button>
                      </div>
                      {captureLaunchSettings.current.flarial && flarialLaunching && (
                        <p className="capture-launcher-notice" role="status">
                          Waiting for Minecraft to start with Flarial…
                        </p>
                      )}
                      <p className="source-summary-details">
                        Use this address instead of a saved localhost entry.
                      </p>
                    </div>
                  )}
                  <div className="settings-divider" />
                  <div className="section-heading">
                    <SlidersHorizontal size={18} />
                    <h2>Capture options</h2>
                  </div>
                  <div className="options-list">
                    {options
                      .filter(
                        (o) =>
                          primaryFlags.has(o.flag) && o.type !== "connectInfo",
                      )
                      .map(field)}
                    {!options.some((o) => primaryFlags.has(o.flag)) && (
                      <p className="section-description">
                        Default options for {names[page]} are already
                        configured.
                      </p>
                    )}
                  </div>
                  <button
                    className="advanced-toggle"
                    aria-expanded={advanced}
                    onClick={() => setAdvanced((v) => !v)}
                  >
                    <SlidersHorizontal size={16} />
                    Advanced options
                    <span>
                      {advanced ? (
                        <ChevronDown size={16} />
                      ) : (
                        <ChevronRight size={16} />
                      )}
                    </span>
                  </button>
                  {advanced && (
                    <div className="advanced-options">
                      {options
                        .filter(
                          (o) =>
                            !primaryFlags.has(o.flag) &&
                            o.flag !== "hostname-alias" &&
                            o.flag !== "lan-discovery" &&
                            o.type !== "connectInfo",
                        )
                        .map(field)}
                    </div>
                  )}
                </section>
                {page === "worlds" && <aside className="summary-rail">
                  <div className="summary-footer">
                    <CaptureSessionAction page={page} running={state.running} stopping={state.stopping} busy={busy} ready={ready} flarial={flarialStart} onStart={() => void start()} onStop={() => void action(() => api.StopCommand())} />
                    {!pathsReady && !state.running && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setAdvanced(true)}
                      >
                        {Object.values(pathChecks).some((p) => p.error)
                          ? "Check advanced options"
                          : "Checking paths…"}
                      </Button>
                    )}
                    <p>
                      {!address
                        ? "Select a source first."
                        : state.running
                          ? "You can keep playing Minecraft during the download."
                          : !state.loggedIn &&
                              !address.toLowerCase().endsWith(".pcap2")
                            ? "Microsoft sign-in required."
                            : "Minecraft will then connect through the local proxy."}
                    </p>
                  </div>
                </aside>}
              </div>
              {page === "worlds" && (
                <AssetLibrary
                  key={page}
                  page={page}
                  worlds={state.worlds}
                  packs={state.packs}
                  skins={state.skins}
                  onOpenEditor={(world, page) =>
                    launchProject({
                      ...newProjectDefaults(),
                      id: crypto.randomUUID(),
                      name: "",
                      nameMode: "auto",
                      sourceName: world.name,
                      page,
                      worldId: world.id,
                      updated: Date.now(),
                    })
                  }
                  onFolder={(path) =>
                    void action(() => api.OpenResultFolder(path))
                  }
                  onImportWorld={(world)=>api.ImportWorldInMinecraft(world.id)}
                  onMap={() => void action(() => api.OpenMapWindow(theme))}
                  onWorldSettings={(world) => setWorldExportID(world.id)}
                  onWorldCopy={(world) => setWorldCopyID(world.id)}
                  onDeleteWorld={(world) => {
                    setDeleteError("");
                    setDeletingWorld({ id: world.id, name: world.name });
                  }}
                  onDeleteWorlds={(worlds) => {
                    const roots = selectionRoots(worlds, state.worlds);
                    if (!roots.length) return;
                    setDeleteError("");
                    setDeletingWorld({ ...roots[0], others: roots.slice(1) });
                  }}
                  onSaveSkin={(skin) =>
                    void action(async () => {
                      const path = await api.SaveRenderPNG(
                        skin.name,
                        skin.image,
                      );
                      if (path) notifySaved(path);
                    })
                  }
                  onSource={() => {
                    setAssetCaptureOpen(true);
                    setSourceKind("featured");
                    setSourceOpen(true);
                  }}
                />
              )}
            </div>
          )}
          {["packs", "skins", "packets"].includes(page) && (
            <CaptureSessionBar page={page} command={state.command} source={selected?.name || address}
              running={state.running} stopping={state.stopping} busy={busy} ready={ready} flarial={flarialStart}
              settingsOpen={assetCaptureOpen} onConfigure={() => setAssetCaptureOpen(value => !value)}
              onStart={() => void start()} onStop={() => void action(() => api.StopCommand())} />
          )}
          <ConsoleDock
            open={logsOpen}
            onOpenChange={setLogsOpen}
            logs={logs}
            sessionName={names[state.command] || "CraftBox"}
            running={state.running}
            onNavigate={navigateWorkspace}
            onStop={() => api.StopCommand()}
            onExport={(name, text) => api.SaveConsoleLog(name, text)}
            onOpenLogFolder={() => void action(() => api.OpenLogFolder())}
            diagnostics={diagnostics}
          />
        </div>
        <WorkspaceStatusBar
          version={bootstrap?.version ?? "—"}
          minecraft={bootstrap?.minecraft ?? "—"}
          running={state.running}
          stopping={state.stopping}
          session={connectionNames[state.connection] ?? names[state.command] ?? "CraftBox"}
          worlds={state.worlds.length} packs={state.packs.length} skins={state.skins.length}
          onNavigate={navigateWorkspace}
          onConsole={() => setLogsOpen(true)}
          onUpdates={() => { setPreferenceCategory("version"); setSettingsOpen(true); }}
          onCopyDiagnostics={() => void copy(diagnostics)}
        />
      </div>
      {deleteDialog}
      {worldExportID && (
        <WorldExportSettingsDialog
          worldId={worldExportID}
          onClose={() => setWorldExportID(undefined)}
        />
      )}
      {worldCopyID && (
        <WorldCopyDialog
          worldId={worldCopyID}
          onClose={() => setWorldCopyID(undefined)}
        />
      )}
      <PreferencesDialog
        initialCategory={preferenceCategory}
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        theme={theme}
        onTheme={setTheme}
        version={bootstrap?.version}
        platform={bootstrap?.platform}
        minecraft={bootstrap?.minecraft}
        updateBusy={updateBusy || releaseUpdates.busy}
        updateInstalling={updateBusy}
        updateReady={updateInstaller.ready}
        onRestartUpdate={() => updateInstaller.setPromptOpen(true)}
        updateInfo={releaseUpdates.info}
        updateError={releaseUpdates.error}
        updateVersion={state.updateVersion}
        onCheckUpdate={() => void releaseUpdates.check()}
        onInstallUpdate={
          state.running ? undefined : () => void action(updateInstaller.install)
        }
      />
      <Dialog
        open={updateInstaller.promptOpen}
        onOpenChange={updateInstaller.setPromptOpen}
      >
        <DialogContent resizable={false}>
          <DialogHeader>
            <DialogTitle>Restart to finish updating</DialogTitle>
            <DialogDescription>
              The update is installed. Restart CraftBox to use the new version.
            </DialogDescription>
          </DialogHeader>
          <div className="studio-dialog-body">
            <p>
              Save your work before restarting. Choose Later to keep working and
              use the update the next time you open CraftBox.
            </p>
            {state.running && (
              <p>End the active capture session before restarting.</p>
            )}
          </div>
          <DialogFooter>
            <button
              className="studio-button"
              onClick={() => updateInstaller.setPromptOpen(false)}
            >
              Later
            </button>
            <button
              className="studio-button primary"
              disabled={state.running || state.stopping || state.authenticating}
              onClick={() => void action(() => api.RestartAfterUpdate())}
            >
              Restart now
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <FirstStartDialog
        open={
          needsAccountIntro && !accountOpen && !state.authCode && !initError && !startupRecovery
        }
        loggedIn={state.loggedIn}
        account={state.account}
        onSkip={finishAccountIntro}
        onLink={() => {
          linkingAccountIntro.current = true;
          setAccountOpen(true);
          void action(() => api.Login());
        }}
      />
      {startupRecovery && (
        <CrashReportDialog
          ids={startupRecovery.sessionIds}
          recovery={startupRecovery}
          onClose={() => setStartupRecovery(undefined)}
        />
      )}
      <CaptureDialogs
        realm={state.storiesRealm}
        onStories={(answer) => void answerStories(answer)}
        warning={recordingWarning}
        onWarning={setRecordingWarning}
        remember={rememberWarning}
        onRemember={setRememberWarning}
        onDisable={() => {
          if (rememberWarning)
            localStorage.setItem("craftbox:recording-warning", "dismissed");
          setValues((previous) => ({
            ...previous,
            [page]: { ...previous[page], capture: "false" },
          }));
          setRecordingWarning(false);
        }}
      />
      <Dialog open={quitOpen} onOpenChange={setQuitOpen}>
        <DialogContent resizable={false} tone="warning">
          <DialogHeader>
            <DialogTitle>End session?</DialogTitle>
            <DialogDescription>
              Captured world data will be saved.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setQuitOpen(false)}>
              Keep working
            </Button>
            <Button
              onClick={() => {
                setQuitOpen(false);
                requestSessionQuit(
                  (done) => documentWorkspaces.current?.quit(done),
                  setError,
                );
              }}
            >
              Quit
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <NewProjectDialog
        open={newProjectOpen}
        onOpenChange={changeNewProjectOpen}
        worlds={state.worlds}
        onCreate={launchProject}
      />
      <Suspense fallback={null}>
        <CommandExplorerDialog
          open={commandExplorerOpen}
          onOpenChange={(open) => {
            setCommandExplorerOpen(open);
            if (!open) setCommandExplorerSession("");
          }}
          initialSession={commandExplorerSession}
          connected={state.running && state.connection === 5}
        />
      </Suspense>
      <StudioSupportDialogs
        onEditShortcuts={() => {
          setHelpOpen(false);
          setPreferenceCategory("shortcuts");
          setSettingsOpen(true);
        }}
        helpOpen={helpOpen}
        onHelpOpen={setHelpOpen}
        aboutOpen={aboutOpen}
        onAboutOpen={setAboutOpen}
        version={bootstrap?.version}
        minecraft={bootstrap?.minecraft}
        release={releaseUpdates.info?.currentRelease}
        onOpenWebsite={(url) => void action(() => api.OpenURL(url))}
        onCheckUpdate={() => {
          setAboutOpen(false);
          setPreferenceCategory("version");
          setSettingsOpen(true);
          void releaseUpdates.check();
        }}
      />
      <SourcePicker
        open={sourceOpen}
        onOpenChange={setSourceOpen}
        initialKind={sourceKind}
        loggedIn={state.loggedIn}
        minecraft={bootstrap?.minecraft}
        accountKey={state.account}
        recentAddresses={bootstrap?.captureSettings?.recent_servers}
        onSignIn={() => {
          setSourceOpen(false);
          setAccountOpen(true);
        }}
        onSelect={(source) => {
          setSelected(source);
          setAddress(source.address);
        }}
        onOpenCapture={openReplaySource}
      />
      <AccountDialog
        open={accountOpen || Boolean(state.authCode)}
        onOpenChange={setAccountOpen}
        loggedIn={state.loggedIn}
        account={state.account}
        identity={accountIdentity}
        running={state.running}
        authenticating={state.authenticating}
        authCode={state.authCode}
        authURI={state.authURI}
        authNotice={bootstrap?.authNotice}
        action={action}
      />
      {(error || state.error) && (
        <ActionErrorDialog
          key={error || state.error}
          message={error || state.error}
          connection={error ? undefined : state.errorConnection}
          sessionID={state.logSessionID}
          onCopy={() => void copy(error || state.error)}
          onClose={() => {
            setError("");
            void api.DismissError();
          }}
        />
      )}
    </TooltipProvider>
  );
}
