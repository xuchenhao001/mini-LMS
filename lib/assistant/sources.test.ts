import { describe, expect, it } from "vitest";

import {
  isOfficialDocUrl,
  MAX_CONTEXT_CHUNKS,
  MAX_SOURCES,
  selectSources,
  type RetrievedChunkRow,
} from "@/lib/assistant/sources";

function row(
  overrides: Partial<RetrievedChunkRow> & {
    slug: string;
    chunk_id: string;
    content?: string;
  },
): RetrievedChunkRow {
  const { slug, chunk_id, content, ...rest } = overrides;
  return {
    chunk_id,
    doc_id: `doc-${slug}`,
    slug,
    title: `Title for ${slug}`,
    url: `https://www.vcaa.vic.edu.au/${slug}`,
    source: "VCAA",
    topic: "VCE Mathematics",
    last_reviewed: "2026-12-19",
    content: content ?? `Content for ${chunk_id}`,
    rank: 1,
    ...rest,
  };
}

describe("isOfficialDocUrl", () => {
  it("accepts HTTPS URLs on allowlisted official hosts and their subdomains", () => {
    expect(isOfficialDocUrl("https://www.vcaa.vic.edu.au/x")).toBe(true);
    expect(isOfficialDocUrl("https://vtac.edu.au/atar")).toBe(true);
    expect(isOfficialDocUrl("https://students.unimelb.edu.au/academic-skills")).toBe(true);
    expect(isOfficialDocUrl("https://www.monash.edu/student-academic-success/learnhq")).toBe(true);
    expect(isOfficialDocUrl("https://www.ucat.edu.au/about-ucat-anz/test-format/")).toBe(true);
  });

  it("rejects HTTP, other domains, lookalike domains and malformed URLs", () => {
    expect(isOfficialDocUrl("http://www.vcaa.vic.edu.au/x")).toBe(false);
    expect(isOfficialDocUrl("https://evil.example/vcaa")).toBe(false);
    expect(isOfficialDocUrl("https://vcaa.vic.edu.au.evil.example/x")).toBe(false);
    expect(isOfficialDocUrl("https://notvcaa.vic.edu.au/x")).toBe(false);
    expect(isOfficialDocUrl("javascript:alert(1)")).toBe(false);
    expect(isOfficialDocUrl("not a url")).toBe(false);
  });
});

describe("selectSources", () => {
  it("numbers sources in best-rank order and groups their chunks", () => {
    const selected = selectSources([
      row({ slug: "methods", chunk_id: "m1", content: "Methods chunk one" }),
      row({ slug: "ucat", chunk_id: "u1", url: "https://www.ucat.edu.au/test", content: "UCAT chunk one" }),
      row({ slug: "methods", chunk_id: "m2", content: "Methods chunk two" }),
    ]);

    expect(selected.map((source) => source.citation.number)).toEqual([1, 2]);
    expect(selected[0].citation).toMatchObject({
      number: 1,
      slug: "methods",
      title: "Title for methods",
      lastReviewedAt: "2026-12-19",
    });
    expect(selected[0].chunks).toEqual(["Methods chunk one", "Methods chunk two"]);
    expect(selected[1]).toMatchObject({
      citation: { number: 2, slug: "ucat" },
      chunks: ["UCAT chunk one"],
    });
  });

  it("caps sources at four, chunks per doc at two and total context chunks at six", () => {
    const rows: RetrievedChunkRow[] = [
      row({ slug: "a", chunk_id: "a1" }),
      row({ slug: "a", chunk_id: "a2" }),
      row({ slug: "a", chunk_id: "a3" }),
      row({ slug: "b", chunk_id: "b1" }),
      row({ slug: "b", chunk_id: "b2" }),
      row({ slug: "c", chunk_id: "c1" }),
      row({ slug: "c", chunk_id: "c2" }),
      row({ slug: "d", chunk_id: "d1" }),
      row({ slug: "d", chunk_id: "d2" }),
      row({ slug: "e", chunk_id: "e1" }),
    ];

    const selected = selectSources(rows);

    expect(selected).toHaveLength(MAX_SOURCES);
    expect(selected.map((source) => source.citation.slug)).toEqual([
      "a",
      "b",
      "c",
      "d",
    ]);
    expect(selected.map((source) => source.chunks.length)).toEqual([2, 2, 1, 1]);
    expect(selected.reduce((total, source) => total + source.chunks.length, 0)).toBe(
      MAX_CONTEXT_CHUNKS,
    );
    // The third chunk of the first doc is never included.
    expect(selected[0].chunks).toEqual([
      "Content for a1",
      "Content for a2",
    ]);
  });

  it("drops non-official URLs before numbering", () => {
    const selected = selectSources([
      row({ slug: "fake", chunk_id: "f1", url: "https://evil.example/methods" }),
      row({ slug: "methods", chunk_id: "m1" }),
      row({ slug: "insecure", chunk_id: "i1", url: "http://www.vcaa.vic.edu.au/x" }),
    ]);

    expect(selected.map((source) => source.citation.slug)).toEqual(["methods"]);
    expect(selected[0].citation.number).toBe(1);
  });

  it("drops low-rank noise and rows below the relevance floor", () => {
    const selected = selectSources([
      row({ slug: "methods", chunk_id: "m1", rank: 2.9 }),
      row({ slug: "unrelated", chunk_id: "u1", rank: 0.2 }),
    ]);
    expect(selected.map((source) => source.citation.slug)).toEqual(["methods"]);

    const noiseOnly = selectSources([
      row({ slug: "noise-a", chunk_id: "n1", rank: 0.2 }),
      row({ slug: "noise-b", chunk_id: "n2", rank: 0.1 }),
    ]);
    expect(noiseOnly).toEqual([]);
  });

  it("drops cross-subject matches far below the top rank", () => {
    const selected = selectSources([
      row({ slug: "vce-english-eal", chunk_id: "e1", rank: 3.4 }),
      row({ slug: "vce-mathematical-methods", chunk_id: "m1", rank: 1.5 }),
      row({ slug: "vce-general-mathematics", chunk_id: "m2", rank: 1.2 }),
    ]);
    expect(selected.map((source) => source.citation.slug)).toEqual([
      "vce-english-eal",
    ]);
  });

  it("deduplicates repeated chunk rows and ignores empty input", () => {
    const rows = [
      row({ slug: "methods", chunk_id: "m1" }),
      row({ slug: "methods", chunk_id: "m1" }),
    ];
    expect(selectSources(rows)[0].chunks).toHaveLength(1);
    expect(selectSources([])).toEqual([]);
  });
});
