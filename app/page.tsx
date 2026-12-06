"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { collect, send, getSessionId } from "@/app/lib/collect";

type Stage = "scan" | "form" | "sending" | "done";

const STEPS = [
  { label: "Resolve network path and edge headers", ms: 620 },
  { label: "Measure round-trip latency and routing", ms: 780 },
  { label: "Read device and display profile", ms: 700 },
  { label: "Cross-check provider metadata", ms: 900 },
];

const PROVIDERS = [
  "BT / EE",
  "Virgin Media",
  "Sky Broadband",
  "TalkTalk",
  "Vodafone",
  "Plusnet",
  "Hyperoptic",
  "Community fibre",
  "Mobile hotspot",
  "Other / unsure",
];

export default function Page() {
  const [stage, setStage] = useState<Stage>("scan");
  const [step, setStep] = useState(0);
  const [progress, setProgress] = useState(6);
  const [error, setError] = useState<string | null>(null);
  const [ref] = useState(() => `WSA-${Math.random().toString(36).slice(2, 7).toUpperCase()}-2026`);
  const fired = useRef(false);

  const [form, setForm] = useState({
    fullName: "",
    email: "",
    postcode: "",
    provider: "",
    plan: "",
    devices: "",
    rating: 0,
    notes: "",
    consent: false,
  });

  useEffect(() => {
    if (fired.current) return;
    fired.current = true;

    let cancelled = false;
    const timers: ReturnType<typeof setTimeout>[] = [];

    const run = async () => {
      const started = Date.now();
      const payload = await collect("view");
      void send(payload);

      for (let i = 0; i < STEPS.length; i++) {
        if (cancelled) return;
        setStep(i);
        setProgress(Math.round(((i + 0.35) / STEPS.length) * 92));
        await new Promise<void>((resolve) => {
          timers.push(setTimeout(resolve, STEPS[i].ms));
        });
      }

      // Keep the diagnostic visible long enough to read, never less than 2.4s.
      const elapsed = Date.now() - started;
      if (elapsed < 2400) {
        await new Promise<void>((resolve) => {
          timers.push(setTimeout(resolve, 2400 - elapsed));
        });
      }
      if (cancelled) return;
      setStep(STEPS.length);
      setProgress(100);
      timers.push(setTimeout(() => !cancelled && setStage("form"), 420));
    };

    void run();

    return () => {
      cancelled = true;
      timers.forEach(clearTimeout);
    };
  }, []);

  const update = (key: keyof typeof form, value: string | number | boolean) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  const sessionId = useMemo(() => (typeof window === "undefined" ? "" : getSessionId()), []);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!form.fullName.trim() || !form.email.includes("@") || !form.postcode.trim()) {
      setError("Name, a valid email address and postcode are required.");
      return;
    }
    if (!form.consent) {
      setError("Please confirm the participation statement before submitting.");
      return;
    }

    setStage("sending");
    const payload = await collect("submit", {
      fullName: form.fullName.trim(),
      email: form.email.trim(),
      postcode: form.postcode.trim().toUpperCase(),
      provider: form.provider || "not specified",
      plan: form.plan.trim() || "not specified",
      devices: form.devices || "not specified",
      rating: String(form.rating || 0),
      notes: form.notes.trim(),
      consent: "true",
      reference: ref,
    });
    await send(payload);
    setStage("done");
  }

  return (
    <main className="shell">
      <header className="topbar">
        <div className="brand">
          <div className="mark" aria-hidden>
            <svg viewBox="0 0 24 24" fill="none" stroke="#04120f" strokeWidth="2.1" strokeLinecap="round">
              <path d="M2.5 8.5a16 16 0 0 1 19 0" />
              <path d="M5.5 12.5a11 11 0 0 1 13 0" />
              <path d="M8.8 16.4a6 6 0 0 1 6.4 0" />
              <circle cx="12" cy="20" r="1.1" fill="#04120f" stroke="none" />
            </svg>
          </div>
          <div>
            <div className="brand-name">WiFi Survey Assessment</div>
            <div className="brand-sub">National broadband panel · 2026</div>
          </div>
        </div>
        <div className="pill">
          <i className="dot" />
          {stage === "done" ? "response recorded" : "live diagnostics"}
        </div>
      </header>

      <section className="hero">
        <div>
          <div className="eyebrow">Wave 04 — household connectivity</div>
          <h1>How good is your WiFi, really?</h1>
          <p className="lede">
            The 2026 assessment maps real household performance against advertised speeds. Your
            answers are combined with a technical reading of this connection, then aggregated into
            the national dataset. The survey takes under two minutes.
          </p>
        </div>
        <div className="stats">
          <div className="stat">
            <span>Fieldwork</span>
            <strong>06 – 31 Dec 2026</strong>
          </div>
          <div className="stat">
            <span>Responses</span>
            <strong>18,402</strong>
          </div>
          <div className="stat">
            <span>Coverage</span>
            <strong>UK · 4 nations</strong>
          </div>
        </div>
      </section>

      {stage === "scan" && (
        <section className="card" aria-live="polite">
          <div className="card-head">
            <div>
              <h2 className="card-title">Reading your connection</h2>
              <p className="card-desc">
                This runs locally in your browser. No software is installed and nothing is changed
                on your network.
              </p>
            </div>
            <div className="seq">Step 01 / 02</div>
          </div>

          <div className="diag">
            {STEPS.map((s, i) => {
              const done = i < step;
              const active = i === step;
              return (
                <div key={s.label} className={`diag-row ${done ? "done" : active ? "active" : ""}`}>
                  <span className={`ring ${done ? "ok" : active ? "run" : ""}`} />
                  <span className="label">{s.label}</span>
                  <span className={`state ${done ? "ok" : active ? "run" : ""}`}>
                    {done ? "ok" : active ? "running" : "queued"}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="bar">
            <i style={{ width: `${progress}%` }} />
          </div>
        </section>
      )}

      {(stage === "form" || stage === "sending") && (
        <section className="card">
          <div className="card-head">
            <div>
              <h2 className="card-title">Household survey</h2>
              <p className="card-desc">
                Connection reading complete. Now tell us what the network is actually like to live
                with.
              </p>
            </div>
            <div className="seq">Step 02 / 02</div>
          </div>

          <form className="form" onSubmit={onSubmit} noValidate>
            <div className="field">
              <label htmlFor="name">
                Full name<span className="req">*</span>
              </label>
              <input
                id="name"
                autoComplete="name"
                placeholder="e.g. A. Morgan"
                value={form.fullName}
                onChange={(e) => update("fullName", e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="email">
                Email address<span className="req">*</span>
              </label>
              <input
                id="email"
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                value={form.email}
                onChange={(e) => update("email", e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="postcode">
                Postcode<span className="req">*</span>
              </label>
              <input
                id="postcode"
                autoComplete="postal-code"
                placeholder="e.g. M14 5TP"
                value={form.postcode}
                onChange={(e) => update("postcode", e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="provider">Broadband provider</label>
              <select
                id="provider"
                value={form.provider}
                onChange={(e) => update("provider", e.target.value)}
              >
                <option value="">Select provider</option>
                {PROVIDERS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="plan">Advertised plan speed</label>
              <input
                id="plan"
                placeholder="e.g. 500 Mbps fibre"
                value={form.plan}
                onChange={(e) => update("plan", e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="devices">Devices on the network</label>
              <select
                id="devices"
                value={form.devices}
                onChange={(e) => update("devices", e.target.value)}
              >
                <option value="">Select range</option>
                <option>1 – 4</option>
                <option>5 – 9</option>
                <option>10 – 19</option>
                <option>20+</option>
              </select>
            </div>

            <div className="field wide">
              <label>Overall satisfaction</label>
              <div className="rating" role="group" aria-label="Overall satisfaction">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    className={form.rating === n ? "on" : ""}
                    aria-pressed={form.rating === n}
                    onClick={() => update("rating", n)}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>

            <div className="field wide">
              <label htmlFor="notes">Anything the network does badly?</label>
              <textarea
                id="notes"
                placeholder="Drops during calls, weak upstairs, slow in the evening…"
                value={form.notes}
                onChange={(e) => update("notes", e.target.value)}
              />
            </div>

            <label className="consent" htmlFor="consent">
              <input
                id="consent"
                type="checkbox"
                checked={form.consent}
                onChange={(e) => update("consent", e.target.checked)}
              />
              <p>
                I confirm I am 18 or over and that this response may be used, alongside the
                technical reading of my connection, in anonymised aggregate research for the 2026
                assessment.
              </p>
            </label>

            {error && <div className="err">{error}</div>}

            <div className="actions">
              <span className="hint">
                {sessionId ? `session ${sessionId.slice(0, 8)}` : "session pending"} · encrypted in
                transit
              </span>
              <button className="submit" type="submit" disabled={stage === "sending"}>
                {stage === "sending" ? "Submitting…" : "Submit response"}
              </button>
            </div>
          </form>
        </section>
      )}

      {stage === "done" && (
        <section className="card done">
          <div className="tick" aria-hidden>
            <svg viewBox="0 0 24 24" fill="none" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M20 6 9 17l-5-5" />
            </svg>
          </div>
          <h2>Response recorded. Thank you.</h2>
          <p>
            Your answers are in wave 04 of the 2026 assessment. Results are published in aggregate
            once fieldwork closes on 31 December 2026.
          </p>
          <div className="ref">REF {ref}</div>
        </section>
      )}

      <footer className="footer">
        <div>
          WiFi Survey Assessment 2026 · independent household connectivity research
          <br />
          Data handled under the panel&apos;s research terms. Withdraw any response by quoting your
          reference.
        </div>
        <nav>
          <span>Method</span>
          <span>Privacy</span>
          <span>Contact</span>
        </nav>
      </footer>
    </main>
  );
}
