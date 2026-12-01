"""A bill's passage through Parliament, as the published catalogue and graph state it.

The bill record keeps what each chamber's listings said — a status phrase, dated readings, the
member who presented it — per chamber, because the two chambers publish separately and can
disagree. This module is the one reading of that record both publication surfaces share, so
`index.json` and the graph cannot describe the same bill's progress two different ways.

Two summaries are derived, and both are stated rather than hidden:

- **The bill's status** is the status in the last chamber it reached. A Dewan Rakyat bill goes to
  the Dewan Negara after it passes, so where both chambers report, the second chamber's status is
  the more recent fact. A chamber reporting `unknown` is not evidence of anything and is skipped.
- **The bill's publication date** is its first reading in the chamber it originated in, which is
  the day it was tabled and its text became public. With no such date recorded, there is none.
"""

from typing import Any

__all__ = ["CHAMBERS", "chamber_lifecycle", "first_published", "overall_status"]

# Upstream's chamber keys, in the order a bill normally passes through them.
CHAMBERS = ("dewan_rakyat", "dewan_negara")

# The dated events the listings publish, in the order they happen. Anything else in a record is
# dropped from publication rather than guessed at.
_EVENTS = ("first_reading", "committee_referral", "second_reading", "passed")


def _originating(bill: dict[str, Any]) -> str:
    origin = (bill.get("identifier") or {}).get("originating_chamber")
    return origin if origin in CHAMBERS else CHAMBERS[0]


def _chamber_order(bill: dict[str, Any]) -> tuple[str, ...]:
    origin = _originating(bill)
    return (origin, *(chamber for chamber in CHAMBERS if chamber != origin))


def chamber_lifecycle(bill: dict[str, Any]) -> dict[str, dict[str, Any]]:
    """Per chamber, in passage order: normalized status, presenter, and dated events.

    Each event keeps every date range the listing printed (`{"start", "end"}`), because a reading
    spread over several sitting days is printed as a range and a re-tabled bill as two.
    """
    source = bill.get("chambers") or {}
    published: dict[str, dict[str, Any]] = {}
    for chamber in _chamber_order(bill):
        record = source.get(chamber)
        if not isinstance(record, dict):
            continue
        entry: dict[str, Any] = {"status": record.get("status_normalized") or "unknown"}
        if record.get("presenter"):
            entry["presenter"] = record["presenter"]
        dates = record.get("dates") or {}
        events = {
            event: [
                {"start": span.get("start"), "end": span.get("end")}
                for span in dates.get(event) or []
                if isinstance(span, dict) and span.get("start")
            ]
            for event in _EVENTS
        }
        events = {event: spans for event, spans in events.items() if spans}
        if events:
            entry["dates"] = events
        published[chamber] = entry
    return published


def overall_status(bill: dict[str, Any]) -> str:
    """The status in the last chamber the bill reached; `unknown` when no chamber says."""
    status = "unknown"
    for entry in chamber_lifecycle(bill).values():
        if entry["status"] != "unknown":
            status = entry["status"]
    return status


def first_published(bill: dict[str, Any]) -> str | None:
    """ISO date of the first reading in the originating chamber, or `None`."""
    origin = chamber_lifecycle(bill).get(_originating(bill)) or {}
    starts = sorted(span["start"] for span in (origin.get("dates") or {}).get("first_reading", []))
    return starts[0] if starts else None
