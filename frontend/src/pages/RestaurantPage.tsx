import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import type { IMenuItem, IRestaurant } from "../types";
import axios from "axios";
import { restaurantService } from "../config";
import RestaurantProfile from "../components/RestaurantProfile";
import MenuItems from "../components/MenuItems";
import StarRating from "../components/StarRating";
import {
  fetchRestaurantReviewSummary,
  type RestaurantRatingSummary,
} from "../utils/reviews";
import { BiArrowBack, BiCheckCircle, BiSolidStar } from "react-icons/bi";

import { SHOWCASE_RESTAURANTS } from "../data/showcaseData";

const RestaurantPage = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [restaurant, setRestaurant] = useState<IRestaurant | null>(null);
  const [menuItems, setMenuItems] = useState<IMenuItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [ratingSummary, setRatingSummary] = useState<RestaurantRatingSummary | null>(null);

  const fetchRestaurantAndMenu = async () => {
    if (!id) return;

    try {
      setLoading(true);
      const [resData, itemData] = await Promise.all([
        axios.get(`${restaurantService}/api/restaurant/${id}`).then((r) => r.data).catch(() => null),
        axios.get(`${restaurantService}/api/item/all/${id}`).then((r) => r.data).catch(() => null),
      ]);

      if (resData) {
        setRestaurant(resData);
        setMenuItems(itemData || []);
        return;
      }

      // Showcase fallback
      const showcase = SHOWCASE_RESTAURANTS[id] || SHOWCASE_RESTAURANTS["res_royal_tandoor"];
      if (showcase) {
        setRestaurant(showcase.restaurant);
        setMenuItems(showcase.items);
      }
    } catch (err) {
      console.warn("Backend restaurant load failed, checking showcase catalog:", err);
      const showcase = SHOWCASE_RESTAURANTS[id] || SHOWCASE_RESTAURANTS["res_royal_tandoor"];
      if (showcase) {
        setRestaurant(showcase.restaurant);
        setMenuItems(showcase.items);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (id) {
      fetchRestaurantAndMenu();
      fetchRestaurantReviewSummary(id).then(setRatingSummary);
    }
  }, [id]);

  const categories = ["All", ...Array.from(new Set(menuItems.map((item) => item.category || "General")))];

  const filteredItems =
    selectedCategory === "All"
      ? menuItems
      : menuItems.filter((i) => (i.category || "General") === selectedCategory);

  if (loading) {
    return (
      <div className="flex min-h-[70vh] flex-col items-center justify-center gap-3">
        <div className="w-10 h-10 border-4 border-red-500 border-t-transparent rounded-full animate-spin" />
        <p className="text-sm font-medium text-gray-500">Loading menu & restaurant...</p>
      </div>
    );
  }

  if (!restaurant) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 text-center px-4">
        <div className="text-4xl">🍽️</div>
        <h2 className="text-xl font-bold text-gray-800">Restaurant Not Found</h2>
        <p className="text-xs text-gray-500">
          The restaurant you are looking for does not exist or has been removed.
        </p>
        <button
          onClick={() => navigate("/")}
          className="px-5 py-2.5 rounded-xl bg-red-600 text-white font-bold text-xs shadow hover:bg-red-700 cursor-pointer"
        >
          Back to Home
        </button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50/50 pb-20 pt-6 px-4 sm:px-6 max-w-7xl mx-auto space-y-8">
      {/* Back Button */}
      <button
        onClick={() => navigate(-1)}
        className="flex items-center gap-2 text-xs font-bold text-gray-600 hover:text-red-600 transition bg-white px-3.5 py-2 rounded-xl shadow-sm border border-gray-100 cursor-pointer"
      >
        <BiArrowBack size={16} />
        <span>Back</span>
      </button>

      {/* Restaurant Hero Profile */}
      <RestaurantProfile
        restaurant={restaurant}
        onUpdate={setRestaurant}
        isSeller={false}
      />

      {/* Menu Catalog Section */}
      <div className="rounded-3xl bg-white shadow-sm border border-gray-100 p-6 sm:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-gray-100">
          <div>
            <h2 className="text-xl font-extrabold text-gray-900">Menu & Dishes</h2>
            <p className="text-xs text-gray-500">Select dishes to add to your order</p>
          </div>

          {/* Category Chips */}
          {categories.length > 2 && (
            <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
              {categories.map((cat) => (
                <button
                  key={cat}
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                    selectedCategory === cat
                      ? "bg-red-600 text-white shadow-sm shadow-red-100"
                      : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          )}
        </div>

        <MenuItems
          isSeller={false}
          items={filteredItems}
          onItemDeleted={() => {}}
        />
      </div>

      {/* Verified Customer Reviews & Dish Ratings */}
      {ratingSummary && (
        <div className="rounded-3xl bg-white shadow-sm border border-gray-100 p-6 sm:p-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-gray-100">
            <div>
              <h2 className="text-xl font-extrabold text-gray-900">
                Customer Reviews & Ratings
              </h2>
              <p className="text-xs text-gray-500">
                Verified feedback from delivered orders
              </p>
            </div>

            {ratingSummary.reviewCount > 0 && (
              <div className="flex items-center gap-3 rounded-2xl bg-emerald-50 border border-emerald-100 px-4 py-2.5">
                <div className="flex items-center gap-1 text-2xl font-black text-emerald-700">
                  <span>{ratingSummary.avgRating.toFixed(1)}</span>
                  <BiSolidStar size={22} className="text-amber-400" />
                </div>
                <div className="text-[11px] text-emerald-800 font-semibold leading-tight">
                  <div>{ratingSummary.reviewCount} verified</div>
                  <div>{ratingSummary.reviewCount === 1 ? "review" : "reviews"}</div>
                </div>
              </div>
            )}
          </div>

          {ratingSummary.reviewCount === 0 ? (
            <p className="text-xs text-gray-400 text-center py-8">
              No reviews yet. Order from this kitchen and share the first verified review after delivery!
            </p>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Rating Breakdown & Top Dishes */}
              <div className="lg:col-span-4 space-y-5">
                <div className="space-y-2">
                  {[5, 4, 3, 2, 1].map((star) => {
                    const count = ratingSummary.distribution[star] || 0;
                    const pct =
                      ratingSummary.reviewCount > 0
                        ? Math.round((count / ratingSummary.reviewCount) * 100)
                        : 0;
                    return (
                      <div key={star} className="flex items-center gap-2 text-xs">
                        <span className="w-7 font-bold text-gray-700">{star}★</span>
                        <div className="flex-1 h-2 rounded-full bg-gray-100 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-amber-400"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <span className="w-6 text-right text-gray-400 font-medium">{count}</span>
                      </div>
                    );
                  })}
                </div>

                {ratingSummary.dishAverages.length > 0 && (
                  <div className="space-y-2 pt-3 border-t border-gray-100">
                    <h4 className="text-xs font-extrabold uppercase tracking-wider text-gray-500">
                      Top Rated Dishes
                    </h4>
                    <div className="space-y-1.5">
                      {ratingSummary.dishAverages.slice(0, 4).map((d) => (
                        <div
                          key={d.itemId}
                          className="flex items-center justify-between text-xs bg-gray-50 rounded-xl px-3 py-2"
                        >
                          <span className="font-semibold text-gray-800 truncate">{d.name}</span>
                          <span className="inline-flex items-center gap-0.5 font-bold text-emerald-700 shrink-0 ml-2">
                            {d.avgRating.toFixed(1)}
                            <BiSolidStar size={12} className="text-amber-400" />
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Reviews List */}
              <div className="lg:col-span-8 space-y-3">
                {ratingSummary.reviews.map((rev) => (
                  <div
                    key={rev._id}
                    className="rounded-2xl bg-gray-50/70 border border-gray-100 p-4 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-full bg-red-100 text-red-600 font-black text-xs flex items-center justify-center uppercase">
                          {rev.userName?.slice(0, 1) || "N"}
                        </div>
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-bold text-gray-900">{rev.userName}</span>
                            {rev.isVerifiedPurchase && (
                              <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded-full border border-emerald-200">
                                <BiCheckCircle size={11} /> Verified
                              </span>
                            )}
                          </div>
                          <span className="text-[10px] text-gray-400">
                            {new Date(rev.createdAt).toLocaleDateString("en-IN", {
                              day: "numeric",
                              month: "short",
                              year: "numeric",
                            })}
                          </span>
                        </div>
                      </div>
                      <StarRating value={rev.rating} readOnly size={15} />
                    </div>

                    {rev.comment && (
                      <p className="text-xs text-gray-700 leading-relaxed">{rev.comment}</p>
                    )}

                    {rev.dishRatings && rev.dishRatings.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {rev.dishRatings.map((dr) => (
                          <span
                            key={dr.itemId}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white border border-gray-200 text-[10px] font-semibold text-gray-700"
                          >
                            <span>{dr.name}</span>
                            <span className="text-amber-500 font-bold">{dr.rating}★</span>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default RestaurantPage;
