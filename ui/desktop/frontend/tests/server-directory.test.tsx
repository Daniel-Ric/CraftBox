import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import SourcePicker from "../src/SourcePicker";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function picker(directory: () => Promise<unknown>, counts: () => Promise<unknown> = async () => ({ abc: 123 })) {
  const select = vi.fn();
  const address = "example.test:19132";
  vi.stubGlobal("go", { desktop: { App: {
    GetServerDirectory: directory,
    GetSourcePlayerCounts: counts,
    ListSources: vi.fn(async () => [{ id: "original", name: "Old title", address,
      experienceId: "abc", available: true }, { id: "events", onDemand: true, name: "Adventure", available: true }]),
    InspectSource: async () => ({ reachable: true, players: 2, maxPlayers: 8 }),
    GetServerPage: async () => ({ news: { title: "Winter news" } }),
  } } });
  render(<SourcePicker open initialKind="featured" loggedIn onOpenChange={vi.fn()}
    onSignIn={vi.fn()} onSelect={select} />);
  return { select, address };
}

it("keeps the original connection and published count when showing Bedrock details", async () => {
  const { select, address } = picker(async () => ({
    abc: { name: "New title", creator: "Test studio", motd: "Winter", layout: "page", sections: ["Season"] },
  }));
  fireEvent.click(await screen.findByRole("button", { name: /^New title/ }));
  expect(screen.queryByRole("button", { name: "Season" })).toBeNull();
  const news = await screen.findByText("News");
  expect(news.closest("details")?.open).toBe(false);
  expect(screen.queryByText("Winter news")).toBeNull();
  fireEvent.click(news);
  await screen.findByText("Winter news");
  expect(screen.getAllByText("123").length).toBeGreaterThan(0);
  fireEvent.click(screen.getByRole("button", { name: "Use source" }));
  expect(select).toHaveBeenCalledWith(expect.objectContaining({ id: "original", address, name: "New title" }));
});

it("shows both lists from one catalog while counts are pending", async () => {
  picker(async () => ({}), () => new Promise(() => {}));
  await screen.findByText("Old title");
  expect(screen.queryByText("Adventure")).toBeNull();
  fireEvent.click(screen.getByRole("tab", { name: "Experiences" }));
  await screen.findByText("Adventure");
  expect(screen.queryByText("Old title")).toBeNull();
  expect(window.go?.desktop.App.ListSources).toHaveBeenCalledTimes(1);
});

it("retains catalog sources when the layout service is offline", async () => {
  const { select, address } = picker(async () => { throw Error("offline"); });
  fireEvent.click(await screen.findByText("Old title"));
  fireEvent.click(screen.getByRole("button", { name: "Use source" }));
  expect(select).toHaveBeenCalledWith(expect.objectContaining({ address }));
});

it("recovers artwork after a failed first layout request without reopening the picker", async () => {
  const directory = vi.fn().mockRejectedValueOnce(Error("timeout")).mockResolvedValueOnce({
    abc: { name: "Winter event", image: "/server-art/public/a/images/cover.png" },
  });
  picker(directory);
  await screen.findByText("Old title");
  const row = await screen.findByRole("button", { name: /^Winter event/ }, { timeout: 3000 });
  expect(row.querySelector("img")?.getAttribute("src")).toBe("/server-art/public/a/images/cover.png");
  expect(directory).toHaveBeenCalledTimes(2);
});
