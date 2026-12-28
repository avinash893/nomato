/* eslint-disable react-refresh/only-export-components */

import {
  createContext,
  useState,
  useContext,
  useEffect,
  useCallback,
  type ReactNode,
} from "react";
import axios from "axios";
import { authService, utilsService, restaurantService } from "../config";
import type { AppContextType, ICartItem, LocationData, User } from "../types";

function sanitizeEnglish(text: string): string {
  if (!text) return "";
  return text
    .replace(/[\u0900-\u097F]/gu, "")
    .replace(/\s*,\s*,\s*/g, ", ")
    .replace(/^\s*,\s*/, "")
    .replace(/\s*,\s*$/, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export const AppContext = createContext<AppContextType | undefined>(undefined);

interface AppProviderProps {
  children: ReactNode;
}

const LOCATION_CACHE_KEY = "nomato_cached_location_v1";

function loadCachedLocation(): LocationData | null {
  try {
    const raw = localStorage.getItem(LOCATION_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      typeof parsed?.latitude === "number" &&
      typeof parsed?.longitude === "number" &&
      parsed?.formattedAddress
    ) {
      return {
        ...parsed,
        source: parsed.source === "manual" ? "manual" : "cached",
      };
    }
    return null;
  } catch {
    return null;
  }
}

function persistLocation(loc: LocationData) {
  try {
    localStorage.setItem(LOCATION_CACHE_KEY, JSON.stringify(loc));
    if (loc.city) localStorage.setItem("cached_city", loc.city);
  } catch {
    // Ignore storage errors
  }
}

export const AppProvider = ({ children }: AppProviderProps) => {
  const [user, setUser] = useState<User | null>(null);
  const [isAuth, setIsAuth] = useState(false);
  const [loading, setLoading] = useState(true);

  const [location, setLocation] = useState<LocationData | null>(() => loadCachedLocation());
  const [loadingLocation, setLoadingLocation] = useState(false);
  const [city, setCity] = useState(
    () => loadCachedLocation()?.city || localStorage.getItem("cached_city") || "New Delhi"
  );

  const setManualLocation = useCallback((loc: LocationData) => {
    const normalized: LocationData = { ...loc, source: "manual" };
    setLocation(normalized);
    setCity(normalized.city || normalized.formattedAddress.split(",")[0] || "Selected Location");
    persistLocation(normalized);
  }, []);

  const [cart, setCart] = useState<ICartItem[] | null>([]);
  const [subTotal, setSubTotal] = useState(0);
  const [quauntity, setQuauntity] = useState(0);

  const fetchUser = useCallback(async () => {
    try {
      const urlParams = new URLSearchParams(window.location.search);
      const queryToken = urlParams.get("token");
      if (queryToken) {
        localStorage.setItem("token", queryToken);
      }

      const token = localStorage.getItem("token");

      if (!token) {
        setLoading(false);
        return;
      }

      if (token.startsWith("demo_token_") || token.startsWith("google_token_")) {
        const demoUserStr = localStorage.getItem("demo_user");
        if (demoUserStr) {
          try {
            const parsed = JSON.parse(demoUserStr);
            setUser(parsed);
            setIsAuth(true);
            setLoading(false);
            return;
          } catch (_) {}
        }
      }

      const { data } = await axios.get(`${authService}/api/auth/me`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      setUser(data);
      setIsAuth(true);
    } catch (err) {
      console.warn("Auth check failed, checking for local demo session:", err);
      const demoUserStr = localStorage.getItem("demo_user");
      if (demoUserStr) {
        try {
          const parsed = JSON.parse(demoUserStr);
          setUser(parsed);
          setIsAuth(true);
          return;
        } catch (_) {}
      }
      localStorage.removeItem("token");
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchCart = useCallback(async () => {
    const token = localStorage.getItem("token");
    if (!token) {
      const localCartStr = localStorage.getItem("demo_cart");
      if (localCartStr) {
        try {
          const localCart = JSON.parse(localCartStr);
          setCart(localCart);
          const sub = localCart.reduce(
            (acc: number, c: any) =>
              acc + (c.itemId?.price || 0) * (c.quauntity ?? c.quantity ?? 1),
            0
          );
          const qty = localCart.reduce(
            (acc: number, c: any) => acc + (c.quauntity ?? c.quantity ?? 1),
            0
          );
          setSubTotal(sub);
          setQuauntity(qty);
          return;
        } catch (_) {}
      }
      setCart([]);
      setSubTotal(0);
      setQuauntity(0);
      return;
    }

    try {
      const { data } = await axios.get(`${restaurantService}/api/cart/all`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      setCart(data.cart || []);
      setSubTotal(data.subtotal || 0);
      setQuauntity(data.cartLength || (data.cart ? data.cart.length : 0));
    } catch {
      // Local cart synchronization for demo mode & offline previews
      const localCartStr = localStorage.getItem("demo_cart");
      if (localCartStr) {
        try {
          const localCart = JSON.parse(localCartStr);
          setCart(localCart);
          const sub = localCart.reduce(
            (acc: number, c: any) =>
              acc + (c.itemId?.price || 0) * (c.quauntity ?? c.quantity ?? 1),
            0
          );
          const qty = localCart.reduce(
            (acc: number, c: any) => acc + (c.quauntity ?? c.quantity ?? 1),
            0
          );
          setSubTotal(sub);
          setQuauntity(qty);
          return;
        } catch (_) {}
      }
      setCart([]);
      setSubTotal(0);
      setQuauntity(0);
    }
  }, []);

  useEffect(() => {
    fetchUser();
  }, [fetchUser]);

  useEffect(() => {
    if (user && user.role === "customer") {
      fetchCart();
    }
  }, [user, fetchCart]);

  const fetchLocation = async (): Promise<LocationData | null> => {
    if (!navigator.geolocation) {
      setCity("Location not supported");
      return null;
    }

    setLoadingLocation(true);

    const reverseGeocodeAndSave = async (
      latitude: number,
      longitude: number,
      accuracy?: number
    ): Promise<LocationData> => {
      // 1. Try our backend reverse geocode service (cached, accurate Nominatim+Photon)
      try {
        const { data } = await axios.get(
          `${utilsService}/api/geocode/reverse?lat=${latitude}&lon=${longitude}`,
          { timeout: 5000 }
        );

        if (data && data.formattedAddress) {
          const cleanAddress = sanitizeEnglish(data.formattedAddress);
          const cleanCity =
            sanitizeEnglish(data.city) ||
            cleanAddress.split(",")[0] ||
            "Detected Location";

          const locData: LocationData = {
            latitude,
            longitude,
            formattedAddress: cleanAddress,
            pincode: data.pincode || "",
            city: cleanCity,
            state: sanitizeEnglish(data.state),
            accuracy,
            source: "gps",
          };

          setCity(cleanCity);
          persistLocation(locData);
          setLocation(locData);
          return locData;
        }
      } catch (err) {
        console.warn("Backend geocoding failed, trying OSM Nominatim:", err);
      }

      // 2. Direct OSM Nominatim fallback (much more accurate in India than BigDataCloud)
      try {
        const { data: osm } = await axios.get(
          `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${latitude}&lon=${longitude}&addressdetails=1&zoom=18&accept-language=en`,
          { timeout: 5000 }
        );
        if (osm && (osm.address || osm.display_name)) {
          const a = osm.address || {};
          const shortCity =
            sanitizeEnglish(
              a.city || a.town || a.suburb || a.neighbourhood || a.village || a.county
            ) || "Detected Location";
          const formatted = sanitizeEnglish(
            [a.amenity || a.building || osm.name, a.road, a.suburb || a.village, a.city || a.town, a.state, a.postcode, a.country]
              .filter(Boolean)
              .join(", ") || osm.display_name
          );
          const locData: LocationData = {
            latitude,
            longitude,
            formattedAddress: formatted,
            pincode: sanitizeEnglish(a.postcode || ""),
            city: shortCity,
            state: sanitizeEnglish(a.state || ""),
            accuracy,
            source: "gps",
          };
          setCity(shortCity);
          persistLocation(locData);
          setLocation(locData);
          return locData;
        }
      } catch (osmErr) {
        console.warn("OSM Nominatim fallback failed, trying BigDataCloud:", osmErr);
      }

      // 3. Last-resort BigDataCloud fallback
      try {
        const { data: bdcData } = await axios.get(
          `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${latitude}&longitude=${longitude}&localityLanguage=en`,
          { timeout: 5000 }
        );

        const postcode = bdcData.postcode || "";
        const adminParts = (bdcData.localityInfo?.administrative || [])
          .map((item: any) => sanitizeEnglish(item.name))
          .reverse()
          .filter(Boolean);

        const parts = [
          sanitizeEnglish(bdcData.locality),
          sanitizeEnglish(bdcData.city),
          ...adminParts,
          postcode,
          sanitizeEnglish(bdcData.countryName) || "India",
        ].filter(Boolean);

        const uniqueParts = Array.from(new Set(parts));
        const formatted = uniqueParts.join(", ");
        const shortCity =
          sanitizeEnglish(bdcData.city || bdcData.locality) ||
          "Detected Location";

        const locData: LocationData = {
          latitude,
          longitude,
          formattedAddress:
            formatted ||
            `Location at ${latitude.toFixed(5)}, ${longitude.toFixed(5)}`,
          pincode: postcode,
          city: shortCity,
          state: sanitizeEnglish(bdcData.principalSubdivision),
          accuracy,
          source: "gps",
        };

        setCity(shortCity);
        persistLocation(locData);
        setLocation(locData);
        return locData;
      } catch (fallbackErr) {
        console.error("All reverse geocoding methods failed:", fallbackErr);
        const locData: LocationData = {
          latitude,
          longitude,
          formattedAddress: `Lat: ${latitude.toFixed(5)}, Lon: ${longitude.toFixed(5)}`,
          accuracy,
          source: "gps",
        };
        setCity("GPS Detected");
        persistLocation(locData);
        setLocation(locData);
        return locData;
      }
    };

    const getBestPosition = (): Promise<GeolocationPosition> =>
      new Promise((res, rej) => {
        navigator.geolocation.getCurrentPosition(
          res,
          (err) => {
            // Only fall back to coarse fix on timeout/unavailable, never on explicit denial
            if (err.code === err.PERMISSION_DENIED) {
              rej(err);
              return;
            }
            navigator.geolocation.getCurrentPosition(res, rej, {
              enableHighAccuracy: false,
              timeout: 8000,
              maximumAge: 0,
            });
          },
          {
            enableHighAccuracy: true,
            timeout: 12000,
            maximumAge: 0,
          }
        );
      });

    return (async () => {
      try {
        const position = await getBestPosition();
        const { latitude, longitude, accuracy } = position.coords;
        const locData = await reverseGeocodeAndSave(latitude, longitude, accuracy);
        return locData;
      } catch (error) {
        console.warn("Geolocation access not granted or failed:", error);
        const existing = loadCachedLocation();
        if (existing) {
          setLocation(existing);
          setCity(existing.city || "Saved Location");
          return null;
        }
        const defaultLoc: LocationData = {
          latitude: 28.6328,
          longitude: 77.2167,
          formattedAddress: "Connaught Place, New Delhi",
          city: "New Delhi",
          pincode: "110001",
          state: "Delhi",
          source: "default",
        };
        setCity("New Delhi");
        setLocation(defaultLoc);
        return null;
      } finally {
        setLoadingLocation(false);
      }
    })();
  };

  useEffect(() => {
    // Respect explicit manual picks; refresh stale/auto-detected locations with fresh high-accuracy GPS
    const cached = loadCachedLocation();
    if (!cached || cached.source !== "manual") {
      fetchLocation();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <AppContext.Provider
      value={{
        isAuth,
        setIsAuth,
        user,
        setUser,
        loading,
        setLoading,
        location,
        setLocation,
        loadingLocation,
        setLoadingLocation,
        city,
        setCity,
        fetchLocation,
        setManualLocation,
        cart,
        fetchCart,
        subTotal,
        quauntity,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useAppData = (): AppContextType => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error("useAppData must be used within an AppProvider");
  }
  return context;
};
