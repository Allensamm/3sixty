export type LeadKind = "request" | "launch";
export type Source = "Bluesky" | "Hacker News" | "Mastodon";
export type Post = {
  id: string;
  source: Source;
  author: string;
  url: string;
  posted: number;
  text: string;
  parentText?: string;
};
export type Advice = {
  kind: LeadKind;
  specialty: string;
  evidence: string;
  advice: string;
  model: string | null;
};
export type Lead = Post & Advice & { seen: number };
export type Check = {
  source: Source;
  checked: number;
  inspected: number;
  status: "ok" | "partial" | "unavailable" | "catching up";
};
export type LeadFeed = { leads: Lead[]; checks: Check[] };

const site =
  /\b(?:web\s?sites?|web\s?(?:designers?|developers?|development|design|apps?)|site redesign|site builders?|squarespace|landing pages?|e-?commerce|online (?:stores?|shops?)|full[- ]?stack(?: developers?)?|wordpress|webflow|shopify|webseite|webentwickler|webdesigner|onlineshop)\b/i;
const request =
  /\b(?:(?:i|we|my (?:friend|client)|our (?:team|client))\s+(?:(?:really|urgently|still) )?(?:need|want|seek|could use|have been looking)|(?:i'm|we're|i am|we are|ich|wir)\s+(?:looking for|seeking|struggling|searching|suche[n]?|brauche[n]?)|looking (?:to hire|for (?:a|an|someone|help|recommendations))|(?:anyone|anybody|someone) (?:know|recommend|able|here|who can|available)|can (?:anyone|somebody|someone|anybody|you recommend)|recommendations? for|need (?:a |an |some |help |someone )|seeking (?:a |an |help)|suche (?:einen?|hilfe)|wer kann)\b/i;
const broken =
  /\b(?:my|our)\b.{0,40}\b(?:site|website|store|squarespace|checkout)\b.{0,30}\b(?:keeps? crashing|is broken|is down|won't load|doesn't work|stopped working)\b/i;
const launch =
  /\b(?:(?:i(?:'m| am|'ve)?|we(?:'re| are|'ve)?|my (?:partner|cofounder) and i)[\s,]+(?:have |are |am |just |recently |finally |about to |planning (?:on |to )?|in the process of |going to |getting ready to |preparing to |hoping to |excited to ){0,4}(?:start(?:ing|ed)?|launch(?:ing|ed)?|open(?:ing|ed)?|found(?:ing|ed)|set(?:ting)? up)|(?:starting|launching|opening|setting up) (?:my|our))\b.{0,78}\b(?:small business|business|company|start[- ]?up|studio|bakery|shop|store|practice|agency|consultancy|restaurant|brand|cafe|café|boutique|nonprofit|service|clinic|salon|bookshop|label|firm)\b|\b(?:ich gründe|wir gründen|ich eröffne|wir eröffnen)\b.{0,65}\b(?:unternehmen|firma|laden|praxis|studio|geschäft)\b/i;
const negatedAsk =
  /\b(?:do not|don't|does not|doesn't|did not|didn't|never|no longer) (?:really |actually )?(?:need|want|seek|require)\b/i;
const poorLaunchEvidence =
  /\b(?:set(?:ting)? up shop at|pop[- ]?up|vendor booth|stall at|merch drop|(?:opened|launched) (?:an? |my |our )?[^.!?]{0,55}(?:online (?:shop|store)|etsy (?:shop|store)))\b/i;
const retrospective =
  /\b(?:when (?:i|we) (?:first )?(?:started|launched|opened|founded)|(?:years|decades) ago|back in (?:19|20)\d{2})\b/i;
const pitch =
  /(?:need|want) (?:a |an? new )?(?:website|web designer|landing page)\s*\?.{0,180}\b(?:i can|we can|dm|contact|book|hire|i help|we help|let me|let us)\b/i;
const exclude =
  /\b(?:do you need|if you need|does your (?:company|business) need|(?:i|we) (?:can |will )?(?:build|design|create|offer) (?:custom |affordable |professional |beautiful |responsive )*(?:websites|landing pages|squarespace (?:sites|websites)) (?:for|that)|hire me|available for (?:hire|work)|no (?:unsolicited )?(?:pitches|dms|solicitation|cold outreach)|(?:do not|don't) (?:pitch|contact|dm) me|(?:no longer (?:need|looking)|already (?:found|hired))|not looking (?:for|to hire)|(?:don't|do not|doesn't|does not) (?:really )?(?:need|want) (?:a |an |any )?(?:new )?(?:website|web designer|help)|\bhiring (?:thread|megathread))\b/i;
const normalize = (s: string) =>
  s.replace(/[’‘]/g, "'").replace(/\s+/g, " ").trim();
function sentences(text: string) {
  return (
    text
      .match(/[^.!?\n]+[.!?]*(?:\s|$)|[^\n]+$/g)
      ?.map((s) => s.trim())
      .filter(Boolean) ?? [text]
  );
}
export function assess(text: string): Advice | null {
  const plain = normalize(text);
  if (!plain || exclude.test(plain) || pitch.test(plain)) return null;
  const fragments = sentences(text);
  for (const sentence of fragments) {
    const s = normalize(sentence);
    if (s.length > 750) continue;
    if (negatedAsk.test(s)) continue;
    const website = site.exec(s);
    const ask = request.exec(s);
    if (
      !(website && ask && Math.abs(website.index - ask.index) <= 110) &&
      !broken.test(s)
    )
      continue;
    const fullstack =
      /\b(?:full[- ]?stack|web\s?app|integration|API|database|custom portal|dashboard|backend)\b/i.test(
        s,
      );
    const redesign =
      /\b(?:rebuild|redesign|broken|fix|help with|down|repair|stopped working|trouble)\b/i.test(
        s,
      );
    return {
      kind: "request",
      evidence: sentence.slice(0, 470),
      specialty: fullstack
        ? "Full-stack"
        : /squarespace/i.test(s)
          ? "Squarespace"
          : "Website design",
      advice: fullstack
        ? "Ask which user workflow they need first and what it must connect to. Offer to scope that part of the build."
        : redesign
          ? "Ask them to share the affected page and what they want visitors to be able to do. Offer a focused review of that flow."
          : "Ask what visitors should do on the site and when it needs to go live. If a simple editable site fits, offer to outline a Squarespace build.",
      model: null,
    };
  }
  const evidence = fragments.find((x) => launch.test(normalize(x)));
  if (!evidence || retrospective.test(plain) || poorLaunchEvidence.test(plain))
    return null;
  return {
    kind: "launch",
    evidence: evidence.slice(0, 470),
    specialty: "Launch website",
    advice:
      "Ask how their first customers will find them and whether a site is already planned. If they need one, offer a simple launch page with one clear way to get in touch.",
    model: null,
  };
}

// Widen the shortlist for model review when a request spans multiple sentences.
export function plausible(text: string) {
  const plain = normalize(text);
  if (exclude.test(plain) || pitch.test(plain)) return false;
  return (
    launch.test(plain) ||
    /\b(?:i|we)(?:'ve| have)? (?:just |recently |finally )(?:launched|opened|founded)\b/i.test(
      plain,
    ) ||
    (/\b(?:i'm|we're|i am|we are) (?:currently )?building\b/i.test(plain) &&
      /\b(?:business|company|startup|studio|shop|practice|agency|store)\b/i.test(
        plain,
      )) ||
    (site.test(plain) &&
      /\b(?:ISO|hiring|looking for|recommendations?|any recs|any leads)\b/i.test(
        plain,
      )) ||
    broken.test(plain) ||
    (site.test(plain) && request.test(plain)) ||
    (/\b(?:my|our|we|i)\b/i.test(plain) &&
      /\b(?:opening day|launch day|new venture|opening our doors|opening my doors)\b/i.test(
        plain,
      ))
  );
}

export function supportedEvidence(kind: LeadKind, quote: string) {
  return kind === "launch"
    ? !poorLaunchEvidence.test(normalize(quote)) &&
        !retrospective.test(normalize(quote))
    : !negatedAsk.test(normalize(quote));
}
