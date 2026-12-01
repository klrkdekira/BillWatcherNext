"""The whole offline pipeline, driven through the CLI exactly as the Makefile drives it.

Every other test exercises one step against a store it seeded by hand. This one starts from a bill
record and a PDF and runs each command in `make build`'s order — import, markdown, akn, graph,
publish — then the read-only quality steps over what they produced, so a step whose output no
longer matches what the next step reads fails here even when both pass their own tests.
"""

import json
from pathlib import Path
from typing import Any

import pytest
from typer.testing import CliRunner

from billwatcher.cli import app
from billwatcher.config import get_settings
from billwatcher.store import FileStore
from tests.support.pdfs import MARGIN, Placement, build_pdf

URL = "https://www.parlimen.gov.my/files/billindex/pdf/2026/DR%2015%20-%20BM.pdf"
BILL = {
    "identifier": {
        "slug": "dr-15-2026",
        "normalized": "DR-15-2026",
        "originating_chamber": "dewan_rakyat",
        "year": 2026,
        "number": 15,
        "raw": "D.R.15/2026",
    },
    "titles": {"raw_ms": "RUU Contoh 2026"},
    "chambers": {
        "dewan_rakyat": {
            "status_normalized": "first_read",
            "dates": {"first_reading": [{"start": "2026-03-02", "end": None}]},
        }
    },
    "documents": [{"url": URL, "chamber": "dewan_rakyat", "languages": ["ms"]}],
}


def _bill_pdf() -> bytes:
    """A bill shaped as Parliament prints one: an Arrangement, then the title block and enacting
    formula the parser cuts the body at, then the clauses the Arrangement promised."""
    arrangement = [
        Placement(MARGIN, 780, "SUSUNAN FASAL", 13.0),
        Placement(MARGIN, 740, "1. Tajuk ringkas dan permulaan kuat kuasa"),
        Placement(MARGIN, 722, "2. Tafsiran"),
        Placement(300, 40, "1", 9.0),
    ]
    body = [
        Placement(MARGIN, 780, "RANG UNDANG-UNDANG", 13.0),
        Placement(MARGIN, 760, "bernama"),
        Placement(MARGIN, 740, "Suatu Akta untuk mengadakan peruntukan contoh."),
        Placement(MARGIN, 720, "[ ]"),
        Placement(MARGIN, 700, "DIPERBUAT oleh Parlimen Malaysia seperti yang berikut:"),
        Placement(MARGIN, 670, "Tajuk ringkas dan permulaan kuat kuasa", 11.0),
        Placement(MARGIN, 652, "1. Akta ini bolehlah dinamakan Akta Contoh 2026."),
        Placement(MARGIN, 622, "Tafsiran", 11.0),
        Placement(MARGIN, 604, '2. Dalam Akta ini, "contoh" ertinya suatu contoh.'),
        Placement(300, 40, "2", 9.0),
    ]
    return build_pdf([arrangement, body])


def _run(*args: str) -> dict[str, Any]:
    result = CliRunner().invoke(app, list(args))
    assert result.exit_code == 0, f"{args[0]} exited {result.exit_code}: {result.output}"
    # Every step prints one JSON object of counts on stdout; progress goes to stderr.
    return json.loads(result.stdout.strip().splitlines()[-1])


@pytest.fixture
def roots(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> tuple[Path, Path]:
    corpus, site = tmp_path / "corpus", tmp_path / "site"
    monkeypatch.setenv("CORPUS_ROOT", str(corpus))
    monkeypatch.setenv("SITE_ROOT", str(site))
    monkeypatch.setenv("SITE_PREFIX", "bills.example.my")
    monkeypatch.setenv("PUBLISH_RIGHTS_CONFIRMED", "true")
    monkeypatch.setenv("FULL_TEXT_RIGHTS_CONFIRMED", "true")
    monkeypatch.setenv("PUBLICATION_MODE", "full")
    get_settings.cache_clear()
    FileStore(corpus).save_bill("dr-15-2026", BILL)
    return corpus, site


def test_a_bill_goes_from_pdf_to_a_published_graph(roots: tuple[Path, Path], tmp_path) -> None:
    corpus, site = roots
    pdf = tmp_path / "bill.pdf"
    pdf.write_bytes(_bill_pdf())

    _run("import-document", "--source", str(pdf), "--bill", "dr-15-2026", "--url", URL,
         "--via", "test fixture")  # fmt: skip
    _run("extract-markdown", "--language", "ms")
    akn = _run("convert-to-akn")
    assert akn["converted"] == 1, akn
    _run("generate-semantic")
    _run("publish")

    work = site / "akn/my/bill/dr/2026/15"
    assert (work / "msa@.md").is_file()
    graph = json.loads((work / "msa@.jsonld").read_text())
    nodes = {node["@id"]: node for node in graph["@graph"]}
    work_iri = "https://bills.example.my/akn/my/bill/dr/2026/15"
    assert nodes[f"{work_iri}/msa@"]["eli:realizes"] == {"@id": work_iri}
    assert nodes[work_iri]["schema:creativeWorkStatus"] == "first_read"

    catalogue = json.loads((site / "index.json").read_text())
    (entry,) = catalogue["works"]
    assert entry["status"] == "first_read"
    assert entry["first_reading"] == "2026-03-02"
    assert "akn/my/bill/dr/2026/15/msa@.jsonld" in entry["expressions"][0]["files"]
    checksums = (site / "checksums.sha256").read_text()
    assert "akn/my/bill/dr/2026/15/msa@.jsonld" in checksums

    # The read-only steps agree with what the build just wrote.
    verify = _run("verify")
    assert verify["issues"] == 0, verify
    audit_md = tmp_path / "audit.md"
    audit = _run("audit-structure", "--markdown", str(audit_md))
    assert audit["would_pass"] == 1, audit
    assert audit["recorded_pass"] == 1, audit
    assert audit["lost_count"] == 0, audit
    coverage_md = tmp_path / "coverage.md"
    _run("coverage", "--markdown", str(coverage_md))
    assert "Akoma Ntoso" in coverage_md.read_text()

    # A second build over an unchanged corpus is a no-op at every step.
    assert _run("extract-markdown", "--language", "ms")["read"] == 0
    assert _run("convert-to-akn")["converted"] == 0
    assert _run("generate-semantic")["converted"] == 0
