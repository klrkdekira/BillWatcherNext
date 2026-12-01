import { Link, useParams } from "react-router";

import {
  CHAMBER_NAMES,
  CHAMBER_RECORD_NAMES,
  EVENT_NAMES,
  FORMAT_NAMES,
  formatDate,
  formatOf,
  formatSpan,
  identify,
  MISSING_REASONS,
  publishedUrl,
  STATUS_NAMES,
  statusTone,
  type ChamberRecord,
  type DateSpan,
  type Work,
} from "../catalogue";
import { useCatalogue } from "../CatalogueContext";
import { useLanguage } from "../LanguageContext";
import { LANGUAGE_NAMES, languagesOf, titleFor } from "../language";
import { NotFoundPage } from "./NotFoundPage";

/**
 * A Work: the bill as an abstract thing, independent of the language it is expressed in.
 *
 * This page exists because the identifier does. `/akn/my/bill/dr/2024/11` is a real directory in
 * the published tree with no file of its own, so GitHub Pages answers it with the 404 fallback and
 * the app renders this — which is what makes an FRBR Work IRI dereference in a browser.
 */
export function WorkPage() {
  const { chamber, year, number } = useParams();
  const state = useCatalogue();
  const { language } = useLanguage();
  const uri = `/akn/my/bill/${chamber}/${year}/${number}`;

  if (state.status === "loading") return <p className="muted">Loading…</p>;
  if (state.status === "failed") return <p className="muted">The catalogue could not be read.</p>;

  const work = state.catalogue.works.find((candidate) => candidate.uri === uri);
  if (!work) return <NotFoundPage />;

  const identity = identify(work);
  const title = titleFor(work, language);
  const otherTitles = Object.values(work.titles).filter((other) => other !== title);
  const expressions = [...work.expressions].toSorted(
    (a, b) => Number(b.language === language) - Number(a.language === language),
  );

  return (
    <>
      <nav className="crumbs" aria-label="Breadcrumbs">
        <Link to="/">All bills</Link>
        <span aria-hidden="true">›</span>
        <span>{CHAMBER_NAMES[chamber ?? ""] ?? chamber}</span>
        <span aria-hidden="true">›</span>
        <span>{year}</span>
      </nav>
      <h1 className="display">{title}</h1>
      {otherTitles.map((other) => (
        <p className="subtitle" key={other}>
          {other}
        </p>
      ))}
      <div className="meta">
        {work.status && work.status !== "unknown" ? (
          <span className={statusTone(work.status)}>
            {STATUS_NAMES[work.status] ?? work.status}
          </span>
        ) : null}
        {identity ? (
          <span>
            Bill {identity.number} of {identity.year} ·{" "}
            {CHAMBER_NAMES[identity.chamber] ?? identity.chamber}
            {work.first_reading ? <> · tabled {formatDate(work.first_reading)}</> : null}
          </span>
        ) : null}
      </div>

      {work.missing ? (
        <div className="notice notice--bad">
          <p>
            <strong>This bill is missing from the corpus.</strong>{" "}
            {MISSING_REASONS[work.missing.reason] ??
              "Nothing of it could be published in this release."}
          </p>
          <p className="muted">
            It is listed here rather than omitted so that its absence is visible: this identifier is
            real, and a copy recovered later — from an archive, a mirror, or a paper file — can be
            imported against it.
          </p>
        </div>
      ) : null}

      {work.missing || languagesOf(work).includes(language) ? null : (
        <div className="notice notice--warn">
          <strong>Not read in {LANGUAGE_NAMES[language]}.</strong> Parliament publishes federal
          legislation in both languages, but this bill has only been read into the corpus in{" "}
          {languagesOf(work)
            .map((code) => LANGUAGE_NAMES[code])
            .join(" and ")}
          . That is a gap in the reading, not in the law.
        </div>
      )}

      <div className="overview">
        <section aria-labelledby="texts">
          <h2 className="section-label" id="texts">
            Read the bill
          </h2>
          {expressions.length === 0 ? (
            <p className="muted">No text of this bill is published in this release.</p>
          ) : (
            <div className="texts">
              {expressions.map((expression, index) => (
                <article className="text" key={expression.uri}>
                  <span className="text__language">
                    {LANGUAGE_NAMES[expression.language] ?? expression.language}
                    {expression.reading?.suspect ? (
                      <>
                        {" "}
                        <span className="pill pill--warn">Check text</span>
                      </>
                    ) : null}
                  </span>
                  <h3 className="text__title">
                    <Link to={expression.uri}>{expression.title ?? expression.uri}</Link>
                  </h3>
                  <div className="text__actions">
                    <Link
                      className={index === 0 ? "button button--primary" : "button"}
                      to={expression.uri}
                      hrefLang={expression.language}
                    >
                      Read in {LANGUAGE_NAMES[expression.language] ?? expression.language}
                    </Link>
                    <span className="text__files">
                      {expression.files.map((file) => (
                        <a
                          key={file}
                          href={publishedUrl(file)}
                          title={FORMAT_NAMES[formatOf(file)] ?? formatOf(file)}
                        >
                          .{formatOf(file)}
                        </a>
                      ))}
                    </span>
                  </div>
                </article>
              ))}
            </div>
          )}
          <p className="identifier overview__identifier">{work.uri}</p>
        </section>

        <Progress work={work} />
      </div>
    </>
  );
}

const EVENT_ORDER = Object.keys(EVENT_NAMES);

function rank(event: string): number {
  const index = EVENT_ORDER.indexOf(event);
  return index === -1 ? EVENT_ORDER.length : index;
}

/** A chamber's events in the order a bill passes through them, not the order the JSON keys sort. */
function inOrder(dates: ChamberRecord["dates"]): [string, DateSpan[]][] {
  return Object.entries(dates ?? {})
    .map(([event, spans]): [string, DateSpan[]] => [event, spans ?? []])
    .toSorted(([a], [b]) => rank(a) - rank(b));
}

/**
 * Where the bill is in Parliament, chamber by chamber, as the listings published it.
 *
 * The summary status is the last chamber's (see `billwatcher.lifecycle`); each chamber is shown
 * as its own short timeline because the two chambers publish separately and the reader should
 * see both.
 */
function Progress({ work }: { work: Work }) {
  const chambers = work.chambers ?? [];
  if (chambers.length === 0) return null;
  return (
    <section aria-labelledby="progress">
      <h2 className="section-label" id="progress">
        Progress
      </h2>
      <div className="chambers">
        {chambers.map((record) => (
          <div className="chamber" key={record.chamber}>
            <h3>
              {CHAMBER_RECORD_NAMES[record.chamber] ?? record.chamber}
              <span className={statusTone(record.status)}>
                {STATUS_NAMES[record.status] ?? record.status}
              </span>
            </h3>
            <ol className="steps">
              {inOrder(record.dates).map(([event, spans]) => (
                <li className="step" key={event}>
                  <span>{EVENT_NAMES[event] ?? event}</span>
                  <time dateTime={spans?.[0]?.start}>
                    {(spans ?? []).map(formatSpan).join(", ")}
                  </time>
                </li>
              ))}
            </ol>
            {record.presenter ? (
              <p className="chamber__presenter">Presented by {record.presenter}</p>
            ) : null}
          </div>
        ))}
      </div>
    </section>
  );
}
