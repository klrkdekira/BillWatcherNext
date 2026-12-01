# ADR-045: Publish each bill's passage through Parliament, and state the Work in the graph the ELI way round

Status: accepted
Date: 2026-12-01

## Context

Three gaps were found together in a review of the project on 2026-12-01.

1. **The graph linked expression and work in the wrong direction.** Every published graph asserted
   `<expression> eli:is_realized_by <work>`. In the ELI ontology `is_realized_by` runs from a
   `LegalResource` to its `LegalExpression`; the property from an expression to its resource is
   `eli:realizes`. A consumer reasoning over the ontology would have concluded every
   language version was the bill, and every bill a language version.
2. **Nothing published said where a bill was in Parliament.** The bill record has held each
   chamber's status, dated readings and presenter since the download stage was written. None of
   it reached `index.json` or the graph, so a project named for watching bills could not say
   whether one had passed.
3. **Six bill records carried upstream's HTML escaping** (`Employees&#039; Social Security`,
   `&amp;ndash;`). The archive parser undid two layers; the current-listing parser undid only the
   one its HTML parser removes, and one value came three layers deep.

## Decision

1. **The expression `eli:realizes` its work, and the work `eli:is_realized_by` the expression.**
   Both edges are stated, so a consumer can walk either way. The expression is typed
   `eli:LegalExpression` beside its Akoma Ntoso type, and the work node is stated in each
   expression's graph as an `eli:LegalResource` with `eli:jurisdiction` and `eli:id_local` (the
   normalized identifier, `DR-15-2026`).
2. **One module, `billwatcher.lifecycle`, reads a bill's passage from its record**, and both
   publication surfaces use it, so `index.json` and the graph cannot describe the same bill's
   progress two ways.
   - `index.json` gains, per work, `status`, `first_reading`, and `chambers`: a list (the
     catalogue's keys are sorted, so only a list keeps passage order), one entry per chamber with
     its `chamber` key, the normalized status, the presenter, and every dated event the listings
     printed (first reading, committee referral, second reading, passed) as `{start, end}`
     ranges. Faithful to the listings, nothing inferred.
   - The graph gains two derived facts on the work: `schema:creativeWorkStatus` (the status in
     the last chamber the bill reached, skipping a chamber that reports `unknown`) and
     `schema:datePublished` (the first reading in the originating chamber, the day the text became
     public). ELI has no bill-lifecycle vocabulary, and schema.org's is the closest widely-read
     one.
3. **Upstream text is unescaped to a fixed point** by one function, `unescape_upstream`, used by
   both listing parsers. This is safe because no legislative title contains a literal entity
   reference.

`SEMANTIC_VERSION` 1.1.0 and `STATIC_EXPORT_VERSION` 1.2.0. The frontend finds the expression by
`eli:realizes`, shows a status pill and status filter in the catalogue, and a Progress section
on each Work page.

## Consequences

- Every published `.jsonld` and `.nq` changes on the next `make build`. The IRIs do not change;
  only the edges and the added work node do.
- The derived status is a summary, and the per-chamber record is published beside it so a reader
  can see what it summarises. A bill that passed the Dewan Rakyat and sits at first reading in
  the Dewan Negara is `first_read`, because that is its most recent fact.
- Status and dates are metadata, not the document's text, so they publish in every
  `PUBLICATION_MODE`.
- `eli:amends` is still not asserted. A bill amending the *Employees' Social Security Act 1969*
  needs that Act's IRI to point at, and the project publishes bills, not Acts. That waits for a
  register of Acts.
