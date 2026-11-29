"use client";
import Link from "next/link";
import { useState } from "react";
import { ArrowRight, Check, LoaderCircle } from "lucide-react";

export default function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const data = Object.fromEntries(new FormData(e.currentTarget));
    try {
      const r = await fetch("/api/hq/auth/" + mode, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      const out = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) throw new Error(out.error || "Something went wrong. Please try again.");
      const next = new URLSearchParams(location.search).get("next");
      location.href = next && next.startsWith("/") && !next.startsWith("//") ? next : mode === "signup" ? "/jobs?welcome=1" : "/jobs";
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
      setBusy(false);
    }
  }
  const signup = mode === "signup";
  return (
    <div className="hq-auth">
      <aside className="hq-auth-side">
        <Link href="/" className="hq-logo"><img src="/favicon.svg" alt="" />3sixty</Link>
        <blockquote>
          {signup ? <>Your next role is already posted. <span>Your agent finds it tonight.</span></> : <>Welcome back. <span>Your agent kept hunting while you were away.</span></>}
        </blockquote>
        <ul>
          <li><Check /> 500+ company career pages, watched 24/7</li>
          <li><Check /> Up to 100 matched roles in your 10-day trial</li>
          <li><Check /> Your CV reviewed by a real recruiter in 24 hours</li>
          <li><Check /> Applications sent for you, on your rules</li>
        </ul>
      </aside>
      <main className="hq-auth-main">
        <form className="hq-auth-card" onSubmit={submit}>
          <div>
            <h1>{signup ? "Start your free trial" : "Sign in"}</h1>
            <p style={{ marginTop: 8 }}>{signup ? "10 days free. No card. Your first roles arrive in minutes." : "Pick up where your agent left off."}</p>
          </div>
          {error && <div className="hq-error" role="alert">{error}</div>}
          {signup && (
            <label className="hq-label">Full name
              <input className="hq-input" name="name" autoComplete="name" required maxLength={80} />
            </label>
          )}
          <label className="hq-label">Email
            <input className="hq-input" name="email" type="email" autoComplete="email" required maxLength={254} />
          </label>
          <label className="hq-label">Password
            <input className="hq-input" name="password" type="password" autoComplete={signup ? "new-password" : "current-password"} required minLength={signup ? 8 : 1} maxLength={200} />
          </label>
          <button className="hq-btn primary lg" disabled={busy}>
            {busy ? <LoaderCircle className="hq-spin" /> : null}
            {signup ? "Create account & start hunting" : "Sign in"} {!busy && <ArrowRight />}
          </button>
          <p style={{ fontSize: 14 }}>
            {signup ? <>Already have an account? <Link href="/login" style={{ color: "var(--mint)" }}>Sign in</Link></> : <>New to 3sixty? <Link href="/signup" style={{ color: "var(--mint)" }}>Start free</Link></>}
          </p>
        </form>
      </main>
    </div>
  );
}
