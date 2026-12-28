export interface CouponResult {
  code: string | null;
  discount: number;
  deliveryFee: number;
  error?: string;
}

export const AVAILABLE_COUPONS = [
  { code: "NOMATO50", label: "50% off up to ₹100" },
  { code: "FEAST20", label: "20% off above ₹499" },
  { code: "FREEDEL", label: "Free delivery above ₹299" },
];

const COUPON_KEY = "nomato_applied_coupon_v1";

export function loadSavedCoupon(): string {
  try {
    return localStorage.getItem(COUPON_KEY) || "";
  } catch {
    return "";
  }
}

export function saveCoupon(code: string | null): void {
  try {
    if (code) localStorage.setItem(COUPON_KEY, code.toUpperCase());
    else localStorage.removeItem(COUPON_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function applyCoupon(
  rawCode: string,
  subtotal: number,
  baseDeliveryFee: number
): CouponResult {
  const code = rawCode.trim().toUpperCase();
  if (!code) {
    return { code: null, discount: 0, deliveryFee: baseDeliveryFee };
  }
  if (code === "NOMATO50") {
    return {
      code,
      discount: Math.min(100, Math.round(subtotal * 0.5)),
      deliveryFee: baseDeliveryFee,
    };
  }
  if (code === "FEAST20") {
    if (subtotal < 499) {
      return {
        code: null,
        discount: 0,
        deliveryFee: baseDeliveryFee,
        error: "Add ₹" + (499 - subtotal) + " more to use FEAST20",
      };
    }
    return { code, discount: Math.round(subtotal * 0.2), deliveryFee: baseDeliveryFee };
  }
  if (code === "FREEDEL") {
    if (subtotal < 299) {
      return {
        code: null,
        discount: 0,
        deliveryFee: baseDeliveryFee,
        error: "Add ₹" + (299 - subtotal) + " more to use FREEDEL",
      };
    }
    return { code, discount: 0, deliveryFee: 0 };
  }
  return {
    code: null,
    discount: 0,
    deliveryFee: baseDeliveryFee,
    error: `Invalid promo code "${code}"`,
  };
}
