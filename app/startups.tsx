"use client";
import { useState } from "react";
type Startup = {
  Title: string;
  Detail: string;
  Source: string;
  URL: string;
  Kind: string;
  Contact: string;
  Role: string;
  Posted: number;
};
export default function Startups() {
  const [results, setResults] = useState<Startup[] | null>(null),
    [item, select] = useState<Startup | null>(null),
    [busy, setBusy] = useState(false),
    [error, fail] = useState(""),
    [to, recipient] = useState(""),
    [body, write] = useState("");
  const [days, setDays] = useState("1");
  const [coverage, setCoverage] = useState(0);
  async function search() {
    setBusy(true);
    fail("");
    try {
      const r = await fetch("/api/career-outreach?days=" + days, {
        cache: "no-store",
      });
      if (!r.ok) throw Error();
      setCoverage(Number(r.headers.get("X-Directory-Sources")));
      setResults(await r.json());
      select(null);
    } catch {
      fail("Search could not finish. Please retry.");
    } finally {
      setBusy(false);
    }
  }
  function open(x: Startup) {
    select(x);
    recipient(x.Contact);
    write(
      "Hi, I came across " +
        x.Title +
        " on " +
        x.Source +
        ". Could you use help with the website or web app as you launch?" +
        "\nI build responsive web apps with React, Next.js and TypeScript.\nAllen Samuel · https://www.linkedin.com/in/allensamuelme/\n" +
        x.URL,
    );
  }
  const url =
    "https://mail.google.com/mail/u/?" +
    new URLSearchParams({
      authuser: "allensamuel569@gmail.com",
      view: "cm",
      fs: "1",
      to,
      su: item?.Role
        ? item.Role + " opportunity"
        : "Full-stack development at your team",
      body,
    }).toString();
  return (
    <div className="leads-view">
      <div className="lead-controls">
        <label>
          Listed within{" "}
          <select
            disabled={busy}
            value={days}
            onChange={(e) => {
              setDays(e.target.value);
              setResults(null);
              select(null);
            }}
          >
            <option value="1">24 hours</option>
            <option value="7">7 days</option>
          </select>
        </label>
        <button className="primary" onClick={search} disabled={busy}>
          {busy ? "Searching…" : "Search startups"}
        </button>
      </div>
      {results && !item && (
        <p>
          {results.length} recent listings · {coverage} of 3 sources available ·
          newest first
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {item ? (
        <section className="lead-card feed">
          <button type="button" onClick={() => select(null)}>
            ← Back to results
          </button>
          <h2>{item.Title}</h2>
          <p>
            {item.Source} · {item.Kind} ·{" "}
            {new Date(item.Posted).toLocaleDateString()}
          </p>
          <blockquote>{item.Detail}</blockquote>
          <a href={item.URL} target="_blank" rel="noreferrer">
            Read original post ↗
          </a>
          <div className="application-fields">
            <label>
              Recipient email
              <input
                type="email"
                value={to}
                onChange={(e) => recipient(e.target.value)}
                placeholder="Add a published contact here or in Gmail"
              />
            </label>
            <label>
              Message
              <textarea
                rows={6}
                value={body}
                onChange={(e) => write(e.target.value)}
              />
            </label>
            <a href="/api/career-outreach?cv=1" download>
              Download Allen’s CV (PDF)
            </a>
            <p>
              Attach this PDF in Gmail before sending. Gmail opens with your
              message and keeps you in control of Send.
            </p>
            <a className="primary" href={url} target="_blank" rel="noreferrer">
              I want to apply to this ↗
            </a>
          </div>
        </section>
      ) : (
        results && (
          <section className="feed">
            {results.length === 0 && (
              <p className="lead-card">
                No recent matches. Try another search later.
              </p>
            )}
            {results.map((x) => (
              <article className="lead-card" key={x.URL}>
                <div className="lead-byline">
                  {x.Kind} · {x.Source} · {new Date(x.Posted).toLocaleString()}
                </div>
                <button className="startup-result" onClick={() => open(x)}>
                  {x.Title}
                </button>
                <p>{x.Detail.slice(0, 160)}</p>
              </article>
            ))}
          </section>
        )
      )}
    </div>
  );
}
