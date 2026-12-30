import { dayKey } from "./format";
import type { BriefingCategory, DailyBriefingSettings } from "./store/types";

export const BRIEFING_CATEGORIES: BriefingCategory[] = [
  "golf", "business", "fitness", "discipline", "personal-development",
];

export const BRIEFING_CATEGORY_LABELS: Record<BriefingCategory, string> = {
  golf: "Golf performance",
  business: "Business",
  fitness: "Fitness",
  discipline: "Discipline",
  "personal-development": "Personal development",
};

export interface BriefingQuote {
  id: string;
  text: string;
  author: string;
  source: string;
  sourceUrl: string;
  categories: BriefingCategory[];
}

const EPICTETUS = "https://www.gutenberg.org/cache/epub/10661/pg10661-images.html";
const MARCUS = "https://www.gutenberg.org/cache/epub/2680/pg2680-images.html";

/** Source references point to complete, public-domain editions, not quote aggregators. */
export const BRIEFING_QUOTES: BriefingQuote[] = [
  { id: "epictetus-1", text: "Of things some are in our power, and others are not.", author: "Epictetus", source: "Enchiridion, §1 · George Long translation", sourceUrl: EPICTETUS, categories: ["golf", "business", "discipline", "personal-development"] },
  { id: "epictetus-5", text: "Men are disturbed not by things, but by the principles and notions which they form concerning things.", author: "Epictetus", source: "Enchiridion, §5 · George Long translation", sourceUrl: EPICTETUS, categories: ["business", "discipline", "personal-development"] },
  { id: "epictetus-8", text: "Seek not that the things which happen should happen as you wish; but wish the things which happen to be as they are, and you will have a tranquil flow of life.", author: "Epictetus", source: "Enchiridion, §8 · George Long translation", sourceUrl: EPICTETUS, categories: ["golf", "discipline", "personal-development"] },
  { id: "epictetus-13", text: "If you want to improve, be content to be thought foolish and stupid with regard to external things.", author: "Epictetus", source: "Enchiridion, §13 · George Long translation", sourceUrl: EPICTETUS, categories: ["golf", "fitness", "discipline", "personal-development"] },
  { id: "epictetus-33", text: "Immediately prescribe some character and form of conduct to yourself, which you will keep both alone and in company.", author: "Epictetus", source: "Enchiridion, §33 · George Long translation", sourceUrl: EPICTETUS, categories: ["business", "fitness", "discipline", "personal-development"] },
  { id: "epictetus-discourses-1-24", text: "It is difficulties that show what men are.", author: "Epictetus", source: "Discourses, Book I, ch. 24 · George Long translation", sourceUrl: EPICTETUS, categories: ["golf", "business", "fitness", "discipline"] },
  { id: "epictetus-discourses-3-23", text: "First say to yourself what you would be; and then do what you have to do.", author: "Epictetus", source: "Discourses, Book III, ch. 23 · George Long translation", sourceUrl: EPICTETUS, categories: ["golf", "business", "fitness", "discipline", "personal-development"] },
  { id: "marcus-2-1", text: "Begin the morning by saying to thyself, I shall meet with the busy-body, the ungrateful, arrogant, deceitful, envious, unsocial.", author: "Marcus Aurelius", source: "Meditations, Book 2, §1", sourceUrl: MARCUS, categories: ["business", "discipline", "personal-development"] },
  { id: "marcus-2-5", text: "Do every thing as if it were the last thing thou wert doing in thy life.", author: "Marcus Aurelius", source: "Meditations, Book 2, §5", sourceUrl: MARCUS, categories: ["golf", "business", "fitness", "discipline"] },
  { id: "marcus-5-1", text: "I am called to man's labour; why then do I make a difficulty if I am going out to do what I was born to do and for the sake of what I came into the world?", author: "Marcus Aurelius", source: "Meditations, Book 5, §1", sourceUrl: MARCUS, categories: ["business", "fitness", "discipline", "personal-development"] },
  { id: "marcus-6-6", text: "The best way of avenging thyself is not to become like the wrong-doer.", author: "Marcus Aurelius", source: "Meditations, Book 6, §6", sourceUrl: MARCUS, categories: ["business", "discipline", "personal-development"] },
  { id: "marcus-6-54", text: "That which is not good for the swarm, neither is it good for the single bee.", author: "Marcus Aurelius", source: "Meditations, Book 6, §54", sourceUrl: MARCUS, categories: ["business", "personal-development"] },
  { id: "marcus-10-16", text: "No longer talk at all about the kind of man that a good man ought to be, but be such.", author: "Marcus Aurelius", source: "Meditations, Book 10, §16", sourceUrl: MARCUS, categories: ["golf", "business", "fitness", "discipline", "personal-development"] },
];

export function dailyGreeting(date = new Date(), name = "Christopher") {
  const hour = date.getHours();
  const salutation = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const person = name.trim() || "Christopher";
  return `${salutation}, ${person}.`;
}

export function chooseDailyQuote(
  settings: DailyBriefingSettings,
  date: string = dayKey(new Date()),
  random: () => number = Math.random,
) {
  const categories = settings.categories.length ? settings.categories : BRIEFING_CATEGORIES;
  const eligible = BRIEFING_QUOTES.filter((quote) => quote.categories.some((category) => categories.includes(category)));
  const current = BRIEFING_QUOTES.find((quote) => quote.id === settings.quoteId);
  if (settings.quoteDay === date && current && current.categories.some((category) => categories.includes(category))) {
    return { quote: current, quoteId: current.id, quoteDay: date, quoteHistory: settings.quoteHistory };
  }
  const unused = eligible.filter((quote) => !settings.quoteHistory.includes(quote.id));
  const pool = unused.length ? unused : eligible;
  const index = Math.min(pool.length - 1, Math.max(0, Math.floor(random() * pool.length)));
  const quote = pool[index];
  return {
    quote,
    quoteId: quote.id,
    quoteDay: date,
    quoteHistory: [...(unused.length ? settings.quoteHistory : []), quote.id].slice(-60),
  };
}

export function greetingDate(date = new Date()) {
  return date.toLocaleDateString("en-IE", { weekday: "long", day: "numeric", month: "long" });
}
