/**
 * Computes Haversine distance between two coordinates in kilometers
 */
export function calculateDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371; // Earth's radius in km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((R * c).toFixed(2));
}

/**
 * Estimates delivery arrival time based on distance (assumes 20 km/h average city transit speed + 15 min prep)
 */
export function estimateDeliveryMinutes(distanceKm: number): number {
  const transitTime = Math.ceil((distanceKm / 20) * 60);
  const prepTime = 15;
  return Math.max(20, transitTime + prepTime);
}

export interface RoadRoute {
  coordinates: [number, number][]; // [lat, lng]
  distanceKm: number;
  durationMins: number;
  isRoadRoute: boolean;
}

/**
 * Fetches real driving road directions via OSRM with straight-line fallback.
 */
export async function fetchRoadRoute(
  from: [number, number],
  to: [number, number]
): Promise<RoadRoute> {
  const fallbackDistance = calculateDistanceKm(from[0], from[1], to[0], to[1]);
  const fallback: RoadRoute = {
    coordinates: [from, to],
    distanceKm: fallbackDistance,
    durationMins: estimateDeliveryMinutes(fallbackDistance),
    isRoadRoute: false,
  };

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const url = `https://router.project-osrm.org/route/v1/driving/${from[1]},${from[0]};${to[1]},${to[0]}?overview=full&geometries=geojson`;
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return fallback;
    const data = await res.json();
    const route = data?.routes?.[0];
    const coords = route?.geometry?.coordinates;
    if (!Array.isArray(coords) || coords.length < 2) return fallback;
    return {
      coordinates: coords.map(([lng, lat]: [number, number]) => [lat, lng]),
      distanceKm: Number((route.distance / 1000).toFixed(2)),
      durationMins: Math.max(1, Math.ceil(route.duration / 60)),
      isRoadRoute: true,
    };
  } catch {
    return fallback;
  }
}
