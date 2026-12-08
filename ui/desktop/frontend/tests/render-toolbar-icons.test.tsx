import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import RenderEditor from "../src/RenderEditor";

afterEach(cleanup);

test("the render toolbar gives view and import actions distinct icons", () => {
  render(<RenderEditor worlds={[]} />);

  for (const [label, icon] of [
    ["Click a block face…", "scan-search"],
    ["3D view", "box"],
    ["2D map", "map"],
    ["Open world file", "file-archive"],
    ["World folder", "folder-open"],
  ]) {
    const button = screen.getByRole("button", { name: label, exact: true });
    expect(button.querySelector("svg")?.classList.contains(`lucide-${icon}`)).toBe(true);
  }
});
