/**
 * The divisions of a bill's reading — its Parts, Schedules and the landmarks around them — for
 * the Contents panel beside the text.
 *
 * The pipeline writes every division heading as a level-2 markdown heading, and a heading the
 * paper set over two or three lines arrives as two or three consecutive headings:
 * `## PART III` / `## OFFENCES RELATING TO … AND` / `## AVAILABILITY OF …`. One division is
 * therefore one *run* of consecutive top-level headings, and the run is what gets an anchor.
 *
 * A bill prints its Parts more than once — in the arrangement of clauses, in the body, and again
 * in the explanatory statement — so the Parts are listed only under the landmark that holds most
 * of the text, which is the body of the bill. The other landmarks are listed without them.
 *
 * The same function finds the divisions for the panel (`readDivisions`, on a separate parse) and
 * anchors them in the rendered reading (`remarkDivisions`, inside react-markdown's own parse).
 * Both see the same text through the same parser, so the n-th division is the same in both.
 */
import type { Heading, Root, RootContent } from "mdast";
import { toString } from "mdast-util-to-string";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";

export interface Part {
  id: string;
  /** "Part III", "Bahagian III", "Chapter 2". */
  number: string;
  /** The division's own title, in sentence case; empty when the paper printed none. */
  title: string;
}

export interface Landmark {
  id: string;
  label: string;
  parts: Part[];
}

interface Run {
  id: string;
  headings: Heading[];
  lines: string[];
  /** Character offset in the markdown where the run starts, to measure what follows it. */
  start: number;
}

const DIVISION = /^(part|bahagian|chapter|bab)\s+([ivxlcdm]+|\d+[a-z]?)\b\.?\s*(.*)$/i;

/** Names that keep their capital when a heading set in capitals is brought to sentence case. */
const PROPER = new Set([
  "malaysia",
  "malaysian",
  "parliament",
  "parlimen",
  "persekutuan",
  "sabah",
  "sarawak",
  "labuan",
  "putrajaya",
  "kuala",
  "lumpur",
  "islam",
  "agong",
]);

/** A heading the paper set in capitals, in sentence case; mixed-case text is left as written. */
export function sentenceCase(text: string): string {
  const trimmed = text.trim();
  if (/[a-z]/.test(trimmed)) return trimmed;
  const lower = trimmed
    .toLowerCase()
    .replace(/\p{L}+/gu, (word) =>
      PROPER.has(word) ? word.charAt(0).toUpperCase() + word.slice(1) : word,
    );
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

function runs(tree: Root): Run[] {
  const found: Run[] = [];
  let current: Run | null = null;
  const children: RootContent[] = tree.children;
  for (const node of children) {
    // Page and marginal notes are HTML comments between headings; they do not break a run.
    if (node.type === "html") continue;
    if (node.type === "heading" && node.depth <= 2) {
      const line = toString(node).trim();
      // A division number always opens a division of its own, even straight after the cover's
      // capitals or the "ARRANGEMENT OF CLAUSES" line it would otherwise run on from.
      if (current && current.lines.length > 0 && DIVISION.test(line)) current = null;
      if (!current) {
        current = {
          id: `division-${found.length + 1}`,
          headings: [],
          lines: [],
          start: node.position?.start.offset ?? 0,
        };
        found.push(current);
      }
      current.headings.push(node);
      if (line) current.lines.push(line);
      continue;
    }
    current = null;
  }
  return found;
}

/** A remark plugin that gives the first heading of every division its anchor. */
export function remarkDivisions() {
  return (tree: Root) => {
    for (const run of runs(tree)) {
      const first = run.headings[0];
      if (!first) continue;
      first.data = { ...first.data, hProperties: { ...first.data?.hProperties, id: run.id } };
    }
  };
}

function asPart(run: Run): Part | null {
  const [first = "", ...rest] = run.lines;
  const match = DIVISION.exec(first);
  if (!match) return null;
  const [, word = "", numeral = "", trailing = ""] = match;
  const number = `${word.charAt(0).toUpperCase()}${word.slice(1).toLowerCase()} ${numeral.toUpperCase()}`;
  const title = sentenceCase([trailing, ...rest].filter(Boolean).join(" "));
  return { id: run.id, number, title };
}

/** The Contents of one reading: its landmarks in order, with the body's Parts under it. */
export function readDivisions(markdown: string): Landmark[] {
  const tree = unified().use(remarkParse).use(remarkGfm).parse(markdown);
  const all = runs(tree);
  const landmarks: (Landmark & { size: number })[] = [];

  all.forEach((run, index) => {
    const end = all[index + 1]?.start ?? markdown.length;
    const part = asPart(run);
    if (part) {
      let owner = landmarks.at(-1);
      // Parts before any landmark open a bill whose reading starts straight into its body; a Part
      // number seen twice under one landmark is the body starting after the arrangement of
      // clauses with no landmark between them, as the Malay readings print it.
      if (!owner || owner.parts.some((existing) => existing.number === part.number)) {
        owner = { id: run.id, label: "", parts: [], size: 0 };
        landmarks.push(owner);
      }
      owner.parts.push(part);
      owner.size += end - run.start;
      return;
    }
    // A landmark is named by its last line: the cover's run is the bill's title followed by
    // "ARRANGEMENT OF CLAUSES", and the arrangement is what the reader is looking for there.
    const label = sentenceCase(run.lines.at(-1) ?? "");
    // A heading repeated as a landmark (a cover title printed on every page) is listed once.
    if (!label || landmarks.some((seen) => seen.label.toLowerCase() === label.toLowerCase())) {
      const owner = landmarks.at(-1);
      if (owner) owner.size += end - run.start;
      return;
    }
    landmarks.push({ id: run.id, label, parts: [], size: end - run.start });
  });

  const body = landmarks.reduce<(typeof landmarks)[number] | null>(
    (largest, landmark) =>
      landmark.parts.length > 1 && (!largest || landmark.size > largest.size) ? landmark : largest,
    null,
  );

  return landmarks
    .map((landmark) => ({
      id: landmark.id,
      label: landmark.label,
      parts: landmark === body ? landmark.parts : [],
    }))
    .filter((landmark) => landmark.label || landmark.parts.length > 0);
}
