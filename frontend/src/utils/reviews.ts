import axios from "axios";
import { restaurantService } from "../config";

export interface DishRating {
  itemId: string;
  name: string;
  rating: number;
}

export interface ReviewItem {
  _id: string;
  userId: string;
  userName: string;
  userImage?: string;
  restaurantId: string;
  orderId: string;
  rating: number;
  comment: string;
  dishRatings: DishRating[];
  isVerifiedPurchase: boolean;
  createdAt: string;
}

export interface RestaurantRatingSummary {
  avgRating: number;
  reviewCount: number;
  distribution: Record<number, number>;
  dishAverages: { itemId: string; name: string; avgRating: number; count: number }[];
  reviews: ReviewItem[];
}

const STORAGE_KEY = "nomato_reviews_v1";

// Seeded baseline ratings so showcase kitchens display realistic ratings offline
const BASELINE_REVIEWS: Record<string, ReviewItem[]> = {
  res_royal_tandoor: [
    {
      _id: "seed_rt_1",
      userId: "seed_u1",
      userName: "Rohan Sharma",
      restaurantId: "res_royal_tandoor",
      orderId: "seed_ord_1",
      rating: 5,
      comment: "Aromatic dum biryani and velvety butter chicken — arrived piping hot!",
      dishRatings: [
        { itemId: "item_royal_biryani", name: "Royal Dum Biryani", rating: 5 },
        { itemId: "item_butter_chicken", name: "Old Delhi Butter Chicken", rating: 5 },
      ],
      isVerifiedPurchase: true,
      createdAt: "2026-12-20T14:00:00.000Z",
    },
    {
      _id: "seed_rt_2",
      userId: "seed_u2",
      userName: "Ananya Verma",
      restaurantId: "res_royal_tandoor",
      orderId: "seed_ord_2",
      rating: 4,
      comment: "Paneer Tikka Makhani with garlic naan was super comforting.",
      dishRatings: [{ itemId: "item_paneer_makhani", name: "Paneer Tikka Makhani", rating: 4 }],
      isVerifiedPurchase: true,
      createdAt: "2026-12-23T19:30:00.000Z",
    },
  ],
  res_bella_italia: [
    {
      _id: "seed_bi_1",
      userId: "seed_u3",
      userName: "Kabir Mehta",
      restaurantId: "res_bella_italia",
      orderId: "seed_ord_3",
      rating: 5,
      comment: "Crisp sourdough crust and real basil — best Margherita nearby.",
      dishRatings: [],
      isVerifiedPurchase: true,
      createdAt: "2026-12-21T20:15:00.000Z",
    },
  ],
  res_wok_express: [
    {
      _id: "seed_we_1",
      userId: "seed_u4",
      userName: "Sneha Iyer",
      restaurantId: "res_wok_express",
      orderId: "seed_ord_4",
      rating: 4,
      comment: "Great wok-hei flavor on the Hakka noodles and crunchy chilli paneer.",
      dishRatings: [],
      isVerifiedPurchase: true,
      createdAt: "2026-12-22T18:00:00.000Z",
    },
  ],
  res_green_leaf: [
    {
      _id: "seed_gl_1",
      userId: "seed_u5",
      userName: "Meera Nair",
      restaurantId: "res_green_leaf",
      orderId: "seed_ord_5",
      rating: 5,
      comment: "Wholesome pure veg thali, spotless packaging, generous portions.",
      dishRatings: [],
      isVerifiedPurchase: true,
      createdAt: "2026-12-24T13:00:00.000Z",
    },
  ],
  res_punjab_grill: [
    {
      _id: "seed_pg_1",
      userId: "seed_u6",
      userName: "Vikram Gill",
      restaurantId: "res_punjab_grill",
      orderId: "seed_ord_6",
      rating: 4,
      comment: "Smoky charcoal tikka cooked just right.",
      dishRatings: [],
      isVerifiedPurchase: true,
      createdAt: "2026-12-19T21:00:00.000Z",
    },
  ],
  res_sweet_treats: [
    {
      _id: "seed_st_1",
      userId: "seed_u7",
      userName: "Priya Kapoor",
      restaurantId: "res_sweet_treats",
      orderId: "seed_ord_7",
      rating: 5,
      comment: "Warm Nutella waffle stayed crisp even after delivery!",
      dishRatings: [],
      isVerifiedPurchase: true,
      createdAt: "2026-12-25T22:10:00.000Z",
    },
  ],
};

function loadLocalReviews(): ReviewItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveLocalReviews(items: ReviewItem[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage errors
  }
}

export function summarizeReviews(reviews: ReviewItem[]): RestaurantRatingSummary {
  const distribution: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  const dishTotals = new Map<string, { name: string; sum: number; count: number }>();
  let total = 0;

  for (const r of reviews) {
    total += r.rating;
    distribution[r.rating] = (distribution[r.rating] || 0) + 1;
    for (const d of r.dishRatings || []) {
      const e = dishTotals.get(d.itemId) || { name: d.name, sum: 0, count: 0 };
      e.sum += d.rating;
      e.count += 1;
      dishTotals.set(d.itemId, e);
    }
  }

  const dishAverages = Array.from(dishTotals.entries())
    .map(([itemId, v]) => ({
      itemId,
      name: v.name,
      avgRating: Number((v.sum / v.count).toFixed(1)),
      count: v.count,
    }))
    .sort((a, b) => b.avgRating - a.avgRating);

  const reviewCount = reviews.length;
  return {
    avgRating: reviewCount > 0 ? Number((total / reviewCount).toFixed(1)) : 0,
    reviewCount,
    distribution,
    dishAverages,
    reviews: [...reviews].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    ),
  };
}

export function getLocalRestaurantSummary(restaurantId: string): RestaurantRatingSummary {
  const userReviews = loadLocalReviews().filter((r) => r.restaurantId === restaurantId);
  const seeds = BASELINE_REVIEWS[restaurantId] || [];
  return summarizeReviews([...userReviews, ...seeds]);
}

export async function fetchRestaurantReviewSummary(
  restaurantId: string
): Promise<RestaurantRatingSummary> {
  try {
    const { data } = await axios.get(
      `${restaurantService}/api/review/restaurant/${restaurantId}`,
      { timeout: 3500 }
    );
    if (data?.success && typeof data.reviewCount === "number" && data.reviewCount > 0) {
      return {
        avgRating: data.avgRating,
        reviewCount: data.reviewCount,
        distribution: data.distribution || { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
        dishAverages: data.dishAverages || [],
        reviews: data.reviews || [],
      };
    }
  } catch {
    // Fall back to local/seeded reviews
  }
  return getLocalRestaurantSummary(restaurantId);
}

export async function fetchReviewForOrder(orderId: string): Promise<ReviewItem | null> {
  try {
    const token = localStorage.getItem("token");
    if (token && !token.startsWith("demo_token_") && !token.startsWith("google_token_")) {
      const { data } = await axios.get(`${restaurantService}/api/review/order/${orderId}`, {
        headers: { Authorization: `Bearer ${token}` },
        timeout: 3000,
      });
      if (data?.review) return data.review;
    }
  } catch {
    // Fall back to local storage
  }
  return loadLocalReviews().find((r) => r.orderId === orderId) || null;
}

export async function submitOrderReview(payload: {
  orderId: string;
  restaurantId: string;
  userId: string;
  userName: string;
  userImage?: string;
  rating: number;
  comment: string;
  dishRatings: DishRating[];
}): Promise<ReviewItem> {
  try {
    const token = localStorage.getItem("token");
    if (token && !token.startsWith("demo_token_") && !token.startsWith("google_token_")) {
      const { data } = await axios.post(
        `${restaurantService}/api/review`,
        {
          orderId: payload.orderId,
          rating: payload.rating,
          comment: payload.comment,
          dishRatings: payload.dishRatings,
        },
        { headers: { Authorization: `Bearer ${token}` }, timeout: 4500 }
      );
      if (data?.review) return data.review;
    }
  } catch (err: any) {
    if (err?.response?.status && err.response.status < 500) {
      throw new Error(err.response?.data?.message || "Could not submit review");
    }
  }

  // Offline / demo persistence
  const existing = loadLocalReviews();
  const dup = existing.find((r) => r.orderId === payload.orderId && r.userId === payload.userId);
  if (dup) throw new Error("You have already reviewed this order");

  const newReview: ReviewItem = {
    _id: `rev_${Date.now()}`,
    userId: payload.userId,
    userName: payload.userName || "Nomato Customer",
    userImage: payload.userImage || "",
    restaurantId: payload.restaurantId,
    orderId: payload.orderId,
    rating: payload.rating,
    comment: payload.comment.trim().slice(0, 500),
    dishRatings: payload.dishRatings,
    isVerifiedPurchase: true,
    createdAt: new Date().toISOString(),
  };

  saveLocalReviews([newReview, ...existing]);
  return newReview;
}
