// Lightweight URL → text extractor. Special-cases YouTube via oEmbed (no API key);
// general pages get OG/title scraping plus stripped body text.

export interface ExtractedPage {
  url: string;
  source: "youtube" | "vimeo" | "html";
  title?: string;
  description?: string;
  author?: string;
  publishedAt?: string;
  text: string;
}

const YT_REGEX = /(?:youtube\.com\/(?:watch\?.*v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{6,})/;
const VIMEO_REGEX = /vimeo\.com\/(\d+)/;

export async function extractFromUrl(url: string): Promise<ExtractedPage> {
  if (YT_REGEX.test(url)) return extractYouTube(url);
  if (VIMEO_REGEX.test(url)) return extractVimeo(url);
  return extractHtml(url);
}

async function extractYouTube(url: string): Promise<ExtractedPage> {
  const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`;
  const res = await fetch(oembedUrl);
  if (!res.ok) throw new Error(`YouTube oEmbed failed: ${res.status}`);
  const data = (await res.json()) as { title: string; author_name: string; author_url?: string };
  const text = `Title: ${data.title}\nChannel / author: ${data.author_name}\nURL: ${url}`;
  return {
    url,
    source: "youtube",
    title: data.title,
    author: data.author_name,
    text,
  };
}

async function extractVimeo(url: string): Promise<ExtractedPage> {
  const oembedUrl = `https://vimeo.com/api/oembed.json?url=${encodeURIComponent(url)}`;
  const res = await fetch(oembedUrl);
  if (!res.ok) throw new Error(`Vimeo oEmbed failed: ${res.status}`);
  const data = (await res.json()) as { title: string; author_name: string; description?: string; upload_date?: string };
  const text = [
    `Title: ${data.title}`,
    `Author: ${data.author_name}`,
    data.description ? `Description: ${data.description}` : "",
    data.upload_date ? `Uploaded: ${data.upload_date}` : "",
    `URL: ${url}`,
  ]
    .filter(Boolean)
    .join("\n");
  return {
    url,
    source: "vimeo",
    title: data.title,
    author: data.author_name,
    description: data.description,
    publishedAt: data.upload_date,
    text,
  };
}

async function extractHtml(url: string): Promise<ExtractedPage> {
  const res = await fetch(url, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (compatible; Masparklit/0.1; +https://masparklit.app)",
      Accept: "text/html,application/xhtml+xml",
    },
    redirect: "follow",
  });
  if (!res.ok) throw new Error(`Failed to fetch ${url}: ${res.status}`);
  const html = await res.text();

  const title =
    matchOgMeta(html, "og:title") ??
    matchMeta(html, "twitter:title") ??
    matchTitle(html);
  const description =
    matchOgMeta(html, "og:description") ??
    matchMeta(html, "twitter:description") ??
    matchMeta(html, "description");
  const author =
    matchMeta(html, "author") ??
    matchOgMeta(html, "article:author") ??
    matchMeta(html, "twitter:creator");
  const publishedAt =
    matchOgMeta(html, "article:published_time") ??
    matchMeta(html, "publish_date") ??
    matchMeta(html, "date");

  const bodyText = extractReadableText(html);

  const text = [
    title ? `Title: ${title}` : "",
    description ? `Description: ${description}` : "",
    author ? `Author: ${author}` : "",
    publishedAt ? `Published: ${publishedAt}` : "",
    `URL: ${url}`,
    "",
    "Page content:",
    bodyText.slice(0, 6000),
  ]
    .filter(Boolean)
    .join("\n");

  return { url, source: "html", title, description, author, publishedAt, text };
}

function matchTitle(html: string): string | undefined {
  const m = html.match(/<title[^>]*>([^<]*)<\/title>/i);
  return m?.[1]?.trim();
}

function matchOgMeta(html: string, prop: string): string | undefined {
  const re = new RegExp(
    `<meta[^>]+property=["']${escapeRe(prop)}["'][^>]+content=["']([^"']+)["']`,
    "i",
  );
  const re2 = new RegExp(
    `<meta[^>]+content=["']([^"']+)["'][^>]+property=["']${escapeRe(prop)}["']`,
    "i",
  );
  return html.match(re)?.[1] ?? html.match(re2)?.[1];
}

function matchMeta(html: string, name: string): string | undefined {
  const re = new RegExp(
    `<meta[^>]+name=["']${escapeRe(name)}["'][^>]+content=["']([^"']+)["']`,
    "i",
  );
  const re2 = new RegExp(
    `<meta[^>]+content=["']([^"']+)["'][^>]+name=["']${escapeRe(name)}["']`,
    "i",
  );
  return html.match(re)?.[1] ?? html.match(re2)?.[1];
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function extractReadableText(html: string): string {
  // Strip script/style/nav/footer; collapse whitespace; cap.
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<svg[\s\S]*?<\/svg>/gi, " ")
    .replace(/<nav[\s\S]*?<\/nav>/gi, " ")
    .replace(/<footer[\s\S]*?<\/footer>/gi, " ")
    .replace(/<header[\s\S]*?<\/header>/gi, " ")
    .replace(/<form[\s\S]*?<\/form>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}
