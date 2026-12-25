const MAX_CITATIONS = 20;

export function normalizeAiCitation(value) {
  if (!value || typeof value !== "object" || typeof value.url !== "string") return null;
  let url;
  try {
    url = new URL(value.url);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password) return null;
  const printableTitle = typeof value.title === "string"
    ? Array.from(value.title, (character) => {
      const code = character.charCodeAt(0);
      return code < 32 || code === 127 ? " " : character;
    }).join("")
    : "";
  const rawTitle = printableTitle.replace(/\s+/g, " ").trim();
  const citation = { url: url.href, title: (rawTitle || url.hostname).slice(0, 240) };
  if (Number.isSafeInteger(value.startIndex) && value.startIndex >= 0 &&
      Number.isSafeInteger(value.endIndex) && value.endIndex >= value.startIndex) {
    citation.startIndex = value.startIndex;
    citation.endIndex = value.endIndex;
  }
  return citation;
}

export function normalizeAiCitations(values) {
  const citations = [];
  const seen = new Set();
  for (const value of Array.isArray(values) ? values : []) {
    const citation = normalizeAiCitation(value);
    if (!citation || seen.has(citation.url)) continue;
    seen.add(citation.url);
    citations.push(citation);
    if (citations.length === MAX_CITATIONS) break;
  }
  return citations;
}

export function citationsForMessage(message) {
  return normalizeAiCitations(message?.citations || message?.metadata?.citations);
}
