import { StringDecoder } from "node:string_decoder";

/**
 * Streaming RFC 4180 CSV parser. Quoted fields may contain commas, doubled
 * quotes ("") and newlines. Yields one array of fields per record.
 */
export async function* csvRows(
  stream: AsyncIterable<Buffer | string>,
): AsyncGenerator<string[]> {
  const decoder = new StringDecoder("utf8");
  let field = "";
  let row: string[] = [];
  let quoted = false;
  // A quote at the end of a chunk: closing quote or the first half of "".
  let pendingQuote = false;

  for await (const chunk of stream) {
    const text = typeof chunk === "string" ? chunk : decoder.write(chunk);
    let i = 0;
    if (pendingQuote && text.length > 0) {
      pendingQuote = false;
      if (text.charCodeAt(0) === 34) {
        field += '"';
        i = 1;
      } else {
        quoted = false;
      }
    }
    while (i < text.length) {
      if (quoted) {
        const quote = text.indexOf('"', i);
        if (quote === -1) {
          field += text.slice(i);
          break;
        }
        field += text.slice(i, quote);
        if (quote + 1 === text.length) {
          pendingQuote = true;
          break;
        }
        if (text.charCodeAt(quote + 1) === 34) {
          field += '"';
          i = quote + 2;
        } else {
          quoted = false;
          i = quote + 1;
        }
        continue;
      }
      const c = text.charCodeAt(i);
      if (c === 34) quoted = true;
      else if (c === 44) {
        row.push(field);
        field = "";
      } else if (c === 10) {
        row.push(field);
        yield row;
        row = [];
        field = "";
      } else if (c !== 13) field += text[i];
      i++;
    }
  }
  if (field || row.length) yield [...row, field];
}

/** Maps a header row to column indexes; throws if a column is missing. */
export function columnIndex<T extends string>(
  header: string[],
  names: readonly T[],
): Record<T, number> {
  const index = {} as Record<T, number>;
  for (const name of names) {
    const at = header.indexOf(name);
    if (at < 0) throw new Error(`CSV column "${name}" not found`);
    index[name] = at;
  }
  return index;
}
