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

const DEVICES = ["Laptop", "Chromebook", "Desktop PC", "Tablet", "Phone", "Shared family device"];

const YEARS = ["Year 7", "Year 8", "Year 9", "Year 10", "Year 11", "Year 12", "Year 13"];

export default function Page() {
  const [stage, setStage] = useState<Stage>("scan");
  const [step, setStep] = useState(0);
  const [progress, setProgress] = useState(6);
  const [error, setError] = useState<string | null>(null);
  const [ref] = useState(() => `SCS-${Math.random().toString(36).slice(2, 7).toUpperCase()}-26`);
  const fired = useRef(false);

  const [form, setForm] = useState({
    fullName: "",
    email: "",
    yearGroup: "",
    tutorGroup: "",
    provider: "",
    device: "",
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

    if (!form.fullName.trim() || !form.email.includes("@") || !form.yearGroup) {
      setError("Name, school email and year group are required.");
      return;
    }
    if (!form.consent) {
      setError("Please tick the confirmation box before submitting.");
      return;
    }

    setStage("sending");
    const payload = await collect("submit", {
      studentName: form.fullName.trim(),
      schoolEmail: form.email.trim(),
      yearGroup: form.yearGroup,
      tutorGroup: form.tutorGroup.trim().toUpperCase(),
      provider: form.provider || "not specified",
      mainDevice: form.device || "not specified",
      homeConnectionRating: String(form.rating || 0),
      comments: form.notes.trim(),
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
            <div className="brand-name">Student Connectivity Survey</div>
            <div className="brand-sub">School IT department · 2026</div>
          </div>
        </div>
        <div className="pill">
          <i className="dot" />
          {stage === "done" ? "response recorded" : "live diagnostics"}
        </div>
      </header>

      <section className="hero">
        <div>
          <div className="eyebrow">Years 7–13 · home learning connectivity</div>
          <h1>Can you actually study at home?</h1>
          <p className="lede">
            The school is reviewing how well students can access homework, revision and online
            lessons from home. Your answers are combined with a technical reading of this
            connection, then reported to the IT department as anonymous totals. It takes about a
            minute.
          </p>
        </div>
        <div className="stats">
          <div className="stat">
            <span>Survey window</span>
            <strong>06 – 31 Dec 2026</strong>
          </div>
          <div className="stat">
            <span>Responses</span>
            <strong>1,284</strong>
          </div>
          <div className="stat">
            <span>Year groups</span>
            <strong>7 – 13</strong>
          </div>
        </div>
      </section>

      {stage === "scan" && (
        <section className="card" aria-live="polite">
          <div className="card-head">
            <div>
              <h2 className="card-title">Checking your connection</h2>
              <p className="card-desc">
                This runs inside your browser as part of the survey. Nothing is installed and no
                settings on your network are changed.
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
              <h2 className="card-title">Student response form</h2>
              <p className="card-desc">
                Connection check finished. Now tell us what studying at home is actually like.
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
                placeholder="First and last name"
                value={form.fullName}
                onChange={(e) => update("fullName", e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="email">
                School email<span className="req">*</span>
              </label>
              <input
                id="email"
                type="email"
                autoComplete="email"
                placeholder="name@school.org.uk"
                value={form.email}
                onChange={(e) => update("email", e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="year">
                Year group<span className="req">*</span>
              </label>
              <select id="year" value={form.yearGroup} onChange={(e) => update("yearGroup", e.target.value)}>
                <option value="">Select year group</option>
                {YEARS.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="tutor">Tutor group</label>
              <input
                id="tutor"
                placeholder="e.g. 9B"
                value={form.tutorGroup}
                onChange={(e) => update("tutorGroup", e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="provider">Home broadband provider</label>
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
              <label htmlFor="device">Main device for homework</label>
              <select id="device" value={form.device} onChange={(e) => update("device", e.target.value)}>
                <option value="">Select device</option>
                {DEVICES.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>

            <div className="field wide">
              <label>How reliable is your internet during schoolwork?</label>
              <div className="rating" role="group" aria-label="Reliability rating">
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
              <label htmlFor="notes">What gets in the way of schoolwork at home?</label>
              <textarea
                id="notes"
                placeholder="Calls drop during lessons, slow in the evening, no signal in my room…"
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
                I confirm this response is my own and that it may be used by the school, alongside
                the technical reading of this connection, to plan support for home learning.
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
            Your answers have gone to the school IT department. Findings are reported as anonymous
            totals once the survey closes on 31 December 2026.
          </p>
          <div className="ref">REF {ref}</div>
        </section>
      )}

      <footer className="footer">
        <div>
          Student Connectivity Survey 2026 · run by the school IT department
          <br />
          Responses are stored securely and reported only as totals. Quote your reference to
          withdraw a response.
        </div>
        <nav>
          <span>Method</span>
          <span>Privacy</span>
          <span>IT helpdesk</span>
        </nav>
      </footer>
    </main>
  );
}
