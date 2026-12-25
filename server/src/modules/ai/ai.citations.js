const MAX_CITATIONS = 20;
const MAX_CITATION_URL_LENGTH = 2048;
const MAX_CITATION_TITLE_LENGTH = 240;
const MAX_CITATION_INDEX = 20000;

function cleanTitle(value, fallback) {
  if (typeof value !== "string") return fallback;
  const printable = Array.from(value, (character) => {
    const code = character.charCodeAt(0);
    return code < 32 || code === 127 ? " " : character;
  }).join("");
  const title = printable.replace(/\s+/g, " ").trim();
  return title ? title.slice(0, MAX_CITATION_TITLE_LENGTH) : fallback;
}

function safeHttpsUrl(value) {
  if (typeof value !== "string" || value.length > MAX_CITATION_URL_LENGTH) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    return url.href;
  } catch {
    return null;
  }
}

function safeIndex(value) {
  return Number.isSafeInteger(value) && value >= 0 && value <= MAX_CITATION_INDEX
    ? value : null;
}

function normalizeCitation(annotation) {
  const source = annotation?.type === "url_citation"
    ? (annotation.url_citation || annotation)
    : annotation && typeof annotation === "object" && !annotation.type ? annotation : null;
  if (!source) return null;
  const url = safeHttpsUrl(source.url);
  if (!url) return null;
  const parsed = new URL(url);
  const citation = {
    url,
    title: cleanTitle(source.title, parsed.hostname),
  };
  const startIndex = safeIndex(source.start_index ?? source.startIndex);
  const endIndex = safeIndex(source.end_index ?? source.endIndex);
  if (startIndex !== null && endIndex !== null && endIndex >= startIndex) {
    citation.startIndex = startIndex;
    citation.endIndex = endIndex;
  }
  return citation;
}

function normalizeCitations(values) {
  const citations = [];
  const seen = new Set();
  for (const value of Array.isArray(values) ? values : []) {
    const citation = normalizeCitation(value);
    if (!citation || seen.has(citation.url)) continue;
    seen.add(citation.url);
    citations.push(citation);
    if (citations.length === MAX_CITATIONS) break;
  }
  return citations;
}

function responseCitations(response) {
  const annotations = [];
  for (const item of Array.isArray(response?.output) ? response.output : []) {
    if (item?.type !== "message") continue;
    for (const part of Array.isArray(item.content) ? item.content : []) {
      if (part?.type === "output_text" && Array.isArray(part.annotations)) {
        annotations.push(...part.annotations);
      }
    }
  }
  return normalizeCitations(annotations);
}

function responseUsedWebSearch(response) {
  return (Array.isArray(response?.output) ? response.output : [])
    .some((item) => item?.type === "web_search_call");
}

module.exports = {
  MAX_CITATIONS,
  normalizeCitation,
  normalizeCitations,
  responseCitations,
  responseUsedWebSearch,
  safeHttpsUrl,
};
