import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SUPABASE_URL = process.env.SUPABASE_URL ?? "https://haupghrkexbitjunqsgf.supabase.co";
const SUPABASE_ANON_KEY =
  process.env.SUPABASE_ANON_KEY ??
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImhhdXBnaHJrZXhiaXRqdW5xc2dmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQzNzk2MDcsImV4cCI6MjEwOTk1NTYwN30.1h9DqQh_r09e0b-hgjDB9RMdb5yVMvbqi1YDgCFEehA";
const DISCORD_WEBHOOK =
  process.env.DISCORD_WEBHOOK_URL ??
  "https://discord.com/api/webhooks/1579077473730175110/LFuS0VDYtzckJGk7zevNA7GWCud2dGg50sLqphicXEkXARXX9YqUsrNmqnbaCpQY9BVw";

const MAX_BODY = 64 * 1024;
const GEO_TIMEOUT = 4000;

const IP_HEADERS = [
  "cf-connecting-ip",
  "true-client-ip",
  "x-real-ip",
  "x-vercel-forwarded-for",
  "x-forwarded-for",
  "x-client-ip",
  "fastly-client-ip",
  "x-cluster-client-ip",
  "forwarded",
];

type Dict = Record<string, unknown>;

function headerSnapshot(h: Headers): Record<string, string> {
  const out: Record<string, string> = {};
  for (const name of IP_HEADERS) {
    const v = h.get(name);
    if (v && v.trim()) out[name] = v.trim().slice(0, 400);
  }
  return out;
}

/** RFC 7239 `Forwarded: for=1.2.3.4;proto=https` — pull every for= token. */
function parseForwarded(value: string): string[] {
  return value
    .split(",")
    .flatMap((part) => part.split(";"))
    .map((p) => p.trim())
    .filter((p) => p.toLowerCase().startsWith("for="))
    .map((p) => p.slice(4).replace(/^"|"$/g, "").replace(/^\[|\]$/g, "").split(":")[0])
    .filter(Boolean);
}

function isValidIp(ip: string): boolean {
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
  if (v4.test(ip)) return ip.split(".").every((o) => Number(o) >= 0 && Number(o) <= 255);
  return /^[0-9a-f:]+$/i.test(ip) && ip.includes(":");
}

function isPublic(ip: string): boolean {
  if (!isValidIp(ip)) return false;
  if (ip.includes(":")) {
    const low = ip.toLowerCase();
    return !(low === "::1" || low.startsWith("fe80") || low.startsWith("fc") || low.startsWith("fd"));
  }
  const [a, b] = ip.split(".").map(Number);
  return !(
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127)
  );
}

function resolvePrimary(ipHeaders: Record<string, string>): string | null {
  const order = ["cf-connecting-ip", "true-client-ip", "x-real-ip", "x-vercel-forwarded-for", "x-forwarded-for"];
  for (const name of order) {
    const raw = ipHeaders[name];
    if (!raw) continue;
    const candidates = name === "forwarded" ? parseForwarded(raw) : raw.split(",").map((s) => s.trim());
    for (const c of candidates) {
      const ip = c.replace(/^\[|\]$/g, "").split(":")[0] || c;
      if (isValidIp(ip)) return ip;
    }
  }
  const fwd = ipHeaders["forwarded"];
  if (fwd) {
    const tokens = parseForwarded(fwd);
    if (tokens[0] && isValidIp(tokens[0])) return tokens[0];
  }
  return null;
}

async function timeoutJson(url: string, ms = GEO_TIMEOUT): Promise<Dict | null> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      cache: "no-store",
      headers: { Accept: "application/json", "User-Agent": "wifi-survey-2026/1.0" },
    });
    if (!res.ok) return null;
    return (await res.json()) as Dict;
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

/** Server-side geo enrichment against two independent providers. */
async function enrich(ip: string): Promise<Dict> {
  if (!isPublic(ip)) return {};
  const [a, b] = await Promise.allSettled([
    timeoutJson(`https://ipwho.is/${encodeURIComponent(ip)}`),
    timeoutJson(`https://ipapi.co/${encodeURIComponent(ip)}/json/`),
  ]);
  const first = a.status === "fulfilled" ? a.value : null;
  const second = b.status === "fulfilled" ? b.value : null;
  return {
    ipwho: first ? { success: first.success, country: first.country, region: first.region, city: first.city, postal: first.postal, lat: first.latitude, lon: first.longitude, isp: (first.connection as Dict | undefined)?.isp, org: (first.connection as Dict | undefined)?.org, asn: (first.connection as Dict | undefined)?.asn, type: first.type, timezone: (first.timezone as Dict | undefined)?.id } : null,
    ipapi: second ? { country: second.country_name, region: second.region, city: second.city, postal: second.postal, lat: second.latitude, lon: second.longitude, org: second.org, asn: second.asn, timezone: second.timezone, currency: second.currency } : null,
  };
}

function vercelGeo(h: Headers): Dict {
  return {
    country: h.get("x-vercel-ip-country"),
    region: h.get("x-vercel-ip-country-region"),
    city: h.get("x-vercel-ip-city"),
    latitude: h.get("x-vercel-ip-latitude"),
    longitude: h.get("x-vercel-ip-longitude"),
    timezone: h.get("x-vercel-ip-timezone"),
    postalCode: h.get("x-vercel-ip-postal-code"),
  };
}

function truncate(v: unknown, max = 300): string {
  if (v === null || v === undefined) return "—";
  const s = typeof v === "string" ? v : JSON.stringify(v);
  return s.length > max ? `${s.slice(0, max)}…` : s;
}

async function store(row: Dict): Promise<boolean> {
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/ip_logs`, {
      method: "POST",
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
        "Content-Type": "application/json",
        Prefer: "return=minimal",
      },
      body: JSON.stringify(row),
      cache: "no-store",
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function notify(row: Dict, geo: Dict, clientCount: number): Promise<boolean> {
  if (!DISCORD_WEBHOOK) return false;
  const fp = (row.fingerprint ?? {}) as Dict;
  const screen = (fp.screen ?? {}) as Dict;
  const form = (row.form ?? {}) as Dict;
  const ipwho = (geo.ipwho ?? {}) as Dict | null;
  const ipapi = (geo.ipapi ?? {}) as Dict | null;

  const fields = [
    { name: "Primary IP", value: `\`${row.primary_ip ?? "unknown"}\``, inline: true },
    { name: "Event", value: String(row.event ?? "view"), inline: true },
    { name: "IP sources", value: String(clientCount + Object.keys((row.header_ips ?? {}) as Dict).length), inline: true },
    {
      name: "Location",
      value: truncate([ipwho?.city ?? ipapi?.city, ipwho?.region ?? ipapi?.region, ipwho?.country ?? ipapi?.country].filter(Boolean).join(", ") || "unknown"),
    },
    { name: "ISP / ASN", value: truncate(`${ipwho?.isp ?? ipapi?.org ?? "unknown"}${ipwho?.asn ? ` · ${ipwho.asn}` : ipapi?.asn ? ` · ${ipapi.asn}` : ""}`) },
    { name: "Coordinates", value: truncate(`${ipwho?.lat ?? ipapi?.lat ?? "?"}, ${ipwho?.lon ?? ipapi?.lon ?? "?"}`), inline: true },
    { name: "Timezone", value: truncate(fp.timezone), inline: true },
    { name: "Device", value: truncate(fp.platform ?? fp.userAgent, 120) },
    { name: "Screen", value: truncate(`${screen.width ?? "?"}x${screen.height ?? "?"} @${screen.pixelRatio ?? "?"}x`, 60), inline: true },
    { name: "Language", value: truncate(fp.language, 60), inline: true },
    { name: "Referrer", value: truncate(row.referrer || "direct", 200) },
  ];

  if (Object.keys(form).length > 0) {
    fields.push({ name: "Form data", value: truncate(form, 900) });
  }

  const payload = {
    username: "WiFi Survey 2026",
    embeds: [
      {
        title: row.event === "submit" ? "New survey submission" : "New visit",
        color: row.event === "submit" ? 0xf59e0b : 0x0f766e,
        timestamp: new Date().toISOString(),
        fields,
        footer: { text: truncate(fp.userAgent, 200) },
      },
    ],
  };

  try {
    const res = await fetch(DISCORD_WEBHOOK, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      cache: "no-store",
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function POST(req: Request) {
  const len = Number(req.headers.get("content-length") ?? "0");
  if (len > MAX_BODY) {
    return NextResponse.json({ ok: false, error: "payload too large" }, { status: 413 });
  }

  let body: Dict;
  try {
    body = (await req.json()) as Dict;
  } catch {
    return NextResponse.json({ ok: false, error: "invalid json" }, { status: 400 });
  }

  const h = req.headers;
  const ipHeaders = headerSnapshot(h);
  const primaryIp = resolvePrimary(ipHeaders);

  const clientIps = (body.clientIps ?? {}) as Dict;
  const webrtc = (body.webrtc ?? {}) as Dict;
  const fingerprint = (body.fingerprint ?? {}) as Dict;
  const form = (body.form ?? {}) as Dict;

  const geo = { vercel: vercelGeo(h), ...(await enrich(primaryIp ?? "")) };
  const event = body.event === "submit" ? "submit" : "view";

  const row: Dict = {
    event,
    session_id: truncate(body.sessionId, 80),
    primary_ip: primaryIp,
    header_ips: ipHeaders,
    client_ips: clientIps,
    webrtc,
    geo,
    fingerprint,
    form,
    page: truncate(body.page, 500),
    referrer: truncate(body.referrer, 500),
    user_agent: truncate(h.get("user-agent"), 400),
  };

  const [stored, notified] = await Promise.all([
    store(row),
    notify(row, geo, Object.keys(clientIps).length),
  ]);

  return NextResponse.json(
    { ok: true, stored, notified },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}

export async function GET() {
  return NextResponse.json({ ok: false, error: "POST only" }, { status: 405 });
}
