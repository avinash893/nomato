import { useEffect, useState } from "react";
import { MapContainer, TileLayer, Marker, Popup, Polyline, useMap } from "react-leaflet";
import * as L from "leaflet";
import "leaflet/dist/leaflet.css";
import { calculateDistanceKm, estimateDeliveryMinutes, fetchRoadRoute, type RoadRoute } from "../utils/geoUtils";

const riderIcon = new L.DivIcon({
  html: `<div style="font-size: 26px; line-height: 1; filter: drop-shadow(0 2px 4px rgba(0,0,0,0.3));">🛵</div>`,
  iconSize: [30, 30],
  iconAnchor: [15, 15],
  className: "custom-leaflet-rider-icon",
});

const deliveryIcon = new L.DivIcon({
  html: `<div style="font-size: 26px; line-height: 1; filter: drop-shadow(0 2px 4px rgba(0,0,0,0.3));">🏠</div>`,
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
  riderLocation: [number, number];
  deliveryLocation: [number, number];
}

const UserOrderMap = ({ riderLocation, deliveryLocation }: Props) => {
  const [route, setRoute] = useState<RoadRoute | null>(null);

  useEffect(() => {
    let active = true;
    fetchRoadRoute(riderLocation, deliveryLocation).then((r) => {
      if (active) setRoute(r);
    });
    return () => {
      active = false;
    };
  }, [riderLocation[0], riderLocation[1], deliveryLocation[0], deliveryLocation[1]]);

  const distanceKm =
    route?.distanceKm ??
    calculateDistanceKm(
      riderLocation[0],
      riderLocation[1],
      deliveryLocation[0],
      deliveryLocation[1]
    );
  const etaMins = route?.durationMins ?? estimateDeliveryMinutes(distanceKm);
  const lineCoords = route?.coordinates ?? [riderLocation, deliveryLocation];

  return (
    <div className="rounded-3xl bg-white shadow-md border border-gray-100 p-4 space-y-3">
      <div className="flex items-center justify-between px-1 gap-2">
        <div>
          <span className="text-xs font-extrabold text-gray-800 block">
            Live Delivery Partner Location
          </span>
          <span className="text-[11px] font-semibold text-gray-500">
            {distanceKm.toFixed(1)} km {route?.isRoadRoute ? "by road" : "away"} • ETA ~{etaMins} min
          </span>
        </div>
        <span className="text-[10px] font-bold text-red-600 bg-red-50 px-2.5 py-0.5 rounded-full border border-red-200 animate-pulse shrink-0">
          Live Tracking
        </span>
      </div>

      <div className="h-64 w-full rounded-2xl overflow-hidden border border-gray-100 z-0">
        <MapContainer
          center={riderLocation}
          zoom={14}
          scrollWheelZoom={false}
          className="h-full w-full"
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <FitBounds points={lineCoords} />
          <Marker position={riderLocation} icon={riderIcon}>
            <Popup>Delivery Partner ({distanceKm.toFixed(1)} km)</Popup>
          </Marker>
          <Marker position={deliveryLocation} icon={deliveryIcon}>
            <Popup>Your Delivery Address</Popup>
          </Marker>
          <Polyline
            positions={lineCoords}
            color="#e23744"
            weight={route?.isRoadRoute ? 5 : 4}
            dashArray={route?.isRoadRoute ? undefined : "6, 8"}
          />
        </MapContainer>
      </div>
    </div>
  );
};

export default UserOrderMap;
