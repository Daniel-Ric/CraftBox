import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { useState } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { CaptureSessionAction } from "../src/CaptureSessionBar";

afterEach(cleanup);

it("closes after changing the launcher or activating the current choice", async () => {
  const start = vi.fn();
  function Launcher() {
    const [selected, setSelected] = useState("release");
    return (
      <CaptureSessionAction
        page="worlds"
        ready
        running={false}
        stopping={false}
        busy={false}
        onStart={start}
        onStop={vi.fn()}
        flarial={{
          clients: ["release", "beta"],
          selected,
          onChange: setSelected,
        }}
      />
    );
  }
  render(<Launcher />);
  const trigger = screen.getByRole("button", { name: /Minecraft launcher/ });

  fireEvent.keyDown(trigger, { key: "ArrowDown" });
  fireEvent.click(
    await screen.findByRole("menuitemradio", { name: "Flarial Beta" }),
  );
  await waitFor(() =>
    expect(trigger.getAttribute("aria-expanded")).toBe("false"),
  );
  expect(
    screen.getByRole("button", { name: "Start download" }).textContent,
  ).toContain("Flarial Beta");

  fireEvent.keyDown(trigger, { key: "ArrowDown" });
  const selected = await screen.findByRole("menuitemradio", {
    name: "Flarial Beta",
    checked: true,
  });
  fireEvent.keyDown(selected, { key: "Enter" });
  await waitFor(() =>
    expect(trigger.getAttribute("aria-expanded")).toBe("false"),
  );
  expect(start).not.toHaveBeenCalled();
});
