import { useEffect, useMemo, useState, type MouseEvent } from "react";
import Markdown from "react-markdown";
import { Link, useParams } from "react-router";
import remarkGfm from "remark-gfm";

import {
  CHAMBER_NAMES,
  FORMAT_NAMES,
  fetchPublished,
  formatDate,
  formatOf,
  identify,
  publishedUrl,
  STATUS_NAMES,
  statusTone,
  type Expression,
  type Work,
} from "../catalogue";
import { useCatalogue } from "../CatalogueContext";
import { useLanguage } from "../LanguageContext";
import { readDivisions, remarkDivisions, type Landmark, type Part } from "../divisions";
import { counterpart, LANGUAGE_NAMES, LANGUAGES, type Language } from "../language";
import { inPrintedOrder, readGraph, type JsonLdDocument, type Provision } from "../graph";
import { NotFoundPage } from "./NotFoundPage";

type Tab = "reading" | "structure" | "graph";

export function ExpressionPage() {
  const { chamber, year, number, expression: segment } = useParams();
  const state = useCatalogue();
  const uri = `/akn/my/bill/${chamber}/${year}/${number}/${segment}`;

  if (state.status === "loading") return <p className="muted">Loading…</p>;
  if (state.status === "failed") return <p className="muted">The catalogue could not be read.</p>;

  let found: { work: Work; expression: Expression } | null = null;
  for (const work of state.catalogue.works) {
    const expression = work.expressions.find((candidate) => candidate.uri === uri);
    if (expression) {
      found = { work, expression };
      break;
    }
  }
  if (!found) return <NotFoundPage />;

  return <ExpressionView work={found.work} expression={found.expression} />;
}

function ExpressionView({ work, expression }: { work: Work; expression: Expression }) {
  const { language } = useLanguage();
  const other = counterpart(work, expression);
  const identity = identify(work);
  const files = new Map(expression.files.map((file) => [formatOf(file), file]));
  const available: Tab[] = [];
  if (files.has("md")) available.push("reading");
  if (files.has("jsonld")) available.push("structure", "graph");
  const [tab, setTab] = useState<Tab>(available[0] ?? "reading");

  // The reading is fetched here rather than inside its tab: the Contents panel beside it is read
  // from the same text, and a second fetch of a 200 KB bill for the panel would be waste.
  const markdown = usePublished(files.get("md") ?? null, asText);
  const contents = useMemo(
    () => (markdown.status === "ready" ? readDivisions(markdown.value) : []),
    [markdown],
  );
  const showContents = tab === "reading" && contents.length > 1;

  return (
    <>
      <nav className="crumbs" aria-label="Breadcrumbs">
        <Link to="/">All bills</Link>
        <span aria-hidden="true">›</span>
        {identity ? (
          <>
            <span>{identity.year}</span>
            <span aria-hidden="true">›</span>
            <Link to={work.uri}>
              {identity.chamber.toUpperCase()} {identity.number}/{identity.year}
            </Link>
          </>
        ) : (
          <Link to={work.uri}>{work.uri}</Link>
        )}
      </nav>
      <h1 className="display">{expression.title ?? expression.uri}</h1>

      <div className="meta">
        {work.status && work.status !== "unknown" ? (
          <span className={statusTone(work.status)}>
            {STATUS_NAMES[work.status] ?? work.status}
          </span>
        ) : null}
        {identity ? (
          <span>
            {CHAMBER_NAMES[identity.chamber] ?? identity.chamber}
            {work.first_reading ? <> · tabled {formatDate(work.first_reading)}</> : null}
          </span>
        ) : null}
        <LanguageSwitch work={work} expression={expression} />
      </div>

      {other ? null : (
        <p className="meta">
          This bill has not been read in{" "}
          {LANGUAGE_NAMES[expression.language === "ms" ? "en" : "ms"]}; only its{" "}
          {LANGUAGE_NAMES[expression.language] ?? expression.language} text is in the corpus.
        </p>
      )}

      {expression.language === language ? null : (
        <div className="notice notice--warn">
          <strong>Shown in {LANGUAGE_NAMES[expression.language] ?? expression.language}.</strong>{" "}
          You have asked for {LANGUAGE_NAMES[language]}, and this text is not in it. The identifier
          decides the language, so this page always serves what <code>{expression.uri}</code> names.
        </div>
      )}

      {expression.reading?.suspect ? (
        <div className="notice notice--warn">
          <strong>Check this text against the PDF.</strong> Its measured shape is far outside the
          corpus — mostly headings, or letter-spaced body text — which usually means the PDF did not
          read cleanly. It is published labelled rather than withheld, so you can see it and judge
          it.
        </div>
      ) : null}

      {available.length === 0 ? (
        <p className="muted">No representation of this expression is published in this release.</p>
      ) : (
        <div className="tabs" role="tablist">
          {available.map((name) => (
            <button
              key={name}
              type="button"
              role="tab"
              className="tab"
              aria-selected={tab === name}
              onClick={() => setTab(name)}
            >
              {TAB_NAMES[name]}
            </button>
          ))}
        </div>
      )}

      <div className="document">
        <aside className="panel" aria-label="About this text">
          {showContents ? (
            <div className="toc-block">
              <h2 className="section-label">Contents</h2>
              <Contents landmarks={contents} />
            </div>
          ) : null}
          <div>
            <h2 className="section-label">Download</h2>
            <ul className="files">
              {expression.files.map((file) => (
                <li key={file}>
                  <a href={publishedUrl(file)}>{FORMAT_NAMES[formatOf(file)] ?? formatOf(file)}</a>
                  <small>.{formatOf(file)}</small>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h2 className="section-label">Identifier</h2>
            <p className="identifier">{expression.uri}</p>
          </div>
        </aside>

        <div className="document__main">
          {showContents ? (
            <details className="panel__phone">
              <summary>Contents</summary>
              <Contents landmarks={contents} />
            </details>
          ) : null}
          {tab === "reading" && files.has("md") ? <Reading state={markdown} /> : null}
          {tab === "structure" && files.has("jsonld") ? (
            <Structure path={files.get("jsonld")!} />
          ) : null}
          {tab === "graph" && files.has("jsonld") ? <Raw path={files.get("jsonld")!} /> : null}
        </div>
      </div>
    </>
  );
}

const TAB_NAMES: Record<Tab, string> = {
  reading: "Reading",
  structure: "Structure",
  graph: "Data",
};

/**
 * The same bill in the other language, as a two-way switch.
 *
 * Following it switches the reader's preference too: someone who reaches for the English of one
 * bill almost always wants the English of the next one, and making them say so twice is the
 * annoyance this removes.
 */
function LanguageSwitch({ work, expression }: { work: Work; expression: Expression }) {
  const { choose } = useLanguage();
  const ordered = LANGUAGES.map((code) =>
    work.expressions.find((candidate) => candidate.language === code),
  ).filter((candidate): candidate is Expression => Boolean(candidate));
  if (ordered.length < 2) return null;

  return (
    <span className="switch" role="group" aria-label="Language of this text">
      {ordered.map((candidate) =>
        candidate.uri === expression.uri ? (
          <span key={candidate.uri} aria-current="page">
            {LANGUAGE_NAMES[candidate.language] ?? candidate.language}
          </span>
        ) : (
          <Link
            key={candidate.uri}
            to={candidate.uri}
            hrefLang={candidate.language}
            onClick={() => {
              choose(candidate.language as Language);
            }}
          >
            {LANGUAGE_NAMES[candidate.language] ?? candidate.language}
          </Link>
        ),
      )}
    </span>
  );
}

/** Scroll to a division directly rather than through the URL's hash, which the router owns. */
function jump(id: string) {
  return (event: MouseEvent) => {
    const target = document.getElementById(id);
    if (!target) return;
    event.preventDefault();
    target.scrollIntoView({ block: "start" });
  };
}

/** The divisions of the reading, with the one being read marked as the reader scrolls. */
function Contents({ landmarks }: { landmarks: Landmark[] }) {
  const ids = useMemo(
    () => landmarks.flatMap((landmark) => [landmark.id, ...landmark.parts.map((p) => p.id)]),
    [landmarks],
  );
  const active = useActiveDivision(ids);

  const part = (entry: Part) => (
    <li key={entry.id}>
      <a href={`#${entry.id}`} onClick={jump(entry.id)} aria-current={active === entry.id}>
        <span className="toc__number">{entry.number}</span>
        {entry.title}
      </a>
    </li>
  );

  return (
    <ul className="toc">
      {landmarks.map((landmark) =>
        landmark.label ? (
          <li key={landmark.id}>
            <a
              href={`#${landmark.id}`}
              onClick={jump(landmark.id)}
              aria-current={active === landmark.id}
            >
              {landmark.label}
            </a>
            {landmark.parts.length > 0 ? <ul>{landmark.parts.map(part)}</ul> : null}
          </li>
        ) : (
          landmark.parts.map(part)
        ),
      )}
    </ul>
  );
}

/** The last division whose heading has scrolled past the top of the window. */
function useActiveDivision(ids: string[]): string | null {
  const [active, setActive] = useState<string | null>(null);

  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      let current: string | null = null;
      for (const id of ids) {
        const element = document.getElementById(id);
        if (element && element.getBoundingClientRect().top <= 96) current = id;
      }
      setActive(current);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    return () => {
      window.removeEventListener("scroll", schedule);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [ids]);

  return active;
}

type Published<T> =
  | { status: "loading" }
  | { status: "ready"; value: T }
  | { status: "failed"; error: string };

/**
 * A hook rather than three copies: every tab fetches one published file and shows what happened.
 *
 * The settled result is stored with the path it answers, and "loading" is derived rather than set:
 * a result for another path is stale by construction, so navigating never shows the previous
 * file's content and the effect never sets state synchronously.
 */
function usePublished<T>(
  path: string | null,
  read: (response: Response) => Promise<T>,
): Published<T> {
  const [settled, setSettled] = useState<{
    path: string;
    result: Exclude<Published<T>, { status: "loading" }>;
  } | null>(null);

  useEffect(() => {
    if (path === null) return;
    let cancelled = false;
    fetchPublished(path)
      .then(read)
      .then((value) => {
        if (!cancelled) setSettled({ path, result: { status: "ready", value } });
      })
      .catch((error: unknown) => {
        if (!cancelled) setSettled({ path, result: { status: "failed", error: String(error) } });
      });
    return () => {
      cancelled = true;
    };
  }, [path, read]);

  return settled?.path === path ? settled.result : { status: "loading" };
}

const asText = (response: Response) => response.text();

/** GitHub-flavoured markdown, and an anchor on every division for the Contents panel. */
const REMARK_PLUGINS = [remarkGfm, remarkDivisions];
const asJson = (response: Response) => response.json() as Promise<JsonLdDocument>;

function Reading({ state }: { state: Published<string> }) {
  if (state.status === "loading") return <p className="muted">Loading the reading…</p>;
  if (state.status === "failed")
    return <p className="muted">Could not read the text. {state.error}</p>;
  return (
    <div className="reading scroller">
      {/* The pipeline leaves page and marginal notes as HTML comments in the markdown; they are
          provenance for the files, not part of the reading, and `skipHtml` keeps them out. */}
      <Markdown remarkPlugins={REMARK_PLUGINS} skipHtml>
        {state.value}
      </Markdown>
    </div>
  );
}

function Structure({ path }: { path: string }) {
  const state = usePublished(path, asJson);
  if (state.status === "loading") return <p className="muted">Loading the graph…</p>;
  if (state.status === "failed") return <p className="muted">Could not read /{path}.</p>;

  const graph = readGraph(state.value);
  if (graph.provisions.length === 0) {
    return <p className="muted">This expression's graph carries no provisions.</p>;
  }
  return (
    <>
      <p className="muted">
        {graph.size.toLocaleString()} nodes, rebuilt from <code>eli:has_part</code>.
      </p>
      <ProvisionTree provisions={graph.provisions} />
    </>
  );
}

function ProvisionTree({ provisions }: { provisions: Provision[] }) {
  return (
    <ul className="tree">
      {inPrintedOrder(provisions).map((provision) => (
        <li className="provision" key={provision.id}>
          <span className="pill">{provision.type}</span>
          {provision.number ? <span className="provision__number"> {provision.number}</span> : null}
          {provision.heading ? (
            <span className="provision__heading">{provision.heading}</span>
          ) : null}
          <span className="provision__id">{provision.id.split("/").pop()}</span>
          {provision.children.length > 0 ? <ProvisionTree provisions={provision.children} /> : null}
        </li>
      ))}
    </ul>
  );
}

function Raw({ path }: { path: string }) {
  const state = usePublished(path, asText);
  if (state.status === "loading") return <p className="muted">Loading…</p>;
  if (state.status === "failed") return <p className="muted">Could not read /{path}.</p>;
  return <pre className="raw">{state.value}</pre>;
}
