import { useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router";

import { CHAMBER_NAMES, identify, STATUS_NAMES, statusTone, type Work } from "../catalogue";
import { useCatalogue } from "../CatalogueContext";
import { useLanguage } from "../LanguageContext";
import { choose, languagesOf, LANGUAGE_NAMES, titleFor, type Language } from "../language";

/** How many works to render at once. The corpus is ~1,200 rows; a browser renders 200 instantly. */
const PAGE = 200;

export function CataloguePage() {
  const state = useCatalogue();
  const { language } = useLanguage();
  const [query, setQuery] = useState("");
  const [onlyPreferred, setOnlyPreferred] = useState(false);
  const [year, setYear] = useState("");
  const [chamber, setChamber] = useState("");
  const [status, setStatus] = useState("");
  const [shown, setShown] = useState(PAGE);

  const catalogue = state.status === "ready" ? state.catalogue : null;

  const years = useMemo(() => {
    const found = new Set<number>();
    for (const work of catalogue?.works ?? []) {
      const identity = identify(work);
      if (identity) found.add(identity.year);
    }
    return [...found].toSorted((a, b) => b - a);
  }, [catalogue]);

  // Only the statuses this release actually carries, in the vocabulary's own order.
  const statuses = useMemo(() => {
    const found = new Set((catalogue?.works ?? []).map((work) => work.status ?? "unknown"));
    return Object.keys(STATUS_NAMES).filter((code) => found.has(code));
  }, [catalogue]);

  const matches = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (catalogue?.works ?? []).filter((work) => {
      const identity = identify(work);
      if (year && identity?.year !== Number(year)) return false;
      if (chamber && identity?.chamber !== chamber) return false;
      if (status && (work.status ?? "unknown") !== status) return false;
      if (onlyPreferred && !languagesOf(work).includes(language)) return false;
      if (!needle) return true;
      // Every title the bill has, not just the one on screen: a reader searching in English for a
      // bill they are reading in Malay is searching for the same bill.
      return (
        Object.values(work.titles).some((title) => title.toLowerCase().includes(needle)) ||
        work.uri.toLowerCase().includes(needle)
      );
    });
  }, [catalogue, query, year, chamber, status, onlyPreferred, language]);

  if (state.status === "loading") return <p className="muted">Loading the catalogue…</p>;
  if (state.status === "failed") {
    return (
      <div className="notice notice--bad">
        <p>
          <strong>The catalogue could not be read.</strong> {state.error}
        </p>
        <p className="muted">
          Nothing is published yet if <code>index.json</code> is missing — run{" "}
          <code>make publish</code>.
        </p>
      </div>
    );
  }

  const total = state.catalogue.works.length;
  const expressions = state.catalogue.works.reduce(
    (count, work) => count + work.expressions.length,
    0,
  );
  const missing = state.catalogue.works.filter((work) => work.missing).length;
  const groups = byYear(matches);
  const filtered = matches.length !== total;

  const visible = firstRows(groups, shown);

  return (
    <>
      <h1 className="display">Bills of the Malaysian Parliament</h1>
      <p className="lede">
        Every bill below was downloaded as its published PDF, read into text locally, and published
        as files you can read, search and reuse, each on a stable identifier.
      </p>
      <ul className="facts">
        <li>
          <strong>{total.toLocaleString()}</strong> bills
        </li>
        <li>
          <strong>{expressions.toLocaleString()}</strong> texts in Malay and English
        </li>
        {years.length > 0 ? (
          <li>
            <strong>
              {years.at(-1)}–{years[0]}
            </strong>
          </li>
        ) : null}
        {missing > 0 ? (
          <li>
            <strong>{missing.toLocaleString()}</strong> missing
          </li>
        ) : null}
      </ul>

      {state.catalogue.publication_mode === "metadata" ? (
        <div className="notice notice--warn">
          <strong>Structure only.</strong> This release publishes provision numbers, headings and
          the relationships between them — not the text of the provisions themselves.
        </div>
      ) : null}

      <div className="search" role="search">
        <label className="search__box">
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <span className="visually-hidden">Search</span>
          <input
            type="search"
            value={query}
            placeholder={`Search ${total.toLocaleString()} bills by title or number`}
            onChange={(event) => {
              setQuery(event.target.value);
              setShown(PAGE);
            }}
          />
        </label>
        <div className="filters">
          <Filter label="Year" value={year} onChange={setYearAndReset}>
            <option value="">All</option>
            {years.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </Filter>
          <Filter label="Chamber" value={chamber} onChange={setChamberAndReset}>
            <option value="">Both</option>
            {Object.entries(CHAMBER_NAMES).map(([code, name]) => (
              <option key={code} value={code}>
                {name}
              </option>
            ))}
          </Filter>
          <Filter label="Status" value={status} onChange={setStatusAndReset}>
            <option value="">Any</option>
            {statuses.map((code) => (
              <option key={code} value={code}>
                {STATUS_NAMES[code]}
              </option>
            ))}
          </Filter>
          <Filter
            label="Language"
            value={onlyPreferred ? "preferred" : ""}
            onChange={(value) => {
              setOnlyPreferred(value === "preferred");
              setShown(PAGE);
            }}
          >
            <option value="">Any</option>
            {/* Not "hide the rest" — "show me only what I can actually read". A bill Parliament
                published in both languages but that was only read in one is a gap in the corpus,
                and a reader looking for their language should be able to see just the bills that
                have it. */}
            <option value="preferred">Read in {LANGUAGE_NAMES[language]}</option>
          </Filter>
          <p className="filters__count" aria-live="polite">
            {filtered
              ? `${matches.length.toLocaleString()} of ${total.toLocaleString()} bills`
              : `${total.toLocaleString()} bills`}
          </p>
        </div>
      </div>

      {matches.length === 0 ? (
        <p className="muted">No bill matches those filters.</p>
      ) : (
        <>
          {visible.map((group) => (
            <section key={group.year} aria-labelledby={`year-${group.year}`}>
              <div className="year">
                <h2 id={`year-${group.year}`}>{group.year}</h2>
                <span>
                  {group.works.length.toLocaleString()}{" "}
                  {group.works.length === 1 ? "bill" : "bills"}
                </span>
              </div>
              <ul className="works">
                {group.rows.map((work) => (
                  <WorkRow key={work.uri} work={work} language={language} />
                ))}
              </ul>
            </section>
          ))}
          {shown < matches.length ? (
            <p className="more">
              <button
                className="button"
                type="button"
                onClick={() => setShown((count) => count + PAGE)}
              >
                Show {Math.min(PAGE, matches.length - shown)} more
              </button>
            </p>
          ) : null}
        </>
      )}
    </>
  );

  function setYearAndReset(value: string) {
    setYear(value);
    setShown(PAGE);
  }

  function setChamberAndReset(value: string) {
    setChamber(value);
    setShown(PAGE);
  }

  function setStatusAndReset(value: string) {
    setStatus(value);
    setShown(PAGE);
  }
}

/** One filter: a labelled select that shows it is narrowing the list when it is set. */
function Filter({
  label,
  value,
  onChange,
  children,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
}) {
  return (
    <label className={value ? "filter filter--on" : "filter"}>
      {label}
      <select
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      >
        {children}
      </select>
    </label>
  );
}

interface YearGroup {
  year: number | null;
  works: Work[];
}

const numberOf = (work: Work) => Number.parseInt(identify(work)?.number ?? "", 10) || 0;

/** The first `count` rows across the groups; each year heading still counts all its matches. */
function firstRows(groups: YearGroup[], count: number): (YearGroup & { rows: Work[] })[] {
  const visible: (YearGroup & { rows: Work[] })[] = [];
  let left = count;
  for (const group of groups) {
    if (left <= 0) break;
    const rows = group.works.slice(0, left);
    left -= rows.length;
    visible.push({ ...group, rows });
  }
  return visible;
}

/** The newest year first, and within a year the highest bill number first: the latest on top. */
function byYear(works: Work[]): YearGroup[] {
  const groups = new Map<number | null, Work[]>();
  for (const work of works) {
    const year = identify(work)?.year ?? null;
    groups.set(year, [...(groups.get(year) ?? []), work]);
  }
  return [...groups.entries()]
    .toSorted(([a], [b]) => (b ?? -Infinity) - (a ?? -Infinity))
    .map(([year, group]) => ({
      year,
      works: group.toSorted(
        (a, b) =>
          numberOf(b) - numberOf(a) ||
          (identify(a)?.chamber ?? "").localeCompare(identify(b)?.chamber ?? ""),
      ),
    }));
}

/**
 * One bill, linked straight to the expression the reader wants to read.
 *
 * The title and the link target both follow the chosen language, and the other language's title
 * sits beneath it, so a reader sees at once that the bill exists in both — or only in one —
 * before clicking into it.
 */
function WorkRow({ work, language }: { work: Work; language: Language }) {
  const identity = identify(work);
  const suspect = work.expressions.some((e) => e.reading?.suspect);
  const chosen = choose(work, language);
  const languages = languagesOf(work);
  const title = titleFor(work, language);
  const alternate = Object.values(work.titles).find((other) => other !== title);

  return (
    <li className={work.missing ? "work work--missing" : "work"}>
      <span className="work__number">
        {identity ? `${identity.chamber.toUpperCase()} ${identity.number}/${identity.year}` : "—"}
      </span>
      <span className="work__title">
        {/* Straight to the reading, not to the Work page: a reader who has chosen a language has
            already answered the only question the Work page would ask them. A missing bill has no
            reading to go to, so its identifier leads to the Work page, which says why. */}
        <Link to={chosen?.expression.uri ?? work.uri}>{title}</Link>
        {alternate ? <span className="work__alt">{alternate}</span> : null}
      </span>
      <span className="work__meta">
        {work.status && work.status !== "unknown" ? (
          <span className={statusTone(work.status)}>
            {STATUS_NAMES[work.status] ?? work.status}
          </span>
        ) : null}
        {work.missing ? <span className="pill pill--bad">Missing</span> : null}
        {suspect ? (
          <span
            className="pill pill--warn"
            title="The text of this bill may not have been read cleanly from its PDF"
          >
            Check text
          </span>
        ) : null}
        {languages.length > 0 ? (
          <span className="langs">
            {languages.map((code) => (
              <span
                key={code}
                className={code === language ? "langs__chosen" : undefined}
                title={LANGUAGE_NAMES[code]}
              >
                {code}
              </span>
            ))}
          </span>
        ) : null}
      </span>
    </li>
  );
}
