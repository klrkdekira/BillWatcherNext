# ADR-046: robots.txt is enforced by the fetcher, per RFC 9309

Status: accepted
Date: 2026-12-01

## Context

The legacy crawler enforced robots.txt. When the pipeline was reorganised (ADR-039) the
enforcement went with it: `fetch-listings` still fetched and stored robots.txt as evidence, and
`download/robots.py` could still parse it, but no step consulted it. `documentation/status.md`
listed this as open.

Upstream answers `/robots.txt` with a 404 (stored 2026-08-29), so nothing the crawler fetches is
disallowed today. Enforcement was missing all the same: a robots.txt published tomorrow would have
been fetched, stored, and ignored.

## Decision

`Fetcher.get` enforces robots.txt, for every caller, as it already enforces the request delay.

- On the first request to a host the fetcher reads that host's robots.txt, once per run. A caller
  that fetches `/robots.txt` itself (as `fetch-listings` does first) supplies the answer, so it
  is not requested twice.
- RFC 9309's three answers: a 2xx is parsed and applied; a 4xx means no robots.txt exists and
  everything is allowed; a 5xx after retries, an unreachable host, or a body that is not UTF-8
  puts the whole site off limits for the run.
- A refused URL raises `RobotsRefused` without a request being made. Steps already record a
  failed fetch as a named failure and carry on, so a refusal shows up in the step's report.
- A `Crawl-delay` longer than `DOWNLOAD_DELAY_SECONDS` is honoured. A shorter one is ignored: the
  two-second floor is the project's own, and robots.txt can only make the crawler slower.

## Consequences

- One extra request per run of `fetch-documents`, which reads robots.txt before its first PDF.
- Tests of other fetcher behaviour pre-seed the host's answer (`known_robots=`) so their
  transports see only the requests under test; the robots behaviour has tests of its own.
- An upstream outage at `/robots.txt` now stops a crawl rather than letting it proceed blind. That
  is what RFC 9309 asks, and a crawl is resumable.
