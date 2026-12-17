import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeftRight,
  ChevronLeft,
  Copy,
  Download,
  Folder,
  LoaderCircle,
  Search,
} from "lucide-react";
import { api } from "./bridge";
import ArchiveDiff from "./ArchiveDiff";
import type { LabPreview } from "./bedrock-lab-model";
import "./version-diff.css";

type Version = Awaited<ReturnType<typeof api.SampleVersions>>[number];
type Report = Awaited<ReturnType<typeof api.CompareSamples>>;
type Pair = [Version, Version];
const marks: Record<string, string> = {
  added: "+",
  removed: "−",
  changed: "~",
  reformatted: "≈",
};
export function samplePairs(versions: Version[]) {
  const stable = versions.filter((v) => !v.name.endsWith("-preview"));
  const preview = versions.filter((v) => v.name.endsWith("-preview"));
  const pairs: { label: string; pair: Pair }[] = [];
  function add(label: string, a?: Version, b?: Version) {
    if (a && b && a.sha !== b.sha) pairs.push({ label, pair: [a, b] });
  }
  add(
    "Latest release",
    stable.find((v) => v.sha !== stable[0].sha),
    stable[0],
  );
  add(
    "Latest preview",
    preview.find((v) => v.sha !== preview[0].sha),
    preview[0],
  );
  if (versions[0] === preview[0])
    add("Preview vs release", stable[0], preview[0]);
  return pairs;
}

export default function VersionDiff({ close }: { close: () => void }) {
  const [versions, setVersions] = useState<Version[]>([]);
  const [pair, setPair] = useState<Pair>();
  const [report, setReport] = useState<Report>();
  const [busy, setBusy] = useState("Reading Mojang releases…");
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const pairs = samplePairs(versions);
  useEffect(() => {
    let active = true;
    setError("");
    setBusy("Reading Mojang releases…");
    api
      .SampleVersions()
      .then((v) => {
        if (!active) return;
        const initial = samplePairs(v)[0]?.pair;
        if (!initial) throw Error("No comparable versions found.");
        setVersions(v);
        setPair(initial);
      })
      .catch((e) => {
        if (active) setError(String(e));
      })
      .finally(() => {
        if (active) setBusy("");
      });
    return () => {
      active = false;
    };
  }, [reload]);
  function select(p: Pair) {
    setPair(p);
    setReport(undefined);
    setError("");
  }
  async function compare(p: Pair) {
    select(p);
    setBusy("Loading archives and comparing files…");
    try {
      setReport(await api.CompareSamples(p[0].sha, p[1].sha));
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy("");
    }
  }
  return (
    <section
      className="lab-workspace archive-workspace version-diff"
      aria-label="Version diff"
    >
      <header className="vd-bar">
        <button onClick={close}>
          <ChevronLeft size={15} /> Archive
        </button>
        <strong>Version diff</strong>
        <small>Mojang / bedrock-samples</small>
      </header>
      {pair && (
        <>
          <div className="vd-pairs">
            {pairs.map(({ label, pair: p }) => (
              <button
                key={label}
                disabled={!!busy}
                aria-pressed={p.every((v, i) => v === pair[i])}
                onClick={() => void compare(p)}
              >
                <b>{label}</b>
                <small>
                  {p[0].name} → {p[1].name}
                </small>
              </button>
            ))}
          </div>
          <div className="vd-bar">
            {pair.map((v, i) => (
              <div className="vd-select" key={i}>
                {i === 1 && (
                  <button
                    disabled={!!busy}
                    aria-label="Swap versions"
                    onClick={() => select([pair[1], pair[0]])}
                  >
                    <ArrowLeftRight size={15} />
                  </button>
                )}
                <label>
                  {i ? "To" : "From"}
                  <select
                    disabled={!!busy}
                    value={v.name}
                    onChange={(e) => {
                      const pick = versions.find(
                        (x) => x.name === e.target.value,
                      )!;
                      select(i ? [pair[0], pick] : [pick, pair[1]]);
                    }}
                  >
                    {["Release", "Preview"].map((channel) => (
                      <optgroup key={channel} label={channel}>
                        {versions
                          .filter(
                            (x) =>
                              x.name.endsWith("-preview") ===
                              (channel === "Preview"),
                          )
                          .map((x) => (
                            <option key={x.name}>{x.name}</option>
                          ))}
                      </optgroup>
                    ))}
                  </select>
                </label>
              </div>
            ))}
            <button
              className="vd-run"
              disabled={!!busy || pair[0].sha === pair[1].sha}
              onClick={() => void compare(pair)}
            >
              Compare
            </button>
          </div>
        </>
      )}
      {busy && (
        <div className="vd-bar" role="status">
          <LoaderCircle className="spin" size={16} />
          {busy}
        </div>
      )}
      {error && (
        <div className="vd-bar lab-warning" role="alert">
          {error}
          {!pair && (
            <button onClick={() => setReload(reload + 1)}>Retry</button>
          )}
        </div>
      )}
      {pair && !report && !busy && (
        <div className="vd-intro">
          <ArrowLeftRight size={25} />
          <h3>
            {pair[0].sha === pair[1].sha
              ? "Both tags point to the same revision"
              : "Compare two Bedrock versions"}
          </h3>
          <p>
            Choose a shortcut or select two builds to see changes to IDs and
            files.
          </p>
          <small>
            First use downloads both archives from GitHub. Each can exceed 150
            MB. CraftBox caches them locally.
          </small>
        </div>
      )}
      {report && pair && <Results report={report} pair={pair} />}
    </section>
  );
}

function Results({ report, pair }: { report: Report; pair: Pair }) {
  const [status, setStatus] = useState("");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Report["files"][number]>();
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const ids = report.registries.flatMap((r) => r.added);
  const removed = report.registries.flatMap((r) => r.removed);
  const counts = useMemo(() => {
    const n: Record<string, number> = {};
    for (const f of report.files) n[f.status] = (n[f.status] || 0) + 1;
    return n;
  }, [report]);
  const files = useMemo(
    () =>
      report.files.filter(
        (f) =>
          (!status || f.status === status) &&
          f.path.toLowerCase().includes(query.trim().toLowerCase()),
      ),
    [status, query, report],
  );
  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setMessage("Copied to clipboard");
    } catch (e) {
      setMessage(String(e));
    }
  }
  async function save(scope: string) {
    setSaving(true);
    setMessage("Preparing ZIP…");
    try {
      const p = await api.ExportSampleDiff(pair[0].sha, pair[1].sha, scope);
      setMessage(p ? "Saved " + p : "");
    } catch (e) {
      setMessage(String(e));
    } finally {
      setSaving(false);
    }
  }
  return (
    <>
      <div className="vd-bar vd-stats">
        {["", ...Object.keys(marks)].map((k) => (
          <button
            key={k}
            data-state={k}
            aria-pressed={status === k}
            onClick={() => setStatus(status === k ? "" : k)}
          >
            <b>{k ? counts[k] || 0 : report.files.length}</b> {k || "All files"}
          </button>
        ))}
        <div className="vd-export">
          <Download size={14} />
          ZIP
          {["all", "changed", "added"].map((k) => {
            const n =
              k === "all"
                ? (counts.added || 0) + (counts.changed || 0)
                : counts[k];
            return (
              !!n && (
                <button key={k} disabled={saving} onClick={() => void save(k)}>
                  {k === "all" ? "Changed + added" : k} ({n})
                </button>
              )
            );
          })}
        </div>
      </div>
      <details
        className="vd-ids"
        open={
          ids.length + removed.length > 0 && ids.length + removed.length <= 12
        }
      >
        <summary>
          Registry IDs　<span className="lab-added">+{ids.length} new</span>　
          <span className="lab-removed">−{removed.length} removed</span>
          {report.missing.length > 0 &&
            " · " + report.missing.length + " unavailable"}
        </summary>
        {!!ids.length && (
          <button onClick={() => void copy(ids.join("\n"))}>
            <Copy size={13} />
            Copy all new IDs
          </button>
        )}
        {!!report.missing.length && (
          <p>Unavailable in one or both builds — {report.missing.join(", ")}</p>
        )}
        {report.registries.map((r) => (
          <div key={r.kind} className="vd-group">
            <b>{r.kind.replaceAll("-", " ")}</b>
            {(["added", "removed"] as const).map((k) =>
              r[k].map((id) => (
                <span data-state={k} key={k + id}>
                  <button title="Copy ID" onClick={() => void copy(id)}>
                    {marks[k]} {id}
                  </button>
                  <button
                    aria-label={"Find files for " + id}
                    onClick={() => {
                      setStatus("");
                      setQuery(id.split(":").at(-1)!);
                      setSelected(undefined);
                    }}
                  >
                    <Search size={12} />
                  </button>
                </span>
              )),
            )}
          </div>
        ))}
      </details>
      {message && (
        <div className="vd-bar" role="status">
          {message}
          <button onClick={() => setMessage("")}>Dismiss</button>
        </div>
      )}
      <div className="vd-body">
        <aside>
          <div className="vd-search">
            <input
              type="search"
              aria-label="Filter changed paths"
              placeholder="Filter paths…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <small>{files.length}</small>
          </div>
          <div className="vd-tree">
            {files.length ? (
              <Tree
                files={files}
                prefix=""
                selected={selected?.path}
                pick={setSelected}
                expand={!!query}
              />
            ) : (
              <p>
                {report.files.length
                  ? "No matching paths."
                  : "No file changes."}
              </p>
            )}
          </div>
        </aside>
        <main>
          {selected ? (
            <FileDiff key={selected.path} file={selected} pair={pair} />
          ) : (
            <div className="vd-intro">
              <Folder size={24} />
              <p>Select a file to compare versions.</p>
            </div>
          )}
        </main>
      </div>
    </>
  );
}

function Tree({
  files,
  prefix,
  selected,
  pick,
  expand,
}: {
  files: Report["files"];
  prefix: string;
  selected?: string;
  pick: (f: Report["files"][number]) => void;
  expand: boolean;
}) {
  const [opened, setOpened] = useState<string[]>([]);
  const dirs = new Map<string, Report["files"]>();
  const leaves: Report["files"] = [];
  for (const f of files) {
    const rest = f.path.slice(prefix.length),
      i = rest.indexOf("/");
    if (i < 0) {
      leaves.push(f);
      continue;
    }
    const name = rest.slice(0, i);
    if (!dirs.has(name)) dirs.set(name, []);
    dirs.get(name)!.push(f);
  }
  return (
    <>
      {[...dirs].map(([name, group]) => {
        const open = opened.includes(name) !== expand;
        return (
          <div key={name}>
            <button
              aria-expanded={open}
              onClick={() =>
                setOpened(
                  opened.includes(name)
                    ? opened.filter((n) => n !== name)
                    : [...opened, name],
                )
              }
            >
              <Folder size={13} />
              {name}
              <small>{group.length}</small>
            </button>
            {open && (
              <div className="vd-branch">
                <Tree
                  files={group}
                  prefix={prefix + name + "/"}
                  selected={selected}
                  pick={pick}
                  expand={expand}
                />
              </div>
            )}
          </div>
        );
      })}
      {leaves.map((f) => (
        <button
          key={f.path}
          title={f.path}
          aria-pressed={selected === f.path}
          onClick={() => pick(f)}
        >
          <b data-state={f.status}>{marks[f.status]}</b>
          {f.path.slice(prefix.length)}
        </button>
      ))}
    </>
  );
}

function FileDiff({
  file,
  pair,
}: {
  file: Report["files"][number];
  pair: Pair;
}) {
  const [saved, setSaved] = useState("");
  const [data, setData] = useState<(LabPreview | null)[]>();
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    Promise.all(
      pair.map((v, i) =>
        file.status === (i ? "removed" : "added")
          ? null
          : api.PreviewSample(v.sha, file.path),
      ),
    )
      .then((d) => {
        if (active) setData(d);
      })
      .catch((e) => {
        if (active) setError(String(e));
      });
    return () => {
      active = false;
    };
  }, [file, pair]);
  return (
    <>
      <div className="vd-bar">
        <code>{file.path}</code>
        {data?.map(
          (preview, i) =>
            preview && (
              <button
                key={i}
                onClick={() =>
                  void api
                    .ExportSampleFile(pair[i].sha, file.path)
                    .then((p) => setSaved(p ? "Saved " + p : ""))
                    .catch((e) => setSaved(String(e)))
                }
              >
                <Download size={13} />
                {pair[i].name}
              </button>
            ),
        )}
        {saved && <small role="status">{saved}</small>}
      </div>
      {data ? (
        <ArchiveDiff
          before={data[0]}
          after={data[1]}
          beforeLabel={pair[0].name}
          afterLabel={pair[1].name}
          status={file.status}
          initialMode="unified"
        />
      ) : (
        <p role="status">{error || "Loading file…"}</p>
      )}
    </>
  );
}
