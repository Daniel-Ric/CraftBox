type ErrorRoute = { source: string; destination: string };
type ErrorContext = { operations: string[]; route?: ErrorRoute };

function* errorSeparators(value: string) {
  const brackets: string[] = [];
  const closing: Record<string, string> = { "(": ")", "[": "]", "{": "}" };
  let quote = "";
  for (let index = 0; index < value.length; index++) {
    const character = value[index];
    if (quote) {
      if (character === "\\") index++;
      else if (character === quote) quote = "";
    } else if (
      character === '"' ||
      character === "`" ||
      (character === "'" && (index === 0 || /[\s(=]/.test(value[index - 1])))
    ) {
      quote = character;
    } else if (closing[character]) {
      brackets.push(closing[character]);
    } else if (character === brackets.at(-1)) {
      brackets.pop();
    } else if (
      brackets.length === 0 &&
      character === ":" &&
      value[index + 1] === " "
    ) {
      yield index;
    } else if (brackets.length === 0 && character === "\n") {
      return;
    }
  }
}

function parseContext(
  value: string,
): { operation: string; route?: ErrorRoute } | undefined {
  const transport = value.match(
    /^(.*?)\b(minecraft|nethernet|udp[46]?|tcp[46]?)\s+(.+)$/i,
  );
  if (
    transport &&
    /^(?:dial|receive|send|read(?: packet)?|write(?: packet)?|listen|accept|connect)\s+$/i.test(
      transport[1],
    )
  ) {
    const endpoint = transport[3].split(/\s*->\s*/, 2);
    if (endpoint.length === 2 && endpoint[0] && endpoint[1]) {
      return {
        operation: `${transport[1]}${transport[2]}`,
        route: { source: endpoint[0], destination: endpoint[1] },
      };
    }
    return { operation: value };
  }
  if (
    /^(?:dial|receive|send|read(?: packet)?|write(?: packet)?|listen|accept|connect) (?:minecraft|nethernet|udp[46]?|tcp[46]?)$/i.test(
      value,
    )
  ) {
    return { operation: value };
  }
  if (
    value.length < 200 &&
    /^(?:(?:start|stop) (?:transports?|DTLS|TLS|ICE)\b|(?:open|read|write|stat|mkdir|rename|remove|copy|load|save|decode|encode|parse|lookup|resolve|fetch|request|import|export|Get|Post|Put|Delete|Head)\s+\S)/.test(
      value,
    ) &&
    !/[\r\n]/.test(value)
  ) {
    return { operation: value };
  }
}

function formatJSON(value: string) {
  if (!/^(?:\{|\[)/.test(value)) return;
  try {
    JSON.parse(value);
  } catch {
    return;
  }
  const tokens =
    value.match(/"(?:[^"\\]|\\[\s\S])*"|[{}\[\],:]|[^\s{}\[\],:]+/g) ?? [];
  let indentation = 0;
  const newline = () => "\n" + "  ".repeat(Math.min(indentation, 24));
  return tokens
    .map((token, index) => {
      if (token === "{" || token === "[") {
        indentation++;
        return (
          token +
          (tokens[index + 1] === "}" || tokens[index + 1] === "]"
            ? ""
            : newline())
        );
      }
      if (token === "}" || token === "]") {
        indentation--;
        return (
          (tokens[index - 1] === "{" || tokens[index - 1] === "["
            ? ""
            : newline()) + token
        );
      }
      if (token === ",") return "," + newline();
      return token === ":" ? ": " : token;
    })
    .join("");
}

export function formatTechnicalError(message: string) {
  const text = message.replace(/\r\n?/g, "\n").trim();
  const context: ErrorContext[] = [];
  let causeStart = 0;
  for (const separator of errorSeparators(text)) {
    const parsed = parseContext(text.slice(causeStart, separator).trim());
    if (!parsed) break;
    const previous = context.at(-1);
    if (
      previous?.route &&
      parsed.route &&
      previous.route.source === parsed.route.source &&
      previous.route.destination === parsed.route.destination
    ) {
      previous.operations.push(parsed.operation);
    } else {
      context.push({ operations: [parsed.operation], route: parsed.route });
    }
    causeStart = separator + 2;
  }

  const causeText = text.slice(causeStart).trim();
  const disconnect = /\(disconnect code (-?\d+)\)$/i.exec(causeText);
  const cause = disconnect
    ? causeText.slice(0, disconnect.index).trimEnd()
    : causeText;
  const json = formatJSON(cause);
  return {
    cause: json ?? cause,
    disconnectCode: disconnect?.[1],
    preformatted: json !== undefined || cause.includes("\n"),
    context,
  };
}
