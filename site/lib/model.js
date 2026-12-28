import { readFileSync, readdirSync } from "node:fs";
import { describePath, diffWords, escapeHtml, sentenceCase, shorten } from "./text.js";

const DATA = new URL("../../data/", import.meta.url);
const read = (name) => JSON.parse(readFileSync(new URL(name, DATA), "utf8"));

export const CHAPTERS = [
  "The Constitution",
  "Territories of Ghana",
  "Citizenship",
  "The laws of Ghana",
  "Fundamental human rights and freedoms",
  "The directive principles of state policy",
  "Representation of the people",
  "The executive",
  "The Council of State",
  "The legislature",
  "The judiciary",
  "Freedom and independence of the media",
  "Finance",
  "The public services",
  "The police service",
  "The prisons service",
  "The Armed Forces of Ghana",
  "Commission on Human Rights and Administrative Justice",
  "National Commission for Civic Education",
  "Decentralization and local government",
  "Lands and natural resources",
  "Chieftaincy",
  "Commissions of inquiry",
  "Code of conduct for public officers",
  "Amendment of the Constitution",
  "Miscellaneous",
];

const BILL_STATUS = {
  pending: "Before Parliament",
  rejected: "Rejected",
  withdrawn: "Withdrawn",
  lapsed: "Lapsed",
  not_enacted_stalled: "Stalled",
  draft_submitted: "Draft submitted",
  drafting_not_gazetted: "Being drafted",
};
const LIVE_BILLS = new Set(["pending", "draft_submitted", "drafting_not_gazetted"]);
const ACT_STATUS = {
  presumedInForce: "No repeal found",
  reportedInForce: "Reported in force",
  partlyInvalid: "Partly struck down",
  amendingAct: "Amends another Act",
  repealed: "Repealed",
  reportedRepealed: "Reported repealed",
  principalRepealed: "The Act it amended was repealed",
  unknown: "Status unknown",
};
const POSITIONS = {
  accept: "Accepts",
  modify: "Accepts with changes",
  reject: "Does not accept",
  otherRoute: "Prefers an ordinary law or rules, not a constitutional change",
  proposes: "Government's own proposal",
  unstated: "No position found",
};

/** Evidence tiers from docs/PLAN.md, in words for readers. */
const CERTAINTY = {
  T2: "Read directly from the text.",
  T3: "Taken from an official or court record.",
  T4: "Depends on how the law is read.",
};

const pushTo = (map, key, value) => {
  if (!map.has(key)) map.set(key, []);
  if (!map.get(key).includes(value)) map.get(key).push(value);
};

function urlFor(id, path = "") {
  const anchor = path && !path.includes("[") ? `#${anchorFor(path)}` : "";
  const [kind, name] = id.split("/");
  if (kind === "preamble") return "/preamble/";
  if (kind === "art") return `/article/${name}/${anchor}`;
  return `/schedule/${kind.slice(3)}/#${name}`;
}
const anchorFor = (path) =>
  path.replace("+tail", "-end").replaceAll(/[()]+/g, "-").replaceAll(/^-|-$/g, "");

const nameFor = (provision) => {
  if (provision.kind === "article") return `Article ${provision.num}`;
  if (provision.kind === "scheduleSection") return `First Schedule, section ${provision.num}`;
  return provision.kind === "preamble" ? "Preamble" : provision.title;
};

/** Escapes the text and links the cross-references that can be placed exactly. */
function linkText(unit, refs, id) {
  let html = "";
  let position = 0;
  for (const ref of refs.toSorted((a, b) => a.start - b.start)) {
    const end = ref.start + ref.raw.length;
    if (unit.text.slice(ref.start, end) !== ref.raw) {
      throw new Error(
        `Reference "${ref.raw}" does not match the text of ${id}${unit.path}; regenerate data/refs.json`,
      );
    }
    const target = ref.targets.find((item) => item.exists);
    if (ref.start < position || !target || target.id === id) continue;
    html += `${escapeHtml(unit.text.slice(position, ref.start))}<a href="${urlFor(target.id, target.path)}">${escapeHtml(ref.raw)}</a>`;
    position = end;
  }
  return html + escapeHtml(unit.text.slice(position));
}

function buildAct(act) {
  const sections = act.sections.map((section) => ({
    ...section,
    changes: section.changes.map((change) => {
      const before = change.old?.units ?? [];
      const after = change.new?.units ?? [];
      const join = (units) => units.map((unit) => unit.text).join(" ");
      const diff =
        before.length === 1 && after.length === 1 ? diffWords(join(before), join(after)) : null;
      const side = (units, parts) =>
        units.map((unit) => ({
          ...describePath(unit.path),
          parts: parts ?? [{ text: unit.text, changed: false }],
        }));
      return {
        ...change,
        article: Number(change.target.split("/")[1]),
        before: side(before, diff?.old),
        after: side(after, diff?.now),
      };
    }),
  }));
  return { ...act, slug: act.id.replace("act", "act-"), sections };
}

export function buildModel() {
  const corpus = read("constitution.json");
  const { refs } = read("refs.json");
  const acts = read("amendments/enacted.json").acts.map(buildAct);
  const { bills: rawBills, gaps: billGaps } = read("bills/index.json");
  const { proposals: rawProposals } = read("bills/crc_proposals.json");
  const statuteFiles = ["core", "other"].map((name) => read(`statutes/${name}.json`));
  const { cases } = read("cases/index.json");

  const refsAt = new Map();
  const citedBy = new Map();
  const entrenched = new Map();
  for (const ref of refs) {
    pushTo(refsAt, `${ref.site.id}|${ref.site.path}`, ref);
    for (const target of ref.targets)
      if (target.id !== ref.site.id) pushTo(citedBy, target.id, ref.site.id);
    // Article 290(1)(a) to (s) is the constitution's own list of entrenched provisions.
    if (ref.site.id === "art/290" && /^\(1\)\([a-z]\)$/.test(ref.site.path)) {
      const partial = ref.raw.includes("clause");
      for (const target of ref.targets) entrenched.set(target.id, partial ? ref.raw : "whole");
    }
  }

  const bills = rawBills.map((bill) => ({
    ...bill,
    slug: bill.id.replace("bill/", ""),
    statusLabel: BILL_STATUS[bill.status.code] ?? bill.status.code,
    live: LIVE_BILLS.has(bill.status.code),
    provisions: bill.provisions ?? [],
    history: bill.history ?? [],
    sources: bill.sources ?? [],
  }));
  const proposals = rawProposals.map((item) => ({
    ...item,
    articles: [
      ...new Set((item.provisions ?? []).map((p) => p.id).filter((id) => id?.startsWith("art/"))),
    ],
    chapters: [
      ...new Set(
        [
          ...(item.provisions ?? []).map((p) => p.chapter),
          Number(item.newProvisionIn?.match(/^chapter\/(\d+)$/)?.[1]),
        ].filter((num) => num >= 1 && num <= CHAPTERS.length),
      ),
    ].toSorted((a, b) => a - b),
    position: item.government.position,
    positionLabel: POSITIONS[item.government.position] ?? item.government.position,
  }));

  const statutes = new Map();
  for (const statute of statuteFiles.flatMap((file) => file.statutes)) {
    if (!statute.verified) continue;
    const ids = (statute.implements ?? []).map((item) => item.id ?? item);
    const known = statutes.get(statute.id);
    if (known) known.articles = [...new Set([...known.articles, ...ids])];
    else {
      statutes.set(statute.id, {
        ...statute,
        articles: ids,
        statusLabel: ACT_STATUS[statute.status] ?? "Status unknown",
      });
    }
  }

  const amendedIn = new Map();
  for (const act of acts)
    for (const s of act.sections) for (const c of s.changes) pushTo(amendedIn, c.target, act);
  const billsFor = new Map();
  for (const bill of bills)
    for (const p of bill.provisions) if (p.article) pushTo(billsFor, `art/${p.article}`, bill);
  const proposalsFor = new Map();
  for (const item of proposals) for (const id of item.articles) pushTo(proposalsFor, id, item);
  const statutesFor = new Map();
  for (const act of statutes.values()) for (const id of act.articles) pushTo(statutesFor, id, act);
  const casesFor = new Map();
  for (const item of cases)
    if (item.verified) for (const id of item.provisions) pushTo(casesFor, id, item);

  const summaries = JSON.parse(
    readFileSync(new URL("../src/_data/findingSummaries.json", import.meta.url), "utf8"),
  );
  const consistency = read("consistency/findings.json");
  const findingsFor = new Map();
  for (const item of consistency.findings)
    for (const p of item.provisions) pushTo(findingsFor, p.id, item);

  // Only wording that could change the meaning is shown to readers; the full list is in data/proofread.
  const printNotes = new Map();
  for (const name of readdirSync(new URL("proofread/", DATA)).filter((file) =>
    file.startsWith("pages-"),
  )) {
    for (const item of read(`proofread/${name}`).differences) {
      if (item.class !== "ourError" || item.meaning !== "possible") continue;
      const { scan, ours } = item.change;
      pushTo(printNotes, `${item.id}|${item.path}`, { scan, ours });
    }
  }

  const provisions = corpus.map((source) => {
    const title = sentenceCase(source.heading);
    const provision = {
      ...source,
      title,
      url: urlFor(source.id),
      anchor: source.id.split("/")[1] ?? "",
    };
    provision.name = nameFor(provision);
    provision.entrenched = entrenched.get(source.id) ?? null;
    provision.units = source.units.map((unit) => ({
      ...describePath(unit.path),
      anchor: unit.path && !unit.path.includes("[") ? anchorFor(unit.path) : "",
      printNotes: printNotes.get(`${source.id}|${unit.path}`) ?? [],
      html: linkText(unit, refsAt.get(`${source.id}|${unit.path}`) ?? [], source.id),
    }));
    provision.amendments = amendedIn.get(source.id) ?? [];
    provision.bills = billsFor.get(source.id) ?? [];
    provision.liveBills = provision.bills.filter((bill) => bill.live);
    provision.pastBills = provision.bills.filter((bill) => !bill.live);
    provision.proposals = proposalsFor.get(source.id) ?? [];
    provision.statutes = (statutesFor.get(source.id) ?? []).toSorted((a, b) => b.year - a.year);
    provision.cases = casesFor.get(source.id) ?? [];
    provision.findings = (findingsFor.get(source.id) ?? []).map(({ id, title }) => ({ id, title }));
    return provision;
  });
  const byId = new Map(provisions.map((provision) => [provision.id, provision]));
  for (const act of acts) {
    act.affectedArticles = [
      ...new Set(act.sections.flatMap((section) => section.changes.map((change) => change.target))),
    ]
      .map((id) => byId.get(id))
      .filter(Boolean)
      .map(({ num, title, url }) => ({ num, title, url }));
  }
  for (const provision of provisions) {
    provision.citedBy = (citedBy.get(provision.id) ?? [])
      .map((id) => byId.get(id))
      .filter(Boolean)
      .map(({ name, title, url }) => ({ name, title, url }));
  }

  const findings = consistency.findings.map((item) => ({
    ...item,
    summary: summaries[item.id] ?? "",
    certainty: CERTAINTY[item.tier] ?? "",
    links: [...new Set(item.provisions.map((p) => p.id))].map((id) => byId.get(id)),
    provisions: item.provisions.map((p) => ({
      ...p,
      name: `${byId.get(p.id).name}${p.path.includes("[") ? "" : p.path.replace("+tail", "")}`,
      url: urlFor(p.id, p.path),
    })),
  }));
  const actName = (law) => {
    const known = [...statutes.values()].find((act) => act.number === law);
    return known ? `${known.title} (${law})` : law;
  };

  const textOf = new Map(
    corpus.map((item) => [item.id, item.units.map((unit) => unit.text).join(" ")]),
  );
  const articles = provisions.filter((item) => item.kind === "article");
  for (const [index, article] of articles.entries()) {
    const brief = (item) => item && { num: item.num, title: item.title, url: item.url };
    article.previous = brief(articles[index - 1]);
    article.next = brief(articles[index + 1]);
    article.chapterTitle = CHAPTERS[article.chapter - 1];
    article.description = shorten(
      `Article ${article.num}, ${article.title}: ${textOf.get(article.id)}`,
      158,
    );
    article.accessibleName = [
      `Article ${article.num}`,
      article.title,
      article.entrenched === "whole"
        ? "needs a referendum"
        : article.entrenched
          ? "partly needs a referendum"
          : "needs two-thirds of all MPs",
      ...article.amendments.map((act) => `changed in ${act.commencement.date.slice(0, 4)}`),
      ...(article.liveBills.length ? ["live bill"] : []),
    ].join(", ");
  }

  return {
    articles,
    chapters: CHAPTERS.map((title, index) => ({
      num: index + 1,
      title,
      articles: articles.filter((item) => item.chapter === index + 1),
    })),
    preamble: byId.get("preamble"),
    schedules: [
      { num: 1, title: "First Schedule: transitional provisions", kind: "scheduleSection" },
      { num: 2, title: "Second Schedule: forms of oath", kind: "scheduleForm" },
    ].map((schedule) => ({
      ...schedule,
      provisions: provisions.filter((item) => item.kind === schedule.kind),
    })),
    findings: {
      main: findings.filter((item) => item.weight === "main"),
      minor: findings.filter((item) => item.weight !== "main"),
      acts: read("statutes/ref_check.json").findings.map((item) => ({
        ...item,
        id: `act-${item.id.toLowerCase()}`,
        name: actName(item.law),
      })),
      sound: consistency.positiveResults,
      dropped: consistency.refuted.map((item) => ({
        ...item,
        title: item.title.replace(/^Claim: /, ""),
      })),
    },
    targets: provisions.map(({ id, name, title, url }) => ({
      id,
      label: name === title ? name : `${name}: ${title}`,
      url,
    })),
    acts,
    bills: bills.toSorted((a, b) => Number(b.live) - Number(a.live) || b.year - a.year),
    billGaps,
    proposals,
    counts: {
      references: refs.length,
      entrenched: articles.filter((item) => item.entrenched).length,
      liveBill: articles.filter((item) => item.liveBills.length).length,
      amended: articles.filter((item) => item.amendments.length).length,
      statutes: statutes.size,
      cases: cases.filter((item) => item.verified).length,
    },
  };
}
