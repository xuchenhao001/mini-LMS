/**
 * Incrementally extracts the `summary` string from a JSON object that is
 * streaming in token chunks, so the UI can render the restatement while the
 * model is still writing. Only the summary is streamed; the full structured
 * result is validated after the response completes.
 */

// Matches the top-level key (preceded by `{` or `,`), not the word "summary"
// appearing inside another string value.
const SUMMARY_KEY = /[{,]\s*"summary"\s*:\s*"/;

interface SummaryExtractor {
  /** Feeds raw model text; returns the newly decoded summary substring. */
  push(chunk: string): string;
}

interface DecodedPrefix {
  value: string;
  complete: boolean;
  invalid: boolean;
}

function decodeJsonStringPrefix(
  text: string,
  start: number,
): DecodedPrefix {
  let value = "";
  let index = start;

  while (index < text.length) {
    const char = text[index];

    if (char === '"') {
      return { value, complete: true, invalid: false };
    }

    if (char === "\\") {
      const escape = text[index + 1];
      if (escape === undefined) {
        return { value, complete: false, invalid: false };
      }
      switch (escape) {
        case '"':
          value += '"';
          index += 2;
          break;
        case "\\":
          value += "\\";
          index += 2;
          break;
        case "/":
          value += "/";
          index += 2;
          break;
        case "b":
          value += "\b";
          index += 2;
          break;
        case "f":
          value += "\f";
          index += 2;
          break;
        case "n":
          value += "\n";
          index += 2;
          break;
        case "r":
          value += "\r";
          index += 2;
          break;
        case "t":
          value += "\t";
          index += 2;
          break;
        case "u": {
          const hex = text.slice(index + 2, index + 6);
          if (hex.length < 4) {
            return { value, complete: false, invalid: false };
          }
          if (!/^[0-9a-fA-F]{4}$/.test(hex)) {
            return { value, complete: false, invalid: true };
          }
          value += String.fromCharCode(Number.parseInt(hex, 16));
          index += 6;
          break;
        }
        default:
          return { value, complete: false, invalid: true };
      }
      continue;
    }

    if (char === "\n" || char === "\r") {
      // Raw control characters are invalid inside a JSON string.
      return { value, complete: false, invalid: true };
    }

    value += char;
    index += 1;
  }

  return { value, complete: false, invalid: false };
}

export function createSummaryExtractor(): SummaryExtractor {
  let buffer = "";
  let startIndex: number | null = null;
  let emitted = 0;
  let finished = false;

  return {
    push(chunk: string): string {
      if (finished || !chunk) return "";
      buffer += chunk;

      if (startIndex === null) {
        const match = SUMMARY_KEY.exec(buffer);
        if (!match) return "";
        startIndex = match.index + match[0].length;
      }

      const { value, complete, invalid } = decodeJsonStringPrefix(
        buffer,
        startIndex,
      );
      if (invalid) {
        finished = true;
        return "";
      }

      let delta = "";
      if (value.length > emitted) {
        delta = value.slice(emitted);
        emitted = value.length;
      }
      if (complete) finished = true;
      return delta;
    },
  };
}
