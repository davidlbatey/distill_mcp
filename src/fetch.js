import { JSDOM } from "jsdom";
import { Readability } from "@mozilla/readability";

export async function fetchArticle(url) {
  let response;
  try {
    response = await fetch(url, {
      redirect: "follow",
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15",
        Accept:
          "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      },
    });
  } catch (err) {
    throw new Error(`Network error fetching ${url}: ${err.message}`);
  }

  if (!response.ok) {
    throw new Error(
      `Fetch failed for ${url}: HTTP ${response.status} ${response.statusText}`,
    );
  }

  const html = await response.text();
  const dom = new JSDOM(html, { url });
  const reader = new Readability(dom.window.document);
  const parsed = reader.parse();

  if (!parsed || !parsed.textContent || parsed.textContent.trim().length < 200) {
    throw new Error(
      `Could not extract readable content from ${url}. The page may be paywalled, JS-rendered, or otherwise inaccessible.`,
    );
  }

  return {
    url,
    title: parsed.title || url,
    author: parsed.byline || null,
    excerpt: parsed.excerpt || null,
    text: parsed.textContent.trim(),
    length: parsed.length || parsed.textContent.length,
    fetchedAt: new Date().toISOString(),
  };
}
