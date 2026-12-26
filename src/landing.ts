/**
 * Human-readable status & discovery page (`GET /`, `HEAD /`, and browser `GET /mcp`) for the hosted MCP connector.
 *
 * Browsers and marketplace reviewers receive a self-contained, zero-external-CDN HTML landing page;
 * CLI and automated discovery clients (non-`text/html` `Accept`) receive a JSON descriptor on `/`.
 * All dynamic values are sourced from validated `HttpSettings` (never raw `Host` headers) and
 * HTML-escaped to prevent XSS.
 */

import { SEGNALS_LINKS } from "./links.js";

export const DOCS_URL = "https://segnals.com/docs/mcp-and-ai-agents";
export const WEBSITE_URL = "https://segnals.com";
export const GITHUB_URL = "https://github.com/eidostein/segnals-mcp";
export const GLAMA_URL = "https://glama.ai/mcp/connectors/io.github.eidostein/segnals-mcp";
export const YOUTUBE_CHANNEL_URL = "https://www.youtube.com/@segnalsapp";

export interface SetupVideo {
  readonly lang: "en" | "de";
  readonly langLabel: string;
  readonly name: string;
  readonly description: string;
  readonly duration: string;
  readonly durationDisplay: string;
  readonly uploadDate: string;
  readonly watchUrl: string;
  readonly embedUrl: string;
  readonly thumbnailUrl: string;
}

export const SETUP_VIDEOS: readonly SetupVideo[] = [
  {
    lang: "en",
    langLabel: "English",
    name: "Claude, ChatGPT & Antigravity MCP Trading Bot Setup (OAuth)",
    description:
      "Official 2-click Hosted OAuth 2.1 + PKCE setup walkthrough for connecting Segnals MCP to Claude, ChatGPT, and Antigravity.",
    duration: "PT3M20S",
    durationDisplay: "3:20",
    uploadDate: "2026-12-16T00:00:00Z",
    watchUrl: "https://www.youtube.com/watch?v=vNk04i5qi60",
    embedUrl: "https://www.youtube-nocookie.com/embed/vNk04i5qi60",
    thumbnailUrl: "https://i.ytimg.com/vi/vNk04i5qi60/hqdefault.jpg",
  },
  {
    lang: "de",
    langLabel: "Deutsch",
    name: "MCP Trading-Bot: Claude, ChatGPT & Antigravity (OAuth Setup)",
    description:
      "Offizielle Anleitung zum 2-Klick Hosted OAuth 2.1 + PKCE Setup von Segnals MCP mit Claude, ChatGPT und Antigravity.",
    duration: "PT2M42S",
    durationDisplay: "2:42",
    uploadDate: "2026-12-16T00:00:00Z",
    watchUrl: "https://www.youtube.com/watch?v=q_B50rY0mz0",
    embedUrl: "https://www.youtube-nocookie.com/embed/q_B50rY0mz0",
    thumbnailUrl: "https://i.ytimg.com/vi/q_B50rY0mz0/hqdefault.jpg",
  },
] as const;

export const ROOT_SECURITY_HEADERS: Readonly<Record<string, string>> = {
  "Cache-Control": "no-store",
  Vary: "Accept",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'",
};

export interface RootPageInput {
  version: string;
  publicUrl: string;
  publicOrigin: string;
  resourcePath: string;
  toolCount: number;
  ready: boolean;
}

export interface RootDescriptor {
  name: "segnals-mcp";
  version: string;
  transport: "streamable-http";
  mcp_endpoint: string;
  oauth_protected_resource: string;
  health: string;
  docs: string;
  website: string;
  links: {
    docs: string;
    website: string;
    github: string;
    glama: string;
    youtube: string;
  };
}

/** Escape HTML special characters so dynamic text can never break out of text or attribute context. */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** True when the client's `Accept` header explicitly allows `text/html` (with q > 0). */
export function acceptsHtml(acceptHeader: string | string[] | undefined): boolean {
  const raw = Array.isArray(acceptHeader) ? acceptHeader.join(",") : (acceptHeader ?? "");
  for (const part of raw.split(",")) {
    const [mediaTypeRaw, ...params] = part.split(";");
    if (mediaTypeRaw.trim().toLowerCase() !== "text/html") continue;
    const qParam = params.map((p) => p.trim().toLowerCase()).find((p) => p.startsWith("q="));
    if (qParam !== undefined) {
      const q = Number.parseFloat(qParam.slice(2));
      if (Number.isFinite(q) && q <= 0) continue;
    }
    return true;
  }
  return false;
}

/** Machine-readable JSON descriptor returned for non-HTML `GET /` requests. */
export function buildRootDescriptor(input: RootPageInput): RootDescriptor {
  return {
    name: "segnals-mcp",
    version: input.version,
    transport: "streamable-http",
    mcp_endpoint: input.publicUrl,
    oauth_protected_resource: `${input.publicOrigin}/.well-known/oauth-protected-resource`,
    health: `${input.publicOrigin}/healthz`,
    docs: DOCS_URL,
    website: WEBSITE_URL,
    links: {
      docs: DOCS_URL,
      website: WEBSITE_URL,
      github: GITHUB_URL,
      glama: GLAMA_URL,
      youtube: YOUTUBE_CHANNEL_URL,
    },
  };
}

/** Build Schema.org JSON-LD graph (`Organization` + `VideoObject` entries) for the landing page. */
export function buildLandingJsonLd(): Record<string, unknown> {
  const publisher = {
    "@type": "Organization",
    "@id": `${WEBSITE_URL}/#organization`,
    name: "Segnals",
    url: WEBSITE_URL,
    sameAs: [WEBSITE_URL, GITHUB_URL, GLAMA_URL, YOUTUBE_CHANNEL_URL],
  };

  return {
    "@context": "https://schema.org",
    "@graph": [
      publisher,
      ...SETUP_VIDEOS.map((video) => ({
        "@type": "VideoObject",
        name: video.name,
        description: video.description,
        inLanguage: video.lang,
        duration: video.duration,
        uploadDate: video.uploadDate,
        thumbnailUrl: [video.thumbnailUrl],
        contentUrl: video.watchUrl,
        embedUrl: video.embedUrl,
        publisher: { "@id": publisher["@id"] },
      })),
    ],
  };
}

/** Self-contained, zero-CDN, zero-JS HTML landing page for `GET /` with `Accept: text/html`. */
export function renderLandingPage(input: RootPageInput): string {
  const version = escapeHtml(input.version);
  const endpoint = escapeHtml(input.publicUrl);
  const resourcePath = escapeHtml(input.resourcePath);
  const toolCount = escapeHtml(String(input.toolCount));
  const statusText = input.ready ? "Online · OAuth 2.1 + PKCE" : "Starting · OAuth 2.1 + PKCE";
  const statusClass = input.ready ? "badge-online" : "badge-starting";
  const jsonLd = JSON.stringify(buildLandingJsonLd()).replace(/</g, "\\u003c");
  const videoCardsHtml = SETUP_VIDEOS.map(
    (video) => `          <li>
            <a class="video-card" href="${escapeHtml(video.watchUrl)}" target="_blank" rel="noopener noreferrer">
              <span class="video-play" aria-hidden="true">&#9654;</span>
              <span class="video-meta">
                <span class="video-tags">
                  <span class="video-lang">${escapeHtml(video.langLabel)}</span>
                  <span class="video-duration">${escapeHtml(video.durationDisplay)}</span>
                </span>
                <span class="video-title">${escapeHtml(video.name)}</span>
                <span class="video-cta">Watch on YouTube &rarr;</span>
              </span>
            </a>
          </li>`,
  ).join("\n");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Segnals Hosted MCP Server</title>
  <script type="application/ld+json">${jsonLd}</script>
  <style>
    *, *::before, *::after { box-sizing: border-box; }
    :root {
      --accent: #FF5F00;
      --accent-hover: #F97316;
      --accent-soft: #FFF7ED;
      --accent-border: #FDBA74;
      --bg: #F8FAFC;
      --surface: #FFFFFF;
      --border: #E2E8F0;
      --text: #0F172A;
      --muted: #475569;
      --subtle: #64748B;
      --green-bg: #ECFDF5;
      --green-border: #A7F3D0;
      --green-text: #065F46;
      --green-dot: #10B981;
      --amber-bg: #FFFBEB;
      --amber-border: #FDE68A;
      --amber-text: #92400E;
      --amber-dot: #F59E0B;
    }
    body {
      margin: 0;
      min-height: 100vh;
      background: var(--bg);
      color: var(--text);
      font-family: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      line-height: 1.55;
      -webkit-font-smoothing: antialiased;
    }
    .wrap {
      max-width: 780px;
      margin: 0 auto;
      padding: 40px 20px 56px;
    }
    .card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 16px;
      padding: 32px;
      box-shadow: 0 1px 3px rgba(15, 23, 42, 0.06), 0 8px 24px rgba(15, 23, 42, 0.04);
    }
    .header {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      padding-bottom: 24px;
      border-bottom: 1px solid var(--border);
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 14px;
    }
    .logo {
      width: 44px;
      height: 44px;
      border-radius: 11px;
      background: linear-gradient(135deg, var(--accent), var(--accent-hover));
      color: #FFFFFF;
      font-weight: 800;
      font-size: 22px;
      display: flex;
      align-items: center;
      justify-content: center;
      letter-spacing: -0.03em;
      flex-shrink: 0;
    }
    h1 {
      margin: 0;
      font-size: 22px;
      font-weight: 700;
      letter-spacing: -0.02em;
      line-height: 1.25;
    }
    .subtitle {
      margin: 2px 0 0;
      font-size: 14px;
      color: var(--muted);
    }
    .badges {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
    }
    .badge {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      padding: 5px 11px;
      border-radius: 999px;
      font-size: 12.5px;
      font-weight: 600;
      border: 1px solid var(--border);
      white-space: nowrap;
    }
    .badge-online {
      background: var(--green-bg);
      border-color: var(--green-border);
      color: var(--green-text);
    }
    .badge-starting {
      background: var(--amber-bg);
      border-color: var(--amber-border);
      color: var(--amber-text);
    }
    .dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: var(--green-dot);
    }
    .badge-starting .dot { background: var(--amber-dot); }
    .badge-version {
      background: var(--bg);
      color: var(--muted);
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    }
    .section {
      margin-top: 24px;
    }
    .label {
      font-size: 12px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: var(--subtle);
      margin: 0 0 8px;
    }
    .endpoint-box {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 14px 16px;
      background: var(--accent-soft);
      border: 1px solid var(--accent-border);
      border-radius: 10px;
    }
    .endpoint-url {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 15px;
      font-weight: 600;
      color: var(--text);
      user-select: all;
      word-break: break-all;
    }
    .endpoint-hint {
      font-size: 12px;
      font-weight: 600;
      color: var(--accent);
      white-space: nowrap;
    }
    .cta-row {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      gap: 10px;
      margin-top: 14px;
    }
    .cta-btn {
      display: flex;
      flex-direction: column;
      gap: 2px;
      padding: 12px 14px;
      border-radius: 10px;
      text-decoration: none;
      border: 1px solid var(--border);
      background: var(--bg);
      color: var(--text);
      transition: border-color 0.15s ease, background-color 0.15s ease;
    }
    .cta-btn:hover, .cta-btn:focus-visible {
      border-color: var(--accent);
      background: var(--accent-soft);
      outline: none;
    }
    .cta-primary {
      background: linear-gradient(135deg, var(--accent), var(--accent-hover));
      border-color: var(--accent);
      color: #FFFFFF;
    }
    .cta-primary:hover, .cta-primary:focus-visible {
      background: var(--accent-hover);
      border-color: var(--accent-hover);
      color: #FFFFFF;
    }
    .cta-title {
      font-size: 13.5px;
      font-weight: 700;
    }
    .cta-sub {
      font-size: 12px;
      color: var(--muted);
    }
    .cta-primary .cta-sub {
      color: rgba(255, 255, 255, 0.9);
    }
    .mobile-steps {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
      gap: 12px;
      margin-top: 10px;
    }
    .mobile-card {
      background: var(--bg);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 14px 16px;
    }
    .mobile-card h3 {
      margin: 0 0 8px;
      font-size: 14px;
      font-weight: 700;
      color: var(--text);
    }
    .mobile-card ol {
      margin: 0;
      padding-left: 18px;
      font-size: 13px;
      color: var(--muted);
    }
    .mobile-card li + li {
      margin-top: 4px;
    }
    .mobile-card code {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 12px;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 4px;
      padding: 1px 5px;
      color: var(--text);
      user-select: all;
    }
    .explain {
      margin: 12px 0 0;
      font-size: 14.5px;
      color: var(--muted);
    }
    .explain code {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 13px;
      background: var(--bg);
      border: 1px solid var(--border);
      border-radius: 5px;
      padding: 1px 6px;
      color: var(--text);
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      gap: 12px;
      margin-top: 24px;
    }
    .fact {
      background: var(--bg);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 14px 16px;
    }
    .fact-title {
      font-size: 13.5px;
      font-weight: 700;
      color: var(--text);
      margin: 0 0 4px;
    }
    .fact-body {
      font-size: 13px;
      color: var(--muted);
      margin: 0;
    }
    .links {
      list-style: none;
      padding: 0;
      margin: 10px 0 0;
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
      gap: 10px;
    }
    .links a {
      display: flex;
      flex-direction: column;
      padding: 12px 14px;
      border: 1px solid var(--border);
      border-radius: 10px;
      text-decoration: none;
      color: var(--text);
      transition: border-color 0.15s ease, background-color 0.15s ease;
    }
    .links a:hover, .links a:focus-visible {
      border-color: var(--accent);
      background: var(--accent-soft);
      outline: none;
    }
    .link-name {
      font-size: 14px;
      font-weight: 600;
      color: var(--text);
    }
    .link-path {
      font-size: 12.5px;
      color: var(--subtle);
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      margin-top: 2px;
      word-break: break-all;
    }
    .videos {
      list-style: none;
      padding: 0;
      margin: 10px 0 0;
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
      gap: 10px;
    }
    .video-card {
      display: flex;
      align-items: flex-start;
      gap: 12px;
      padding: 14px;
      border: 1px solid var(--border);
      border-radius: 10px;
      background: var(--bg);
      text-decoration: none;
      color: var(--text);
      transition: border-color 0.15s ease, background-color 0.15s ease;
    }
    .video-card:hover, .video-card:focus-visible {
      border-color: var(--accent);
      background: var(--accent-soft);
      outline: none;
    }
    .video-play {
      width: 36px;
      height: 36px;
      border-radius: 9px;
      background: linear-gradient(135deg, var(--accent), var(--accent-hover));
      color: #FFFFFF;
      font-size: 14px;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      margin-top: 2px;
    }
    .video-meta {
      display: flex;
      flex-direction: column;
      gap: 4px;
      min-width: 0;
    }
    .video-tags {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 11.5px;
      font-weight: 600;
    }
    .video-lang {
      padding: 1px 7px;
      border-radius: 999px;
      background: var(--surface);
      border: 1px solid var(--border);
      color: var(--muted);
    }
    .video-duration {
      color: var(--subtle);
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    }
    .video-title {
      font-size: 13.5px;
      font-weight: 600;
      color: var(--text);
      line-height: 1.35;
    }
    .video-cta {
      font-size: 12px;
      font-weight: 600;
      color: var(--accent);
    }
    .footer {
      margin-top: 24px;
      padding-top: 18px;
      border-top: 1px solid var(--border);
      font-size: 12.5px;
      color: var(--subtle);
    }
    @media (max-width: 560px) {
      .card { padding: 22px 18px; }
      h1 { font-size: 19px; }
    }
  </style>
</head>
<body>
  <main class="wrap">
    <article class="card">
      <header class="header">
        <div class="brand">
          <div class="logo" aria-hidden="true">S</div>
          <div>
            <h1>Segnals Hosted MCP Server</h1>
            <p class="subtitle">Model Context Protocol connector for Segnals</p>
          </div>
        </div>
        <div class="badges">
          <span class="badge ${statusClass}"><span class="dot" aria-hidden="true"></span>${escapeHtml(statusText)}</span>
          <span class="badge badge-version">v${version}</span>
        </div>
      </header>

      <section class="section" aria-labelledby="endpoint-heading">
        <h2 id="endpoint-heading" class="label">MCP Endpoint URL</h2>
        <div class="endpoint-box">
          <code class="endpoint-url">${endpoint}</code>
          <span class="endpoint-hint">Tap URL to select &amp; copy</span>
        </div>
        <p class="explain">
          <code>${resourcePath}</code> is a <strong>Streamable HTTP MCP endpoint</strong> (accepts
          <code>POST</code> JSON-RPC requests from Claude, ChatGPT, Antigravity, Cursor, and other
          MCP clients, and shows this guide when opened in a mobile or desktop browser). Send
          <code>Accept: application/json</code> to <code>GET /</code> for machine-readable server metadata.
        </p>
        <div class="cta-row" aria-label="Quick Start Actions">
          <a class="cta-btn cta-primary" href="${escapeHtml(SEGNALS_LINKS.startAi)}" target="_blank" rel="noopener noreferrer">
            <span class="cta-title">Connect AI in 2 Clicks &rarr;</span>
            <span class="cta-sub">Guided Segnals OAuth 2.1 start</span>
          </a>
          <a class="cta-btn" href="${escapeHtml(SEGNALS_LINKS.fastTrackGuide)}" target="_blank" rel="noopener noreferrer">
            <span class="cta-title">5-Min Mobile Fast-Track &middot; 7-Day Free Pass</span>
            <span class="cta-sub">3 Active Demo Bots &middot; $0 &middot; No card</span>
          </a>
          <a class="cta-btn" href="${escapeHtml(SEGNALS_LINKS.goLiveGuide)}" target="_blank" rel="noopener noreferrer">
            <span class="cta-title">Go-Live Broker &amp; Starter Setup</span>
            <span class="cta-sub">TegasFX, Solantis &amp; Bybit walkthrough</span>
          </a>
        </div>
      </section>

      <section class="section" aria-labelledby="mobile-setup-heading">
        <h2 id="mobile-setup-heading" class="label">2-Tap Mobile Phone Setup (iOS &amp; Android)</h2>
        <div class="mobile-steps">
          <div class="mobile-card">
            <h3>Claude (iOS / Android / Web)</h3>
            <ol>
              <li>Open <strong>Settings &rarr; Connectors &rarr; Add custom connector</strong>.</li>
              <li>Paste <code>${endpoint}</code> (case-insensitive <code>/mcp</code>) and tap <strong>Add</strong>, then tap <strong>Connect</strong> and sign in to Segnals.</li>
            </ol>
          </div>
          <div class="mobile-card">
            <h3>ChatGPT (Mobile / Web)</h3>
            <ol>
              <li>Open <strong>Settings &rarr; Apps &amp; Connectors &rarr; Create</strong> (enable Developer Mode if hidden).</li>
              <li>Paste <code>${endpoint}</code>, choose <strong>OAuth</strong>, tap <strong>Create</strong>, and press <strong>Allow</strong> on Segnals.</li>
            </ol>
          </div>
        </div>
      </section>

      <section class="grid" aria-label="Security and capabilities summary">
        <div class="fact">
          <p class="fact-title">${toolCount} Annotated Tools</p>
          <p class="fact-body">Read bots, strategies, portfolio stats, marketplace listings, news, and fleet plans with MCP safety annotations.</p>
        </div>
        <div class="fact">
          <p class="fact-title">Read-Only Default Scopes</p>
          <p class="fact-body">Hosted OAuth connections default to strict read-only scopes; write and control permissions stay off unless explicitly granted.</p>
        </div>
        <div class="fact">
          <p class="fact-title">Non-Custodial Architecture</p>
          <p class="fact-body">Segnals is a software tool. Your funds remain on your broker or exchange and cannot be withdrawn through MCP.</p>
        </div>
        <div class="fact">
          <p class="fact-title">Zero Credentials Exposed</p>
          <p class="fact-body">Authenticated per request with OAuth 2.1 + PKCE bearer tokens; no exchange keys or broker passwords are exposed to MCP clients.</p>
        </div>
      </section>

      <section class="section" aria-labelledby="videos-heading">
        <h2 id="videos-heading" class="label">Setup Video Walkthroughs (OAuth 2.1)</h2>
        <ul class="videos">
${videoCardsHtml}
        </ul>
      </section>

      <section class="section" aria-labelledby="links-heading">
        <h2 id="links-heading" class="label">Discovery &amp; Documentation</h2>
        <ul class="links">
          <li>
            <a href="${DOCS_URL}" target="_blank" rel="noopener noreferrer">
              <span class="link-name">Setup &amp; Tool Reference</span>
              <span class="link-path">${DOCS_URL}</span>
            </a>
          </li>
          <li>
            <a href="/.well-known/oauth-protected-resource">
              <span class="link-name">OAuth Protected Resource Metadata</span>
              <span class="link-path">/.well-known/oauth-protected-resource</span>
            </a>
          </li>
          <li>
            <a href="/healthz">
              <span class="link-name">Health Probe</span>
              <span class="link-path">/healthz</span>
            </a>
          </li>
          <li>
            <a href="${WEBSITE_URL}" target="_blank" rel="noopener noreferrer">
              <span class="link-name">Segnals Platform</span>
              <span class="link-path">${WEBSITE_URL}</span>
            </a>
          </li>
          <li>
            <a href="${GITHUB_URL}" target="_blank" rel="noopener noreferrer">
              <span class="link-name">Official GitHub Repository</span>
              <span class="link-path">${GITHUB_URL}</span>
            </a>
          </li>
          <li>
            <a href="${GLAMA_URL}" target="_blank" rel="noopener noreferrer">
              <span class="link-name">Glama Connector Directory</span>
              <span class="link-path">${GLAMA_URL}</span>
            </a>
          </li>
          <li>
            <a href="${YOUTUBE_CHANNEL_URL}" target="_blank" rel="noopener noreferrer">
              <span class="link-name">Official YouTube Channel</span>
              <span class="link-path">${YOUTUBE_CHANNEL_URL}</span>
            </a>
          </li>
        </ul>
      </section>

      <footer class="footer">
        Segnals is a software tool for configuring and monitoring algorithmic trading bots — not financial advice. Trading carries risk of loss.
      </footer>
    </article>
  </main>
</body>
</html>
`;
}
