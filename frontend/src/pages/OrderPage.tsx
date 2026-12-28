import { useParams, useNavigate } from "react-router-dom";
import { useSocket } from "../context/SocketContext";
import { useEffect, useState } from "react";
import type { IOrder } from "../types";
import axios from "axios";
import toast from "react-hot-toast";
import { restaurantService } from "../config";
import { useAppData } from "../context/AppContext";
import { SHOWCASE_RESTAURANTS } from "../data/showcaseData";
import UserOrderMap from "../components/UserOrderMap";
import {
  BiArrowBack,
  BiCheckCircle,
  BiTime,
  BiPackage,
  BiCycling,
  BiMapPin,
  BiStore,
  BiRupee,
  BiPhoneCall,
  BiLoaderAlt,
} from "react-icons/bi";

const STEPS = [
  { key: "placed", label: "Placed", icon: BiTime },
  { key: "accepted", label: "Confirmed", icon: BiCheckCircle },
  { key: "preparing", label: "Kitchen Preparing", icon: BiPackage },
  { key: "picked_up", label: "Out for Delivery", icon: BiCycling },
  { key: "delivered", label: "Delivered", icon: BiCheckCircle },
];

const getStepIndex = (status: string) => {
  switch (status) {
    case "placed":
      return 0;
    case "accepted":
      return 1;
    case "preparing":
      return 2;
    case "ready_for_rider":
    case "rider_assigned":
      return 2;
    case "picked_up":
      return 3;
    case "delivered":
      return 4;
    default:
      return 0;
  }
};

const OrderPage = () => {
  const { id } = useParams();
  const { socket } = useSocket();
  const { fetchCart } = useAppData();
  const navigate = useNavigate();

  const [order, setOrder] = useState<IOrder | null>(null);
  const [loading, setLoading] = useState(true);
  const [riderLocation, setRiderLocation] = useState<[number, number] | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  const handleCancelOrder = async () => {
    if (!order) return;
    try {
      setCancelling(true);
      const token = localStorage.getItem("token");
      await axios.post(
        `${restaurantService}/api/order/${order._id}/cancel`,
        { reason: "Cancelled by customer" },
        { headers: { Authorization: `Bearer ${token}` }, timeout: 4000 }
      );
      toast.success("Order cancelled");
      setConfirmCancel(false);
      fetchOrder();
    } catch (err: any) {
      // Demo fallback
      const localOrdersStr = localStorage.getItem("demo_orders");
      if (localOrdersStr) {
        const list = JSON.parse(localOrdersStr);
        const idx = list.findIndex((o: any) => o._id === order._id);
        if (idx > -1 && list[idx].status === "placed") {
          list[idx].status = "cancelled";
          list[idx].cancelledAt = new Date().toISOString();
          localStorage.setItem("demo_orders", JSON.stringify(list));
          setOrder({ ...list[idx] });
          setConfirmCancel(false);
          toast.success("Order cancelled");
          return;
        }
      }
      toast.error(err?.response?.data?.message || "Could not cancel order");
    } finally {
      setCancelling(false);
    }
  };

  const handleReorder = async () => {
    if (!order) return;
    const restId =
      typeof order.restaurantId === "string"
        ? order.restaurantId
        : (order.restaurantId as any)?._id || "res_royal_tandoor";
    const showcase = SHOWCASE_RESTAURANTS[restId]?.restaurant;
    const demoCart = order.items.map((item: any, idx: number) => ({
      _id: `cart_re_${Date.now()}_${idx}`,
      userId: "current_user",
      restaurantId: showcase || {
        _id: restId,
        name: order.restaurantName || "Nomato Kitchen",
        isOpen: true,
        autoLocation: { formattedAddress: "Connaught Place, New Delhi" },
      },
      itemId: {
        _id: item.itemId || `item_${idx}`,
        name: item.name || "Dish",
        price: item.price || 0,
        image:
          SHOWCASE_RESTAURANTS[restId]?.items.find((m) => m._id === item.itemId)?.image ||
          "https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=300",
        isAvailable: true,
        restaurantId: restId,
      },
      quantity: item.quauntity ?? item.quantity ?? 1,
      quauntity: item.quauntity ?? item.quantity ?? 1,
    }));
    localStorage.setItem("demo_cart", JSON.stringify(demoCart));
    if (fetchCart) await fetchCart();
    toast.success("Items added to cart!");
    navigate("/cart");
  };

  const fetchOrder = async () => {
    try {
      const token = localStorage.getItem("token");
      const { data } = await axios.get(`${restaurantService}/api/order/${id}`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      setOrder(data);
    } catch {
      // Local demo order fallback
      const localOrdersStr = localStorage.getItem("demo_orders");
      if (localOrdersStr) {
        try {
          const localOrders = JSON.parse(localOrdersStr);
          const found = localOrders.find((o: any) => o._id === id);
          if (found) {
            setOrder(found);
            const lat = found.address?.latitude || 28.6328;
            const lng = found.address?.longitude || 77.2167;
            setRiderLocation([lat + 0.003, lng + 0.004]);
          }
        } catch (_) {}
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOrder();
    const interval = setInterval(fetchOrder, 15000);
    return () => clearInterval(interval);
  }, [id]);

  useEffect(() => {
    if (!socket) return;

    const onOrderUpdate = () => {
      fetchOrder();
    };

    socket.on("order:update", onOrderUpdate);
    socket.on("order:rider_assigned", onOrderUpdate);

    const onRiderLocation = ({ latitude, longitude }: any) => {
      if (latitude && longitude) {
        setRiderLocation([latitude, longitude]);
      }
    };

    socket.on("rider:location", onRiderLocation);

    return () => {
      socket.off("order:update", onOrderUpdate);
      socket.off("order:rider_assigned", onOrderUpdate);
      socket.off("rider:location", onRiderLocation);
    };
  }, [socket]);

  if (loading) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center gap-3">
        <BiLoaderAlt className="animate-spin text-red-500" size={28} />
        <p className="text-sm font-medium text-gray-500">Tracking your order...</p>
      </div>
    );
  }

  if (!order) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center gap-3 px-4 text-center">
        <h2 className="text-xl font-bold text-gray-800">Order not found</h2>
        <button
          onClick={() => navigate("/orders")}
          className="mt-2 px-5 py-2.5 rounded-xl bg-red-600 text-white text-xs font-bold"
        >
          View All Orders
        </button>
      </div>
    );
  }

  const currentStep = getStepIndex(order.status);
  const deliveryLat = order.deliveryAddress?.latitude ?? (order as any).address?.latitude ?? 28.6139;
  const deliveryLng = order.deliveryAddress?.longitude ?? (order as any).address?.longitude ?? 77.209;
  const displayAddress =
    order.deliveryAddress?.fromattedAddress ||
    (order as any).address?.formattedAddress ||
    "Connaught Place, New Delhi";
  const displayRestaurant =
    order.restaurantName ||
    (typeof order.restaurantId === "object" ? (order.restaurantId as any)?.name : "") ||
    "Nomato Kitchen";
  const displaySubtotal =
    typeof order.subtotal === "number"
      ? order.subtotal
      : order.items.reduce((acc: number, item: any) => {
          const qty = item.quauntity ?? item.quantity ?? 1;
          const price = item.price ?? item.itemId?.price ?? 0;
          return acc + qty * price;
        }, 0);
  const displayDelivery = typeof order.deliveryFee === "number" ? order.deliveryFee : displaySubtotal < 250 ? 49 : 0;
  const displayPlatform = typeof order.platfromFee === "number" ? order.platfromFee : 7;
  const displayPaymentStatus = order.paymentStatus || (order.paymentMethod === "cod" ? "pending" : "paid");

  return (
    <div className="min-h-screen bg-slate-50/60 pb-20 pt-6 px-4 sm:px-6 max-w-4xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex items-center gap-3">
        <button
          onClick={() => navigate("/orders")}
          className="w-10 h-10 rounded-2xl bg-white border border-gray-200 flex items-center justify-center text-gray-700 hover:bg-gray-50 transition cursor-pointer shrink-0"
        >
          <BiArrowBack size={20} />
        </button>
        <div>
          <span className="text-[10px] font-black uppercase tracking-wider text-red-500">
            Order Tracking
          </span>
          <h1 className="text-xl sm:text-2xl font-black text-gray-900">
            #{order._id.slice(-6).toUpperCase()}
          </h1>
        </div>
      </div>

      {/* Visual Stepper */}
      <div className="rounded-3xl bg-white p-6 shadow-sm border border-gray-100 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-extrabold text-gray-900">
              {order.status === "cancelled"
                ? "Order Cancelled ❌"
                : order.status === "delivered"
                ? "Delivered Successfully! 🎉"
                : order.status === "picked_up"
                ? "Your rider is on the way! 🛵"
                : order.status === "placed"
                ? "Order placed — awaiting confirmation ✅"
                : order.status === "accepted"
                ? "Restaurant confirmed your order! 👍"
                : "Kitchen is preparing your meal 🍳"}
            </h3>
            <p className="text-xs text-gray-400 mt-0.5">
              {order.status === "cancelled"
                ? order.cancelReason || "This order was cancelled."
                : order.status === "delivered"
                ? "Hope you enjoyed your meal!"
                : "Estimated delivery: 25-35 minutes"}
            </p>
          </div>

          <div className="flex items-center gap-2">
            {order.status === "placed" &&
              (confirmCancel ? (
                <>
                  <button
                    type="button"
                    disabled={cancelling}
                    onClick={handleCancelOrder}
                    className="px-3.5 py-2 rounded-xl bg-red-600 text-white text-xs font-bold hover:bg-red-700 cursor-pointer disabled:opacity-60"
                  >
                    {cancelling ? "Cancelling..." : "Confirm Cancel"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmCancel(false)}
                    className="px-3 py-2 rounded-xl bg-gray-100 text-gray-700 text-xs font-bold hover:bg-gray-200 cursor-pointer"
                  >
                    Keep
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmCancel(true)}
                  className="px-3.5 py-2 rounded-xl bg-rose-50 text-rose-600 border border-rose-200 text-xs font-bold hover:bg-rose-100 cursor-pointer"
                >
                  Cancel Order
                </button>
              ))}

            {(order.status === "delivered" || order.status === "cancelled") && (
              <button
                type="button"
                onClick={handleReorder}
                className="px-4 py-2 rounded-xl bg-red-600 text-white text-xs font-bold hover:bg-red-700 shadow-sm cursor-pointer"
              >
                Reorder
              </button>
            )}
          </div>
        </div>

        {/* Stepper Bar */}
        <div className="grid grid-cols-5 gap-1 sm:gap-2 text-center pt-2">
          {STEPS.map((step, idx) => {
            const isCompleted = idx <= currentStep;
            const isCurrent = idx === currentStep;
            const Icon = step.icon;

            return (
              <div key={step.key} className="flex flex-col items-center gap-1.5">
                <div
                  className={`w-9 h-9 sm:w-11 sm:h-11 rounded-2xl flex items-center justify-center transition-all ${
                    isCurrent
                      ? "bg-red-600 text-white shadow-md shadow-red-200 ring-4 ring-red-100"
                      : isCompleted
                      ? "bg-emerald-500 text-white"
                      : "bg-gray-100 text-gray-400"
                  }`}
                >
                  <Icon size={18} />
                </div>
                <span
                  className={`text-[10px] sm:text-xs font-bold leading-tight ${
                    isCompleted ? "text-gray-900" : "text-gray-400"
                  }`}
                >
                  {step.label}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Live Map when rider assigned */}
      {(order.status === "rider_assigned" || order.status === "picked_up") && (
        <UserOrderMap
          riderLocation={riderLocation || [deliveryLat + 0.005, deliveryLng + 0.005]}
          deliveryLocation={[deliveryLat, deliveryLng]}
        />
      )}

      {/* Rider contact card if assigned */}
      {order.riderName && (
        <div className="rounded-3xl bg-white p-5 shadow-sm border border-gray-100 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-red-50 text-red-500 flex items-center justify-center font-bold">
              <BiCycling size={24} />
            </div>
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400 block">
                Delivery Partner
              </span>
              <h4 className="text-sm font-bold text-gray-900">{order.riderName}</h4>
            </div>
          </div>

          {order.riderPhone && (
            <a
              href={`tel:${order.riderPhone}`}
              className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 transition"
            >
              <BiPhoneCall size={16} />
              <span>Call Partner</span>
            </a>
          )}
        </div>
      )}

      {/* Order Details & Summary */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Items */}
        <div className="rounded-3xl bg-white p-6 shadow-sm border border-gray-100 space-y-4">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <BiStore size={18} />
            </div>
            <h3 className="text-sm font-bold text-gray-900">{displayRestaurant}</h3>
          </div>

          <div className="space-y-2 pt-2 border-t border-gray-100">
            {order.items.map((item: any, i: number) => {
              const qty = item.quauntity ?? item.quantity ?? 1;
              const name = item.name || item.itemId?.name || "Item";
              const price = item.price ?? item.itemId?.price ?? 0;
              return (
                <div key={i} className="flex justify-between items-center text-xs">
                  <span className="text-gray-700 font-medium">
                    {qty}x {name}
                  </span>
                  <span className="text-gray-900 font-bold">₹{price * qty}</span>
                </div>
              );
            })}
          </div>

          <div className="pt-3 border-t border-gray-100 text-xs text-gray-500 flex items-start gap-2">
            <BiMapPin size={16} className="shrink-0 text-red-500 mt-0.5" />
            <p className="line-clamp-2">{displayAddress}</p>
          </div>
        </div>

        {/* Payment breakdown */}
        <div className="rounded-3xl bg-white p-6 shadow-sm border border-gray-100 space-y-3">
          <h3 className="text-sm font-bold text-gray-900">Payment Breakdown</h3>

          <div className="space-y-2 pt-2 border-t border-gray-100 text-xs">
            <div className="flex justify-between text-gray-600">
              <span>Item Subtotal</span>
              <span>₹{displaySubtotal}</span>
            </div>
            {(order.discount || 0) > 0 && (
              <div className="flex justify-between text-emerald-600 font-bold">
                <span>Promo Discount{order.couponCode ? ` (${order.couponCode})` : ""}</span>
                <span>-₹{order.discount}</span>
              </div>
            )}
            <div className="flex justify-between text-gray-600">
              <span>Delivery Fee</span>
              <span>{displayDelivery === 0 ? "FREE" : `₹${displayDelivery}`}</span>
            </div>
            <div className="flex justify-between text-gray-600">
              <span>Platform Fee</span>
              <span>₹{displayPlatform}</span>
            </div>
            <div className="flex justify-between text-sm font-extrabold text-gray-900 pt-2 border-t border-gray-100">
              <span>Total Paid</span>
              <div className="flex items-center text-red-600">
                <BiRupee size={16} />
                <span>{order.totalAmount}</span>
              </div>
            </div>
          </div>

          <div className="pt-2">
            <span className="inline-block rounded-xl bg-gray-50 border border-gray-200 px-3 py-1 text-[11px] font-bold text-gray-600">
              Paid via {order.paymentMethod?.toUpperCase()} • {displayPaymentStatus.toUpperCase()}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default OrderPage;
