import express, { Request, Response } from "express";

const router = express.Router();

const USER_AGENT = "NomatoFoodDelivery/1.0 (contact@nomato.com)";
const FETCH_TIMEOUT_MS = 4500;
const CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_CACHE_ENTRIES = 200;

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const reverseCache = new Map<string, CacheEntry<any>>();
const searchCache = new Map<string, CacheEntry<any>>();

function getCached<T>(map: Map<string, CacheEntry<T>>, key: string): T | null {
  const entry = map.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    map.delete(key);
    return null;
  }
  return entry.value;
}

function setCached<T>(map: Map<string, CacheEntry<T>>, key: string, value: T): void {
  if (map.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = map.keys().next().value;
    if (oldestKey !== undefined) map.delete(oldestKey);
  }
  map.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
}

async function fetchJsonWithTimeout(url: string, headers: Record<string, string> = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, { headers, signal: controller.signal });
    if (!res.ok) return null;
    return (await res.json()) as any;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Remove Devanagari script and normalize whitespace/commas
 */
function sanitizeToEnglish(text: string): string {
  if (!text) return "";
  return text
    .replace(/[\u0900-\u097F]/gu, "")
    .replace(/\s*,\s*,\s*/g, ", ")
    .replace(/^\s*,\s*/, "")
    .replace(/\s*,\s*$/, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function buildEnglishAddress(parts: (string | undefined | null)[]): string {
  const seen = new Set<string>();
  const cleaned: string[] = [];

  for (const part of parts) {
    if (!part) continue;
    const sanitized = sanitizeToEnglish(part);
    if (!sanitized) continue;
    const lower = sanitized.toLowerCase();
    if (!seen.has(lower)) {
      seen.add(lower);
      cleaned.push(sanitized);
    }
  }

  return cleaned.join(", ");
}

router.get("/reverse", async (req: Request, res: Response) => {
  const latRaw = req.query.lat ?? req.query.latitude;
  const lonRaw = req.query.lon ?? req.query.longitude;

  if (latRaw === undefined || lonRaw === undefined) {
    res.status(400).json({ error: "Missing latitude or longitude parameters" });
    return;
  }

  const latitude = Number(latRaw);
  const longitude = Number(lonRaw);

  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    res.status(400).json({ error: "Invalid latitude or longitude range" });
    return;
  }

  // Round to ~11m grid for efficient caching
  const cacheKey = `${latitude.toFixed(4)},${longitude.toFixed(4)}`;
  const cached = getCached(reverseCache, cacheKey);
  if (cached) {
    res.json(cached);
    return;
  }

  try {
    // Run OSM Nominatim & Photon in parallel with strict timeouts (no 1.1km snapping!)
    const [osmData, photonData] = await Promise.all([
      fetchJsonWithTimeout(
        `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${latitude}&lon=${longitude}&addressdetails=1&zoom=18&accept-language=en`,
        { "User-Agent": USER_AGENT, "Accept-Language": "en" }
      ),
      fetchJsonWithTimeout(
        `https://photon.komoot.io/reverse?lat=${latitude}&lon=${longitude}`
      ),
    ]);

    const addr = osmData?.address || {};
    const poiFeature = photonData?.features?.[0];
    let poiProps: any = {};
    if (poiFeature?.geometry?.coordinates) {
      const [pLon, pLat] = poiFeature.geometry.coordinates;
      // Only accept Photon POI details if within ~150m of the actual pin
      const approxDistDeg = Math.hypot(Number(pLat) - latitude, Number(pLon) - longitude);
      if (approxDistDeg <= 0.0015) {
        poiProps = poiFeature.properties || {};
      }
    }

    const landmark =
      osmData?.name ||
      addr.amenity ||
      addr.university ||
      addr.college ||
      addr.school ||
      addr.building ||
      addr.shop ||
      addr.hospital ||
      poiProps.name ||
      "";

    const road = addr.road || poiProps.street || "";

    const locality =
      addr.suburb ||
      addr.neighbourhood ||
      addr.village ||
      addr.hamlet ||
      addr.residential ||
      "";

    const town = addr.city || addr.town || poiProps.city || "";
    const county = addr.county || addr.state_district || poiProps.county || "";
    const state = addr.state || poiProps.state || "";
    const country = addr.country || poiProps.country || "India";

    let pincode = addr.postcode || poiProps.postcode || "";
    if (!pincode) {
      const osm14 = await fetchJsonWithTimeout(
        `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${latitude}&lon=${longitude}&addressdetails=1&zoom=14&accept-language=en`,
        { "User-Agent": USER_AGENT, "Accept-Language": "en" }
      );
      if (osm14?.address?.postcode) {
        pincode = osm14.address.postcode;
      }
    }

    const parts = [
      landmark,
      road,
      locality,
      town,
      county && county !== town ? county : "",
      state,
      pincode,
      country,
    ];

    let formattedAddress = buildEnglishAddress(parts);
    if (!formattedAddress && osmData?.display_name) {
      formattedAddress = sanitizeToEnglish(osmData.display_name);
    }

    // Safely append postcode without regex injection
    if (pincode && !formattedAddress.includes(pincode)) {
      const cleanCountry = sanitizeToEnglish(country);
      if (
        cleanCountry &&
        formattedAddress.toLowerCase().endsWith(cleanCountry.toLowerCase())
      ) {
        const prefix = formattedAddress
          .slice(0, formattedAddress.length - cleanCountry.length)
          .replace(/,\s*$/, "")
          .trim();
        formattedAddress = prefix
          ? `${prefix}, ${pincode}, ${cleanCountry}`
          : `${pincode}, ${cleanCountry}`;
      } else {
        formattedAddress = formattedAddress
          ? `${formattedAddress}, ${pincode}`
          : pincode;
      }
    }

    // Prefer actual town/city/locality for navbar display rather than a random shop/building name
    const cleanCity =
      sanitizeToEnglish(town || locality || county || landmark) || "Detected Location";

    const payload = {
      success: true,
      latitude,
      longitude,
      formattedAddress:
        formattedAddress ||
        `Location at ${latitude.toFixed(5)}, ${longitude.toFixed(5)}`,
      pincode: sanitizeToEnglish(pincode),
      city: cleanCity,
      landmark: sanitizeToEnglish(landmark),
      road: sanitizeToEnglish(road),
      state: sanitizeToEnglish(state),
      country: sanitizeToEnglish(country),
    };

    if (osmData || photonData) {
      setCached(reverseCache, cacheKey, payload);
    }

    res.json(payload);
  } catch (error) {
    console.error("Reverse geocoding error:", error);
    res.status(500).json({ error: "Failed to reverse geocode location" });
  }
});

/**
 * Forward geocoding / address autocomplete
 * GET /api/geocode/search?q=Connaught+Place
 */
router.get("/search", async (req: Request, res: Response) => {
  const rawQuery = typeof req.query.q === "string" ? req.query.q.trim() : "";
  if (rawQuery.length < 2) {
    res.json({ success: true, results: [] });
    return;
  }

  const query = rawQuery.slice(0, 120);
  const cacheKey = query.toLowerCase();
  const cached = getCached(searchCache, cacheKey);
  if (cached) {
    res.json(cached);
    return;
  }

  try {
    // Query Photon (biased to India) and OSM Nominatim (countrycodes=in) in parallel
    // so Indian campuses/towns like "IIIT Una" rank accurately instead of overseas hits
    const [osmIndia, photonData] = await Promise.all([
      fetchJsonWithTimeout(
        `https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(query)}&limit=5&addressdetails=1&countrycodes=in&accept-language=en`,
        { "User-Agent": USER_AGENT, "Accept-Language": "en" }
      ),
      fetchJsonWithTimeout(
        `https://photon.komoot.io/api/?q=${encodeURIComponent(query)}&limit=5&lang=en&lat=20.5937&lon=78.9629`
      ),
    ]);

    let results: any[] = [];
    if (Array.isArray(osmIndia) && osmIndia.length > 0) {
      results = osmIndia.map((item: any) => {
        const a = item.address || {};
        const city = sanitizeToEnglish(
          a.city || a.town || a.village || a.suburb || a.county || item.name || ""
        );
        return {
          latitude: Number(item.lat),
          longitude: Number(item.lon),
          formattedAddress: sanitizeToEnglish(item.display_name || city),
          city: city || "Selected Location",
          state: sanitizeToEnglish(a.state || ""),
          pincode: sanitizeToEnglish(a.postcode || ""),
        };
      });
    }

    if (results.length === 0 && Array.isArray(photonData?.features) && photonData.features.length > 0) {
      results = photonData.features
        .map((f: any) => {
          const coords = f?.geometry?.coordinates;
          const p = f?.properties || {};
          if (!Array.isArray(coords) || coords.length < 2) return null;
          const [longitude, latitude] = coords;
          const formattedAddress = buildEnglishAddress([
            p.name,
            p.street,
            p.district,
            p.city,
            p.state,
            p.postcode,
            p.country,
          ]);
          const city = sanitizeToEnglish(p.city || p.district || p.name || p.state);
          return {
            latitude: Number(latitude),
            longitude: Number(longitude),
            formattedAddress: formattedAddress || city,
            city: city || "Selected Location",
            state: sanitizeToEnglish(p.state || ""),
            pincode: sanitizeToEnglish(p.postcode || ""),
          };
        })
        .filter(Boolean);
    }

    if (results.length === 0) {
      // Global fallback if nothing matched inside India
      const osmGlobal = await fetchJsonWithTimeout(
        `https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(query)}&limit=5&addressdetails=1&accept-language=en`,
        { "User-Agent": USER_AGENT, "Accept-Language": "en" }
      );
      if (Array.isArray(osmGlobal)) {
        results = osmGlobal.map((item: any) => {
          const a = item.address || {};
          const city = sanitizeToEnglish(
            a.city || a.town || a.village || a.suburb || a.county || item.name || ""
          );
          return {
            latitude: Number(item.lat),
            longitude: Number(item.lon),
            formattedAddress: sanitizeToEnglish(item.display_name || city),
            city: city || "Selected Location",
            state: sanitizeToEnglish(a.state || ""),
            pincode: sanitizeToEnglish(a.postcode || ""),
          };
        });
      }
    }

    const payload = { success: true, results };
    if (results.length > 0) {
      setCached(searchCache, cacheKey, payload);
    }
    res.json(payload);
  } catch (error) {
    console.error("Forward geocoding error:", error);
    res.status(500).json({ error: "Failed to search locations", results: [] });
  }
});

export default router;
