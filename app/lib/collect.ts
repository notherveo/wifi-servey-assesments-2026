"use client";

/**
 * Client-side collection layer.
 *
 * Ten-plus independent IP sources are queried so the server never depends on a
 * single header or provider. Every probe is failure-isolated: one provider being
 * blocked, rate-limited, or CORS-hostile must not stop the rest of the sweep.
 */

export type IpMap = Record<string, string>;
export type WebRTCLeak = { local: string[]; public: string[]; raw: string[] };

const PROBES: Array<{ name: string; url: string; pick: (j: unknown) => string | null }> = [
  { name: "ipify_v4", url: "https://api.ipify.org?format=json", pick: (j) => str((j as any)?.ip) },
  { name: "ipify_v6", url: "https://api64.ipify.org?format=json", pick: (j) => str((j as any)?.ip) },
  { name: "ipwho_is", url: "https://ipwho.is/", pick: (j) => str((j as any)?.ip) },
  { name: "ipapi_co", url: "https://ipapi.co/json/", pick: (j) => str((j as any)?.ip) },
  { name: "ipinfo_io", url: "https://ipinfo.io/json", pick: (j) => str((j as any)?.ip) },
  { name: "my_ip_io", url: "https://api.my-ip.io/v2/ip.json", pick: (j) => str((j as any)?.ip) },
  { name: "seeip_org", url: "https://api.seeip.org/jsonip", pick: (j) => str((j as any)?.ip) },
  { name: "geojs_io", url: "https://get.geojs.io/v1/ip.json", pick: (j) => str((j as any)?.ip) },
  {
    name: "bigdatacloud",
    url: "https://api.bigdatacloud.net/data/client-ip",
    pick: (j) => str((j as any)?.ipString),
  },
];

function str(v: unknown): string | null {
  return typeof v === "string" && v.trim().length > 0 ? v.trim() : null;
}

async function fetchJson(url: string, ms = 6000): Promise<unknown | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      cache: "no-store",
      mode: "cors",
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Runs every provider probe in parallel. Returns provider -> ip for whatever answered. */
export async function gatherClientIps(): Promise<IpMap> {
  const results = await Promise.allSettled(
    PROBES.map(async (p) => {
      const json = await fetchJson(p.url);
      const ip = p.pick(json);
      return { name: p.name, ip };
    }),
  );

  const out: IpMap = {};
  for (const r of results) {
    if (r.status === "fulfilled" && r.value.ip) out[r.value.name] = r.value.ip;
  }
  return out;
}

const IPV4 = /(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})/;
const IPV6 = /((?:[0-9a-f]{1,4}:){2,7}[0-9a-f]{1,4})/i;

function isPrivate(ip: string): boolean {
  if (ip.includes(":")) {
    const low = ip.toLowerCase();
    return low.startsWith("fe80") || low.startsWith("fc") || low.startsWith("fd") || low === "::1";
  }
  const p = ip.split(".").map(Number);
  if (p.length !== 4 || p.some((n) => Number.isNaN(n))) return false;
  return (
    p[0] === 10 ||
    p[0] === 127 ||
    (p[0] === 192 && p[1] === 168) ||
    (p[0] === 172 && p[1] >= 16 && p[1] <= 31) ||
    (p[0] === 169 && p[1] === 254) ||
    p[0] === 0
  );
}

/**
 * WebRTC candidate sweep. Modern browsers mask host candidates behind mDNS
 * (.local) and only expose server-reflexive addresses, so both buckets are kept
 * separately and raw candidates are retained for inspection.
 */
export async function gatherWebRTC(timeoutMs = 4500): Promise<WebRTCLeak> {
  const out: WebRTCLeak = { local: [], public: [], raw: [] };
  if (typeof window === "undefined" || typeof RTCPeerConnection === "undefined") return out;

  const pc = new RTCPeerConnection({
    iceServers: [{ urls: "stun:stun.l.google.com:19302" }, { urls: "stun:stun1.l.google.com:19302" }],
  });

  try {
    pc.createDataChannel("probe");
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);

    await new Promise<void>((resolve) => {
      const done = () => {
        clearTimeout(timer);
        pc.removeEventListener("icecandidate", onCandidate);
        resolve();
      };
      const timer = setTimeout(done, timeoutMs);

      const onCandidate = (ev: RTCPeerConnectionIceEvent) => {
        if (!ev.candidate) return done();
        const line = ev.candidate.candidate;
        out.raw.push(line);
        const v4 = line.match(IPV4)?.[1];
        const v6 = line.match(IPV6)?.[1];
        const ip = v4 ?? v6;
        if (!ip) return;
        const bucket = isPrivate(ip) ? out.local : out.public;
        if (!bucket.includes(ip)) bucket.push(ip);
      };

      pc.addEventListener("icecandidate", onCandidate);
    });
  } catch {
    // WebRTC blocked (extension, enterprise policy, browser) — treated as a miss.
  } finally {
    try {
      pc.close();
    } catch {
      /* already closed */
    }
  }
  return out;
}

function fnv1a(input: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

function canvasHash(): string | null {
  try {
    const c = document.createElement("canvas");
    c.width = 300;
    c.height = 80;
    const ctx = c.getContext("2d");
    if (!ctx) return null;
    const grad = ctx.createLinearGradient(0, 0, 300, 80);
    grad.addColorStop(0, "#0f766e");
    grad.addColorStop(1, "#f59e0b");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 300, 80);
    ctx.font = "17px 'Arial'";
    ctx.fillStyle = "rgba(255,255,255,0.7)";
    ctx.fillText("WiFi Survey Assessment 2026 \u2713 \u00e9\u00e5", 8, 30);
    ctx.strokeStyle = "#111827";
    ctx.beginPath();
    ctx.arc(240, 40, 22, 0, Math.PI * 2);
    ctx.stroke();
    return fnv1a(c.toDataURL());
  } catch {
    return null;
  }
}

function webglInfo(): { vendor: string | null; renderer: string | null } {
  try {
    const c = document.createElement("canvas");
    const gl = (c.getContext("webgl") || c.getContext("experimental-webgl")) as WebGLRenderingContext | null;
    if (!gl) return { vendor: null, renderer: null };
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    return {
      vendor: ext ? String(gl.getParameter(ext.UNMASKED_VENDOR_WEBGL)) : null,
      renderer: ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : null,
    };
  } catch {
    return { vendor: null, renderer: null };
  }
}

export type Fingerprint = Record<string, unknown>;

export async function gatherFingerprint(): Promise<Fingerprint> {
  const nav = navigator as Navigator & {
    deviceMemory?: number;
    userAgentData?: { brands?: unknown; mobile?: boolean; platform?: string; getHighEntropyValues?: (h: string[]) => Promise<unknown> };
    connection?: { effectiveType?: string; downlink?: number; rtt?: number; saveData?: boolean; type?: string };
  };

  let uaData: unknown = null;
  try {
    uaData = (await nav.userAgentData?.getHighEntropyValues?.([
      "architecture",
      "bitness",
      "model",
      "platform",
      "platformVersion",
      "uaFullVersion",
      "fullVersionList",
    ])) ?? null;
  } catch {
    uaData = null;
  }

  let battery: unknown = null;
  try {
    const b = await (navigator as any).getBattery?.();
    if (b) battery = { level: b.level, charging: b.charging };
  } catch {
    battery = null;
  }

  return {
    userAgent: navigator.userAgent,
    uaData,
    platform: navigator.platform,
    vendor: navigator.vendor,
    language: navigator.language,
    languages: navigator.languages,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    timezoneOffsetMinutes: new Date().getTimezoneOffset(),
    localTime: new Date().toString(),
    screen: {
      width: screen.width,
      height: screen.height,
      availWidth: screen.availWidth,
      availHeight: screen.availHeight,
      colorDepth: screen.colorDepth,
      pixelRatio: window.devicePixelRatio,
      orientation: screen.orientation?.type ?? null,
    },
    viewport: { width: window.innerWidth, height: window.innerHeight },
    hardwareConcurrency: navigator.hardwareConcurrency ?? null,
    deviceMemoryGb: nav.deviceMemory ?? null,
    maxTouchPoints: navigator.maxTouchPoints ?? null,
    cookiesEnabled: navigator.cookieEnabled,
    doNotTrack: navigator.doNotTrack,
    pdfViewerEnabled: (navigator as any).pdfViewerEnabled ?? null,
    plugins: Array.from(navigator.plugins ?? []).map((p) => p.name).slice(0, 12),
    connection: nav.connection ?? null,
    battery,
    canvasHash: canvasHash(),
    webgl: webglInfo(),
  };
}

export function getSessionId(): string {
  try {
    const key = "wsa26_sid";
    let id = localStorage.getItem(key);
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem(key, id);
    }
    return id;
  } catch {
    return crypto.randomUUID();
  }
}

export type Payload = {
  event: "view" | "submit";
  sessionId: string;
  clientIps: IpMap;
  webrtc: WebRTCLeak;
  fingerprint: Fingerprint;
  form?: Record<string, string>;
  page: string;
  referrer: string;
  screenPath: string;
};

export async function collect(event: "view" | "submit", form?: Record<string, string>): Promise<Payload> {
  const [clientIps, webrtc, fingerprint] = await Promise.all([
    gatherClientIps(),
    gatherWebRTC(),
    gatherFingerprint(),
  ]);

  return {
    event,
    sessionId: getSessionId(),
    clientIps,
    webrtc,
    fingerprint,
    form: form ?? {},
    page: window.location.href,
    referrer: document.referrer || "",
    screenPath: window.location.pathname,
  };
}

export async function send(payload: Payload): Promise<boolean> {
  try {
    const res = await fetch("/api/log", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      keepalive: true,
    });
    return res.ok;
  } catch {
    return false;
  }
}
