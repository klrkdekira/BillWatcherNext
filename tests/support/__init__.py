"""Helpers shared by tests. Not part of the shipped package."""

# For a `Fetcher` under test whose transport serves no robots.txt: upstream's host, answered as
# RFC 9309's "no robots.txt exists" (a 4xx), so the transport sees only the requests under test.
NO_ROBOTS: dict[str, None] = {"www.parlimen.gov.my": None, "parlimen.gov.my": None}
