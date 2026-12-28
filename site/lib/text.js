const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const escapeHtml = (text) => text.replace(/[&<>"']/g, (char) => ESCAPES[char]);

const PROPER = [
  "Ghana",
  "Constitution",
  "President",
  "Vice-President",
  "Parliament",
  "Speaker",
  "Council of State",
  "Supreme Court",
  "Court of Appeal",
  "High Court",
  "Regional Tribunals",
  "Chief Justice",
  "Attorney-General",
  "Auditor-General",
  "Electoral Commission",
  "National Security Council",
  "National Media Commission",
  "National Development Planning Commission",
  "Judicial Council",
  "Bank of Ghana",
  "Consolidated Fund",
  "Contingency Fund",
  "Public Services Commission",
  "Police Council",
  "Police Service",
  "Prisons Service",
  "Prisons Service Council",
  "Armed Forces",
  "Armed Forces Council",
  "Lands Commission",
  "Statistical Service",
  "National House of Chiefs",
  "District Assemblies Common Fund",
  "Cabinet",
  "PNDC",
  "AFRC",
  "Republic",
  "Commission on Human Rights and Administrative Justice",
  "National Commission for Civic Education",
];

/** The source prints headings in capitals; this is for display only. */
export function sentenceCase(heading) {
  if (heading !== heading.toUpperCase()) return heading;
  let text = heading.toLowerCase();
  for (const name of PROPER.toSorted((a, b) => a.length - b.length)) {
    text = text.replaceAll(new RegExp(`(?<![\\w-])${name}(?![\\w-])`, "gi"), name);
  }
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Splits a unit path such as "(1)(a)" into nesting depth and printed label. */
export function describePath(path) {
  const tail = path.endsWith("+tail");
  const groups = path.replace("+tail", "").match(/\([^)]+\)|\[[^\]]+\]/g) ?? [];
  const last = groups.at(-1) ?? "";
  const numbered = groups.filter((group) => group.startsWith("("));
  const label = !tail && last.startsWith("(") ? last : "";
  return { depth: Math.max(0, numbered.length - (last.startsWith("[") ? 0 : 1)), label };
}

/** Word-level comparison. Returns null when the two texts share too little to be worth marking. */
export function diffWords(before, after) {
  const a = before.split(/\s+/);
  const b = after.split(/\s+/);
  const table = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      table[i][j] =
        a[i] === b[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }
  if (table[0][0] / Math.max(a.length, b.length) < 0.5) return null;

  const old = [];
  const now = [];
  const push = (list, word, changed) => {
    if (list.at(-1)?.changed === changed) list.at(-1).text += ` ${word}`;
    else list.push({ text: word, changed });
  };
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      push(old, a[i++], false);
      push(now, b[j++], false);
    } else if (j >= b.length || (i < a.length && table[i + 1][j] >= table[i][j + 1]))
      push(old, a[i++], true);
    else push(now, b[j++], true);
  }
  return { old, now };
}

/** Cuts text at a word, for page descriptions. Straight quotes would end the attribute they sit in. */
export function shorten(text, max) {
  const plain = text.replaceAll('"', "'");
  if (plain.length <= max) return plain;
  return `${plain.slice(0, plain.lastIndexOf(" ", max)).replace(/[\s,;:-]+$/, "")}…`;
}
