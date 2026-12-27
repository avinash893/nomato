import { SHOWCASE_RESTAURANTS } from "../data/showcaseData";
import type { ICartItem, IMenuItem, IOrder, User } from "../types";

export interface MiniAIProfile {
  diet: "veg" | "non-veg" | "vegan" | "jain" | "eggetarian" | null;
  spice: "mild" | "medium" | "spicy" | null;
  budget: string | null;
  allergens: string[];
  cuisines: string[];
  favoriteDishes: string[];
  notes: string[];
  updatedAt: number;
}

export interface CompactUserContext {
  name?: string;
  role?: string;
  city?: string;
  diet?: string;
  spice?: string;
  budget?: string;
  allergens?: string[];
  cuisines?: string[];
  favoriteDishes?: string[];
  cartSummary?: string;
  recentOrders?: string[];
  notes?: string[];
}

const MAX_LIST = 5;
const STORAGE_PREFIX = "nomato_ai_profile_v1_";

const EMPTY_PROFILE = (): MiniAIProfile => ({
  diet: null,
  spice: null,
  budget: null,
  allergens: [],
  cuisines: [],
  favoriteDishes: [],
  notes: [],
  updatedAt: Date.now(),
});

const getKey = (userId?: string | null) =>
  `${STORAGE_PREFIX}${userId || "guest"}`;

const pushUnique = (list: string[], value: string, max = MAX_LIST): string[] => {
  const clean = value.trim();
  if (!clean) return list;
  const lower = clean.toLowerCase();
  const filtered = list.filter((item) => item.toLowerCase() !== lower);
  return [clean, ...filtered].slice(0, max);
};

export function loadAIProfile(userId?: string | null): MiniAIProfile {
  try {
    const raw = localStorage.getItem(getKey(userId));
    if (!raw) return EMPTY_PROFILE();
    const parsed = JSON.parse(raw);
    return {
      ...EMPTY_PROFILE(),
      ...parsed,
      allergens: Array.isArray(parsed.allergens) ? parsed.allergens.slice(0, MAX_LIST) : [],
      cuisines: Array.isArray(parsed.cuisines) ? parsed.cuisines.slice(0, MAX_LIST) : [],
      favoriteDishes: Array.isArray(parsed.favoriteDishes)
        ? parsed.favoriteDishes.slice(0, MAX_LIST)
        : [],
      notes: Array.isArray(parsed.notes) ? parsed.notes.slice(0, 4) : [],
    };
  } catch {
    return EMPTY_PROFILE();
  }
}

export function saveAIProfile(profile: MiniAIProfile, userId?: string | null): void {
  try {
    localStorage.setItem(
      getKey(userId),
      JSON.stringify({ ...profile, updatedAt: Date.now() })
    );
  } catch {
    // Ignore storage quota failures
  }
}

export function clearAIProfile(userId?: string | null): MiniAIProfile {
  try {
    localStorage.removeItem(getKey(userId));
  } catch {
    // Ignore
  }
  return EMPTY_PROFILE();
}

const CUISINE_KEYWORDS: Record<string, string[]> = {
  "North Indian": ["north indian", "tandoor", "naan", "paneer", "butter chicken", "dal makhani", "tikka"],
  Biryani: ["biryani", "pulao", "hyderabadi", "awadhi", "dum"],
  Italian: ["pizza", "pasta", "italian", "margherita", "alfredo", "arrabbiata", "tiramisu"],
  Chinese: ["chinese", "noodles", "hakka", "dim sum", "momos", "manchurian", "chilli"],
  "Fast Food": ["burger", "fries", "wrap", "sandwich", "roll"],
  "Pure Veg Thali": ["thali", "rajasthani", "satvik", "dal"],
  Desserts: ["dessert", "sweet", "cake", "waffle", "cheesecake", "gulab jamun", "ice cream"],
};

const ALLERGEN_KEYWORDS: { label: string; patterns: string[] }[] = [
  { label: "peanuts", patterns: ["no peanut", "peanut allerg", "allergic to peanut"] },
  { label: "nuts", patterns: ["no nut", "nut allerg", "allergic to nut", "nut-free", "nut free"] },
  { label: "dairy", patterns: ["no dairy", "lactose", "dairy-free", "dairy free", "no milk", "no cheese"] },
  { label: "gluten", patterns: ["gluten-free", "gluten free", "no gluten", "celiac"] },
  { label: "mushroom", patterns: ["no mushroom", "hate mushroom", "allergic to mushroom"] },
  { label: "shellfish", patterns: ["shellfish", "no prawn", "no shrimp"] },
];

const NOTE_PATTERNS: { label: string; patterns: string[] }[] = [
  { label: "high protein", patterns: ["high protein", "gym", "muscle", "protein rich"] },
  { label: "low calorie", patterns: ["low cal", "weight loss", "diet food", "healthy", "keto"] },
  { label: "late night", patterns: ["late night", "midnight", "3am", "2am"] },
  { label: "quick delivery", patterns: ["quick", "fast delivery", "hurry", "under 20 min"] },
];

/**
 * Tiny deterministic extractor that learns user taste preferences locally
 * from each chat message — zero extra LLM tokens or network calls.
 */
export function learnFromMessage(
  current: MiniAIProfile,
  message: string
): { profile: MiniAIProfile; changed: boolean } {
  const q = message.toLowerCase();
  const next: MiniAIProfile = {
    ...current,
    allergens: [...current.allergens],
    cuisines: [...current.cuisines],
    favoriteDishes: [...current.favoriteDishes],
    notes: [...current.notes],
  };
  let changed = false;

  // Diet
  if (/\bjain\b/.test(q) && next.diet !== "jain") {
    next.diet = "jain";
    changed = true;
  } else if (/\bvegan\b/.test(q) && next.diet !== "vegan") {
    next.diet = "vegan";
    changed = true;
  } else if (/\beggetarian\b/.test(q) && next.diet !== "eggetarian") {
    next.diet = "eggetarian";
    changed = true;
  } else if (
    /\b(pure veg|strictly veg|vegetarian|i am veg|i'm veg|only veg)\b/.test(q) &&
    next.diet !== "veg"
  ) {
    next.diet = "veg";
    changed = true;
  } else if (
    /\b(non[- ]?veg|i eat meat|love chicken|chicken lover)\b/.test(q) &&
    next.diet !== "non-veg"
  ) {
    next.diet = "non-veg";
    changed = true;
  }

  // Spice
  if (/\b(extra spicy|very spicy|super spicy|hot and spicy|spicy)\b/.test(q) && !/\b(not spicy|less spicy|no spice)\b/.test(q)) {
    if (next.spice !== "spicy") {
      next.spice = "spicy";
      changed = true;
    }
  } else if (/\b(mild|not spicy|less spicy|low spice|no spice)\b/.test(q)) {
    if (next.spice !== "mild") {
      next.spice = "mild";
      changed = true;
    }
  } else if (/\bmedium spic/.test(q)) {
    if (next.spice !== "medium") {
      next.spice = "medium";
      changed = true;
    }
  }

  // Budget (e.g. "under 300", "budget 250", "below ₹400")
  const budgetMatch = q.match(/(?:under|below|budget|max|within)\s*(?:rs\.?|₹)?\s*(\d{2,4})/);
  if (budgetMatch) {
    const amt = parseInt(budgetMatch[1], 10);
    if (amt >= 50 && amt <= 5000) {
      const label = `under ₹${amt}`;
      if (next.budget !== label) {
        next.budget = label;
        changed = true;
      }
    }
  } else if (/\b(cheap|budget[- ]friendly|affordable)\b/.test(q) && next.budget !== "under ₹250") {
    next.budget = "under ₹250";
    changed = true;
  }

  // Allergens / dislikes
  for (const { label, patterns } of ALLERGEN_KEYWORDS) {
    if (patterns.some((p) => q.includes(p)) && !next.allergens.includes(label)) {
      next.allergens = pushUnique(next.allergens, label);
      changed = true;
    }
  }

  // Cuisines
  for (const [cuisine, keywords] of Object.entries(CUISINE_KEYWORDS)) {
    if (keywords.some((kw) => q.includes(kw))) {
      const updated = pushUnique(next.cuisines, cuisine);
      if (updated[0] !== next.cuisines[0]) {
        next.cuisines = updated;
        changed = true;
      }
    }
  }

  // Notes
  for (const { label, patterns } of NOTE_PATTERNS) {
    if (patterns.some((p) => q.includes(p)) && !next.notes.includes(label)) {
      next.notes = pushUnique(next.notes, label, 4);
      changed = true;
    }
  }

  return { profile: next, changed };
}

/**
 * Enrich profile passively from user's cart items & past orders.
 */
export function buildCompactContext(
  profile: MiniAIProfile,
  opts: {
    user: User | null;
    city: string;
    cart: ICartItem[] | null;
    recentOrders?: IOrder[];
  }
): CompactUserContext {
  const { user, city, cart, recentOrders = [] } = opts;

  let cartSummary: string | undefined;
  const derivedDishes = [...profile.favoriteDishes];
  if (cart && cart.length > 0) {
    const names = cart
      .map((c) => {
        const item = c.itemId as IMenuItem;
        const qty = c.quantity || c.quauntity || 1;
        return item && typeof item === "object" && item.name
          ? `${qty}x ${item.name}`
          : null;
      })
      .filter(Boolean) as string[];
    if (names.length > 0) {
      cartSummary = names.slice(0, 4).join(", ");
    }
  }

  const orderSummaries: string[] = [];
  for (const ord of recentOrders.slice(0, 3)) {
    const dishNames = ord.items?.slice(0, 2).map((i) => i.name).filter(Boolean) || [];
    if (dishNames.length > 0) {
      orderSummaries.push(`${ord.restaurantName}: ${dishNames.join(", ")}`);
      for (const d of dishNames) {
        if (!derivedDishes.includes(d)) derivedDishes.unshift(d);
      }
    }
  }

  return {
    name: user?.name?.split(" ")[0],
    role: user?.role,
    city: city || undefined,
    diet: profile.diet || undefined,
    spice: profile.spice || undefined,
    budget: profile.budget || undefined,
    allergens: profile.allergens.length ? profile.allergens : undefined,
    cuisines: profile.cuisines.length ? profile.cuisines : undefined,
    favoriteDishes: derivedDishes.length ? derivedDishes.slice(0, MAX_LIST) : undefined,
    cartSummary,
    recentOrders: orderSummaries.length ? orderSummaries : undefined,
    notes: profile.notes.length ? profile.notes : undefined,
  };
}

export function getProfileChips(profile: MiniAIProfile): string[] {
  const chips: string[] = [];
  if (profile.diet) chips.push(profile.diet);
  if (profile.spice) chips.push(profile.spice === "medium" ? "medium spice" : profile.spice);
  if (profile.budget) chips.push(profile.budget);
  for (const a of profile.allergens.slice(0, 2)) chips.push(`no ${a}`);
  for (const c of profile.cuisines.slice(0, 2)) chips.push(c);
  for (const n of profile.notes.slice(0, 1)) chips.push(n);
  return chips;
}

/**
 * Offline / fallback personalized recommender grounded in SHOWCASE_RESTAURANTS
 * and the user's mini-AI profile.
 */
export function getPersonalizedFallbackReply(
  query: string,
  profile: MiniAIProfile,
  ctx: CompactUserContext
): string {
  const q = query.toLowerCase();

  if (q.includes("coupon") || q.includes("promo") || q.includes("discount") || q === "codes") {
    return "Active Nomato promo codes:\n• **NOMATO50** — 50% off up to ₹100 (first order)\n• **FEAST20** — Flat 20% off above ₹499\n• **FREEDEL** — Free delivery above ₹299\n\nWant me to build a combo that unlocks **FREEDEL**?";
  }

  if (q.includes("track") || q.includes("where is my order")) {
    return "Track your live delivery:\n• Open **Orders** from the top bar.\n• Tap **Track Order** on any active order for live Leaflet GPS tracking & ETA.";
  }

  if (q.includes("remember") || q.includes("my profile") || q.includes("my taste") || q.includes("about me")) {
    const chips = getProfileChips(profile);
    if (chips.length === 0) {
      return "I haven't saved any taste preferences yet! Tell me something like *\"I'm pure veg, love spicy biryani under ₹300\"* and I'll personalize every suggestion.";
    }
    return `Here's my mini-memory for you${ctx.name ? `, **${ctx.name}**` : ""}:\n• **Saved prefs:** ${chips.join(", ")}${ctx.cartSummary ? `\n• **Cart:** ${ctx.cartSummary}` : ""}\n\nSay anything to update it, or tap the trash icon above to reset.`;
  }

  // Filter real showcase catalog by user's diet, budget, and query
  const maxBudgetMatch = profile.budget?.match(/(\d+)/);
  const maxPrice = maxBudgetMatch ? parseInt(maxBudgetMatch[1], 10) : Infinity;

  const allItems = Object.values(SHOWCASE_RESTAURANTS).flatMap(({ restaurant, items }) =>
    items.map((item) => ({ item, restaurant }))
  );

  let filtered = allItems.filter(({ item }) => {
    if (
      (profile.diet === "veg" || profile.diet === "vegan" || profile.diet === "jain") &&
      !item.isVeg
    ) {
      return false;
    }
    if (item.price > maxPrice) return false;
    for (const allergen of profile.allergens) {
      const text = `${item.name} ${item.description || ""}`.toLowerCase();
      if (text.includes(allergen)) return false;
    }
    return true;
  });

  if (filtered.length === 0) filtered = allItems;

  const ranked = filtered
    .map((entry) => {
      const hay = `${entry.item.name} ${entry.item.category || ""} ${entry.item.description || ""} ${entry.restaurant.name}`.toLowerCase();
      let score = 0;
      const tokens = q.split(/\s+/).filter((t) => t.length > 2);
      for (const tok of tokens) {
        if (hay.includes(tok)) score += 3;
      }
      for (const c of profile.cuisines) {
        if (hay.includes(c.toLowerCase().split(" ")[0])) score += 2;
      }
      if (entry.item.category?.toLowerCase().includes("dessert") && q.includes("sweet")) score += 4;
      if (entry.item.isVeg && profile.diet === "veg") score += 2;
      return { entry, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);

  const greeting = ctx.name ? `Hey **${ctx.name}**, ` : "";
  const prefsNote =
    getProfileChips(profile).length > 0
      ? ` (tailored for: ${getProfileChips(profile).slice(0, 3).join(", ")})`
      : "";

  const lines = ranked.map(
    ({ entry }) =>
      `• **${entry.item.name}** — ₹${entry.item.price} (${entry.restaurant.name}${entry.item.isVeg ? ", Veg" : ""})`
  );

  const vegBiryaniNote =
    q.includes("biryani") &&
    (profile.diet === "veg" || profile.diet === "vegan" || profile.diet === "jain") &&
    !ranked.some((r) => r.entry.item.name.toLowerCase().includes("biryani"))
      ? "\n*(Skipped non-veg Royal Dum Biryani to respect your veg preference.)*"
      : "";

  return `${greeting}top picks for you${prefsNote}:\n${lines.join("\n")}${vegBiryaniNote}\n\nWant to filter by spice level, budget, or add one to your cart?`;
}
