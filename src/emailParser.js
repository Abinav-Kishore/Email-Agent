function parse(raw) {
  const lines = raw.split(/\r?\n/);

  // Parse headers until first blank line, supporting folded headers.
  const headers = {};
  let currentKey = null;
  let headerEndIndex = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line === "") {
      headerEndIndex = i;
      break;
    }

    if (/^[\t ]+/.test(line) && currentKey) {
      headers[currentKey] += " " + line.trim();
      continue;
    }

    const idx = line.indexOf(":");
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const value = line.slice(idx + 1).trim();
    headers[key] = value;
    currentKey = key;
  }

  const subject = headers["subject"] || "";
  const from = headers["from"] || "";
  const to = headers["to"] || "";

  const body = lines
    .slice(headerEndIndex + 1)
    .join("\n")
    .trim();
  return { subject, from, to, body };
}

module.exports = { parse };
