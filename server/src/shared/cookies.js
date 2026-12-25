function parseCookies(header = "") {
  return header.split(";").reduce((cookies, item) => {
    const index = item.indexOf("=");
    if (index === -1) return cookies;
    const name = item.slice(0, index).trim();
    const value = item.slice(index + 1).trim();
    if (!name) return cookies;
    try {
      cookies[name] = decodeURIComponent(value);
    } catch {
      // A malformed cookie is attacker-controlled input. Ignore it instead of
      // turning authentication middleware into a 500 response.
    }
    return cookies;
  }, {});
}

module.exports = { parseCookies };
