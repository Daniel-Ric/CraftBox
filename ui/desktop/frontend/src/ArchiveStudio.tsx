import { formatLocale } from "./i18n";
import ViewSearch from "./ViewSearch";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Archive,
  ArrowLeftRight,
  ArrowRight,
  PanelRight,
  SlidersHorizontal,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FileCode,
  FolderOpen,
  Hash,
  Plus,
  Info,
  LoaderCircle,
  RefreshCw,
  Search,
  ShieldCheck,
  Square,
  Trash2,
  TriangleAlert,
  X,
} from "lucide-react";
import { api, type MinecraftInstallation } from "./bridge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  fileChanges,
  labBytes,
  snapshotLabel,
  snapshotBuild,
  comparisonOrder,
  type LabComparison,
  preferredInstallation,
  type LabChange,
  type LabFile,
  type LabPage,
  type LabPreview,
  type LabProgress,
  type LabSchema,
  type LabSnapshot,
  type LabString,
} from "./bedrock-lab-model";
import "./archive.css";
import ArchiveFileTable from "./ArchiveFileTable";
import "./archive-workspace.css";
import VersionDiff from "./VersionDiff";
import ArchiveDiff from "./ArchiveDiff";
import { changeSummary, packPath } from "./archive-diff";
import { bedrockLabNotices } from "./bedrock-lab-notices";
import archiveCodecNotices from "./archive-codec-license.txt?raw";
import ArchiveBinaryCard from "./ArchiveBinaryCard";
import { useWorkspaceActions } from "./workspace-actions";

type Tab = "files" | "changes" | "identifiers" | "strings" | "validation";
const failure = (e: unknown) => (e instanceof Error ? e.message : String(e));
const blankPage: LabPage = { files: [], total: 0, truncated: false };
const tabs: { id: Tab; label: string }[] = [
  { id: "files", label: "Files" },
  { id: "changes", label: "Changes" },
  { id: "identifiers", label: "Identifiers" },
  { id: "strings", label: "Executable strings" },
  { id: "validation", label: "Validation" },
];

function FileView({
  preview,
  label,
  loading = false,
}: {
  preview: LabPreview | null;
  label: string;
  loading?: boolean;
}) {
  if (preview && (preview.binary || preview.audio || preview.image))
    return <ArchiveBinaryCard preview={preview} other={null} label={label} />;
  return (
    <section className="lab-file-preview" aria-label={label}>
      <header>
        <b>{label}</b>
        {preview && (
          <small>
            {preview.file.kind} · {labBytes(preview.file.bytes)}
          </small>
        )}
      </header>
      {!preview ? (
        <p className="lab-placeholder">
          {loading ? (
            <>
              <LoaderCircle size={15} className="spin" />
              Loading file preview…
            </>
          ) : (
            "File preview unavailable. Select another file or refresh the Archive."
          )}
        </p>
      ) : (
        <>
          {preview.file.issue && (
            <p className="lab-warning">
              <TriangleAlert size={13} />
              {preview.file.issue}
            </p>
          )}
          {preview.image ? (
            <div className="lab-image">
              <img src={preview.image} alt={preview.file.path} />
            </div>
          ) : (
            <pre tabIndex={0}>{preview.text || "Empty file"}</pre>
          )}
          {preview.truncated && (
            <p className="lab-warning">
              Preview is limited. The export contains the complete file.
            </p>
          )}
        </>
      )}
    </section>
  );
}

export default function ArchiveStudio() {
  const [snapshotOpen, setSnapshotOpen] = useState(false),
    [propertiesOpen, setPropertiesOpen] = useState(false),
    [snapshotSearch, setSnapshotSearch] = useState("");
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewWidth, setPreviewWidth] = useState(() => {
    try {
      return Math.max(
        320,
        Math.min(
          1000,
          Number(localStorage.getItem("craftbox-archive-preview-width")) || 580,
        ),
      );
    } catch {
      return 580;
    }
  });
  const previewResize = useRef({ x: 0, width: 580 });
  useEffect(() => {
    try {
      localStorage.setItem(
        "craftbox-archive-preview-width",
        String(previewWidth),
      );
    } catch {}
  }, [previewWidth]);
  const [versionDiff, setVersionDiff] = useState(false);
  const [snapshots, setSnapshots] = useState<LabSnapshot[]>([]),
    [installations, setInstallations] = useState<MinecraftInstallation[]>([]),
    [installation, setInstallation] = useState(""),
    [source, setSource] = useState(
      () => localStorage.getItem("craftbox:lab-source") || "",
    ),
    [name, setName] = useState(""),
    [version, setVersion] = useState(""),
    [schemaVersion, setSchemaVersion] = useState(""),
    [channel, setChannel] = useState("preview"),
    [schemas, setSchemas] = useState<LabSchema[]>([]),
    [schemaPath, setSchemaPath] = useState(
      () => localStorage.getItem("craftbox:lab-schema") || "",
    ),
    [schemaOpen, setSchemaOpen] = useState(false);
  const [noticesOpen, setNoticesOpen] = useState(false);
  const [snapshotLibraryOpen, setSnapshotLibraryOpen] = useState(false);
  const [refreshRevision, setRefreshRevision] = useState(0);
  const [selected, setSelected] = useState(
      () => localStorage.getItem("craftbox:lab-snapshot") || "",
    ),
    [baseline, setBaseline] = useState(""),
    [tab, setTab] = useState<Tab>("files"),
    [query, setQuery] = useState(""),
    [kind, setKind] = useState(""),
    [content, setContent] = useState(false),
    [offset, setOffset] = useState(0),
    [page, setPage] = useState<LabPage>(blankPage),
    [changes, setChanges] = useState<LabChange[]>([]),
    [formatting, setFormatting] = useState(false),
    [containers, setContainers] = useState(false),
    [changeStatus, setChangeStatus] = useState(""),
    [changePack, setChangePack] = useState(""),
    [comparing, setComparing] = useState(false),
    [comparison, setComparison] = useState<LabComparison | null>(null),
    [reverse, setReverse] = useState(false),
    [meaning, setMeaning] = useState(""),
    [versionChanges, setVersionChanges] = useState(false),
    [selectedFile, setSelectedFile] = useState(""),
    [preview, setPreview] = useState<LabPreview | null>(null),
    [before, setBefore] = useState<LabPreview | null>(null);
  const [progress, setProgress] = useState<LabProgress>({
      running: false,
      phase: "Ready",
      path: "",
      done: 0,
      total: 0,
      snapshot: "",
      error: "",
    }),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(false),
    [validation, setValidation] = useState<{
      checked: number;
      issues: string[];
    } | null>(null),
    [strings, setStrings] = useState<LabString[]>([]),
    [binary, setBinary] = useState(""),
    [deleteID, setDeleteID] = useState(""),
    [ids, setIDs] = useState<{ added: string[]; removed: string[] }>({
      added: [],
      removed: [],
    });
  const [identifierScope, setIdentifierScope] = useState("declarations"),
    [identifierReport, setIdentifierReport] = useState<{
      added: string[];
      removed: string[];
      referencesAdded: string[];
      referencesRemoved: string[];
      unresolved: number;
    } | null>(null);
  const previousProgress = useRef(false),
    querySequence = useRef(0),
    previewSequence = useRef(0);
  const propertiesClose = useRef<HTMLButtonElement>(null);
  const previewOrigin = useRef<HTMLButtonElement | null>(null);
  const snapshot = snapshots.find((s) => s.id === selected),
    base = snapshots.find((s) => s.id === baseline),
    changeMap = useMemo(
      () => new Map(changes.map((c) => [c.path, c])),
      [changes],
    ),
    selectedChange = changeMap.get(selectedFile),
    displayedPreview = preview || before,
    file =
      displayedPreview?.file || selectedChange?.after || selectedChange?.before;
  const direction = useMemo(
    () => comparisonOrder(snapshot, base, reverse),
    [snapshot, base, reverse],
  );
  const compareBefore = direction.before,
    compareAfter = direction.after;
  useEffect(() => {
    if (!propertiesOpen) return;
    const previous = document.activeElement as HTMLElement | null;
    propertiesClose.current?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setPropertiesOpen(false);
      }
    };
    const outside = (e: PointerEvent) => {
      const el = e.target as HTMLElement;
      if (
        el.closest(
          '.lab-properties,[aria-label="Properties"],[aria-label="File properties"]',
        )
      )
        return;
      setPropertiesOpen(false);
    };
    document.addEventListener("keydown", key);
    document.addEventListener("pointerdown", outside);
    return () => {
      document.removeEventListener("keydown", key);
      document.removeEventListener("pointerdown", outside);
      if (previous?.isConnected) previous.focus();
    };
  }, [propertiesOpen]);
  async function refresh() {
    await api.ClearBedrockAnalysis();
    const [items, bundles] = await Promise.all([
      api.GetBedrockSnapshots(),
      api.GetBedrockSchemas(),
    ]);
    setSnapshots(items);
    setSchemas(bundles);
    setRefreshRevision((r) => r + 1);
    const target = items.some((s) => s.id === selected)
      ? selected
      : items[0]?.id || "";
    setSelected(target);
    setBaseline((current) =>
      items.some((s) => s.id === current && s.id !== target)
        ? current
        : items.find((s) => s.id !== target)?.id || "",
    );
  }
  async function run(action: () => Promise<unknown>, success = "") {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
      if (success) setNotice(success);
    } catch (e) {
      setError(failure(e));
    } finally {
      setBusy(false);
    }
  }
  async function detect() {
    const result = await api.GetMinecraftInstallations();
    setInstallations(result.installations || []);
    setInstallation((current) =>
      result.installations.some((i) => i.id === current && i.location)
        ? current
        : preferredInstallation(result.installations || []),
    );
    if (result.warning) setNotice(result.warning);
  }
  useEffect(() => {
    void run(async () => {
      await Promise.all([refresh(), detect()]);
    });
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const p = await api.GetBedrockLabProgress();
        if (!active) return;
        setProgress(p);
        if (previousProgress.current && !p.running) {
          await refresh();
          if (!active) return;
          if (p.snapshot) setSelected(p.snapshot);
          if (p.error) setError(p.error);
        }
        previousProgress.current = p.running;
      } catch (e) {
        if (active) setError(failure(e));
      } finally {
        if (active) timer = setTimeout(() => void poll(), 700);
      }
    };
    void poll();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, []);
  useEffect(() => {
    localStorage.setItem("craftbox:lab-snapshot", selected);
    setSelectedFile("");
    setValidation(null);
    setStrings([]);
  }, [selected]);
  useEffect(() => {
    localStorage.setItem("craftbox:lab-source", source);
    localStorage.setItem("craftbox:lab-schema", schemaPath);
  }, [source, schemaPath]);
  useWorkspaceActions("bedrock", (action) => {
    if (action === "export" && selected && !working)
      void run(() => api.ExportBedrockSnapshot(selected));
    if (action === "import-folder") void run(() => chooseFolder("source"));
    if (action === "refresh") void run(refresh);
    if (action === "settings") setSchemaOpen(true);
    if (action === "search")
      document.getElementById("archive-search-input")?.focus();
  });
  useEffect(() => {
    setOffset(0);
    setSelectedFile("");
  }, [
    selected,
    baseline,
    tab,
    query,
    kind,
    content,
    formatting,
    containers,
    changeStatus,
    changePack,
    meaning,
    versionChanges,
    reverse,
  ]);
  useEffect(() => {
    let active = true;
    const sequence = ++querySequence.current;
    if (!selected || !["files", "identifiers", "validation"].includes(tab)) {
      setPage(blankPage);
      return;
    }
    setLoading(true);
    const timer = setTimeout(() => {
      api
        .QueryBedrockFiles({
          snapshot: selected,
          search: query,
          kind,
          mode:
            tab === "validation"
              ? "issues"
              : tab === "identifiers"
                ? "identifiers"
                : content
                  ? "content"
                  : "paths",
          offset,
          limit: 200,
        })
        .then((result) => {
          if (active && querySequence.current === sequence) setPage(result);
        })
        .catch((e) => {
          if (active) setError(failure(e));
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 180);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [
    selected,
    tab,
    query,
    kind,
    content,
    offset,
    progress.snapshot,
    refreshRevision,
  ]);
  useEffect(() => {
    let active = true;
    setChanges([]);
    setComparison(null);
    setComparing(false);
    if (!compareBefore || !compareAfter) return;
    setComparing(true);
    api
      .CompareBedrockVersions(compareBefore.id, compareAfter.id)
      .then((c) => {
        if (active) {
          setChanges(c.changes);
          setComparison(c);
        }
      })
      .catch((e) => {
        if (active) setError(failure(e));
      })
      .finally(() => {
        if (active) setComparing(false);
      });
    return () => {
      active = false;
    };
  }, [compareBefore?.id, compareAfter?.id, progress.snapshot, refreshRevision]);
  useEffect(() => {
    let active = true;
    if (tab !== "identifiers" || !selected) return;
    setIdentifierReport(null);
    api
      .GetBedrockIdentifierReport(
        compareBefore?.id || "",
        compareAfter?.id || selected,
      )
      .then((report) => {
        if (active) setIdentifierReport(report);
      })
      .catch((e) => {
        if (active) setError(failure(e));
      });
    return () => {
      active = false;
    };
  }, [tab, selected, compareBefore?.id, compareAfter?.id, refreshRevision]);
  useEffect(() => {
    setIDs(
      identifierScope === "declarations"
        ? {
            added: identifierReport?.added || [],
            removed: identifierReport?.removed || [],
          }
        : {
            added: identifierReport?.referencesAdded || [],
            removed: identifierReport?.referencesRemoved || [],
          },
    );
  }, [identifierReport, identifierScope]);
  useEffect(() => {
    const sequence = ++previewSequence.current;
    setPreview(null);
    setBefore(null);
    setPreviewLoading(false);
    if (!selectedFile || !selected) return;
    const change = changeMap.get(selectedFile);
    if (tab === "changes" && (!compareBefore || !compareAfter || !change))
      return;
    setPreviewLoading(true);
    const load = async () => {
      const current =
        tab === "changes" && change?.status === "removed"
          ? null
          : await api.PreviewBedrockFile(
              tab === "changes" ? compareAfter!.id : selected,
              change?.after?.path || selectedFile,
            );
      const old =
        tab === "changes" && compareBefore && change?.before
          ? await api.PreviewBedrockFile(compareBefore.id, change.before.path)
          : null;
      if (sequence === previewSequence.current) {
        setPreview(current);
        setBefore(old);
      }
    };
    void load()
      .catch((e) => {
        if (sequence === previewSequence.current) setError(failure(e));
      })
      .finally(() => {
        if (sequence === previewSequence.current) setPreviewLoading(false);
      });
  }, [
    selectedFile,
    selected,
    compareBefore?.id,
    compareAfter?.id,
    tab,
    changes,
    refreshRevision,
  ]);
  const visibleChanges = useMemo(
    () =>
      fileChanges(changes, query, formatting).filter(
        (c) =>
          (containers || !c.path.toLowerCase().endsWith(".brarchive")) &&
          (!changeStatus || c.status === changeStatus) &&
          (!meaning || c.category === meaning) &&
          (versionChanges || c.category !== "version" || query.trim() !== "") &&
          (!kind || (c.after || c.before)?.kind === kind) &&
          (!changePack || packPath(c.path) === changePack),
      ),
    [
      changes,
      query,
      formatting,
      containers,
      changeStatus,
      kind,
      changePack,
      meaning,
      versionChanges,
    ],
  );
  const selectedIndex = visibleChanges.findIndex(
    (c) => c.path === selectedFile,
  );
  function navigateChange(delta: number) {
    const index = selectedIndex + delta;
    if (index < 0 || index >= visibleChanges.length) return;
    setOffset(Math.floor(index / 200) * 200);
    setSelectedFile(visibleChanges[index].path);
  }
  const summary = useMemo(
    () =>
      changeSummary(
        changes.filter((c) => versionChanges || c.category !== "version"),
      ),
    [changes, versionChanges],
  );
  const rows: LabFile[] =
    tab === "changes"
      ? visibleChanges
          .slice(offset, offset + 200)
          .map((c) => c.after || c.before!)
      : page.files;
  const totalRows = tab === "changes" ? visibleChanges.length : page.total;
  const working = busy || progress.running;
  async function capture() {
    await api.CaptureBedrockSnapshot({
      installation: source ? "" : installation,
      source,
      name,
      version,
      channel,
      schemas: schemaPath,
    });
    previousProgress.current = true;
    setSnapshotOpen(false);
    setProgress((p) => ({ ...p, running: true, phase: "Starting", error: "" }));
  }
  async function chooseFolder(purpose: string) {
    const p = await api.SelectBedrockFolder(purpose);
    if (p) {
      if (purpose === "schemas") setSchemaPath(p);
      else setSource(p);
    }
  }
  if (versionDiff) return <VersionDiff close={() => setVersionDiff(false)} />;
  return (
    <section
      className={`lab-workspace archive-workspace${propertiesOpen ? " properties-open" : ""}`}
      aria-label="Archive"
    >
      <header className="lab-heading studio-view-heading has-view-search">
        <div className="view-heading-title">
          <Archive size={16} />
          <strong>Archive</strong>
          <span>
            {snapshot
              ? `${snapshot.count.toLocaleString(formatLocale())} files · ${snapshot.version || snapshot.channel || "Local snapshot"}`
              : "Preview archives and version research"}
          </span>
        </div>
        <ViewSearch
          inputId="archive-search-input"
          label="Search Archive"
          placeholder={
            tab === "strings"
              ? "Find strings in executable"
              : tab === "identifiers"
                ? "Search identifiers"
                : "Search paths or file contents"
          }
          value={query}
          onChange={setQuery}
        />
        <div className="view-heading-actions">
          <Button
            variant="ghost"
            size="sm"
            className="toolbar-icon-action"
            aria-label="Properties"
            title="Properties"
            aria-pressed={propertiesOpen}
            onClick={() => setPropertiesOpen((open) => !open)}
          >
            <PanelRight size={15} />
            <span className="toolbar-action-label">Properties</span>
          </Button>

          <Button
            variant="ghost"
            size="sm"
            className="toolbar-icon-action"
            aria-label="New snapshot"
            title="New snapshot"
            disabled={working}
            onClick={() => setSnapshotOpen(true)}
          >
            <Plus size={15} />
            <span className="toolbar-action-label">New snapshot</span>
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="toolbar-icon-action"
            aria-label="Choose game data folder"
            title="Choose game data folder"
            disabled={working}
            onClick={() =>
              void run(async () => {
                await chooseFolder("source");
                setSnapshotOpen(true);
              })
            }
          >
            <FolderOpen size={15} />
            <span className="toolbar-action-label">
              Choose game data folder
            </span>
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="toolbar-icon-action"
            aria-label="Refresh Archive"
            title="Refresh library and installations"
            disabled={working}
            onClick={() =>
              void run(async () => {
                await Promise.all([refresh(), detect()]);
              })
            }
          >
            <RefreshCw size={14} />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="toolbar-icon-action"
            aria-label="Export snapshot"
            title="Export snapshot"
            disabled={!selected || working}
            onClick={() =>
              void run(async () => {
                const p = await api.ExportBedrockSnapshot(selected);
                if (p) setNotice(`Saved ${p}`);
              })
            }
          >
            <Download size={14} />
            <span className="toolbar-action-label">Export snapshot</span>
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="toolbar-icon-action"
            title="Delete snapshot"
            disabled={!selected || working}
            aria-label="Delete snapshot"
            onClick={() => setDeleteID(selected)}
          >
            <Trash2 size={14} />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="toolbar-icon-action"
            aria-label="Sources and licenses"
            title="Sources and licenses"
            onClick={() => setNoticesOpen(true)}
          >
            <Info size={15} />
            <span className="toolbar-action-label">Sources and licenses</span>
          </Button>
        </div>
      </header>
      {(error || notice) && (
        <div
          className={error ? "lab-banner lab-warning" : "lab-banner"}
          role={error ? "alert" : "status"}
        >
          <span>{error || notice}</span>
          <button
            onClick={() => {
              setError("");
              setNotice("");
            }}
          >
            Dismiss
          </button>
        </div>
      )}
      <div className="archive-contextbar">
        <label>
          <Archive size={14} />
          <span>Snapshot</span>
          <select
            aria-label="Current snapshot"
            value={selected}
            title={snapshot?.name}
            onChange={(event) => {
              if (event.target.value === baseline) setBaseline(selected);
              setSelected(event.target.value);
            }}
          >
            <option value="">Choose a snapshot</option>
            {snapshots.map((item) => (
              <option key={item.id} value={item.id}>
                {snapshotLabel(item)}
              </option>
            ))}
          </select>
        </label>
        {snapshot && (
          <span className="archive-snapshot-date" title={snapshot.source}>
            {new Date(snapshot.created).toLocaleString(formatLocale())}
          </span>
        )}
        {(tab === "changes" || tab === "identifiers") && (
          <label className="lab-baseline">
            <ArrowLeftRight size={14} />
            <span>Compare with</span>
            <select
              aria-label="Baseline snapshot"
              value={baseline}
              onChange={(event) => setBaseline(event.target.value)}
            >
              <option value="">No baseline</option>
              {snapshots
                .filter((item) => item.id !== selected)
                .map((item) => (
                  <option key={item.id} value={item.id}>
                    {snapshotLabel(item)}
                  </option>
                ))}
            </select>
          </label>
        )}
        <span className="archive-context-spacer" />
        <Button variant="ghost" onClick={() => setVersionDiff(true)}>
          <ArrowLeftRight size={14} /> Version diff
        </Button>
        <Button
          variant="ghost"
          aria-label="Snapshot library"
          onClick={() => setSnapshotLibraryOpen(true)}
        >
          <Archive size={14} />
          Snapshots<span>{snapshots.length}</span>
        </Button>
      </div>
      <Dialog open={snapshotOpen} onOpenChange={setSnapshotOpen}>
        <DialogContent className="lab-snapshot-dialog">
          <DialogHeader>
            <DialogTitle>New snapshot</DialogTitle>
            <DialogDescription>
              Choose an installed Minecraft version or a local game data folder
              to inspect.
            </DialogDescription>
          </DialogHeader>
          <div className="studio-dialog-body lab-source">
            <DialogDescription>
              Choose an installed Minecraft version or a local game data folder
              to inspect.
            </DialogDescription>
            <label>
              Source
              <select
                aria-label="Minecraft source"
                value={source ? "folder" : installation}
                onChange={(e) => {
                  if (e.target.value === "folder") {
                    void run(() => chooseFolder("source"));
                  } else {
                    setSource("");
                    setInstallation(e.target.value);
                  }
                }}
              >
                <option value="">Choose Minecraft installation</option>
                {installations
                  .filter((i) => i.location)
                  .map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name} · {i.gameVersion || i.version}
                    </option>
                  ))}
                <option value="folder">Local game data folder…</option>
              </select>
            </label>
            {source && (
              <div className="lab-source-path">
                <code title={source}>{source}</code>
                <Button
                  variant="outline"
                  size="icon-sm"
                  title="Choose another folder"
                  onClick={() => void run(() => chooseFolder("source"))}
                >
                  <FolderOpen size={13} />
                </Button>
              </div>
            )}
            <label>
              Snapshot name
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Automatic from source"
              />
            </label>
            <div className="lab-pair">
              <label>
                Version
                <input
                  value={version}
                  onChange={(e) => setVersion(e.target.value)}
                  placeholder={
                    installations.find((i) => i.id === installation)
                      ?.gameVersion || "Optional"
                  }
                />
              </label>
              <label>
                Channel
                <select
                  value={channel}
                  onChange={(e) => setChannel(e.target.value)}
                >
                  <option value="preview" translate="no">Minecraft Preview</option>
                  <option value="stable">Stable</option>
                </select>
              </label>
            </div>
            <Button
              variant="outline"
              className="lab-schema-button"
              onClick={() => setSchemaOpen(true)}
            >
              <FileCode size={14} />
              {schemaPath ? "Schemas selected" : "Configure MCB schemas"}
            </Button>
            <small>
              Game files are read without changing the installation.
            </small>
            {error && (
              <p className="lab-warning" role="alert">
                {error}
              </p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSnapshotOpen(false)}>
              Close
            </Button>
            <Button
              disabled={working || (!source && !installation)}
              onClick={() => void run(capture)}
            >
              <Archive size={14} />
              Create snapshot
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={snapshotLibraryOpen} onOpenChange={setSnapshotLibraryOpen}>
        <DialogContent className="collection-picker-dialog">
          <DialogHeader>
            <DialogTitle>Snapshot library</DialogTitle>
            <DialogDescription>
              Search local snapshots and choose one to inspect.
            </DialogDescription>
          </DialogHeader>
          <div
            className="lab-snapshot-picker archive-snapshot-picker"
            aria-label="Snapshot library"
          >
            <div className="lab-snapshot-search">
              <Search size={15} />
              <input
                aria-label="Search snapshots"
                placeholder="Search snapshots"
                value={snapshotSearch}
                onChange={(e) => setSnapshotSearch(e.target.value)}
              />
              {snapshotSearch && (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Clear snapshot search"
                  onClick={() => setSnapshotSearch("")}
                >
                  <X size={13} />
                </Button>
              )}
            </div>

            <nav className="lab-snapshots" aria-label="Snapshots">
              {snapshots
                .filter((s) =>
                  `${s.name} ${s.version} ${s.channel}`
                    .toLowerCase()
                    .includes(snapshotSearch.toLowerCase()),
                )
                .map((s) => (
                  <button
                    key={s.id}
                    aria-current={s.id === selected ? "page" : undefined}
                    data-selected={s.id === selected}
                    onClick={() => {
                      if (s.id === baseline) setBaseline(selected);
                      setSelected(s.id);
                      setSnapshotLibraryOpen(false);
                    }}
                  >
                    <Archive size={15} />
                    <span>
                      <b title={snapshotLabel(s)}>{snapshotLabel(s)}</b>
                      <small>
                        {s.version || s.channel || "Local"} ·{" "}
                        {s.count.toLocaleString(formatLocale())} files
                      </small>
                      <small>{new Date(s.created).toLocaleString(formatLocale())}</small>
                    </span>
                  </button>
                ))}
              {!!snapshots.length &&
                !snapshots.some((item) =>
                  `${item.name} ${item.version} ${item.channel}`
                    .toLowerCase()
                    .includes(snapshotSearch.toLowerCase()),
                ) && <p className="lab-placeholder">No matching snapshots.</p>}
              {!snapshots.length && (
                <div className="lab-placeholder">
                  <p>No snapshots yet.</p>
                  <button onClick={() => setSnapshotOpen(true)}>
                    <Plus size={14} />
                    Create first snapshot
                  </button>
                </div>
              )}
            </nav>
            <footer>
              <span>Local snapshots</span>
              <span>{snapshots.length}</span>
            </footer>
          </div>{" "}
        </DialogContent>
      </Dialog>
      <div className="lab-body">
        <main className="lab-main">
          <div
            className="lab-tabs"
            role="tablist"
            aria-label="Bedrock analysis"
            onKeyDown={(event) => {
              if (
                !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)
              )
                return;
              const current = tabs.findIndex((item) => item.id === tab);
              const index =
                event.key === "Home"
                  ? 0
                  : event.key === "End"
                    ? tabs.length - 1
                    : (current +
                        (event.key === "ArrowRight" ? 1 : -1) +
                        tabs.length) %
                      tabs.length;
              event.preventDefault();
              setTab(tabs[index].id);
              setSelectedFile("");
              event.currentTarget
                .querySelectorAll<HTMLButtonElement>('[role="tab"]')
                [index]?.focus();
            }}
          >
            {tabs.map((t) => (
              <button
                key={t.id}
                role="tab"
                aria-selected={t.id === tab}
                tabIndex={t.id === tab ? 0 : -1}
                onClick={() => {
                  setTab(t.id);
                  setSelectedFile("");
                }}
              >
                {t.label}
                {t.id === "changes" && changes.length > 0 && (
                  <small>
                    {changes.filter((c) => c.status !== "formatting").length}
                  </small>
                )}
              </button>
            ))}
          </div>
          <div className="lab-tools">
            {(query ||
              kind ||
              content ||
              changeStatus ||
              changePack ||
              meaning ||
              formatting ||
              containers ||
              versionChanges) &&
              (tab === "files" ||
                tab === "changes" ||
                tab === "identifiers") && (
                <button
                  className="archive-clear-filters"
                  aria-label="Reset Archive filters"
                  onClick={() => {
                    setQuery("");
                    setKind("");
                    setContent(false);
                    setChangeStatus("");
                    setChangePack("");
                    setMeaning("");
                    setFormatting(false);
                    setContainers(false);
                    setVersionChanges(false);
                  }}
                >
                  <X size={12} />
                  Reset filters
                </button>
              )}
            {(tab === "files" || tab === "changes") && (
              <>
                <select
                  aria-label="File kind"
                  value={kind}
                  onChange={(e) => setKind(e.target.value)}
                >
                  <option value="">All file types</option>
                  {["json", "mcb", "image", "text", "archive", "binary"].map(
                    (k) => (
                      <option key={k}>{k}</option>
                    ),
                  )}
                </select>
                {tab === "files" && (
                  <label>
                    <input
                      type="checkbox"
                      checked={content}
                      onChange={(e) => setContent(e.target.checked)}
                    />
                    File contents
                  </label>
                )}
              </>
            )}
            {tab === "changes" && (
              <>
                <select
                  aria-label="Change status"
                  value={changeStatus}
                  onChange={(e) => {
                    setChangeStatus(e.target.value);
                    if (e.target.value === "formatting") setFormatting(true);
                  }}
                >
                  <option value="">All changes</option>
                  {[
                    "added",
                    "modified",
                    "removed",
                    "renamed",
                    "formatting",
                  ].map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Changed pack"
                  value={changePack}
                  onChange={(e) => setChangePack(e.target.value)}
                >
                  <option value="">All packs</option>
                  {summary.packs.map((p) => (
                    <option key={p.path} value={p.path}>
                      {p.path} ({p.count})
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Change meaning"
                  value={meaning}
                  onChange={(e) => {
                    setMeaning(e.target.value);
                    if (e.target.value === "version") setVersionChanges(true);
                  }}
                >
                  <option value="">All meanings</option>
                  {[
                    ["content", "JSON values"],
                    ["version", "Version only"],
                    ["audio", "Sounds"],
                    ["image", "Images"],
                    ["unresolved", "Not decoded"],
                    ["binary", "Other binary"],
                  ].map(([v, label]) => (
                    <option key={v} value={v}>
                      {label}
                    </option>
                  ))}
                </select>
                <label>
                  <input
                    type="checkbox"
                    checked={versionChanges}
                    onChange={(e) => setVersionChanges(e.target.checked)}
                  />
                  Version-only changes
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={formatting}
                    onChange={(e) => setFormatting(e.target.checked)}
                  />
                  Include formatting
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={containers}
                    onChange={(e) => setContainers(e.target.checked)}
                  />
                  Archive containers
                </label>
              </>
            )}
            {tab === "strings" && (
              <>
                <button
                  disabled={working}
                  onClick={() =>
                    void run(async () => {
                      const p = await api.SelectBedrockExecutable();
                      if (p) setBinary(p);
                    })
                  }
                >
                  <FolderOpen size={13} />
                  Open readable binary
                </button>
                <button
                  disabled={working || !installation}
                  onClick={() =>
                    void run(async () => {
                      setBinary(
                        await api.PrepareBedrockExecutable(installation),
                      );
                      setNotice(
                        "Readable executable copied into the local library",
                      );
                    })
                  }
                >
                  Create readable copy
                </button>
                <button
                  disabled={
                    busy ||
                    (!installation && !binary) ||
                    query.trim().length < 2
                  }
                  onClick={() =>
                    void run(async () =>
                      setStrings(
                        binary
                          ? await api.SearchBedrockBinary(binary, query)
                          : await api.SearchBedrockExecutable(
                              installation,
                              query,
                            ),
                      ),
                    )
                  }
                >
                  <Search size={13} />
                  Search executable
                </button>
                {binary && (
                  <button
                    title={binary}
                    onClick={() => {
                      setBinary("");
                      setStrings([]);
                    }}
                  >
                    Use installed executable
                  </button>
                )}
              </>
            )}
            {tab === "validation" && (
              <button
                disabled={!selected || working}
                onClick={() =>
                  void run(async () =>
                    setValidation(await api.ValidateBedrockSnapshot(selected)),
                  )
                }
              >
                <ShieldCheck size={14} />
                Verify stored files
              </button>
            )}
          </div>
          {!snapshot && tab !== "strings" ? (
            <div className="lab-empty">
              <Archive size={32} />
              <h2>A library for Bedrock discoveries</h2>
              <p>
                Create a snapshot from Minecraft Preview or Stable. Packed files
                are expanded automatically. Add matching BDS schemas to restore
                MCB files as readable JSON.
              </p>
              <button onClick={() => setSnapshotOpen(true)}>
                <FolderOpen size={14} />
                Choose game data folder
              </button>
            </div>
          ) : tab === "strings" ? (
            <div className="lab-string-results">
              <p className="lab-hint">
                Searches printable ASCII and UTF-16LE ASCII strings with byte
                offsets, up to 1,000 matches. If Windows denies access, create a
                readable copy in the installed game's package context or open an
                existing binary.
              </p>
              {binary && (
                <p className="lab-hint">
                  <code>{binary}</code>
                </p>
              )}
              {strings.length ? (
                <table>
                  <thead>
                    <tr>
                      <th>Offset</th>
                      <th>Encoding</th>
                      <th>Text</th>
                    </tr>
                  </thead>
                  <tbody>
                    {strings.map((s, i) => (
                      <tr key={i}>
                        <td>
                          <code>0x{s.offset.toString(16)}</code>
                        </td>
                        <td>{s.encoding}</td>
                        <td>
                          <code>{s.text}</code>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="lab-placeholder">
                  Enter at least two characters and search the executable.
                </p>
              )}
            </div>
          ) : (
            <>
              {tab === "changes" && compareBefore && compareAfter && (
                <section
                  className="lab-comparison-direction"
                  aria-label="Comparison direction"
                >
                  <div>
                    <small>Before</small>
                    <b>{snapshotBuild(compareBefore)}</b>
                    <span>
                      {new Date(compareBefore.created).toLocaleString(formatLocale())}
                    </span>
                  </div>
                  <ArrowRight size={18} />
                  <div>
                    <small>After</small>
                    <b>{snapshotBuild(compareAfter)}</b>
                    <span>
                      {new Date(compareAfter.created).toLocaleString(formatLocale())}
                    </span>
                  </div>
                  <button
                    onClick={() => setReverse(!reverse)}
                    aria-pressed={reverse}
                  >
                    Reverse direction
                  </button>
                  <p>
                    {reverse
                      ? "Reverse comparison: additions and removals are shown in the opposite direction."
                      : "Older to newer. Green shows additions in the newer snapshot; red shows what it removed."}
                  </p>
                </section>
              )}
              {tab === "changes" && baseline && baseline !== selected && (
                <section
                  className="lab-change-summary"
                  aria-label="Change report"
                >
                  {comparing ? (
                    <span role="status">Comparing snapshots…</span>
                  ) : (
                    <>
                      <b>{summary.content.toLocaleString(formatLocale())} content changes</b>
                      <span className="lab-added">
                        +{summary.counts.added || 0} added
                      </span>
                      <span>{summary.counts.modified || 0} modified</span>
                      <span className="lab-removed">
                        −{summary.counts.removed || 0} removed
                      </span>
                      <span>{summary.counts.renamed || 0} renamed</span>
                      <small>
                        {summary.formatting} formatting · {summary.containers}{" "}
                        containers
                      </small>
                      <small>
                        {changes.filter((c) => c.category === "version").length}{" "}
                        version-only
                      </small>
                      {comparison && (
                        <span className="lab-decoding-coverage">
                          MCB restored: {comparison.beforeDecoding.restored}{" "}
                          before / {comparison.afterDecoding.restored} after ·{" "}
                          {comparison.afterDecoding.unresolved} unresolved
                        </span>
                      )}
                      <button
                        onClick={() =>
                          void run(
                            () =>
                              navigator.clipboard.writeText(
                                JSON.stringify(
                                  {
                                    before: comparison?.before || compareBefore,
                                    after: comparison?.after || compareAfter,
                                    decoding: comparison
                                      ? {
                                          before: comparison.beforeDecoding,
                                          after: comparison.afterDecoding,
                                        }
                                      : null,
                                    summary,
                                    changes,
                                  },
                                  null,
                                  2,
                                ),
                              ),
                            "Change report copied",
                          )
                        }
                      >
                        Copy report
                      </button>
                      <details>
                        <summary>Busiest packs and decoding coverage</summary>
                        <div className="lab-pack-report">
                          {summary.packs.slice(0, 15).map((p) => (
                            <button
                              key={p.path}
                              onClick={() => setChangePack(p.path)}
                            >
                              <code>{p.path}</code>
                              <b>{p.count}</b>
                            </button>
                          ))}
                        </div>
                        <p>
                          Before: {comparison?.beforeDecoding.restored || 0} MCB
                          restored, {comparison?.beforeDecoding.unresolved || 0}{" "}
                          unresolved. After:{" "}
                          {comparison?.afterDecoding.restored || 0} restored,{" "}
                          {comparison?.afterDecoding.unresolved || 0}{" "}
                          unresolved. Schema:{" "}
                          {comparison?.afterDecoding.version || "None"}.
                        </p>
                        {!!(
                          (comparison?.beforeDecoding.unresolved || 0) +
                          (comparison?.afterDecoding.unresolved || 0)
                        ) && (
                          <p className="lab-warning">
                            Some compiled documents still have no compatible
                            schema. Their binary headers and the exact
                            reconstruction error remain available in Files.
                          </p>
                        )}
                      </details>
                    </>
                  )}
                </section>
              )}
              {tab === "identifiers" && (
                <div className="lab-identifier-summary">
                  <span>
                    <Hash size={14} />
                    {compareBefore
                      ? `Identifiers: ${snapshotBuild(compareBefore)} → ${snapshotBuild(compareAfter!)}`
                      : "Identifiers in this snapshot"}
                  </span>
                  <select
                    aria-label="Identifier scope"
                    value={identifierScope}
                    onChange={(e) => setIdentifierScope(e.target.value)}
                  >
                    <option value="declarations">Declared identifiers</option>
                    <option value="references">
                      All namespaced references
                    </option>
                  </select>
                  {!identifierReport && (
                    <p role="status">Reading identifier declarations…</p>
                  )}
                  {!!identifierReport?.unresolved && (
                    <p className="lab-warning">
                      {identifierReport.unresolved} compiled documents across
                      the selected snapshots remain unresolved. Their
                      declarations are not included.
                    </p>
                  )}
                  <details>
                    <summary>
                      {ids.added.length} {base ? "added" : "found"} ·{" "}
                      {ids.removed.length} removed
                    </summary>
                    <div>
                      {ids.added
                        .filter((id) =>
                          id.toLowerCase().includes(query.toLowerCase()),
                        )
                        .slice(0, 500)
                        .map((id) => (
                          <code className="lab-added" key={id}>
                            + {id}
                          </code>
                        ))}
                      {ids.removed
                        .filter((id) =>
                          id.toLowerCase().includes(query.toLowerCase()),
                        )
                        .slice(0, 500)
                        .map((id) => (
                          <code className="lab-removed" key={id}>
                            − {id}
                          </code>
                        ))}
                    </div>
                  </details>
                </div>
              )}
              {tab === "validation" && (
                <div className="lab-validation-summary">
                  {validation ? (
                    <>
                      <Check size={15} />
                      {validation.checked.toLocaleString(formatLocale())} files verified ·{" "}
                      {validation.issues.length} findings
                      <details>
                        <summary>Validation report</summary>
                        <pre>
                          {validation.issues.join("\n") ||
                            "All stored file hashes and sizes match."}
                        </pre>
                      </details>
                    </>
                  ) : (
                    <p>
                      Review decoding and file issues below. Use Verify stored
                      files to check every saved hash and size.
                    </p>
                  )}
                  {(snapshot?.issues || []).map((issue, i) => (
                    <p key={i}>{issue}</p>
                  ))}
                </div>
              )}
              {tab === "changes" && (!baseline || baseline === selected) ? (
                <div className="lab-empty">
                  <ArrowLeftRight size={28} />
                  <h2>Choose a baseline</h2>
                  <p>
                    Select another snapshot above to compare added, removed,
                    modified and reformatted files.
                  </p>
                </div>
              ) : (
                <div
                  className={`lab-inspection${selectedFile ? " has-preview" : ""} ${tab === "changes" ? "lab-comparison" : ""}`}
                  style={
                    {
                      "--archive-preview-width": `${previewWidth}px`,
                    } as React.CSSProperties
                  }
                >
                  <div className="lab-file-list">
                    <header>
                      <span>
                        {tab === "changes"
                          ? `${visibleChanges.length} changes`
                          : `${page.total.toLocaleString(formatLocale())} files`}
                      </span>
                      {loading && <LoaderCircle size={13} className="spin" />}
                    </header>
                    <div className="lab-files-scroll">
                      <ArchiveFileTable
                        rows={rows}
                        selected={selectedFile}
                        comparing={tab === "changes"}
                        changes={changeMap}
                        onSelect={(path, button) => {
                          previewOrigin.current = button;
                          setSelectedFile(path);
                        }}
                      />
                      {!rows.length && !loading && (
                        <p className="lab-placeholder">
                          {tab === "changes"
                            ? "No matching changes."
                            : "No matching files."}
                        </p>
                      )}
                    </div>
                    {
                      <footer>
                        <button
                          aria-label="Previous files"
                          disabled={offset === 0}
                          onClick={() => setOffset(Math.max(0, offset - 200))}
                        >
                          <ChevronLeft size={14} />
                        </button>
                        <small>
                          {totalRows
                            ? `${Math.min(offset + 1, totalRows)}–${Math.min(offset + 200, totalRows)} of ${totalRows}`
                            : "0 files"}
                        </small>
                        <button
                          aria-label="Next files"
                          disabled={offset + 200 >= totalRows}
                          onClick={() => setOffset(offset + 200)}
                        >
                          <ChevronRight size={14} />
                        </button>
                      </footer>
                    }
                    {page.truncated && (
                      <p className="lab-warning">
                        Search reached its content limit. Narrow the file type
                        or search term.
                      </p>
                    )}
                  </div>
                  {selectedFile && (
                    <>
                      <div
                        className="archive-preview-splitter"
                        role="separator"
                        aria-label="Resize file preview"
                        aria-orientation="vertical"
                        tabIndex={0}
                        aria-valuenow={previewWidth}
                        aria-valuemin={320}
                        aria-valuemax={1000}
                        onPointerDown={(event) => {
                          previewResize.current = {
                            x: event.clientX,
                            width: previewWidth,
                          };
                          event.currentTarget.setPointerCapture(
                            event.pointerId,
                          );
                        }}
                        onPointerMove={(event) => {
                          if (
                            event.currentTarget.hasPointerCapture(
                              event.pointerId,
                            )
                          )
                            setPreviewWidth(
                              Math.max(
                                320,
                                Math.min(
                                  1000,
                                  previewResize.current.width +
                                    previewResize.current.x -
                                    event.clientX,
                                ),
                              ),
                            );
                        }}
                        onPointerUp={(event) => {
                          if (
                            event.currentTarget.hasPointerCapture(
                              event.pointerId,
                            )
                          )
                            event.currentTarget.releasePointerCapture(
                              event.pointerId,
                            );
                        }}
                        onDoubleClick={() => setPreviewWidth(580)}
                        onKeyDown={(event) => {
                          if (
                            event.key === "ArrowLeft" ||
                            event.key === "ArrowRight"
                          ) {
                            event.preventDefault();
                            setPreviewWidth((old) =>
                              Math.max(
                                320,
                                Math.min(
                                  1000,
                                  old + (event.key === "ArrowLeft" ? 24 : -24),
                                ),
                              ),
                            );
                          }
                        }}
                      />
                      <aside
                        className="lab-preview-grid archive-preview-panel"
                        aria-label="File preview"
                      >
                        <header className="archive-preview-controls">
                          <FileCode size={15} />
                          <div>
                            <strong title={selectedFile}>
                              {selectedFile.split("/").pop()}
                            </strong>
                            <small title={selectedFile}>{selectedFile}</small>
                          </div>
                          <button
                            title="Copy file path"
                            aria-label="Copy file path"
                            onClick={() =>
                              void run(
                                () =>
                                  navigator.clipboard.writeText(selectedFile),
                                "File path copied",
                              )
                            }
                          >
                            <Copy size={14} />
                          </button>
                          <button
                            title="File properties"
                            aria-label="File properties"
                            onClick={() => setPropertiesOpen(true)}
                          >
                            <SlidersHorizontal size={14} />
                          </button>
                          <button
                            aria-label="Close file preview"
                            title="Close preview"
                            onClick={() => {
                              setSelectedFile("");
                              setPreview(null);
                              setBefore(null);
                              requestAnimationFrame(() =>
                                previewOrigin.current?.focus(),
                              );
                            }}
                          >
                            <X size={15} />
                          </button>
                        </header>
                        {tab === "changes" && selectedChange && (
                          <header className="lab-change-navigation">
                            <button
                              aria-label="Previous change"
                              disabled={selectedIndex <= 0}
                              onClick={() => navigateChange(-1)}
                            >
                              <ChevronLeft size={15} />
                            </button>
                            <span title={selectedFile}>{selectedFile}</span>
                            <small>
                              {selectedIndex + 1} / {visibleChanges.length}
                            </small>
                            <button
                              aria-label="Next change"
                              disabled={
                                selectedIndex < 0 ||
                                selectedIndex + 1 >= visibleChanges.length
                              }
                              onClick={() => navigateChange(1)}
                            >
                              <ChevronRight size={15} />
                            </button>
                            <button onClick={() => setPropertiesOpen(true)}>
                              Properties
                            </button>
                          </header>
                        )}
                        {tab === "changes" ? (
                          <ArchiveDiff
                            key={`${compareBefore?.id}:${compareAfter?.id}:${selectedFile}`}
                            before={before}
                            after={preview}
                            beforeLabel={
                              compareBefore
                                ? snapshotBuild(compareBefore)
                                : "Before"
                            }
                            afterLabel={
                              compareAfter
                                ? snapshotBuild(compareAfter)
                                : "After"
                            }
                            status={selectedChange?.status || ""}
                          />
                        ) : (
                          <FileView
                            preview={preview}
                            loading={previewLoading}
                            label="File preview"
                          />
                        )}
                      </aside>
                    </>
                  )}
                </div>
              )}
            </>
          )}
          <footer className="lab-status">
            <span>
              {progress.running ? (
                <LoaderCircle className="spin" size={13} />
              ) : (
                <Check size={13} />
              )}{" "}
              {progress.running
                ? `${progress.phase}${progress.total ? ` · ${progress.done}/${progress.total}` : ""}`
                : busy
                  ? "Working…"
                  : "Local version library"}
              <small title={progress.path}>
                {progress.running ? progress.path : snapshot?.source}
              </small>
            </span>
            {progress.running && (
              <button onClick={() => void run(() => api.CancelBedrockLab())}>
                <Square size={12} />
                Cancel
              </button>
            )}
          </footer>
        </main>
        {propertiesOpen && (
          <aside
            className="lab-properties"
            role="dialog"
            aria-modal="false"
            aria-label="Selection properties"
          >
            <h3>
              Properties
              <button
                ref={propertiesClose}
                aria-label="Close properties"
                onClick={() => setPropertiesOpen(false)}
              >
                <X size={15} />
              </button>
            </h3>
            {file ? (
              <>
                <h4>Selected file</h4>
                <dl>
                  <dt>Path</dt>
                  <dd>{file.path}</dd>
                  <dt>Type</dt>
                  <dd>{file.kind}</dd>
                  <dt>Size</dt>
                  <dd>{labBytes(file.bytes)}</dd>
                  <dt>Origin</dt>
                  <dd>{file.origin || "Source file"}</dd>
                  <dt>SHA-256</dt>
                  <dd>
                    <code>{file.hash}</code>
                  </dd>
                  {file.rawHash && (
                    <>
                      <dt>Compiled original</dt>
                      <dd>
                        <code>{file.rawHash}</code>
                      </dd>
                    </>
                  )}
                </dl>
                {file.issue && <p className="lab-warning">{file.issue}</p>}
                <button
                  disabled={!displayedPreview?.text}
                  onClick={() =>
                    void run(
                      () =>
                        navigator.clipboard.writeText(
                          displayedPreview?.text || "",
                        ),
                      "File contents copied",
                    )
                  }
                >
                  <Copy size={13} />
                  Copy contents
                </button>
                <h4>Identifiers</h4>
                <button
                  disabled={working || !displayedPreview}
                  onClick={() =>
                    void run(async () => {
                      const items = await api.ImportBedrockPack(
                        displayedPreview?.snapshot || selected,
                        file.path,
                      );
                      if (!items.length)
                        throw Error("The pack could not be imported");
                      window.dispatchEvent(
                        new CustomEvent("craftbox:open-content", {
                          detail: {
                            kind: "packs",
                            id: items[0].id,
                            name: items[0].name,
                          },
                        }),
                      );
                    })
                  }
                >
                  <Archive size={13} />
                  Open pack in CraftBox
                </button>
                <div className="lab-identifiers">
                  {(file.identifiers || []).slice(0, 300).map((id) => (
                    <button
                      key={id}
                      onClick={() => {
                        setTab("identifiers");
                        setQuery(id);
                      }}
                    >
                      <code>{id}</code>
                    </button>
                  ))}
                </div>
              </>
            ) : snapshot ? (
              <>
                <h4>{snapshot.name}</h4>
                <dl>
                  <dt>Version</dt>
                  <dd>{snapshot.version || "Unspecified"}</dd>
                  <dt>Channel</dt>
                  <dd>{snapshot.channel || "Local"}</dd>
                  <dt>Files</dt>
                  <dd>{snapshot.count.toLocaleString(formatLocale())}</dd>
                  <dt>Size</dt>
                  <dd>{labBytes(snapshot.bytes)}</dd>
                  <dt>BRArchives</dt>
                  <dd>{snapshot.archives}</dd>
                  <dt>MCB restored at capture</dt>
                  <dd>{snapshot.decoded}</dd>
                  <dt>MCB unresolved at capture</dt>
                  <dd>{snapshot.unresolved}</dd>
                  <dt>Schemas</dt>
                  <dd>{snapshot.schemaSource || "None selected"}</dd>
                </dl>
                <p className="lab-hint">
                  Snapshots preserve compiled originals alongside restored JSON.
                  Export includes a provenance manifest.
                </p>
                {snapshot.parentId && (
                  <p className="lab-hint">
                    Decoded from snapshot <code>{snapshot.parentId}</code>. The
                    original snapshot is retained.
                  </p>
                )}
                <Button
                  variant="outline"
                  disabled={working}
                  onClick={() => setSchemaOpen(true)}
                >
                  <FileCode size={14} />
                  Decode saved snapshot
                </Button>
              </>
            ) : (
              <p className="lab-placeholder">
                Select a snapshot or file to inspect its properties.
              </p>
            )}
          </aside>
        )}
      </div>
      <Dialog open={noticesOpen} onOpenChange={setNoticesOpen}>
        <DialogContent className="lab-notices-dialog">
          <DialogHeader>
            <DialogTitle>Archive sources and licenses</DialogTitle>
            <DialogDescription>
              Archive format references and notices for the native MCB
              implementation.
            </DialogDescription>
          </DialogHeader>
          <div className="studio-dialog-body lab-notices-body">
            <DialogDescription>
              Archive format references and notices for the native MCB
              implementation.
            </DialogDescription>
            <pre>{bedrockLabNotices + "\n\n" + archiveCodecNotices}</pre>
          </div>
          <DialogFooter>
            <Button onClick={() => setNoticesOpen(false)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={schemaOpen} onOpenChange={setSchemaOpen}>
        <DialogContent className="lab-schema-dialog">
          <DialogHeader>
            <DialogTitle>MCB schemas</DialogTitle>
            <DialogDescription>
              Use schemas generated by the BDS version matching your game build.
              CraftBox can download the official Windows server and generate
              them in an isolated folder.
            </DialogDescription>
          </DialogHeader>
          <div className="studio-dialog-body lab-dialog-fields">
            <DialogDescription>
              Use schemas generated by the BDS version matching your game build.
              CraftBox can download the official Windows server and generate
              them in an isolated folder.
            </DialogDescription>
            <label>
              Exact BDS version
              <input
                aria-label="BDS version"
                value={schemaVersion}
                onChange={(e) => setSchemaVersion(e.target.value)}
                placeholder="1.26.52.3"
              />
            </label>
            <label>
              Release channel
              <select
                value={channel}
                onChange={(e) => setChannel(e.target.value)}
              >
                <option value="preview">Preview</option>
                <option value="stable">Stable</option>
              </select>
            </label>
            <Button
              variant="outline"
              disabled={working}
              onClick={() =>
                void run(async () => {
                  const releases = await api.GetBedrockServerReleases();
                  const release = releases.find((r) => r.channel === channel);
                  if (!release)
                    throw Error(
                      "No official BDS release is listed for this channel",
                    );
                  setSchemaVersion(release.version);
                  setNotice(
                    `Latest official ${channel} BDS: ${release.version}. Check that it matches the game data before decoding.`,
                  );
                })
              }
            >
              <RefreshCw size={14} />
              Find latest official version
            </Button>
            <Button
              variant="outline"
              disabled={working || !/^\d+\.\d+\.\d+\.\d+$/.test(schemaVersion)}
              onClick={() =>
                void run(async () => {
                  await api.PrepareBedrockSchemas({
                    version: schemaVersion,
                    channel,
                  });
                  previousProgress.current = true;
                  setProgress((p) => ({
                    ...p,
                    running: true,
                    phase: "Starting BDS download",
                  }));
                })
              }
            >
              <Download size={14} />
              Download BDS and generate schemas
            </Button>
            <small>
              The helper runs without a visible console and stops after
              generation. Logs and download provenance stay in the local
              library.
            </small>
            <h4>Available schema bundles</h4>
            <select
              aria-label="MCB schema bundle"
              value={schemaPath}
              onChange={(e) => setSchemaPath(e.target.value)}
            >
              <option value="">Keep MCB files compiled</option>
              {schemas.map((s) => (
                <option key={s.path} value={s.path}>
                  {s.channel} {s.version} · {s.count} schemas
                </option>
              ))}
              {schemaPath && !schemas.some((s) => s.path === schemaPath) && (
                <option value={schemaPath}>Imported schema folder</option>
              )}
            </select>
            <code>{schemaPath}</code>
            <Button
              variant="outline"
              disabled={working}
              onClick={() => void run(() => chooseFolder("schemas"))}
            >
              <FolderOpen size={14} />
              Use existing schema folder
            </Button>
            <Button
              disabled={
                working ||
                !selected ||
                (!schemaPath && !snapshot?.schemaObjects?.length)
              }
              onClick={() =>
                void run(async () => {
                  await api.RedecodeBedrockSnapshot(selected, schemaPath);
                  previousProgress.current = true;
                  setProgress((p) => ({
                    ...p,
                    running: true,
                    phase: "Restoring saved MCB files",
                    error: "",
                  }));
                  setSchemaOpen(false);
                })
              }
            >
              Decode selected snapshot
            </Button>
            <small>
              Creates a new snapshot from the stored compiled originals. Uses
              the selected schema folder, or embedded schemas when available.
              The original snapshot is retained.
            </small>
            {progress.running && <p role="status">{progress.phase}</p>}
          </div>
          <DialogFooter>
            <Button onClick={() => setSchemaOpen(false)}>Done</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog
        open={!!deleteID}
        onOpenChange={(open) => {
          if (!open) setDeleteID("");
        }}
      >
        <DialogContent tone="confirmation" resizable={false}>
          <DialogHeader>
            <DialogTitle>Delete snapshot?</DialogTitle>
            <DialogDescription>
              {snapshots.find((s) => s.id === deleteID)?.name} will be removed
              from the library. Shared file objects remain available to other
              snapshots.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteID("")}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={working}
              onClick={() =>
                void run(async () => {
                  await api.DeleteBedrockSnapshot(deleteID);
                  setDeleteID("");
                  await refresh();
                })
              }
            >
              Delete snapshot
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
