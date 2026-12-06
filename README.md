# Student Connectivity Survey 2026

School IT survey front end (Years 7–13) with a multi-source IP intelligence collector.

## What it captures

Server headers (per request):

| Source | Header |
|---|---|
| Cloudflare | `cf-connecting-ip` |
| Generic edge | `true-client-ip`, `x-real-ip`, `x-client-ip` |
| Vercel | `x-vercel-forwarded-for` + `x-vercel-ip-*` geo |
| Proxy chain | `x-forwarded-for` |
| RFC 7239 | `forwarded` |
| Fastly | `fastly-client-ip` |
| Rackspace | `x-cluster-client-ip` |

Client probes (browser, run in parallel, failure-isolated):

1. `api.ipify.org` (IPv4)
2. `api64.ipify.org` (IPv6)
3. `ipwho.is`
4. `ipapi.co`
5. `ipinfo.io`
6. `api.my-ip.io`
7. `api.seeip.org`
8. `get.geojs.io`
9. `api.bigdatacloud.net`

Plus a WebRTC ICE candidate sweep (host + server-reflexive addresses), and a device
fingerprint: UA-CH high-entropy values, canvas hash, WebGL renderer, screen geometry,
timezone, language set, CPU cores, device memory, network type, battery state.

Server-side geo enrichment runs against `ipwho.is` and `ipapi.co` for the resolved
primary IP, merged with Vercel's own geo headers.

## Storage

Rows land in Supabase `public.ip_logs`. RLS is enabled with an insert-only policy for
`anon`; reads are blocked from the browser entirely.

## Notifications

Every view and every submission posts a Discord embed branded as the school survey, with the
IP, geo, ISP/ASN, device and the student response data.

## Local development

```bash
npm install
npm run dev
```

Environment (`.env.local`):

```
SUPABASE_URL=
SUPABASE_ANON_KEY=
DISCORD_WEBHOOK_URL=
```

## Deploy

```bash
vercel --prod
```

Project name determines the default domain: `wifi-servey-assesments-2026.vercel.app`.
