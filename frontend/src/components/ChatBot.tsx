import React, { useState, useRef, useEffect, useMemo } from "react";
import axios from "axios";
import toast from "react-hot-toast";
import { utilsService, restaurantService } from "../config";
import { useAppData } from "../context/AppContext";
import type { IOrder } from "../types";
import {
  loadAIProfile,
  saveAIProfile,
  clearAIProfile,
  learnFromMessage,
  buildCompactContext,
  getProfileChips,
  getPersonalizedFallbackReply,
  type MiniAIProfile,
} from "../utils/aiProfile";
import {
  BsChatDotsFill,
  BsX,
  BsSendFill,
  BsStars,
  BsArrowCounterclockwise,
  BsTrash,
  BsLightningChargeFill,
} from "react-icons/bs";
import { FaUtensils } from "react-icons/fa";

interface Message {
  role: "user" | "assistant";
  content: string;
  source?: "gemini" | "local";
}

const QUICK_PROMPTS = [
  "🍛 Best for me",
  "🥗 Pure veg under ₹300",
  "🌶️ Spicy dinner",
  "🧠 What do you remember?",
  "🏷️ Today's Coupons",
  "📍 Track my order",
];

const BOUNDS_KEY = "nomato_chat_bounds_v1";
const MIN_W = 300;
const MIN_H = 360;
const MARGIN = 12;

interface WindowBounds {
  x: number;
  y: number;
  w: number;
  h: number;
}

type DragMode =
  | { type: "move"; startX: number; startY: number; orig: WindowBounds }
  | { type: "resize"; dir: string; startX: number; startY: number; orig: WindowBounds };

function getDefaultBounds(): WindowBounds {
  const vw = typeof window !== "undefined" ? window.innerWidth : 1280;
  const vh = typeof window !== "undefined" ? window.innerHeight : 800;
  const w = Math.min(410, Math.max(MIN_W, vw - MARGIN * 2));
  const h = Math.min(590, Math.max(MIN_H, Math.round(vh * 0.82)));
  return {
    w,
    h,
    x: Math.max(MARGIN, vw - w - 24),
    y: Math.max(MARGIN, vh - h - 24),
  };
}

function clampBounds(b: WindowBounds): WindowBounds {
  const vw = typeof window !== "undefined" ? window.innerWidth : 1280;
  const vh = typeof window !== "undefined" ? window.innerHeight : 800;
  const maxW = Math.max(MIN_W, vw - MARGIN * 2);
  const maxH = Math.max(MIN_H, vh - MARGIN * 2);
  const w = Math.min(Math.max(b.w, Math.min(MIN_W, maxW)), maxW);
  const h = Math.min(Math.max(b.h, Math.min(MIN_H, maxH)), maxH);
  const x = Math.min(Math.max(b.x, MARGIN), Math.max(MARGIN, vw - w - MARGIN));
  const y = Math.min(Math.max(b.y, MARGIN), Math.max(MARGIN, vh - h - MARGIN));
  return { x, y, w, h };
}

function loadBounds(): WindowBounds {
  try {
    const raw = localStorage.getItem(BOUNDS_KEY);
    if (!raw) return getDefaultBounds();
    const p = JSON.parse(raw);
    if (
      typeof p?.x === "number" &&
      typeof p?.y === "number" &&
      typeof p?.w === "number" &&
      typeof p?.h === "number"
    ) {
      return clampBounds(p);
    }
  } catch {
    // Ignore
  }
  return getDefaultBounds();
}

const ChatBot: React.FC = () => {
  const { user, city, cart } = useAppData();
  const userId = user?._id || null;

  const [isOpen, setIsOpen] = useState(false);
  const [bounds, setBounds] = useState<WindowBounds>(() => loadBounds());
  const [isInteracting, setIsInteracting] = useState(false);
  const dragRef = useRef<DragMode | null>(null);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [profile, setProfile] = useState<MiniAIProfile>(() => loadAIProfile(userId));
  const [recentOrders, setRecentOrders] = useState<IOrder[]>([]);
  const [messages, setMessages] = useState<Message[]>([
    {
      role: "assistant",
      content:
        "👋 Hi! I'm **Nomato AI**, your personal mini food concierge.\n\nI remember your taste prefs (diet, spice, budget, allergies) locally so every suggestion fits you. Tell me what you're craving!",
    },
  ]);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const lastSendTimeRef = useRef<number>(0);
  const sendCountRef = useRef<{ count: number; windowStart: number }>({
    count: 0,
    windowStart: 0,
  });

  // Reload profile when signed-in user switches
  useEffect(() => {
    setProfile(loadAIProfile(userId));
  }, [userId]);

  // Fetch up to 3 recent orders lazily when chat opens for logged-in user
  useEffect(() => {
    if (!isOpen || !userId || user?.role !== "customer") return;
    const token = localStorage.getItem("token");
    if (!token || token.startsWith("demo_token_") || token.startsWith("google_token_")) return;

    axios
      .get(`${restaurantService}/api/order/myorder`, {
        headers: { Authorization: `Bearer ${token}` },
        timeout: 3000,
      })
      .then((res) => {
        if (Array.isArray(res.data?.orders)) {
          setRecentOrders(res.data.orders.slice(0, 3));
        }
      })
      .catch(() => {
        // Non-blocking
      });
  }, [isOpen, userId, user?.role]);

  const profileChips = useMemo(() => getProfileChips(profile), [profile]);

  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, isOpen, loading]);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 120);
    }
  }, [isOpen]);

  // Keep chat window clamped inside viewport when browser resizes
  useEffect(() => {
    const onResize = () => setBounds((prev) => clampBounds(prev));
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // Global pointer drag/resize handlers
  useEffect(() => {
    if (!isInteracting) return;

    const onPointerMove = (e: PointerEvent) => {
      const mode = dragRef.current;
      if (!mode) return;
      const dx = e.clientX - mode.startX;
      const dy = e.clientY - mode.startY;
      const o = mode.orig;

      if (mode.type === "move") {
        setBounds(clampBounds({ ...o, x: o.x + dx, y: o.y + dy }));
        return;
      }

      let { x, y, w, h } = o;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const dir = mode.dir;

      if (dir.includes("e")) {
        w = Math.min(Math.max(o.w + dx, MIN_W), vw - o.x - MARGIN);
      }
      if (dir.includes("s")) {
        h = Math.min(Math.max(o.h + dy, MIN_H), vh - o.y - MARGIN);
      }
      if (dir.includes("w")) {
        const right = o.x + o.w;
        const nextW = Math.min(Math.max(o.w - dx, MIN_W), right - MARGIN);
        w = nextW;
        x = right - nextW;
      }
      if (dir.includes("n")) {
        const bottom = o.y + o.h;
        const nextH = Math.min(Math.max(o.h - dy, MIN_H), bottom - MARGIN);
        h = nextH;
        y = bottom - nextH;
      }

      setBounds({ x, y, w, h });
    };

    const onPointerUp = () => {
      dragRef.current = null;
      setIsInteracting(false);
      setBounds((latest) => {
        try {
          localStorage.setItem(BOUNDS_KEY, JSON.stringify(latest));
        } catch {
          // Ignore
        }
        return latest;
      });
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
    };
  }, [isInteracting]);

  const startMove = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest("button")) return;
    e.preventDefault();
    dragRef.current = { type: "move", startX: e.clientX, startY: e.clientY, orig: bounds };
    setIsInteracting(true);
  };

  const startResize = (dir: string) => (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragRef.current = { type: "resize", dir, startX: e.clientX, startY: e.clientY, orig: bounds };
    setIsInteracting(true);
  };

  const resetBounds = () => {
    const def = getDefaultBounds();
    setBounds(def);
    try {
      localStorage.removeItem(BOUNDS_KEY);
    } catch {
      // Ignore
    }
  };

  const handleClearMemory = () => {
    const empty = clearAIProfile(userId);
    setProfile(empty);
    toast.success("Cleared saved taste preferences");
  };

  const handleSend = async (textToSend?: string) => {
    const text = (textToSend || input).trim();
    if (!text || loading) return;

    const now = Date.now();
    if (now - lastSendTimeRef.current < 1200) {
      toast.error("Please slow down! Sending messages too quickly.", { id: "rate-limit" });
      return;
    }
    if (now - sendCountRef.current.windowStart > 60000) {
      sendCountRef.current = { count: 1, windowStart: now };
    } else {
      sendCountRef.current.count += 1;
      if (sendCountRef.current.count > 15) {
        toast.error("Rate limit reached. Please wait a minute.", { id: "rate-limit" });
        return;
      }
    }
    lastSendTimeRef.current = now;

    // 1. Update tiny local user-context memory immediately (0 tokens)
    const { profile: updatedProfile, changed } = learnFromMessage(profile, text);
    if (changed) {
      setProfile(updatedProfile);
      saveAIProfile(updatedProfile, userId);
    }

    const compactCtx = buildCompactContext(updatedProfile, {
      user,
      city,
      cart,
      recentOrders,
    });

    const userMessage: Message = { role: "user", content: text };
    const updatedMessages = [...messages, userMessage];

    setMessages(updatedMessages);
    setInput("");
    setLoading(true);

    try {
      const q = text.toLowerCase();

      // 2. Instant zero-latency shortcuts
      if (
        q.includes("remember") ||
        q.includes("my profile") ||
        q.includes("my taste") ||
        q.includes("what do you know") ||
        q.includes("coupon") ||
        q.includes("promo") ||
        q.includes("discount") ||
        q.includes("track my order") ||
        q.includes("where is my order")
      ) {
        const reply = getPersonalizedFallbackReply(text, updatedProfile, compactCtx);
        setMessages((prev) => [...prev, { role: "assistant", content: reply, source: "local" }]);
        return;
      }

      // 3. Always route AI calls through the rate-limited backend (no API keys in browser!)
      try {
        const response = await axios.post(
          `${utilsService}/api/chat`,
          {
            message: text,
            history: messages.slice(-8).map((m) => ({ role: m.role, content: m.content })),
            userContext: compactCtx,
          },
          { timeout: 10000 }
        );

        if (response.data?.reply) {
          setMessages((prev) => [
            ...prev,
            { role: "assistant", content: response.data.reply, source: "gemini" },
          ]);
          return;
        }
      } catch (backendErr) {
        console.warn("Backend AI unavailable, using personalized local fallback:", backendErr);
      }

      // 4. Personalized local fallback grounded in SHOWCASE_RESTAURANTS + mini profile
      const fallback = getPersonalizedFallbackReply(text, updatedProfile, compactCtx);
      setMessages((prev) => [...prev, { role: "assistant", content: fallback, source: "local" }]);
    } catch (err) {
      console.error("ChatBot error:", err);
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: "I'm here to help! Ask me for dish picks, veg specials, or coupons.",
          source: "local",
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleResetChat = () => {
    setMessages([
      {
        role: "assistant",
        content: `Fresh chat${user?.name ? `, **${user.name.split(" ")[0]}**` : ""}! ${
          profileChips.length
            ? `Still remembering your prefs (${profileChips.slice(0, 3).join(", ")}). `
            : ""
        }What are you craving?`,
      },
    ]);
  };

  const renderFormattedText = (text: string) => {
    return text.split("\n").map((line, idx) => {
      const isBullet = line.trim().startsWith("•") || line.trim().startsWith("- ");
      const cleaned = isBullet ? line.trim().replace(/^[•-]\s*/, "") : line;
      const parts = cleaned.split(/(\*\*.*?\*\*|\*[^*]+\*)/g);

      const content = parts.map((part, pIdx) => {
        if (part.startsWith("**") && part.endsWith("**")) {
          return (
            <strong key={pIdx} className="font-semibold text-gray-900">
              {part.slice(2, -2)}
            </strong>
          );
        }
        if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
          return (
            <em key={pIdx} className="italic text-gray-600">
              {part.slice(1, -1)}
            </em>
          );
        }
        return part;
      });

      if (cleaned.trim() === "") return <div key={idx} className="h-1.5" />;
      if (isBullet) {
        return (
          <div key={idx} className="flex gap-1.5 mb-1 leading-relaxed">
            <span className="text-red-500 font-bold">•</span>
            <span>{content}</span>
          </div>
        );
      }
      return (
        <p key={idx} className="mb-1 leading-relaxed">
          {content}
        </p>
      );
    });
  };

  return (
    <>
      {/* Floating Action Button */}
      <div className="fixed bottom-6 right-6 z-50">
        {!isOpen && (
          <button
            onClick={() => setIsOpen(true)}
            className="group relative flex items-center justify-center w-14 h-14 rounded-full bg-gradient-to-tr from-red-600 to-rose-500 text-white shadow-xl hover:shadow-2xl hover:scale-105 active:scale-95 transition-all duration-200 cursor-pointer"
            aria-label="Open Nomato AI Chat"
          >
            <BsChatDotsFill className="w-6 h-6 transition-transform group-hover:scale-110" />
            <span className="absolute -top-1 -right-1 flex h-4 w-4">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-4 w-4 bg-emerald-500 border-2 border-white"></span>
            </span>
          </button>
        )}
      </div>

      {/* Chat Window (Movable & Resizable) */}
      {isOpen && (
        <div
          style={{
            left: `${bounds.x}px`,
            top: `${bounds.y}px`,
            width: `${bounds.w}px`,
            height: `${bounds.h}px`,
          }}
          className={`fixed z-50 bg-white rounded-3xl shadow-2xl flex flex-col border border-gray-200/80 overflow-hidden ${
            isInteracting ? "select-none ring-2 ring-red-400/50" : ""
          }`}
        >
          {/* Resize Handles (Edges + Corners) */}
          <div onPointerDown={startResize("n")} className="absolute top-0 left-3 right-3 h-1.5 cursor-ns-resize z-20" />
          <div onPointerDown={startResize("s")} className="absolute bottom-0 left-3 right-3 h-1.5 cursor-ns-resize z-20" />
          <div onPointerDown={startResize("w")} className="absolute top-3 bottom-3 left-0 w-1.5 cursor-ew-resize z-20" />
          <div onPointerDown={startResize("e")} className="absolute top-3 bottom-3 right-0 w-1.5 cursor-ew-resize z-20" />
          <div onPointerDown={startResize("nw")} title="Drag to resize" className="absolute top-0 left-0 w-3.5 h-3.5 cursor-nwse-resize z-30" />
          <div onPointerDown={startResize("ne")} title="Drag to resize" className="absolute top-0 right-0 w-3.5 h-3.5 cursor-nesw-resize z-30" />
          <div onPointerDown={startResize("sw")} title="Drag to resize" className="absolute bottom-0 left-0 w-3.5 h-3.5 cursor-nesw-resize z-30" />
          <div onPointerDown={startResize("se")} title="Drag to resize" className="absolute bottom-0 right-0 w-3.5 h-3.5 cursor-nwse-resize z-30" />

          {/* Draggable Header (double-click to reset position & size) */}
          <div
            onPointerDown={startMove}
            onDoubleClick={resetBounds}
            title="Drag to move • Double-click to reset position & size"
            className="bg-gradient-to-r from-red-600 via-red-500 to-rose-500 px-5 py-3.5 text-white flex items-center justify-between shadow-sm touch-none cursor-grab active:cursor-grabbing"
          >
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-full bg-white/20 backdrop-blur-sm flex items-center justify-center border border-white/30 text-white">
                <FaUtensils className="w-4 h-4" />
              </div>
              <div>
                <div className="flex items-center gap-1.5 font-bold text-base tracking-wide">
                  <span>Nomato AI</span>
                  <BsStars className="w-3.5 h-3.5 text-yellow-300" />
                </div>
                <div className="flex items-center gap-1.5 text-[11px] text-red-100">
                  <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
                  <span className="flex items-center gap-1">
                    <BsLightningChargeFill className="text-yellow-300 w-3 h-3" />
                    Personalized mini-context
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1">
              <button
                onClick={handleResetChat}
                title="Restart chat"
                className="p-1.5 rounded-full hover:bg-white/20 text-white/90 hover:text-white transition cursor-pointer"
              >
                <BsArrowCounterclockwise className="w-4 h-4" />
              </button>
              <button
                onClick={() => setIsOpen(false)}
                title="Close chat"
                className="p-1.5 rounded-full hover:bg-white/20 text-white/90 hover:text-white transition cursor-pointer"
              >
                <BsX className="w-6 h-6" />
              </button>
            </div>
          </div>

          {/* Learned Mini-Context Bar */}
          {profileChips.length > 0 && (
            <div className="px-3 py-1.5 bg-amber-50 border-b border-amber-100 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar text-[10px] font-semibold text-amber-800">
                <span className="shrink-0">🧠</span>
                {profileChips.map((chip, idx) => (
                  <span
                    key={idx}
                    className="whitespace-nowrap px-2 py-0.5 rounded-full bg-white border border-amber-200"
                  >
                    {chip}
                  </span>
                ))}
              </div>
              <button
                onClick={handleClearMemory}
                title="Clear AI memory"
                className="p-1 text-amber-700 hover:text-red-600 transition shrink-0 cursor-pointer"
              >
                <BsTrash className="w-3 h-3" />
              </button>
            </div>
          )}

          {/* Message List */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-gray-50/60 text-sm">
            {messages.map((msg, index) => {
              const isUser = msg.role === "user";
              return (
                <div
                  key={index}
                  className={`flex ${isUser ? "justify-end" : "justify-start"}`}
                >
                  <div
                    className={`max-w-[85%] px-4 py-2.5 rounded-2xl shadow-sm ${
                      isUser
                        ? "bg-red-600 text-white rounded-br-none"
                        : "bg-white text-gray-800 border border-gray-100 rounded-bl-none"
                    }`}
                  >
                    {isUser ? (
                      <p className="leading-relaxed whitespace-pre-wrap">{msg.content}</p>
                    ) : (
                      <div className="text-gray-700">
                        {renderFormattedText(msg.content)}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}

            {loading && (
              <div className="flex justify-start">
                <div className="bg-white border border-gray-100 rounded-2xl rounded-bl-none px-4 py-3 shadow-sm flex items-center gap-2">
                  <BsStars className="text-red-500 w-4 h-4 animate-spin" />
                  <span className="text-xs font-semibold text-gray-500">
                    Thinking for you...
                  </span>
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Quick Prompts */}
          <div className="px-3 py-2 bg-slate-50 border-t border-gray-100 flex gap-1.5 overflow-x-auto no-scrollbar">
            {QUICK_PROMPTS.map((prompt, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => handleSend(prompt)}
                disabled={loading}
                className="whitespace-nowrap text-[11px] font-semibold bg-white hover:bg-red-50 hover:text-red-600 hover:border-red-200 text-gray-700 px-3 py-1 rounded-full transition border border-gray-200 shadow-2xs flex-shrink-0 cursor-pointer disabled:opacity-50"
              >
                {prompt}
              </button>
            ))}
          </div>

          {/* Input Footer */}
          <div className="p-3 bg-white border-t border-gray-100 flex items-center gap-2">
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="e.g. 'pure veg spicy dinner under ₹300'..."
              disabled={loading}
              className="flex-1 bg-gray-100 text-gray-800 text-xs sm:text-sm rounded-full px-4 py-2.5 outline-none focus:ring-2 focus:ring-red-400 focus:bg-white transition"
            />
            <button
              onClick={() => handleSend()}
              disabled={!input.trim() || loading}
              className="w-10 h-10 rounded-full bg-red-600 hover:bg-red-700 active:scale-95 disabled:opacity-40 disabled:hover:bg-red-600 text-white flex items-center justify-center transition shadow-md cursor-pointer shrink-0"
              aria-label="Send message"
            >
              <BsSendFill className="w-4 h-4 ml-0.5" />
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export default ChatBot;
