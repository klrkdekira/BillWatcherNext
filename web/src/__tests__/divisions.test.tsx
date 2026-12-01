/**
 * The Contents panel: one entry per division of the reading, with the body's Parts under it.
 */
import { render } from "@testing-library/react";
import { createElement } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { describe, expect, it } from "vitest";

import { readDivisions, remarkDivisions, sentenceCase } from "../divisions";

const BILL = `## CYBERCRIMES BILL 2026

## ARRANGEMENT OF CLAUSES

## PART I

## PRELIMINARY

1. Short title and commencement

## PART II

## COMMITTEE ON COMBATING

<!-- page 2 -->

## CYBERCRIMES

4. Establishment of Committee

## A BILL

intituled An Act to provide for offences relating to cybercrimes.

## PART I

## PRELIMINARY

### Short title and commencement

1. (1) This Act may be cited as the Cybercrimes Act 2026, and it is the body of the bill.

(2) This Act comes into operation on a date to be appointed by the Minister.

## PART II

## COMMITTEE ON COMBATING CYBERCRIMES

### Establishment of Committee

4. (1) A committee to be known as the Committee on Combating Cybercrimes is established.

## EXPLANATORY STATEMENT

## PART I

2. Part I deals with preliminary matters.
`;

describe("the divisions of a reading", () => {
  it("lists the landmarks, with the Parts only under the body of the bill", () => {
    const contents = readDivisions(BILL);
    expect(contents.map((landmark) => landmark.label)).toEqual([
      "Arrangement of clauses",
      "A bill",
      "Explanatory statement",
    ]);
    expect(contents[1]?.parts).toEqual([
      { id: expect.any(String), number: "Part I", title: "Preliminary" },
      { id: expect.any(String), number: "Part II", title: "Committee on combating cybercrimes" },
    ]);
    expect(contents[0]?.parts).toEqual([]);
  });

  it("joins a division heading the paper broke over several lines, across a page note", () => {
    const body = [
      "## PART I\n\n## PRELIMINARY\n\nSome text.",
      "## PART II\n\n## COMMITTEE ON COMBATING\n\n<!-- page 2 -->\n\n## CYBERCRIMES\n\nMore text.",
    ].join("\n\n");
    const [only] = readDivisions(body);
    expect(only?.parts.map((part) => part.title)).toEqual([
      "Preliminary",
      "Committee on combating cybercrimes",
    ]);
  });

  it("anchors the rendered reading at the same divisions the Contents lists", () => {
    const { container } = render(
      createElement(
        Markdown,
        { remarkPlugins: [remarkGfm, remarkDivisions], skipHtml: true },
        BILL,
      ),
    );
    const anchored = [...container.querySelectorAll("[id]")].map((node) => node.id);
    const listed = readDivisions(BILL).flatMap((landmark) => [
      ...(landmark.label ? [landmark.id] : []),
      ...landmark.parts.map((part) => part.id),
    ]);
    for (const id of listed) expect(anchored).toContain(id);
    expect(container.querySelector(`#${listed[1]}`)?.textContent).toBe("A BILL");
  });

  it("finds the body after the arrangement when no landmark separates them", () => {
    const malay = BILL.replace("## A BILL\n\nintituled", "Suatu Akta");
    const contents = readDivisions(malay);
    const body = contents.find((landmark) => landmark.parts.length > 0);
    expect(body?.label).toBe("");
    expect(body?.parts.map((part) => part.number)).toEqual(["Part I", "Part II"]);
  });

  it("brings capitals to sentence case, keeping proper names and mixed-case text", () => {
    expect(sentenceCase("OFFENCES OUTSIDE MALAYSIA")).toBe("Offences outside Malaysia");
    expect(sentenceCase("Part VIII")).toBe("Part VIII");
  });
});
