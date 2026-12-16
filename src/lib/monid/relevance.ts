/**
 * Relevance filter for Monid live-web results (news, YouTube, Reddit, X).
 *
 * Search engines return look-alikes: a school basketball team called "Coral Reef Boys", a Minecraft
 * thread about "coral reefs" in the game, a crochet post in r/crochet. Each item is scored against the
 * topic's words; items that do not clearly mention the topic, or that carry off-topic markers
 * (sports, games, crafts...) which the topic itself does not contain, are dropped. Pure and free:
 * it never calls Monid, so it adds no spend.
 */

const STOP = new Set([
  "the", "and", "for", "with", "from", "about", "into", "over", "research", "study", "studies", "science", "news",
  "latest", "new", "how", "what", "why", "are", "was", "were", "its", "that", "this", "riset", "penelitian",
]);

/** Off-topic marker groups. A group is only applied when the topic itself has none of its words. */
const OFF_TOPIC: string[][] = [
  // sports
  ["basketball", "football", "soccer", "baseball", "volleyball", "softball", "hockey", "varsity", "nfl", "nba", "mlb", "nhl",
    "ncaa", "playoffs", "touchdown", "quarterback", "goalkeeper", "fixture", "tournament", "athletics",
    "lacrosse", "wrestling", "cricket match", "golf"],
  // video games
  ["minecraft", "bedrock", "roblox", "fortnite", "gameplay", "video game", "video games", "gaming", "steam", "playstation",
    "xbox", "nintendo", "esports", "speedrun", "mod", "mods", "dlc", "walkthrough"],
  // crafts and hobbies
  ["crochet", "knitting", "knitted", "amigurumi", "cross stitch", "embroidery", "lego", "quilt", "sewing", "origami"],
  // shopping and entertainment
  ["coupon", "promo code", "discount code", "lyrics", "movie review", "trailer", "box office", "recipe", "recipes"],
];

/** Names that merely contain a topic word but mean something else (GrapheneOS is a phone OS). */
const LOOKALIKES: Record<string, string[]> = { graphene: ["grapheneos", "graphene os"] };

/** Other meanings of a topic word (crime, sport...): "assault and battery" is not battery research. */
const OTHER_SENSES: Record<string, string[]> = {
  battery: ["assault and battery", "sexual battery", "aggravated battery", "domestic battery", "charged with", "arrested", "police"],
};

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9+#.]+/g, " ")
    .trim();

/** Crude stem so "reefs" matches "reef" and "batteries" matches "battery". */
function stem(w: string): string {
  if (w.length > 4 && w.endsWith("ies")) return w.slice(0, -3) + "y";
  if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) return w.slice(0, -1);
  return w;
}

export function topicWords(topic: string): string[] {
  const words = norm(topic).split(" ").filter(Boolean);
  const kept = words.filter((w) => !STOP.has(w) && w.length >= 2);
  return [...new Set((kept.length ? kept : words).map(stem))];
}

function textWords(text: string): Set<string> {
  return new Set(norm(text).split(" ").filter(Boolean).map(stem));
}

function hasPhrase(text: string, phrase: string): boolean {
  const t = " " + norm(text).split(" ").map(stem).join(" ") + " ";
  const p = " " + norm(phrase).split(" ").map(stem).join(" ") + " ";
  return p.trim().length > 0 && t.includes(p);
}

function offTopicHit(text: string, topic: string): boolean {
  const tw = textWords(topic);
  for (const group of OFF_TOPIC) {
    if (group.some((m) => (m.includes(" ") ? hasPhrase(topic, m) : tw.has(stem(m))))) continue;
    if (group.some((m) => (m.includes(" ") ? hasPhrase(text, m) : textWords(text).has(stem(m))))) return true;
  }
  return false;
}

/**
 * Score of an item for a topic. 0 means drop.
 * - the exact topic phrase in the title: 3
 * - otherwise the share of topic words found in title (+ snippet): up to 2
 * - a topic word only in the snippet/body: 1
 */
export function relevanceScore(topic: string, title: string, extra = ""): number {
  const words = topicWords(topic);
  if (!words.length) return 1;
  let all = title + " " + extra;
  if (offTopicHit(all, topic)) return 0;
  for (const w of words) for (const sense of OTHER_SENSES[w] ?? []) if (hasPhrase(all, sense)) return 0;
  // Posted in a look-alike community (e.g. r/GrapheneOS for "graphene"): not about the topic.
  const extraName = norm(extra).replace(/\s+/g, "");
  for (const w of words) for (const look of LOOKALIKES[w] ?? []) if (extraName.includes(look.replace(/\s+/g, ""))) return 0;
  for (const w of words) {
    for (const look of LOOKALIKES[w] ?? []) {
      const re = new RegExp(look.replace(/\s+/g, "\s*"), "gi");
      all = all.replace(re, " ");
      title = title.replace(re, " ");
    }
  }
  if (hasPhrase(title, topic) || (words.length > 1 && hasPhrase(title, words.join(" ")))) return 3;
  const titleW = textWords(title);
  const allW = textWords(all);
  const inTitle = words.filter((w) => titleW.has(w)).length;
  const inAll = words.filter((w) => allW.has(w)).length;
  if (words.length === 1) return inTitle ? 2 : inAll ? 1 : 0;
  // Several topic words: most of them must appear ("energy drinks" is not "renewable energy").
  const need = Math.max(2, Math.ceil(words.length * 0.6));
  if (inTitle >= words.length) return 2.5;
  if (inTitle >= need) return 2;
  if (inAll >= need) return 1;
  return 0;
}

/** Keeps items that are clearly about the topic, best first is NOT applied (provider order kept). */
export function filterRelevant<T>(topic: string, items: T[], text: (item: T) => [string, string?], min = 1): T[] {
  const kept = items.filter((it) => {
    const [title, extra] = text(it);
    return relevanceScore(topic, title, extra ?? "") >= min;
  });
  return kept;
}

/**
 * Is a subreddit about the topic? Its name shares a topic word (r/QuantumComputing), or it is a general
 * science/news community AND its kept threads are about the topic. Hobby subs like r/Minecraft or
 * r/crochet, and unrelated ones like r/ETFs, are not listed.
 */
const GENERAL_SUBS = new Set([
  "science", "askscience", "technology", "futurology", "everything", "news", "worldnews", "upliftingnews", "environment",
  "climate", "climatechange", "climateoffensive", "biology", "medicine", "health", "physics", "chemistry", "space", "energy", "singularity",
  "artificial", "machinelearning", "scholar", "academia", "research", "dataisbeautiful", "collapse", "conservation",
]);

export function subredditAboutTopic(topic: string, subreddit: string): boolean {
  const words = topicWords(topic);
  let name = norm(subreddit.replace(/^r\//, "")).replace(/\s+/g, "");
  for (const w of words) for (const look of LOOKALIKES[w] ?? []) name = name.replace(look.replace(/\s+/g, ""), "");
  if (offTopicHit(subreddit.replace(/[_-]/g, " "), topic)) return false;
  if (words.some((w) => w.length >= 3 && name.includes(w))) return true;
  return GENERAL_SUBS.has(name);
}
