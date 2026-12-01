# ADR-037: Structure extraction without a model endpoint: work packets, answered outside, read back through the same gate

Status: accepted
Date: 2026-08-27 (recorded 2026-12-01)

This record was cited in code (`graph.structure.StructureUnavailable`) and in ADR-039 from the day
the decision was made, but the file was never written. It is written now from the decision as
built, so the citation resolves; nothing in it is new.

## Context

The Akoma Ntoso step was the one place in the pipeline that required a model. Markdown already had
two model-free routes: the local geometric reading (ADR-035) and `import-markdown` for a reading
produced anywhere else (ADR-021). Structure extraction had one implementation, gated on an
operator having a vLLM endpoint at all (ADR-022). An operator without one, or one who would rather
a coding agent or a person read a difficult bill, had no way in.

ADR-039 then dropped the LLM-assisted extractor altogether, which left the deterministic parser
as the only reader. At the time it passed Gate P1 on 12% of the corpus, so the remainder needed
a way through that was not "write more parser rules" alone.

## Decision

1. **`structure-handoff --out DIR` writes one self-contained packet per document**: the
   markdown, and an instruction naming exactly the JSON that must come back. The instruction and
   the JSON shape are the ones the vLLM extractor used, moved verbatim into `graph/handoff.py`, so
   the contract has one statement.
2. **`convert-to-akn --from-handoff DIR` reads the answers back through the identical path**: the
   same eId assignment, the same Gate P1, the same provenance shape. An answered reading is
   judged exactly as strictly as a parsed one, and the record says which route produced it.
3. **Answers are matched by the hash of the markdown they were read from**, never by filename or
   position. An answer written against different text is refused rather than attached to the
   wrong document.
4. **An unanswered packet is "not yet", not a failure.** The extractor raises
   `StructureUnavailable`; `convert_to_akn` counts it as `unanswered`, writes no verdict and
   withdraws nothing. A corpus is answered incrementally, and stamping every unanswered packet
   with a failed verdict buried the real failures under a thousand non-events (ADR-017).
5. **Existing answers survive a re-run** unless `--overwrite-answers`: the answer is the
   expensive part.

## Consequences

- No model, endpoint or credential is needed anywhere in the pipeline. Whoever answers a packet
  works outside it, and what comes back is held to the same gate as everything else.
- The handoff is the route for what the deterministic parser cannot read. Since this decision
  the parser has taken the pass rate from 12% to 88.7% (`documentation/status.md`), so the
  handoff now matters most for the residue: printed misprints, text missing from the PDF's own
  layer, and shapes the vocabulary does not model.
- Two readers can now produce one artefact. Provenance records which one did, so they are never
  blended.
