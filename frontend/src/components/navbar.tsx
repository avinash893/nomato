import { Link, useLocation, useSearchParams } from "react-router-dom";
import { useAppData } from "../context/AppContext";
import { useEffect, useRef, useState } from "react";
import axios from "axios";
import { utilsService } from "../config";
import { CgShoppingCart } from "react-icons/cg";
import {
  BiMapPin,
  BiSearch,
  BiUser,
  BiReceipt,
  BiChevronDown,
  BiLoaderAlt,
  BiCurrentLocation,
  BiX,
} from "react-icons/bi";
import toast from "react-hot-toast";

interface LocationSuggestion {
  latitude: number;
  longitude: number;
  formattedAddress: string;
  city: string;
  state?: string;
  pincode?: string;
}

const PRESET_CITIES: LocationSuggestion[] = [
  { latitude: 28.6328, longitude: 77.2167, city: "New Delhi", formattedAddress: "Connaught Place, New Delhi, Delhi", state: "Delhi", pincode: "110001" },
  { latitude: 19.076, longitude: 72.8777, city: "Mumbai", formattedAddress: "Mumbai, Maharashtra", state: "Maharashtra" },
  { latitude: 12.9716, longitude: 77.5946, city: "Bengaluru", formattedAddress: "Bengaluru, Karnataka", state: "Karnataka" },
  { latitude: 31.4685, longitude: 76.2708, city: "Una", formattedAddress: "Una, Himachal Pradesh", state: "Himachal Pradesh", pincode: "174303" },
];

const Navbar = () => {
  const {
    isAuth,
    user,
    city,
    location,
    quauntity,
    fetchLocation,
    setManualLocation,
    loadingLocation,
  } = useAppData();
  const currentLocation = useLocation();
  const isHomePage = currentLocation.pathname === "/";

  const [searchParam, setSearchParam] = useSearchParams();
  const [search, setSearch] = useState(searchParam.get("search") || "");

  // Location Picker dropdown
  const [locMenuOpen, setLocMenuOpen] = useState(false);
  const [locQuery, setLocQuery] = useState("");
  const [locResults, setLocResults] = useState<LocationSuggestion[]>([]);
  const [locSearching, setLocSearching] = useState(false);
  const locMenuRef = useRef<HTMLDivElement>(null);

  // Close dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (locMenuRef.current && !locMenuRef.current.contains(e.target as Node)) {
        setLocMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Debounced location search autocomplete
  useEffect(() => {
    if (!locMenuOpen) return;
    const q = locQuery.trim();
    if (q.length < 2) {
      setLocResults([]);
      setLocSearching(false);
      return;
    }

    const timer = setTimeout(async () => {
      setLocSearching(true);
      try {
        const res = await axios.get(
          `${utilsService}/api/geocode/search?q=${encodeURIComponent(q)}`,
          { timeout: 5000 }
        );
        if (Array.isArray(res.data?.results)) {
          setLocResults(res.data.results);
          setLocSearching(false);
          return;
        }
      } catch {
        // Fallback to Photon
      }

      try {
        const res = await axios.get(
          `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=5&lang=en`,
          { timeout: 5000 }
        );
        const list: LocationSuggestion[] = (res.data?.features || [])
          .map((f: any) => {
            const coords = f?.geometry?.coordinates;
            const p = f?.properties || {};
            if (!Array.isArray(coords) || coords.length < 2) return null;
            return {
              latitude: Number(coords[1]),
              longitude: Number(coords[0]),
              city: p.city || p.name || "Selected Location",
              formattedAddress: [p.name, p.city, p.state, p.country].filter(Boolean).join(", "),
              state: p.state || "",
              pincode: p.postcode || "",
            };
          })
          .filter(Boolean);
        setLocResults(list);
      } catch {
        setLocResults([]);
      } finally {
        setLocSearching(false);
      }
    }, 350);

    return () => clearTimeout(timer);
  }, [locQuery, locMenuOpen]);

  const handleDetectLocation = async () => {
    toast.loading("Detecting your live location via GPS...", { id: "gps" });
    const loc = await fetchLocation();
    if (loc) {
      if (typeof loc.accuracy === "number" && loc.accuracy > 2000) {
        toast(
          `📍 Approx location: ${loc.city || loc.formattedAddress} (±${Math.round(loc.accuracy / 1000)} km). Search to fine-tune.`,
          { id: "gps", icon: "⚠️" }
        );
      } else {
        toast.success(`📍 Delivering to: ${loc.city || loc.formattedAddress}`, { id: "gps" });
      }
      setLocMenuOpen(false);
    } else {
      toast.error(
        "GPS permission denied. Search your area or pick a city below.",
        { id: "gps" }
      );
    }
  };

  const handleSelectSuggestion = (item: LocationSuggestion) => {
    setManualLocation({
      latitude: item.latitude,
      longitude: item.longitude,
      formattedAddress: item.formattedAddress,
      city: item.city,
      state: item.state,
      pincode: item.pincode,
      source: "manual",
    });
    setLocMenuOpen(false);
    setLocQuery("");
    toast.success(`📍 Location set to ${item.city}`);
  };

  // Sync home search bar with URL only while on home page
  useEffect(() => {
    if (!isHomePage) return;
    const timer = setTimeout(() => {
      const trimmed = search.trim();
      const existing = searchParam.get("search") || "";
      if (trimmed === existing) return;
      if (trimmed) {
        setSearchParam({ search: trimmed }, { replace: true });
      } else {
        setSearchParam({}, { replace: true });
      }
    }, 350);

    return () => clearTimeout(timer);
  }, [search, isHomePage, searchParam, setSearchParam]);

  return (
    <nav className="sticky top-0 z-50 w-full bg-white/95 backdrop-blur-md border-b border-gray-100 shadow-sm">
      <div className="max-w-7xl mx-auto h-16 px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-4">
        {/* Left Section: Brand & Location Picker */}
        <div className="flex items-center gap-2 sm:gap-5 min-w-0 flex-1">
          <Link
            to="/"
            className="text-lg sm:text-2xl font-black tracking-tight text-red-600 hover:text-red-700 transition flex items-center gap-1 shrink-0"
          >
            <span>🍅</span>
            <span className="hidden xs:inline sm:inline">Nomato</span>
          </Link>

          <div className="relative min-w-0 flex-1 max-w-[140px] sm:max-w-[260px]" ref={locMenuRef}>
            <button
              type="button"
              onClick={() => setLocMenuOpen((o) => !o)}
              className="w-full flex items-center gap-1 sm:gap-2 px-2 sm:px-3 py-1.5 rounded-xl bg-gray-50 hover:bg-gray-100 active:scale-[0.98] border border-gray-100 transition cursor-pointer text-left"
              title="Change delivery location"
            >
              <BiMapPin
                className={`text-red-500 shrink-0 ${loadingLocation ? "animate-bounce" : ""}`}
                size={16}
              />
              <div className="flex flex-col text-left overflow-hidden min-w-0">
                <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400 flex items-center gap-1 leading-none mb-0.5">
                  <span>Deliver To</span>
                  {location?.source === "default" && (
                    <span className="text-amber-600 font-bold normal-case text-[9px]">• default</span>
                  )}
                </span>
                <span className="text-xs font-semibold text-gray-800 truncate leading-tight">
                  {loadingLocation ? "Detecting..." : city || "Select Location"}
                </span>
              </div>
              <BiChevronDown
                size={16}
                className={`text-gray-400 shrink-0 transition-transform ${locMenuOpen ? "rotate-180" : ""}`}
              />
            </button>

            {locMenuOpen && (
              <div className="absolute left-0 mt-2 w-72 sm:w-80 bg-white rounded-2xl border border-gray-100 shadow-2xl p-3 space-y-2.5 z-[60]">
                {/* Search input */}
                <div className="flex items-center gap-2 rounded-xl bg-gray-50 border border-gray-200 px-3 py-2 focus-within:bg-white focus-within:border-red-500 transition">
                  <BiSearch className="text-gray-400 shrink-0" size={16} />
                  <input
                    type="text"
                    value={locQuery}
                    onChange={(e) => setLocQuery(e.target.value)}
                    placeholder="Search city, area, campus..."
                    autoFocus
                    className="w-full bg-transparent text-xs outline-none text-gray-800 placeholder:text-gray-400"
                  />
                  {locSearching && <BiLoaderAlt className="animate-spin text-red-500 shrink-0" size={14} />}
                  {locQuery && !locSearching && (
                    <button
                      type="button"
                      onClick={() => {
                        setLocQuery("");
                        setLocResults([]);
                      }}
                      className="text-gray-400 hover:text-gray-600 cursor-pointer"
                    >
                      <BiX size={16} />
                    </button>
                  )}
                </div>

                {/* GPS detect button */}
                <button
                  type="button"
                  onClick={handleDetectLocation}
                  disabled={loadingLocation}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-600 text-xs font-bold transition cursor-pointer disabled:opacity-60"
                >
                  <BiCurrentLocation className={loadingLocation ? "animate-spin" : ""} size={16} />
                  <span>{loadingLocation ? "Detecting GPS..." : "Use Current GPS Location"}</span>
                </button>

                {/* Autocomplete results or quick cities */}
                <div className="max-h-52 overflow-y-auto divide-y divide-gray-50">
                  {locQuery.trim().length >= 2 ? (
                    locResults.length > 0 ? (
                      locResults.map((item, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => handleSelectSuggestion(item)}
                          className="w-full flex items-start gap-2.5 px-2.5 py-2.5 text-left hover:bg-gray-50 rounded-lg transition cursor-pointer"
                        >
                          <BiMapPin className="text-red-500 shrink-0 mt-0.5" size={14} />
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-gray-800 truncate">{item.city}</p>
                            <p className="text-[11px] text-gray-500 line-clamp-1">{item.formattedAddress}</p>
                          </div>
                        </button>
                      ))
                    ) : !locSearching ? (
                      <p className="text-[11px] text-gray-400 text-center py-3">
                        No matching locations found
                      </p>
                    ) : null
                  ) : (
                    <div className="pt-1 space-y-1.5">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400 px-1">
                        Quick Cities
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {PRESET_CITIES.map((preset) => (
                          <button
                            key={preset.city}
                            type="button"
                            onClick={() => handleSelectSuggestion(preset)}
                            className="px-2.5 py-1 rounded-full bg-gray-100 hover:bg-red-50 hover:text-red-600 text-[11px] font-semibold text-gray-700 transition cursor-pointer"
                          >
                            {preset.city}
                          </button>
                        ))}
                      </div>
                      {isAuth && (
                        <Link
                          to="/addresses"
                          onClick={() => setLocMenuOpen(false)}
                          className="block pt-1.5 text-[11px] font-bold text-red-600 hover:underline px-1"
                        >
                          Manage saved addresses & pin on map →
                        </Link>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Center Search Bar (Desktop) */}
        {isHomePage && (
          <div className="hidden md:flex flex-1 max-w-md items-center bg-gray-50 border border-gray-200 rounded-2xl px-3.5 py-2 focus-within:bg-white focus-within:border-red-500 focus-within:ring-2 focus-within:ring-red-100 transition">
            <BiSearch className="text-gray-400 mr-2 shrink-0" size={18} />
            <input
              type="text"
              placeholder="Search dishes, restaurants, cuisines..."
              className="w-full bg-transparent outline-none text-xs text-gray-700 placeholder:text-gray-400"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        )}

        {/* Right Section: Actions */}
        <div className="flex items-center gap-2 sm:gap-4 shrink-0">
          {/* Universal Cart Button */}
          <Link
            to="/cart"
            className="relative flex items-center justify-center p-2 rounded-xl text-gray-700 hover:text-red-600 hover:bg-red-50/50 transition cursor-pointer"
            title="Cart"
          >
            <CgShoppingCart size={22} />
            {quauntity > 0 && (
              <span className="absolute -top-1 -right-1 flex h-4.5 min-w-4.5 px-1 items-center justify-center rounded-full bg-red-600 text-[10px] font-bold text-white shadow-sm">
                {quauntity}
              </span>
            )}
          </Link>

          {isAuth ? (
            <>
              {user?.role === "seller" && (
                <Link
                  to="/restaurant"
                  className="hidden sm:flex items-center gap-1.5 text-xs font-bold text-amber-700 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-xl hover:bg-amber-100 transition"
                >
                  <span>Kitchen Hub</span>
                </Link>
              )}

              {user?.role === "rider" && (
                <Link
                  to="/rider"
                  className="hidden sm:flex items-center gap-1.5 text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-xl hover:bg-emerald-100 transition"
                >
                  <span>Rider Hub</span>
                </Link>
              )}

              {user?.role === "customer" && (
                <Link
                  to="/orders"
                  className="flex items-center gap-1.5 text-xs font-semibold text-gray-700 hover:text-red-600 transition"
                >
                  <BiReceipt size={18} className="text-gray-500" />
                  <span className="hidden sm:inline">Orders</span>
                </Link>
              )}

              {user?.role === "admin" && (
                <Link
                  to="/admin"
                  className="flex items-center gap-1.5 text-xs font-semibold text-purple-700 bg-purple-50 border border-purple-200 px-3 py-1.5 rounded-xl hover:bg-purple-100 transition"
                >
                  <span>Admin</span>
                </Link>
              )}

              <Link
                to="/account"
                className="flex items-center gap-2 p-1.5 sm:px-3 sm:py-1.5 rounded-xl bg-gray-50 hover:bg-gray-100 border border-gray-100 transition text-xs font-bold text-gray-800"
              >
                {user?.image ? (
                  <img
                    src={user.image}
                    alt={user.name}
                    className="w-6 h-6 rounded-full object-cover border border-gray-200"
                  />
                ) : (
                  <BiUser size={16} className="text-gray-500" />
                )}
                <span className="hidden sm:inline truncate max-w-[100px]">
                  {user?.name?.split(" ")[0] || "Account"}
                </span>
              </Link>
            </>
          ) : (
            <Link
              to="/login"
              className="bg-red-600 text-white text-xs font-bold px-3.5 sm:px-4 py-2 rounded-xl hover:bg-red-700 shadow-sm shadow-red-100 transition"
            >
              Sign In
            </Link>
          )}
        </div>
      </div>

      {/* Mobile Search Bar */}
      {isHomePage && (
        <div className="md:hidden px-4 pb-2.5">
          <div className="flex items-center bg-gray-50 border border-gray-200 rounded-xl px-3 py-1.5 focus-within:bg-white focus-within:border-red-500 transition">
            <BiSearch className="text-gray-400 mr-2 shrink-0" size={16} />
            <input
              type="text"
              placeholder="Search dishes, restaurants, cuisines..."
              className="w-full bg-transparent outline-none text-xs text-gray-700 placeholder:text-gray-400"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>
      )}
    </nav>
  );
};

export default Navbar;
