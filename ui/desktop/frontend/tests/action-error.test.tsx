import { expect, it } from "vitest";
import {
  actionErrorSummary,
  connectionErrorPresentation,
} from "../src/action-error";
import { formatTechnicalError } from "../src/technical-error";

it("explains DTLS profile negotiation without exposing transport jargon as the summary", () => {
  const result = actionErrorSummary(
    "start transports: start DTLS: DTLS Handshake completed and no SRTP Protection Profile was chosen",
  );
  expect(result).toContain("security");
  expect(result).not.toContain("SRTP Protection Profile");
});

it("surfaces the server's message and combines adjacent operations on the same route", () => {
  const source =
    "4190997068058467 (13574787634853698482) (udp4 host 192.0.2.1:64423 (resolved: 192.0.2.1:64423))";
  const destination =
    "http://example.test:19132 (13574787634853698482) (udp4 host 198.51.100.1:19133 (resolved: 198.51.100.1:19133))";
  const route = `${source}->${destination}`;
  const result = connectionErrorPresentation(
    `dial minecraft ${route}: receive minecraft ${route}: Server is updating. Reconnect in a moment. (disconnect code 0)`,
  );
  expect(result.summary).toBe("Server is updating. Reconnect in a moment.");
  expect(result.technical.disconnectCode).toBe("0");
  expect(result.technical.context).toEqual([
    {
      operations: ["dial minecraft", "receive minecraft"],
      route: { source, destination },
    },
  ]);
});

it("keeps paths, IPv6 routes and natural colons intact", () => {
  const file = 'open "D:\\Worlds\\sample: test.mcworld"';
  const result = formatTechnicalError(
    `${file}: dial tcp [::1]:5012->[2001:db8::1]:19132: Failure: use a different address`,
  );
  expect(result.cause).toBe("Failure: use a different address");
  expect(result.context).toEqual([
    { operations: [file] },
    {
      operations: ["dial tcp"],
      route: { source: "[::1]:5012", destination: "[2001:db8::1]:19132" },
    },
  ]);
});

it("formats compact JSON without rounding IDs or removing repeated fields", () => {
  const message =
    '{"id":13574787634853698482,"id":2,"note":"retry: later","values":[]}';
  const result = connectionErrorPresentation(message);
  expect(result.summary).not.toBe(message);
  expect(result.technical.preformatted).toBe(true);
  expect(result.technical.cause).toBe(
    '{\n  "id": 13574787634853698482,\n  "id": 2,\n  "note": "retry: later",\n  "values": []\n}',
  );
});

it("retains unexpected messages and the line breaks in stack traces", () => {
  const message =
    "Component XYZ: unexpected failure\r\n\tat extension (file:///example.js:10:2)";
  const result = formatTechnicalError(message);
  expect(result.context).toEqual([]);
  expect(result.cause).toBe(message.replace("\r\n", "\n"));
  expect(result.preformatted).toBe(true);
});

it("explains a server kick even when its packet had no message", () => {
  const result = actionErrorSummary(
    "read packet minecraft remote: receive minecraft remote: The server removed you from the world. No reason was provided (disconnect code 55)",
  );
  expect(result).toContain("removed you");
  expect(result).toContain("no reason");
  expect(result).not.toContain("read packet");
});
