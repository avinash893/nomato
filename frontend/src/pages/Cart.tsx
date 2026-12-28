import { useNavigate } from "react-router-dom";
import { useAppData } from "../context/AppContext";
import { useState } from "react";
import type { ICartItem, IMenuItem, IRestaurant } from "../types";
import axios from "axios";
import { restaurantService } from "../config";
import toast from "react-hot-toast";
import {
  AVAILABLE_COUPONS,
  applyCoupon,
  loadSavedCoupon,
  saveCoupon,
} from "../utils/coupons";
import { VscLoading } from "react-icons/vsc";
import {
  BiMinus,
  BiPlus,
  BiMapPin,
  BiTrash,
  BiArrowBack,
  BiShoppingBag,
  BiRupee,
  BiPurchaseTagAlt,
  BiX,
} from "react-icons/bi";

const MAX_ITEM_QTY = 20;

const Cart = () => {
  const { cart, subTotal, quauntity, fetchCart } = useAppData();
  const navigate = useNavigate();

  const [loadingItemId, setLoadingItemId] = useState<string | null>(null);
  const [clearingCart, setClearingCart] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [couponInput, setCouponInput] = useState(() => loadSavedCoupon());
  const [appliedCoupon, setAppliedCoupon] = useState(() => loadSavedCoupon());

  if (!cart || cart.length === 0) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center gap-4 px-4 text-center">
        <div className="w-20 h-20 rounded-full bg-red-50 text-red-500 flex items-center justify-center text-3xl">
          <BiShoppingBag size={36} />
        </div>
        <h2 className="text-xl sm:text-2xl font-bold text-gray-800">Your cart is empty</h2>
        <p className="text-xs sm:text-sm text-gray-500 max-w-sm">
          Looks like you haven't added anything to your cart yet. Explore dishes from nearby kitchens!
        </p>
        <button
          onClick={() => navigate("/")}
          className="mt-2 px-6 py-3 rounded-2xl bg-red-600 text-white text-xs font-bold shadow-md shadow-red-200 hover:bg-red-700 transition cursor-pointer"
        >
          Explore Restaurants
        </button>
      </div>
    );
  }

  const restaurant = cart[0].restaurantId as IRestaurant;
  const baseDeliveryFee = subTotal < 250 ? 49 : 0;
  const couponResult = applyCoupon(appliedCoupon, subTotal, baseDeliveryFee);
  const deliveryFee = couponResult.deliveryFee;
  const discount = couponResult.discount;
  const platformFee = 7;
  const grandTotal = Math.max(1, subTotal - discount + deliveryFee + platformFee);
  const freeDelProgress = Math.min(100, Math.round((subTotal / 250) * 100));

  const handleApplyCoupon = (rawCode?: string) => {
    const code = (rawCode ?? couponInput).trim().toUpperCase();
    if (!code) return;
    const res = applyCoupon(code, subTotal, baseDeliveryFee);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    setCouponInput(code);
    setAppliedCoupon(code);
    saveCoupon(code);
    toast.success(`Coupon ${code} applied!`);
  };

  const handleRemoveCoupon = () => {
    setAppliedCoupon("");
    setCouponInput("");
    saveCoupon(null);
    toast("Promo code removed");
  };

  const increaseQty = async (itemId: string, currentQty: number) => {
    if (currentQty >= MAX_ITEM_QTY) {
      toast.error(`Maximum ${MAX_ITEM_QTY} units per item`);
      return;
    }
    try {
      setLoadingItemId(itemId);
      await axios.put(
        `${restaurantService}/api/cart/inc`,
        { itemId },
        {
          headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
          timeout: 1800,
        }
      );
      await fetchCart();
    } catch {
      const localCartStr = localStorage.getItem("demo_cart");
      if (localCartStr) {
        const localCart = JSON.parse(localCartStr);
        const idx = localCart.findIndex((c: any) => c.itemId?._id === itemId);
        if (idx > -1) {
          const nextQty = Math.min(
            MAX_ITEM_QTY,
            (localCart[idx].quauntity ?? localCart[idx].quantity ?? 0) + 1
          );
          localCart[idx].quantity = nextQty;
          localCart[idx].quauntity = nextQty;
          localStorage.setItem("demo_cart", JSON.stringify(localCart));
          if (fetchCart) await fetchCart();
        }
      }
    } finally {
      setLoadingItemId(null);
    }
  };

  const decreaseQty = async (itemId: string) => {
    try {
      setLoadingItemId(itemId);
      await axios.put(
        `${restaurantService}/api/cart/dec`,
        { itemId },
        {
          headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
          timeout: 1800,
        }
      );
      await fetchCart();
    } catch {
      const localCartStr = localStorage.getItem("demo_cart");
      if (localCartStr) {
        let localCart = JSON.parse(localCartStr);
        const idx = localCart.findIndex((c: any) => c.itemId?._id === itemId);
        if (idx > -1) {
          const curQty = localCart[idx].quauntity ?? localCart[idx].quantity ?? 1;
          if (curQty > 1) {
            localCart[idx].quantity = curQty - 1;
            localCart[idx].quauntity = curQty - 1;
          } else {
            localCart = localCart.filter((c: any) => c.itemId?._id !== itemId);
          }
          localStorage.setItem("demo_cart", JSON.stringify(localCart));
          if (fetchCart) await fetchCart();
        }
      }
    } finally {
      setLoadingItemId(null);
    }
  };

  const removeItem = async (itemId: string, itemName: string) => {
    try {
      setLoadingItemId(itemId);
      await axios.delete(`${restaurantService}/api/cart/item/${itemId}`, {
        headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
        timeout: 1800,
      });
      await fetchCart();
      toast.success(`Removed ${itemName}`);
    } catch {
      const localCartStr = localStorage.getItem("demo_cart");
      if (localCartStr) {
        const next = JSON.parse(localCartStr).filter((c: any) => c.itemId?._id !== itemId);
        localStorage.setItem("demo_cart", JSON.stringify(next));
        if (fetchCart) await fetchCart();
        toast.success(`Removed ${itemName}`);
      }
    } finally {
      setLoadingItemId(null);
    }
  };

  const clearCart = async () => {
    try {
      setClearingCart(true);
      await axios.delete(`${restaurantService}/api/cart/clear`, {
        headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
        timeout: 1800,
      });
      saveCoupon(null);
      setAppliedCoupon("");
      await fetchCart();
      toast.success("Cart cleared");
    } catch {
      localStorage.removeItem("demo_cart");
      saveCoupon(null);
      setAppliedCoupon("");
      if (fetchCart) await fetchCart();
      toast.success("Cart cleared");
    } finally {
      setClearingCart(false);
      setConfirmClear(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50/50 pb-28 pt-6 px-4 sm:px-6 max-w-5xl mx-auto space-y-6">
      {/* Top Header */}
      <div className="flex items-center justify-between">
        <button
          onClick={() => navigate(-1)}
          className="flex items-center gap-2 text-xs font-bold text-gray-600 hover:text-red-600 transition bg-white px-3.5 py-2 rounded-xl shadow-sm border border-gray-100 cursor-pointer"
        >
          <BiArrowBack size={16} />
          <span>Back</span>
        </button>

        {confirmClear ? (
          <div className="flex items-center gap-1.5">
            <button
              onClick={clearCart}
              disabled={clearingCart}
              className="text-xs font-bold text-white bg-red-600 hover:bg-red-700 px-3 py-2 rounded-xl shadow-sm transition cursor-pointer disabled:opacity-60"
            >
              {clearingCart ? "Clearing..." : "Confirm Clear"}
            </button>
            <button
              onClick={() => setConfirmClear(false)}
              disabled={clearingCart}
              className="text-xs font-bold text-gray-600 bg-white hover:bg-gray-100 border border-gray-200 px-3 py-2 rounded-xl shadow-sm transition cursor-pointer"
            >
              Cancel
            </button>
          </div>
        ) : (
          <button
            onClick={() => setConfirmClear(true)}
            disabled={clearingCart}
            className="flex items-center gap-1.5 text-xs font-bold text-gray-500 hover:text-red-600 transition bg-white px-3.5 py-2 rounded-xl shadow-sm border border-gray-100 cursor-pointer"
          >
            <BiTrash size={16} />
            <span>Clear Cart</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Restaurant & Cart Items */}
        <div className="lg:col-span-7 space-y-4">
          {restaurant && (
            <div className="rounded-3xl bg-white p-5 shadow-sm border border-gray-100 flex items-center justify-between">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-red-600 bg-red-50 px-2.5 py-0.5 rounded-full">
                    Ordering From
                  </span>
                  {!restaurant.isOpen && (
                    <span className="text-[10px] font-bold uppercase tracking-wider text-rose-600 bg-rose-50 px-2.5 py-0.5 rounded-full">
                      Currently Closed
                    </span>
                  )}
                </div>
                <h2 className="text-lg font-extrabold text-gray-900">{restaurant.name}</h2>
                <div className="flex items-center gap-1 text-xs text-gray-500">
                  <BiMapPin className="text-red-400 shrink-0" size={14} />
                  <span className="truncate">
                    {restaurant.autoLocation?.formattedAddress || "Kitchen location"}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Free Delivery Progress */}
          <div className="rounded-2xl bg-white border border-gray-100 p-4 shadow-sm space-y-2">
            <div className="flex justify-between text-[11px] font-bold">
              <span className={subTotal >= 250 ? "text-emerald-700" : "text-amber-800"}>
                {subTotal >= 250
                  ? "🎉 You unlocked FREE delivery!"
                  : `Add ₹${250 - subTotal} more for FREE delivery`}
              </span>
              <span className="text-gray-400">{freeDelProgress}%</span>
            </div>
            <div className="h-2 w-full rounded-full bg-gray-100 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  subTotal >= 250 ? "bg-emerald-500" : "bg-amber-500"
                }`}
                style={{ width: `${freeDelProgress}%` }}
              />
            </div>
          </div>

          {/* Cart Items List */}
          <div className="space-y-3">
            {cart.map((cartItem: ICartItem) => {
              const item = cartItem.itemId as IMenuItem;
              if (!item) return null;
              const isLoading = loadingItemId === item._id;
              const itemQty = cartItem.quauntity ?? cartItem.quantity ?? 1;

              return (
                <div
                  key={cartItem._id}
                  className="flex items-center gap-3 sm:gap-4 rounded-3xl bg-white p-4 shadow-sm border border-gray-100 transition hover:shadow-md"
                >
                  <img
                    src={item.image || "https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=300"}
                    alt={item.name}
                    className="h-16 w-16 sm:h-20 sm:w-20 rounded-2xl object-cover shrink-0"
                  />

                  <div className="flex-1 min-w-0">
                    <h3 className="font-bold text-gray-800 text-sm truncate">{item.name}</h3>
                    <div className="flex items-center text-xs text-gray-500 mt-0.5">
                      <BiRupee size={14} />
                      <span>{item.price} each</span>
                    </div>
                  </div>

                  {/* Quantity Stepper */}
                  <div className="flex items-center gap-1.5 sm:gap-2 bg-gray-50 border border-gray-200 rounded-2xl p-1 shrink-0">
                    <button
                      className="w-7 h-7 flex items-center justify-center rounded-xl bg-white text-gray-700 hover:bg-gray-100 shadow-xs transition disabled:opacity-40 cursor-pointer"
                      disabled={isLoading}
                      onClick={() => decreaseQty(item._id)}
                    >
                      {isLoading ? (
                        <VscLoading size={13} className="animate-spin text-red-500" />
                      ) : (
                        <BiMinus size={14} />
                      )}
                    </button>
                    <span className="font-bold text-xs px-1 text-gray-800">{itemQty}</span>
                    <button
                      className="w-7 h-7 flex items-center justify-center rounded-xl bg-white text-gray-700 hover:bg-gray-100 shadow-xs transition disabled:opacity-40 cursor-pointer"
                      disabled={isLoading || itemQty >= MAX_ITEM_QTY}
                      onClick={() => increaseQty(item._id, itemQty)}
                    >
                      {isLoading ? (
                        <VscLoading size={13} className="animate-spin text-red-500" />
                      ) : (
                        <BiPlus size={14} />
                      )}
                    </button>
                  </div>

                  <div className="text-right shrink-0 flex flex-col items-end gap-1">
                    <div className="font-extrabold text-sm text-gray-900 flex items-center justify-end">
                      <BiRupee size={15} />
                      <span>{item.price * itemQty}</span>
                    </div>
                    <button
                      type="button"
                      disabled={isLoading}
                      onClick={() => removeItem(item._id, item.name)}
                      className="text-[10px] font-semibold text-gray-400 hover:text-red-500 transition cursor-pointer"
                      title="Remove item"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Column: Coupon & Bill Details */}
        <div className="lg:col-span-5 space-y-4">
          {/* Promo Code Card */}
          <div className="rounded-3xl bg-white p-5 shadow-sm border border-gray-100 space-y-3">
            <div className="flex items-center gap-2 text-xs font-extrabold text-gray-800">
              <BiPurchaseTagAlt className="text-red-500" size={16} />
              <span>Apply Promo Code</span>
            </div>

            {couponResult.code ? (
              <div className="flex items-center justify-between rounded-2xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs">
                <div>
                  <span className="font-black text-emerald-700">{couponResult.code}</span>
                  <span className="text-emerald-600 ml-2 font-medium">
                    {discount > 0 ? `-₹${discount} saved` : "Free delivery"}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleRemoveCoupon}
                  className="text-emerald-700 hover:text-red-600 cursor-pointer"
                  title="Remove coupon"
                >
                  <BiX size={18} />
                </button>
              </div>
            ) : (
              <>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={couponInput}
                    onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                    placeholder="Enter code (e.g. NOMATO50)"
                    className="flex-1 rounded-xl border border-gray-200 px-3 py-2 text-xs font-semibold uppercase outline-none focus:border-red-500"
                  />
                  <button
                    type="button"
                    onClick={() => handleApplyCoupon()}
                    className="rounded-xl bg-gray-900 hover:bg-red-600 text-white px-4 py-2 text-xs font-bold transition cursor-pointer"
                  >
                    Apply
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {AVAILABLE_COUPONS.map((c) => (
                    <button
                      key={c.code}
                      type="button"
                      onClick={() => handleApplyCoupon(c.code)}
                      className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-red-50 text-red-700 border border-red-100 hover:bg-red-100 transition cursor-pointer"
                      title={c.label}
                    >
                      {c.code}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>

          <div className="rounded-3xl bg-white p-6 shadow-sm border border-gray-100 space-y-4 sticky top-20">
            <h3 className="text-base font-extrabold text-gray-900 pb-3 border-b border-gray-100">
              Bill Summary
            </h3>

            <div className="space-y-2.5 text-xs text-gray-600">
              <div className="flex justify-between">
                <span>Total Items</span>
                <span className="font-bold text-gray-800">{quauntity} dishes</span>
              </div>

              <div className="flex justify-between">
                <span>Item Subtotal</span>
                <span className="font-bold text-gray-800">₹{subTotal}</span>
              </div>

              {discount > 0 && (
                <div className="flex justify-between text-emerald-600 font-bold">
                  <span>Promo Discount ({couponResult.code})</span>
                  <span>-₹{discount}</span>
                </div>
              )}

              <div className="flex justify-between">
                <span>Delivery Partner Fee</span>
                <span className={deliveryFee === 0 ? "font-bold text-emerald-600" : "font-bold text-gray-800"}>
                  {deliveryFee === 0 ? "FREE" : `₹${deliveryFee}`}
                </span>
              </div>

              <div className="flex justify-between">
                <span>Platform Fee</span>
                <span className="font-bold text-gray-800">₹{platformFee}</span>
              </div>
            </div>

            <div className="flex justify-between text-base font-black text-gray-900 border-t border-gray-100 pt-3">
              <span>To Pay</span>
              <span className="text-red-600">₹{grandTotal}</span>
            </div>

            <button
              onClick={() => navigate("/checkout")}
              disabled={restaurant && !restaurant.isOpen}
              className="w-full mt-2 rounded-2xl bg-red-600 py-4 text-xs sm:text-sm font-extrabold text-white shadow-lg shadow-red-200 hover:bg-red-700 active:scale-[0.99] transition disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              {restaurant && !restaurant.isOpen
                ? "Restaurant is Currently Closed"
                : "Proceed to Checkout →"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Cart;
