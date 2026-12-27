import type { IOrder } from "../types";
import { useState, useEffect } from "react";
import { MapContainer, TileLayer, Marker, Popup, Polyline, useMap } from "react-leaflet";
import * as L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useSocket } from "../context/SocketContext";
import { calculateDistanceKm, estimateDeliveryMinutes, fetchRoadRoute, type RoadRoute } from "../utils/geoUtils";

const riderIcon = new L.DivIcon({
  html: `<div style="font-size: 26px; line-height: 1; filter: drop-shadow(0 2px 4px rgba(0,0,0,0.3));">🛵</div>`,
  iconSize: [30, 30],
  iconAnchor: [15, 15],
  className: "custom-leaflet-rider-icon",
});

const deliveryIcon = new L.DivIcon({
  html: `<div style="font-size: 26px; line-height: 1; filter: drop-shadow(0 2px 4px rgba(0,0,0,0.3));">📍</div>`,
  iconSize: [30, 30],
  iconAnchor: [15, 24],
  className: "custom-leaflet-drop-icon",
});

const FitBounds = ({ points }: { points: [number, number][] }) => {
  const map = useMap();
  useEffect(() => {
    if (points.length === 0) return;
    if (points.length === 1) {
      map.setView(points[0], 15, { animate: true });
      return;
    }
    const bounds = L.latLngBounds(points);
    map.fitBounds(bounds, { padding: [45, 45], maxZoom: 16, animate: true });
  }, [map, points]);
  return null;
};

interface Props {
  order: IOrder;
}

const RiderOrderMap = ({ order }: Props) => {
  const { socket } = useSocket();
  const [riderLocation, setRiderLocation] = useState<[number, number] | null>(null);
  const [route, setRoute] = useState<RoadRoute | null>(null);

  const deliveryLat = order.deliveryAddress?.latitude ?? 28.6139;
  const deliveryLng = order.deliveryAddress?.longitude ?? 77.209;
  const deliveryLocation: [number, number] = [deliveryLat, deliveryLng];

  useEffect(() => {
    if (!navigator.geolocation) {
      setRiderLocation([deliveryLat + 0.005, deliveryLng + 0.005]);
      return;
    }

    let lastEmitAt = 0;
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const latitude = pos.coords.latitude;
        const longitude = pos.coords.longitude;
        setRiderLocation([latitude, longitude]);

        const now = Date.now();
        if (socket && now - lastEmitAt >= 3000) {
          lastEmitAt = now;
          socket.emit("rider:location", {
            userId: order.userId,
            latitude,
            longitude,
          });
        }
      },
      () => {
        setRiderLocation((prev) => prev || [deliveryLat + 0.005, deliveryLng + 0.005]);
      },
      {
        enableHighAccuracy: true,
        maximumAge: 0,
        timeout: 12000,
      }
    );

    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  }, [socket, order.userId, deliveryLat, deliveryLng]);

  useEffect(() => {
    if (!riderLocation) return;
    let active = true;
    fetchRoadRoute(riderLocation, deliveryLocation).then((r) => {
      if (active) setRoute(r);
    });
    return () => {
      active = false;
    };
  }, [riderLocation?.[0], riderLocation?.[1], deliveryLat, deliveryLng]);

  const currentCenter = riderLocation || deliveryLocation;
  const lineCoords = route?.coordinates ?? (riderLocation ? [riderLocation, deliveryLocation] : [deliveryLocation]);

  const distanceKm = riderLocation
    ? route?.distanceKm ?? calculateDistanceKm(riderLocation[0], riderLocation[1], deliveryLat, deliveryLng)
    : null;
  const etaMins =
    distanceKm !== null
      ? route?.durationMins ?? estimateDeliveryMinutes(distanceKm)
      : null;

  return (
    <div className="rounded-3xl bg-white shadow-md border border-gray-100 p-4 space-y-3">
      <div className="flex items-center justify-between px-1 gap-2">
        <div>
          <span className="text-xs font-extrabold text-gray-800 block">
            Live Navigation Map
          </span>
          {distanceKm !== null && etaMins !== null && (
            <span className="text-[11px] font-semibold text-gray-500">
              {distanceKm.toFixed(1)} km {route?.isRoadRoute ? "by road" : "straight-line"} • ~{etaMins} min
            </span>
          )}
        </div>
        <span className="text-[10px] font-bold text-emerald-600 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200 shrink-0">
          GPS Live Tracking
        </span>
      </div>

      <div className="h-64 w-full rounded-2xl overflow-hidden border border-gray-100 z-0">
        <MapContainer
          center={currentCenter}
          zoom={14}
          scrollWheelZoom={false}
          className="h-full w-full"
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <FitBounds points={lineCoords} />

          {riderLocation && (
            <Marker position={riderLocation} icon={riderIcon}>
              <Popup>You (Delivery Partner)</Popup>
            </Marker>
          )}

          <Marker position={deliveryLocation} icon={deliveryIcon}>
            <Popup>Customer Drop Location</Popup>
          </Marker>

          {riderLocation && (
            <Polyline
              positions={lineCoords}
              color="#e23744"
              weight={route?.isRoadRoute ? 5 : 4}
              dashArray={route?.isRoadRoute ? undefined : "6, 8"}
            />
          )}
        </MapContainer>
      </div>
    </div>
  );
};

export default RiderOrderMap;
