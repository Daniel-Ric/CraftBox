import { fireEvent, render, screen, cleanup } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import VersionDiff, { samplePairs } from "../src/VersionDiff";
import { api } from "../src/bridge";
vi.mock("../src/bridge", () => ({
  api: {
    SampleVersions: vi.fn(),
    CompareSamples: vi.fn(),
    PreviewSample: vi.fn(),
    ExportSampleDiff: vi.fn(),
  },
}));
afterEach(cleanup);
const versions = [
  { name: "v3-preview", sha: "c" },
  { name: "v2", sha: "b" },
  { name: "v1.9", sha: "b" },
  { name: "v1", sha: "a" },
];
it("skips duplicate builds and keeps the release as baseline", () => {
  expect(samplePairs(versions).map((p) => p.pair.map((v) => v.sha))).toEqual([
    ["a", "b"],
    ["b", "c"],
  ]);
});
it("filters by registry ID and loads just the target for an addition", async () => {
  vi.mocked(api.SampleVersions).mockResolvedValue(versions);
  vi.mocked(api.CompareSamples).mockResolvedValue({
    files: [
      { path: "behavior_pack/blocks/foo.json", status: "added" },
      { path: "old.lang", status: "removed" },
    ],
    registries: [{ kind: "blocks", added: ["minecraft:foo"], removed: [] }],
    missing: [],
  });
  vi.mocked(api.PreviewSample).mockResolvedValue({
    file: { path: "behavior_pack/blocks/foo.json", kind: "text" },
    text: "example",
  } as Awaited<ReturnType<typeof api.PreviewSample>>);
  render(<VersionDiff close={() => {}} />);
  fireEvent.click(await screen.findByText("Compare"));
  expect(api.CompareSamples).toHaveBeenCalledWith("a", "b");
  fireEvent.click(await screen.findByLabelText("Find files for minecraft:foo"));
  expect(screen.queryByTitle("old.lang")).toBeNull();
  fireEvent.click(screen.getByTitle("behavior_pack/blocks/foo.json"));
  await screen.findByText("example");
  expect(api.PreviewSample).toHaveBeenCalledTimes(1);
  expect(api.PreviewSample).toHaveBeenCalledWith(
    "b",
    "behavior_pack/blocks/foo.json",
  );
  fireEvent.click(screen.getByLabelText("Swap versions"));
  expect(screen.queryByText("example")).toBeNull();
  fireEvent.click(screen.getByText("Compare"));
  expect(api.CompareSamples).toHaveBeenLastCalledWith("b", "a");
  await screen.findByLabelText("Filter changed paths");
});
