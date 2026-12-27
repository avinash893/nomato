import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  MapContainer,
  TileLayer,
  Marker,
  useMapEvents,
  useMap,
} from "react-leaflet";
import "leaflet/dist/leaflet.css";
import axios from "axios";
import toast from "react-hot-toast";
import { restaurantService, utilsService } from "../config";
import { useAppData } from "../context/AppContext";
import L from "leaflet";
import { LuLocateFixed } from "react-icons/lu";
import {
  BiLoaderAlt,
  BiPlus,
  BiTrash,
  BiMapPin,
  BiPhone,
  BiSearch,
  BiCheck,
  BiX,
} from "react-icons/bi";
import type { IAddress } from "../types";

// Fix leaflet default marker icons in React
delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl:
    "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
  iconUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
  shadowUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
});

interface SearchResult {
  latitude: number;
  longitude: number;
  formattedAddress: string;
  city: string;
  state?: string;
  pincode?: string;
}

const LABELS = ["Home", "Work", "Other"] as const;

const LocationPicker = ({
  setLocation,
}: {
  setLocation: (lat: number, lng: number) => void;
}) => {
  useMapEvents({
    click(e) {
      setLocation(e.latlng.lat, e.latlng.lng);
    },
  });
  return null;
};

const MapRecenter = ({ lat, lng }: { lat: number | null; lng: number | null }) => {
  const map = useMap();
  useEffect(() => {
    if (lat !== null && lng !== null) {
      map.flyTo([lat, lng], Math.max(map.getZoom(), 15), { animate: true, duration: 0.6 });
    }
  }, [map, lat, lng]);
  return null;
};

const DraggableMarker = ({
  lat,
  lng,
  onDragEnd,
}: {
  lat: number;
  lng: number;
  onDragEnd: (lat: number, lng: number) => void;
}) => {
  const eventHandlers = useMemo(
    () => ({
      dragend(e: L.DragEndEvent) {
        const marker = e.target as L.Marker;
        const pos = marker.getLatLng();
        onDragEnd(pos.lat, pos.lng);
      },
    }),
    [onDragEnd]
  );

  return (
    <Marker
      draggable
      position={[lat, lng]}
      eventHandlers={eventHandlers}
    />
  );
};

const LocateMeButton = ({
  onLocate,
}: {
  onLocate: (lat: number, lng: number) => void;
}) => {
  const map = useMap();
  const [locating, setLocating] = useState(false);

  const locateUser = () => {
    if (!navigator.geolocation) {
      toast.error("Geolocation is not supported by your browser");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        map.flyTo([latitude, longitude], 16, { animate: true });
        onLocate(latitude, longitude);
        setLocating(false);
      },
      () => {
        toast.error("Location permission denied. Search or tap the map instead.");
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  return (
    <button
      type="button"
      onClick={locateUser}
      className="absolute right-3 top-3 z-[1000] flex items-center gap-1.5 rounded-2xl bg-white px-3.5 py-2 text-xs font-bold text-gray-800 shadow-lg hover:bg-gray-50 border border-gray-100 transition cursor-pointer"
    >
      <LuLocateFixed className={`text-red-500 ${locating ? "animate-spin" : ""}`} size={15} />
      <span>{locating ? "Detecting..." : "Locate Me"}</span>
    </button>
  );
};

const AddressPage: React.FC = () => {
  const { location: appLocation, setManualLocation } = useAppData();

  const [addresses, setAddresses] = useState<IAddress[]>([]);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [mobile, setMobile] = useState("");
  const [formattedAddress, setFormattedAddress] = useState("");
  const [resolvingAddress, setResolvingAddress] = useState(false);
  const [label, setLabel] = useState<(typeof LABELS)[number]>("Home");
  const [latitude, setLatitude] = useState<number | null>(appLocation?.latitude ?? null);
  const [longitude, setLongitude] = useState<number | null>(appLocation?.longitude ?? null);

  // Search autocomplete state
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);

  const geoReqIdRef = useRef(0);

  const fetchFormattedAddress = async (lat: number, lng: number) => {
    const reqId = ++geoReqIdRef.current;
    setResolvingAddress(true);

    try {
      const res = await axios.get(
        `${utilsService}/api/geocode/reverse?lat=${lat}&lon=${lng}`,
        { timeout: 6000 }
      );
      if (reqId !== geoReqIdRef.current) return;
      if (res.data?.formattedAddress) {
        setFormattedAddress(res.data.formattedAddress);
        setResolvingAddress(false);
        return;
      }
    } catch {
      // Try public fallback
    }

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&accept-language=en`,
        { signal: controller.signal }
      );
      clearTimeout(timer);
      const data = await res.json();
      if (reqId !== geoReqIdRef.current) return;
      setFormattedAddress(
        data.display_name || `Location at ${lat.toFixed(5)}, ${lng.toFixed(5)}`
      );
    } catch {
      if (reqId !== geoReqIdRef.current) return;
      setFormattedAddress(`Location at ${lat.toFixed(5)}, ${lng.toFixed(5)}`);
    } finally {
      if (reqId === geoReqIdRef.current) setResolvingAddress(false);
    }
  };

  const handleSetLocation = (lat: number, lng: number, knownAddress?: string) => {
    setLatitude(lat);
    setLongitude(lng);
    if (knownAddress) {
      geoReqIdRef.current += 1; // Cancel any pending reverse lookup
      setFormattedAddress(knownAddress);
      setResolvingAddress(false);
    } else {
      fetchFormattedAddress(lat, lng);
    }
  };

  // Debounced forward geocoding search
  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setSearchResults([]);
      setSearching(false);
      return;
    }

    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await axios.get(
          `${utilsService}/api/geocode/search?q=${encodeURIComponent(q)}`,
          { timeout: 5000 }
        );
        if (Array.isArray(res.data?.results)) {
          setSearchResults(res.data.results);
          setShowDropdown(true);
          setSearching(false);
          return;
        }
      } catch {
        // Fallback directly to Photon API
      }

      try {
        const res = await axios.get(
          `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=5&lang=en`,
          { timeout: 5000 }
        );
        const list: SearchResult[] = (res.data?.features || [])
          .map((f: any) => {
            const coords = f?.geometry?.coordinates;
            const p = f?.properties || {};
            if (!Array.isArray(coords) || coords.length < 2) return null;
            const formatted = [p.name, p.street, p.city, p.state, p.postcode, p.country]
              .filter(Boolean)
              .join(", ");
            return {
              latitude: Number(coords[1]),
              longitude: Number(coords[0]),
              formattedAddress: formatted,
              city: p.city || p.name || "Selected Location",
              state: p.state || "",
              pincode: p.postcode || "",
            };
          })
          .filter(Boolean);
        setSearchResults(list);
        setShowDropdown(true);
      } catch {
        setSearchResults([]);
      } finally {
        setSearching(false);
      }
    }, 350);

    return () => clearTimeout(timer);
  }, [searchQuery]);

  const fetchAddresses = async () => {
    try {
      const token = localStorage.getItem("token");
      if (!token) {
        setLoading(false);
        return;
      }

      const { data } = await axios.get(`${restaurantService}/api/address/all`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setAddresses(data || []);
    } catch {
      const localAddressesStr = localStorage.getItem("demo_addresses");
      if (localAddressesStr) {
        setAddresses(JSON.parse(localAddressesStr));
      } else {
        const defaultList: IAddress[] = [
          {
            _id: "addr_default_home",
            userId: "current_user",
            formattedAddress: "Connaught Place, Central Delhi, 110001",
            mobile: "9876543210",
            latitude: 28.6328,
            longitude: 77.2167,
            label: "Home",
            createdAt: new Date().toISOString(),
          },
        ];
        localStorage.setItem("demo_addresses", JSON.stringify(defaultList));
        setAddresses(defaultList);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAddresses();
    if (appLocation?.latitude && appLocation?.longitude) {
      handleSetLocation(
        appLocation.latitude,
        appLocation.longitude,
        appLocation.formattedAddress
      );
      return;
    }
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => handleSetLocation(pos.coords.latitude, pos.coords.longitude),
        () => handleSetLocation(28.6139, 77.209),
        { enableHighAccuracy: true, maximumAge: 0, timeout: 12000 }
      );
    } else {
      handleSetLocation(28.6139, 77.209);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSelectSearchResult = (item: SearchResult) => {
    setShowDropdown(false);
    setSearchQuery("");
    handleSetLocation(item.latitude, item.longitude, item.formattedAddress);
  };

  const handleSaveAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedMobile = mobile.replace(/\D/g, "").slice(-10);
    if (cleanedMobile.length !== 10) {
      toast.error("Please enter a valid 10-digit mobile number");
      return;
    }
    if (!formattedAddress.trim() || latitude === null || longitude === null) {
      toast.error("Please pin a delivery location on the map");
      return;
    }

    try {
      setAdding(true);
      const token = localStorage.getItem("token");
      await axios.post(
        `${restaurantService}/api/address/new`,
        {
          formattedAddress: formattedAddress.trim(),
          mobile: cleanedMobile,
          latitude,
          longitude,
          label,
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );

      toast.success(`${label} address saved!`);
      setMobile("");
      setFormattedAddress("");
      fetchAddresses();
    } catch {
      const newAddr: IAddress = {
        _id: `addr_${Date.now()}`,
        userId: "current_user",
        formattedAddress: formattedAddress.trim(),
        mobile: cleanedMobile,
        latitude,
        longitude,
        label,
        createdAt: new Date().toISOString(),
      };
      const updated = [newAddr, ...addresses];
      localStorage.setItem("demo_addresses", JSON.stringify(updated));
      setAddresses(updated);
      toast.success(`${label} address saved!`);
      setMobile("");
      setFormattedAddress("");
    } finally {
      setAdding(false);
    }
  };

  const handleDeleteAddress = async (id: string) => {
    try {
      setDeletingId(id);
      const token = localStorage.getItem("token");
      await axios.delete(`${restaurantService}/api/address/${id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      toast.success("Address removed");
      setConfirmDeleteId(null);
      fetchAddresses();
    } catch {
      const updated = addresses.filter((a) => a._id !== id);
      localStorage.setItem("demo_addresses", JSON.stringify(updated));
      setAddresses(updated);
      setConfirmDeleteId(null);
      toast.success("Address removed");
    } finally {
      setDeletingId(null);
    }
  };

  const handleUseForDelivery = (addr: IAddress) => {
    const cityGuess = addr.formattedAddress.split(",")[1]?.trim() || addr.label || "Saved Location";
    setManualLocation({
      latitude: addr.latitude,
      longitude: addr.longitude,
      formattedAddress: addr.formattedAddress,
      city: cityGuess,
      source: "manual",
    });
    toast.success(`Active delivery area set to ${addr.label || cityGuess}`);
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-gray-900">Delivery Addresses</h1>
        <p className="text-sm text-gray-500 mt-1">
          Search an area, tap the map, or drag the pin for accurate doorstep delivery
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Map & Address Form */}
        <div className="lg:col-span-7 space-y-4">
          {/* Search Bar */}
          <div className="relative z-[1100]">
            <div className="flex items-center gap-2 rounded-2xl bg-white border border-gray-200 px-3.5 py-2.5 shadow-sm focus-within:border-red-500 focus-within:ring-2 focus-within:ring-red-100 transition">
              <BiSearch className="text-gray-400 shrink-0" size={18} />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onFocus={() => searchResults.length > 0 && setShowDropdown(true)}
                placeholder="Search area, street, campus, or landmark..."
                className="w-full bg-transparent text-sm outline-none text-gray-800 placeholder:text-gray-400"
              />
              {searching && <BiLoaderAlt className="animate-spin text-red-500 shrink-0" size={16} />}
              {searchQuery && !searching && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setSearchResults([]);
                    setShowDropdown(false);
                  }}
                  className="text-gray-400 hover:text-gray-600 cursor-pointer"
                >
                  <BiX size={18} />
                </button>
              )}
            </div>

            {showDropdown && searchResults.length > 0 && (
              <div className="absolute left-0 right-0 mt-1.5 bg-white rounded-2xl border border-gray-100 shadow-xl overflow-hidden max-h-60 overflow-y-auto">
                {searchResults.map((item, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => handleSelectSearchResult(item)}
                    className="w-full flex items-start gap-2.5 px-4 py-3 text-left hover:bg-red-50/70 transition border-b border-gray-50 last:border-b-0 cursor-pointer"
                  >
                    <BiMapPin className="text-red-500 shrink-0 mt-0.5" size={16} />
                    <div>
                      <p className="text-xs font-bold text-gray-800">{item.city}</p>
                      <p className="text-[11px] text-gray-500 line-clamp-1">{item.formattedAddress}</p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Interactive Map */}
          <div className="relative h-80 sm:h-96 w-full overflow-hidden rounded-3xl border border-gray-200 shadow-sm">
            <MapContainer
              center={[latitude ?? 28.6139, longitude ?? 77.209]}
              zoom={14}
              className="h-full w-full"
              style={{ height: "100%", width: "100%" }}
            >
              <TileLayer
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
              />
              <MapRecenter lat={latitude} lng={longitude} />
              <LocationPicker setLocation={handleSetLocation} />
              <LocateMeButton onLocate={handleSetLocation} />
              {latitude !== null && longitude !== null && (
                <DraggableMarker lat={latitude} lng={longitude} onDragEnd={handleSetLocation} />
              )}
            </MapContainer>
            <div className="pointer-events-none absolute bottom-3 left-3 z-[999] rounded-xl bg-white/95 backdrop-blur-sm px-3 py-1.5 text-[11px] font-semibold text-gray-700 shadow-md border border-gray-100">
              Tap map or drag pin to fine-tune
            </div>
          </div>

          {/* Form */}
          <form onSubmit={handleSaveAddress} className="bg-white p-6 rounded-3xl border border-gray-100 shadow-sm space-y-4">
            {/* Label Selector */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 uppercase mb-1.5">
                Save As
              </label>
              <div className="flex gap-2">
                {LABELS.map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setLabel(item)}
                    className={`px-4 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                      label === item
                        ? "bg-red-600 text-white border-red-600 shadow-sm"
                        : "bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100"
                    }`}
                  >
                    {item}
                  </button>
                ))}
              </div>
            </div>

            {/* Editable Address Field */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-semibold text-gray-700 uppercase">
                  Complete Delivery Address *
                </label>
                {resolvingAddress && (
                  <span className="flex items-center gap-1 text-[11px] text-red-500 font-semibold">
                    <BiLoaderAlt className="animate-spin" size={12} /> Resolving pin...
                  </span>
                )}
              </div>
              <textarea
                rows={2}
                value={formattedAddress}
                onChange={(e) => setFormattedAddress(e.target.value)}
                placeholder="Flat/House No., Floor, Building, Landmark..."
                className="w-full rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm focus:border-red-500 focus:ring-2 focus:ring-red-100 outline-none transition resize-none"
                required
              />
            </div>

            {/* Mobile number */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 uppercase mb-1">
                Contact Mobile Number *
              </label>
              <div className="relative">
                <BiPhone className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
                <input
                  type="tel"
                  inputMode="numeric"
                  placeholder="10-digit mobile number"
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value.replace(/[^\d+\s-]/g, ""))}
                  className="w-full rounded-xl border border-gray-200 pl-10 pr-4 py-3 text-sm focus:border-red-500 focus:ring-2 focus:ring-red-100 outline-none transition"
                  required
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={adding || resolvingAddress}
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-red-600 px-4 py-3.5 text-sm font-bold text-white shadow-md shadow-red-100 hover:bg-red-700 transition disabled:opacity-60 cursor-pointer"
            >
              {adding ? (
                <>
                  <BiLoaderAlt className="animate-spin" size={18} />
                  <span>Saving Location...</span>
                </>
              ) : (
                <>
                  <BiPlus size={18} />
                  <span>Save Delivery Address</span>
                </>
              )}
            </button>
          </form>
        </div>

        {/* Saved Addresses List */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-white p-6 rounded-3xl border border-gray-100 shadow-sm">
            <h2 className="text-lg font-bold text-gray-900 mb-1">Saved Locations</h2>
            <p className="text-xs text-gray-400 mb-4">Use as your active delivery area or select at checkout</p>

            {loading ? (
              <div className="py-12 text-center text-gray-400 text-xs flex flex-col items-center gap-2">
                <BiLoaderAlt className="animate-spin text-red-500" size={24} />
                <span>Loading your saved addresses...</span>
              </div>
            ) : addresses.length === 0 ? (
              <div className="py-12 text-center text-gray-400 text-xs">
                No addresses saved yet. Pick a point on the map to add one!
              </div>
            ) : (
              <div className="space-y-3 max-h-[540px] overflow-y-auto pr-1">
                {addresses.map((addr) => (
                  <div
                    key={addr._id}
                    className="p-4 rounded-2xl bg-gray-50/80 border border-gray-100 hover:bg-white hover:shadow-sm transition space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="px-2.5 py-0.5 rounded-md bg-red-100 text-red-700 text-[10px] font-extrabold uppercase">
                            {addr.label || "Home"}
                          </span>
                          <span className="text-xs text-gray-500 font-medium">
                            📞 {addr.mobile}
                          </span>
                        </div>
                        <p className="text-xs text-gray-800 font-medium line-clamp-2 leading-relaxed">
                          {addr.formattedAddress}
                        </p>
                      </div>

                      {confirmDeleteId === addr._id ? (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleDeleteAddress(addr._id)}
                            disabled={deletingId === addr._id}
                            className="p-1.5 rounded-lg bg-red-600 text-white hover:bg-red-700 cursor-pointer"
                            title="Confirm delete"
                          >
                            {deletingId === addr._id ? (
                              <BiLoaderAlt size={14} className="animate-spin" />
                            ) : (
                              <BiCheck size={14} />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="p-1.5 rounded-lg bg-gray-200 text-gray-700 hover:bg-gray-300 cursor-pointer"
                            title="Cancel"
                          >
                            <BiX size={14} />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(addr._id)}
                          title="Remove Address"
                          className="p-2 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-xl transition cursor-pointer shrink-0"
                        >
                          <BiTrash size={16} />
                        </button>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => handleUseForDelivery(addr)}
                      className="text-[11px] font-bold text-red-600 hover:text-red-700 hover:underline cursor-pointer"
                    >
                      Set as current delivery location →
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default AddressPage;
