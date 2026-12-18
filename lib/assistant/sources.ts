import type { Citation } from "./types";

/**
 * Server-side citation selection. The model never supplies URLs: it only sees
 * numbered excerpts and the UI renders links from the citations selected here.
 */

export const MAX_SOURCES = 4;
export const MAX_CONTEXT_CHUNKS = 6;
const MAX_CHUNKS_PER_DOC = 2;
/**
 * Rows below this share of the best rank (or below 0.5) are noise. The OR
 * query matches generic words, so a brief about one subject can surface
 * unrelated subjects at roughly a third of the top score.
 */
const MIN_RELATIVE_RANK = 0.55;
const MIN_ABSOLUTE_RANK = 0.5;

/** Official publishers the knowledge base is allowed to link to. */
const OFFICIAL_DOC_HOSTS = [
  "vcaa.vic.edu.au",
  "ucat.edu.au",
  "vtac.edu.au",
  "australiancurriculum.edu.au",
  "unimelb.edu.au",
  "monash.edu",
  "deakin.edu.au",
] as const;

export interface RetrievedChunkRow {
  chunk_id: string;
  doc_id: string;
  slug: string;
  title: string;
  url: string;
  source: string;
  topic: string;
  last_reviewed: string;
  content: string;
  rank: number;
}

export interface SelectedSource {
  citation: Citation;
  chunks: string[];
}

/** True only for HTTPS URLs on an allowlisted official publisher host. */
export function isOfficialDocUrl(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:") return false;

  const host = parsed.hostname.toLowerCase();
  return OFFICIAL_DOC_HOSTS.some(
    (allowed) => host === allowed || host.endsWith(`.${allowed}`),
  );
}

/**
 * Groups ranked chunk rows into at most `MAX_SOURCES` sources (in best-rank
 * order), keeps up to two chunks per source and at most `MAX_CONTEXT_CHUNKS`
 * chunks overall (round-robin so every source contributes context), drops
 * non-official URLs and assigns 1-based citation numbers.
 */
export function selectSources(rows: RetrievedChunkRow[]): SelectedSource[] {
  const officialRows = rows.filter((row) => isOfficialDocUrl(row.url));
  const topRank = officialRows.reduce(
    (highest, row) => Math.max(highest, row.rank),
    0,
  );
  const minRank = Math.max(MIN_ABSOLUTE_RANK, topRank * MIN_RELATIVE_RANK);

  const docs = new Map<
    string,
    {
      citation: Omit<Citation, "number">;
      chunks: string[];
      seenChunks: Set<string>;
    }
  >();

  for (const row of officialRows) {
    if (row.rank < minRank) continue;

    let doc = docs.get(row.slug);
    if (!doc) {
      if (docs.size >= MAX_SOURCES) continue;
      doc = {
        citation: {
          slug: row.slug,
          title: row.title,
          url: row.url,
          source: row.source,
          topic: row.topic,
          lastReviewedAt: row.last_reviewed,
        },
        chunks: [],
        seenChunks: new Set<string>(),
      };
      docs.set(row.slug, doc);
    }

    if (doc.seenChunks.has(row.chunk_id)) continue;
    if (doc.chunks.length >= MAX_CHUNKS_PER_DOC) continue;
    doc.seenChunks.add(row.chunk_id);
    doc.chunks.push(row.content);
  }

  const ordered = [...docs.values()];
  const selected: SelectedSource[] = ordered.map((doc, index) => ({
    citation: { number: index + 1, ...doc.citation },
    chunks: [],
  }));

  let totalChunks = 0;
  for (
    let round = 0;
    round < MAX_CHUNKS_PER_DOC && totalChunks < MAX_CONTEXT_CHUNKS;
    round += 1
  ) {
    for (let index = 0; index < ordered.length; index += 1) {
      if (totalChunks >= MAX_CONTEXT_CHUNKS) break;
      const chunk = ordered[index].chunks[round];
      if (chunk === undefined) continue;
      selected[index].chunks.push(chunk);
      totalChunks += 1;
    }
  }

  return selected.filter((source) => source.chunks.length > 0);
}
