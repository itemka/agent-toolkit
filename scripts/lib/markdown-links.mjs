// Inline Markdown link helpers for the check. Fenced code blocks and inline
// code spans are skipped, so example links in documentation are neither
// rewritten nor resolved.

// A fence line: indentation, blockquote markers (`>`) and list markers (`-`,
// `*`, `+`, `1.`, `1)`) may come first, so a fenced example can sit inside a
// list item or a quote. Then three or more backticks or tildes.
const FENCE_PATTERN = /^\s*(?:>\s*)*(?:(?:[-*+]|\d{1,9}[.)])\s+)*(`{3,}|~{3,})(.*)$/;
const INLINE_CODE_PATTERN = /(`+).+?\1/g;
const LINK_PATTERN = /\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
const HEADING_PATTERN = /^ {0,3}#{1,6}\s+(.+?)(?:\s+#+)?\s*$/;
const SCHEME_PATTERN = /^[a-z][a-z0-9+.-]*:/i;

// The fence marker on a line and the text after it, or null. The info
// string of a backtick fence holds no backtick, so "```x``` y" is inline code.
const fenceOf = (line) => {
  const match = FENCE_PATTERN.exec(line);
  if (match === null) return null;
  const [, marker, rest] = match;
  if (marker[0] === '`' && rest.includes('`')) return null;
  return { marker, rest };
};

// Calls transform(line, lineNumber) for every line outside a fenced code block
// and keeps fence lines and fenced content as they are.
const mapProseLines = (markdown, transform) => {
  let fence = null;
  return markdown
    .split('\n')
    .map((line, index) => {
      const found = fenceOf(line);
      if (fence !== null) {
        const closes =
          found !== null &&
          found.marker[0] === fence[0] &&
          found.marker.length >= fence.length &&
          found.rest.trim() === '';
        if (closes) fence = null;
        return line;
      }
      if (found !== null) {
        fence = found.marker;
        return line;
      }
      return transform(line, index + 1);
    })
    .join('\n');
};

// Replaces the destination of every inline link with transform(target, lineNumber).
export const mapLinks = (markdown, transform) =>
  mapProseLines(markdown, (line, lineNumber) => {
    const masked = line.replaceAll(INLINE_CODE_PATTERN, (span) => ' '.repeat(span.length));
    let result = '';
    let consumed = 0;
    for (const match of masked.matchAll(LINK_PATTERN)) {
      const target = match[1];
      const start = match.index + 2;
      result += line.slice(consumed, start) + transform(target, lineNumber);
      consumed = start + target.length;
    }
    return result + line.slice(consumed);
  });

// Every line outside a fenced code block, with its line number. Inline code
// spans stay in the text.
export const listProseLines = (markdown) => {
  const lines = [];
  mapProseLines(markdown, (text, line) => {
    lines.push({ line, text });
    return text;
  });
  return lines;
};

export const listLinks = (markdown) => {
  const links = [];
  mapLinks(markdown, (target, line) => {
    links.push({ line, target });
    return target;
  });
  return links;
};

// GitHub-style heading anchors, including the `-1`, `-2` suffix for repeats.
export const headingSlugs = (markdown) => {
  const slugs = new Set();
  const counts = new Map();
  mapProseLines(markdown, (line) => {
    const heading = HEADING_PATTERN.exec(line);
    if (heading !== null) {
      const slug = heading[1]
        .toLowerCase()
        .replaceAll(/[^\p{L}\p{N}\s_-]/gu, '')
        .replaceAll(/\s/g, '-');
      const seen = counts.get(slug) ?? 0;
      counts.set(slug, seen + 1);
      slugs.add(seen === 0 ? slug : `${slug}-${seen}`);
    }
    return line;
  });
  return slugs;
};

// A target that points at a file in the same repository, not a URL, a mail
// address, or an absolute path.
export const isLocalTarget = (target) => !SCHEME_PATTERN.test(target) && !target.startsWith('/');

export const splitTarget = (target) => {
  const hash = target.indexOf('#');
  return hash === -1
    ? { fragment: '', path: target }
    : { fragment: target.slice(hash + 1), path: target.slice(0, hash) };
};
