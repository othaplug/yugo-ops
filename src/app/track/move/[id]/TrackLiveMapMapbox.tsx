"use client";

import { useEffect, useMemo, useState, useCallback, useRef } from "react";
import "mapbox-gl/dist/mapbox-gl.css";
import Map from "react-map-gl/mapbox";
import { Marker, Source, Layer, useMap } from "react-map-gl/mapbox";
import { House, Sun } from "@phosphor-icons/react";

type Center = { latitude: number; longitude: number };
type CenterLatLng = { lat: number; lng: number };
type Crew = { current_lat: number; current_lng: number; name?: string } | null;

/**
 * Smooth position interpolation for the crew marker.
 * Animates from old → new position over ANIM_MS milliseconds.
 */
function useAnimatedPosition(
  target: { lat: number; lng: number } | null,
  durationMs = 2000,
) {
  const [pos, setPos] = useState(target);
  const prevRef = useRef(target);
  const rafRef = useRef<number>(0);

  useEffect(() => {
    if (!target) {
      setPos(null);
      prevRef.current = null;
      return;
    }

    const prev = prevRef.current;
    prevRef.current = target;

    if (!prev || (prev.lat === target.lat && prev.lng === target.lng)) {
      setPos(target);
      return;
    }

    const startLat = prev.lat;
    const startLng = prev.lng;
    const dLat = target.lat - startLat;
    const dLng = target.lng - startLng;
    const start = performance.now();

    const animate = (now: number) => {
      const t = Math.min((now - start) / durationMs, 1);
      const ease = t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t; // ease in-out quad
      setPos({ lat: startLat + dLat * ease, lng: startLng + dLng * ease });
      if (t < 1) rafRef.current = requestAnimationFrame(animate);
    };

    cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(animate);

    return () => cancelAnimationFrame(rafRef.current);
  }, [target?.lat, target?.lng, durationMs]); // eslint-disable-line react-hooks/exhaustive-deps

  return pos;
}

const YUGO_GOLD = "#2C3E2D";
const ROUTE_GOLD = "#2C3E2D";
const ROUTE_ESTATE = "#C9A571";
const CREW_RED = "#DC2626";

/** Bearing in degrees (0 = north, 90 = east) from point A → point B. */
function calcBearing(
  from: { lat: number; lng: number },
  to: { lat: number; lng: number },
): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLng = toRad(to.lng - from.lng);
  const lat1 = toRad(from.lat);
  const lat2 = toRad(to.lat);
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

/** Tracks heading from consecutive raw GPS positions. */
function useBearing(
  rawLat: number | null | undefined,
  rawLng: number | null | undefined,
): number | null {
  const [bearing, setBearing] = useState<number | null>(null);
  const prevRef = useRef<{ lat: number; lng: number } | null>(null);
  useEffect(() => {
    if (rawLat == null || rawLng == null) return;
    const curr = { lat: rawLat, lng: rawLng };
    const prev = prevRef.current;
    if (prev && (prev.lat !== curr.lat || prev.lng !== curr.lng)) {
      const b = calcBearing(prev, curr);
      setBearing(b);
    }
    prevRef.current = curr;
  }, [rawLat, rawLng]);
  return bearing;
}

const PICKUP_STAGES = [
  "en_route_to_pickup",
  "arrived_at_pickup",
  "en_route",
  "on_route",
  "arrived",
  "arrived_on_site",
];

function MapResizeOnSignal({ signal }: { signal: number }) {
  const { current: mapRef } = useMap();
  useEffect(() => {
    const map = mapRef?.getMap?.();
    if (!map) return;
    const id = requestAnimationFrame(() => {
      try {
        map.resize();
      } catch {
        /* map may be destroying */
      }
    });
    return () => cancelAnimationFrame(id);
  }, [signal, mapRef]);
  return null;
}

/**
 * Follow-truck camera controller. Uber / Google-Maps-navigation
 * behaviour: keep the truck in the middle of the viewport at street
 * zoom, rotate the map so the truck always points up, subtle 3D pitch
 * for depth. On every animated-position update, ease the camera to
 * match. When the user manually pans / pinch-zooms, stop following
 * and let the parent surface a "Recenter" control.
 *
 * Previously this component fit ALL points (crew + pickup + dropoff),
 * which zoomed the map out to city level and made the truck a dot on
 * the horizon. That "context view" is still available via the expand
 * toggle on the client tracking card; the DEFAULT is now follow-mode.
 */
function FollowTruckController({
  crew,
  bearing,
  followMode,
  center,
  fallbackPickup,
  fallbackDropoff,
  onUserInteract,
}: {
  crew: CenterLatLng | null;
  bearing: number | null;
  followMode: boolean;
  center: Center;
  fallbackPickup: CenterLatLng | null;
  fallbackDropoff: CenterLatLng | null;
  onUserInteract: () => void;
}) {
  const { current: mapRef } = useMap();
  const isCameraAnim = useRef(false);

  // Wire user-interaction detection once so a manual pan / pinch
  // suspends follow-mode until they tap Recenter.
  useEffect(() => {
    const map = mapRef?.getMap?.();
    if (!map) return;
    const onDragStart = () => {
      if (!isCameraAnim.current) onUserInteract();
    };
    const onZoomStart = () => {
      // easeTo bookends set isCameraAnim.current true → the programmatic
      // zoomstart it fires is filtered here. A wheel / pinch zoom
      // arrives while the flag is false and drops out of follow mode.
      if (!isCameraAnim.current) onUserInteract();
    };
    map.on("dragstart", onDragStart);
    map.on("zoomstart", onZoomStart);
    return () => {
      map.off("dragstart", onDragStart);
      map.off("zoomstart", onZoomStart);
    };
  }, [mapRef, onUserInteract]);

  // No crew yet — pre-departure. Fit pickup + dropoff so the client
  // sees the route context before the truck starts moving.
  useEffect(() => {
    const map = mapRef?.getMap?.();
    if (!map) return;
    if (crew) return;
    const points: [number, number][] = [];
    if (fallbackPickup) points.push([fallbackPickup.lng, fallbackPickup.lat]);
    if (fallbackDropoff) points.push([fallbackDropoff.lng, fallbackDropoff.lat]);
    if (points.length === 0) {
      isCameraAnim.current = true;
      map.flyTo({ center: [center.longitude, center.latitude], zoom: 11, duration: 0 });
      requestAnimationFrame(() => { isCameraAnim.current = false; });
      return;
    }
    const lngs = points.map((p) => p[0]);
    const lats = points.map((p) => p[1]);
    const sw: [number, number] = [Math.min(...lngs), Math.min(...lats)];
    const ne: [number, number] = [Math.max(...lngs), Math.max(...lats)];
    isCameraAnim.current = true;
    map.fitBounds([sw, ne], { padding: 80, maxZoom: 15, duration: 500 });
    requestAnimationFrame(() => { isCameraAnim.current = false; });
  }, [
    mapRef,
    crew,
    fallbackPickup?.lat,
    fallbackPickup?.lng,
    fallbackDropoff?.lat,
    fallbackDropoff?.lng,
    center.latitude,
    center.longitude,
  ]);

  // Follow the truck. Fires on every animated-position tick so the
  // camera glides in step with the marker; bearing rotates the whole
  // basemap so the truck always points "up".
  useEffect(() => {
    const map = mapRef?.getMap?.();
    if (!map || !crew || !followMode) return;
    isCameraAnim.current = true;
    map.easeTo({
      center: [crew.lng, crew.lat],
      zoom: 17.6,
      pitch: 60,
      bearing: bearing ?? 0,
      duration: 900,
      // Offset the camera slightly so the truck sits in the LOWER
      // third of the viewport, leaving road ahead visible (Uber /
      // Google Maps convention — you want to see where you're going,
      // not where you've been).
      offset: [0, 90],
    });
    const id = window.setTimeout(() => { isCameraAnim.current = false; }, 950);
    return () => window.clearTimeout(id);
  }, [mapRef, crew?.lat, crew?.lng, bearing, followMode]);

  return null;
}

/**
 * Fit-all controller for the expanded "context" view — one-shot fit
 * to whichever landmarks are present. Only mounts when followMode is
 * off so it does not fight the follow controller.
 */
function FitBoundsController({
  crew,
  pickup,
  dropoff,
  center,
}: {
  crew: Crew;
  pickup: CenterLatLng | null;
  dropoff: CenterLatLng | null;
  center: Center;
}) {
  const { current: mapRef } = useMap();
  useEffect(() => {
    const map = mapRef?.getMap?.();
    if (!map) return;
    const points: [number, number][] = [];
    if (crew) points.push([crew.current_lng, crew.current_lat]);
    if (dropoff) points.push([dropoff.lng, dropoff.lat]);
    if (pickup) points.push([pickup.lng, pickup.lat]);
    if (points.length === 0) {
      map.flyTo({ center: [center.longitude, center.latitude], zoom: 10, duration: 0 });
      return;
    }
    const lngs = points.map((p) => p[0]);
    const lats = points.map((p) => p[1]);
    const sw: [number, number] = [Math.min(...lngs), Math.min(...lats)];
    const ne: [number, number] = [Math.max(...lngs), Math.max(...lats)];
    map.fitBounds([sw, ne], {
      padding: 80,
      maxZoom: 15,
      pitch: 0,
      bearing: 0,
      duration: 600,
    });
  }, [
    mapRef,
    crew?.current_lat,
    crew?.current_lng,
    dropoff?.lat,
    dropoff?.lng,
    pickup?.lat,
    pickup?.lng,
    center.latitude,
    center.longitude,
  ]);
  return null;
}

function formatDistClientM(m: number | null | undefined): string {
  if (m == null || !Number.isFinite(m) || m < 0) return "";
  if (m < 1000) return `${Math.round(m)} m`;
  return `${(m / 1000).toFixed(1)} km`;
}

export function TrackLiveMapMapbox({
  mapboxAccessToken,
  center,
  crew,
  crewName,
  pickup,
  dropoff,
  liveStage,
  clientLat,
  clientLng,
  speed,
  lastLocationAt,
  resizeSignal = 0,
  isNavigating = false,
  etaOverlayMinutes = null,
  distanceRemainingM = null,
  isPaused = false,
  isEstate = false,
}: {
  mapboxAccessToken: string;
  center: Center;
  crew: Crew;
  crewName?: string;
  pickup?: CenterLatLng | null;
  dropoff?: CenterLatLng | null;
  liveStage?: string | null;
  clientLat?: number | null;
  clientLng?: number | null;
  speed?: number | null;
  lastLocationAt?: string | null;
  resizeSignal?: number;
  isNavigating?: boolean;
  etaOverlayMinutes?: number | null;
  distanceRemainingM?: number | null;
  /** Crew paused overnight: render the last-known pin as a static "paused" marker. */
  isPaused?: boolean;
  /** Estate tier: route/marker accent only; basemap follows app light mode (light Mapbox style on client track). */
  isEstate?: boolean;
}) {
  const routeColor = isEstate ? ROUTE_ESTATE : ROUTE_GOLD;
  const accentPin = isEstate ? ROUTE_ESTATE : YUGO_GOLD;
  /** Match the OPS Dispatch live map (dark basemap) so crew + client tracking read the same. */
  const mapBasemapStyle = "mapbox://styles/mapbox/dark-v11";
  const hasPosition = crew != null;
  const animatedCrew = useAnimatedPosition(
    crew ? { lat: crew.current_lat, lng: crew.current_lng } : null,
  );
  const bearing = useBearing(crew?.current_lat, crew?.current_lng);
  // Follow-truck mode is the default whenever there's a live crew
  // position. User pan/pinch drops out of follow mode; the Recenter
  // pill puts them back. Ships Uber-style tight-zoom-and-follow instead
  // of the old city-wide fit-all default that made the truck look like
  // a dot on the horizon.
  const [followMode, setFollowMode] = useState(true);
  const isLiveStageActive = liveStage !== "completed" && liveStage !== "delivered";
  const shouldFollow = followMode && hasPosition && isLiveStageActive && !isPaused;

  // Last known location freshness
  const isLocationStale = lastLocationAt
    ? Date.now() - new Date(lastLocationAt).getTime() > 5 * 60 * 1000 // >5 min
    : false;
  const lastSeenLabel = lastLocationAt
    ? (() => {
        const sec = Math.floor(
          (Date.now() - new Date(lastLocationAt).getTime()) / 1000,
        );
        if (sec < 60) return "Just now";
        if (sec < 120) return "1 min ago";
        if (sec < 3600) return `${Math.floor(sec / 60)} min ago`;
        return `${Math.floor(sec / 3600)}h ago`;
      })()
    : null;
  const [routeCoords, setRouteCoords] = useState<[number, number][] | null>(
    null,
  );
  const [completedCoords, setCompletedCoords] = useState<
    [number, number][] | null
  >(null);
  const [remainingCoords, setRemainingCoords] = useState<
    [number, number][] | null
  >(null);

  // During pickup stages: route runs from crew → pickup address.
  // During destination stages: route runs from pickup → dropoff (full planned route).
  const isPickupPhase = PICKUP_STAGES.includes(liveStage || "");
  const routeOrigin = isPickupPhase && animatedCrew ? animatedCrew : pickup;
  const routeDest = isPickupPhase ? pickup : dropoff;

  // Fetch real driving route: client-side Mapbox (no auth) so public track page works
  const fetchRoute = useCallback(async () => {
    if (!routeOrigin || !routeDest || !mapboxAccessToken) return;
    if (routeOrigin === routeDest) return;
    const coords = `${routeOrigin.lng},${routeOrigin.lat};${routeDest.lng},${routeDest.lat}`;
    const url = `https://api.mapbox.com/directions/v5/mapbox/driving-traffic/${coords}?geometries=geojson&access_token=${mapboxAccessToken}`;
    try {
      const res = await fetch(url);
      const data = await res.json();
      const coordsList = data?.routes?.[0]?.geometry?.coordinates as
        | [number, number][]
        | undefined;
      if (Array.isArray(coordsList) && coordsList.length >= 2) {
        setRouteCoords(coordsList);
      } else {
        setRouteCoords(null);
      }
    } catch (err) {
      console.warn(
        "[TrackLiveMap] Failed to fetch directions, using straight line",
        err,
      );
      setRouteCoords(null);
    }
    // During pickup phase we re-fetch as crew moves (every ~30s via parent poll)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    routeOrigin?.lat,
    routeOrigin?.lng,
    routeDest?.lat,
    routeDest?.lng,
    mapboxAccessToken,
  ]);

  useEffect(() => {
    fetchRoute();
  }, [fetchRoute]);

  // Split route into completed and remaining based on animated crew position
  useEffect(() => {
    if (!routeCoords || !animatedCrew) {
      setCompletedCoords(null);
      setRemainingCoords(routeCoords);
      return;
    }

    let minDist = Infinity;
    let splitIdx = 0;
    for (let i = 0; i < routeCoords.length; i++) {
      const [lng, lat] = routeCoords[i];
      const dist = Math.sqrt(
        (lng - animatedCrew.lng) ** 2 + (lat - animatedCrew.lat) ** 2,
      );
      if (dist < minDist) {
        minDist = dist;
        splitIdx = i;
      }
    }

    setCompletedCoords(routeCoords.slice(0, splitIdx + 1));
    setRemainingCoords(routeCoords.slice(splitIdx));
  }, [routeCoords, animatedCrew?.lat, animatedCrew?.lng]); // eslint-disable-line react-hooks/exhaustive-deps

  // Completed portion GeoJSON (solid gold line)
  const completedGeoJson = useMemo(() => {
    if (!completedCoords || completedCoords.length < 2) return null;
    return {
      type: "Feature" as const,
      properties: {},
      geometry: { type: "LineString" as const, coordinates: completedCoords },
    };
  }, [completedCoords]);

  // Remaining portion GeoJSON (dashed gold line)
  const remainingGeoJson = useMemo(() => {
    if (!remainingCoords || remainingCoords.length < 2) return null;
    return {
      type: "Feature" as const,
      properties: {},
      geometry: { type: "LineString" as const, coordinates: remainingCoords },
    };
  }, [remainingCoords]);

  // When Mapbox returns no route, show straight line from origin to destination
  const fallbackGeoJson = useMemo(() => {
    if (routeCoords != null || !routeOrigin || !routeDest) return null;
    return {
      type: "Feature" as const,
      properties: {},
      geometry: {
        type: "LineString" as const,
        coordinates: [
          [routeOrigin.lng, routeOrigin.lat],
          [routeDest.lng, routeDest.lat],
        ] as [number, number][],
      },
    };
  }, [routeCoords, routeOrigin, routeDest]);

  return (
    <Map
      mapboxAccessToken={mapboxAccessToken}
      reuseMaps
      initialViewState={{
        ...center,
        zoom: hasPosition ? 17.6 : 11,
        pitch: hasPosition ? 60 : 0,
      }}
      style={{ width: "100%", height: "100%" }}
      mapStyle={mapBasemapStyle}
    >
      {shouldFollow ? (
        <FollowTruckController
          crew={animatedCrew}
          bearing={bearing}
          followMode
          center={center}
          fallbackPickup={pickup ?? null}
          fallbackDropoff={dropoff ?? null}
          onUserInteract={() => setFollowMode(false)}
        />
      ) : (
        <FitBoundsController
          crew={crew}
          pickup={pickup ?? null}
          dropoff={dropoff ?? null}
          center={center}
        />
      )}
      <MapResizeOnSignal signal={resizeSignal} />

      {/* Completed route: solid gold */}
      {completedGeoJson && (
        <Source id="route-completed" type="geojson" data={completedGeoJson}>
          <Layer
            id="route-completed-layer"
            type="line"
            paint={{
              "line-color": routeColor,
              "line-width": 5,
              "line-opacity": 0.9,
            }}
          />
        </Source>
      )}

      {/* Remaining route: dashed gold */}
      {remainingGeoJson && (
        <Source id="route-remaining" type="geojson" data={remainingGeoJson}>
          <Layer
            id="route-remaining-layer"
            type="line"
            paint={{
              "line-color": routeColor,
              "line-width": 4,
              "line-opacity": 0.65,
              "line-dasharray": [2, 2],
            }}
          />
        </Source>
      )}

      {/* Fallback route (straight line) */}
      {fallbackGeoJson && (
        <Source id="route-fallback" type="geojson" data={fallbackGeoJson}>
          <Layer
            id="route-fallback-layer"
            type="line"
            paint={{
              "line-color": routeColor,
              "line-width": 3,
              "line-opacity": 0.45,
              "line-dasharray": [2, 2],
            }}
          />
        </Source>
      )}

      {/* Pickup marker:
          - During pickup phase: gold pulsing "active destination" pin
          - During destination phase: small green dot (origin reference) */}
      {pickup && (
        <Marker
          longitude={pickup.lng}
          latitude={pickup.lat}
          anchor={isPickupPhase ? "bottom" : "center"}
        >
          {isPickupPhase ? (
            <div className="flex flex-col items-center">
              <div className="w-9 h-9 rounded-full bg-[#2C3E2D] border-2 border-white shadow-lg flex items-center justify-center relative">
                <div
                  className="absolute -inset-1.5 rounded-full bg-[#2C3E2D] opacity-25 animate-ping"
                  style={{ animationDuration: "2s" }}
                />
                <Sun size={16} color="#FFFFFF" aria-hidden />
              </div>
              <div className="w-0 h-0 border-l-[5px] border-l-transparent border-r-[5px] border-r-transparent border-t-[6px] border-t-[#2C3E2D] -mt-0.5" />
            </div>
          ) : (
            <div className="w-3.5 h-3.5 rounded-full bg-[#22C55E] border-2 border-white shadow-md" />
          )}
        </Marker>
      )}

      {/* Destination, Home pin; dimmed during pickup phase */}
      {dropoff && (
        <Marker longitude={dropoff.lng} latitude={dropoff.lat} anchor="bottom">
          <div
            className="flex flex-col items-center"
            style={{ opacity: isPickupPhase ? 0.45 : 1 }}
          >
            <div className="w-9 h-9 rounded-full bg-[#5C1A33] border-2 border-white shadow-lg flex items-center justify-center">
              <House size={16} color="#FFFFFF" aria-hidden />
            </div>
            <div className="w-0 h-0 border-l-[5px] border-l-transparent border-r-[5px] border-r-transparent border-t-[6px] border-t-[#5C1A33] -mt-0.5" />
          </div>
        </Marker>
      )}

      {/* Client position (blue dot) */}
      {clientLat != null && clientLng != null && (
        <Marker longitude={clientLng} latitude={clientLat} anchor="center">
          <div className="relative">
            <div className="w-4 h-4 rounded-full bg-[#3B82F6] border-2 border-white shadow-md" />
            <div className="absolute inset-0 rounded-full bg-[#3B82F6] opacity-30 animate-ping" />
          </div>
        </Marker>
      )}

      {/* Crew paused overnight: static "paused here" pin (no arrow / no pulse). */}
      {hasPosition && animatedCrew && isPaused && (
        <Marker
          longitude={animatedCrew.lng}
          latitude={animatedCrew.lat}
          anchor="bottom"
        >
          <div className="flex flex-col items-center" aria-label="Crew paused overnight">
            <div className="flex h-9 w-9 items-center justify-center rounded-full border-2 border-white bg-[#5C1A33] shadow-lg">
              <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden>
                <rect x="6" y="5" width="4" height="14" rx="1" fill="#FFFFFF" />
                <rect x="14" y="5" width="4" height="14" rx="1" fill="#FFFFFF" />
              </svg>
            </div>
            <div className="w-0 h-0 border-l-[5px] border-l-transparent border-r-[5px] border-r-transparent border-t-[6px] border-t-[#5C1A33] -mt-0.5" />
          </div>
        </Marker>
      )}

      {/* Crew, directional arrow rotated to heading */}
      {hasPosition && animatedCrew && !isPaused && (
        <Marker
          longitude={animatedCrew.lng}
          latitude={animatedCrew.lat}
          anchor="center"
        >
          <div
            className="relative flex items-center justify-center"
            style={{ width: 44, height: 44 }}
          >
            {/* Pulse ring */}
            {!isLocationStale && (
              <span
                className="absolute rounded-full animate-ping"
                style={{
                  inset: 3,
                  background: isLocationStale ? accentPin : CREW_RED,
                  opacity: 0.22,
                  animationDuration: "2s",
                }}
              />
            )}
            {/* Arrow SVG, rotates to heading */}
            <svg
              width="36"
              height="36"
              viewBox="0 0 44 44"
              style={{
                transform: bearing != null ? `rotate(${bearing}deg)` : "none",
                transition: "transform 0.8s ease-out",
                filter: "drop-shadow(0 2px 4px rgba(0,0,0,0.35))",
              }}
              aria-hidden
            >
              {/* Arrow pointing north (up); CSS rotation turns it to heading */}
              <polygon
                points="22,5 34,36 22,29 10,36"
                fill={isLocationStale ? accentPin : CREW_RED}
                stroke="white"
                strokeWidth="2.5"
                strokeLinejoin="round"
              />
            </svg>
            {/* Speed badge */}
            {speed != null && speed > 0 && !isLocationStale && (
              <div className="absolute -bottom-5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border border-[#CBC4B8] bg-white/95 px-1.5 py-0.5 text-[10px] font-bold text-[#1A1816] shadow-sm">
                {Math.round(speed)} km/h
              </div>
            )}
            {/* Stale label */}
            {isLocationStale && lastSeenLabel && (
              <div className="absolute -bottom-6 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border border-[#CBC4B8] bg-white/95 px-1.5 py-0.5 text-[10px] font-semibold text-[#4F4B47] shadow-sm">
                {lastSeenLabel}
              </div>
            )}
          </div>
        </Marker>
      )}

      {/* Last known location badge (when stale) */}
      {isLocationStale && hasPosition && lastSeenLabel && (
        <div
          style={{
            position: "absolute",
            bottom: "12px",
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 10,
            pointerEvents: "none",
          }}
        >
          <div
            className="flex items-center gap-1.5 rounded-full border border-[#E8E4DF] bg-[#FFFBF7] px-3 py-1.5 text-[12px] font-semibold text-[#1A1816] shadow-sm"
            style={{
              borderColor: `${accentPin}55`,
            }}
          >
            Last known location · {lastSeenLabel}
          </div>
        </div>
      )}

      {/* Recenter pill — visible only when the user has manually panned
          out of follow mode while the truck is still moving. One tap
          re-centers on the crew and re-arms auto-follow. */}
      {hasPosition && isLiveStageActive && !followMode && (
        <button
          type="button"
          onClick={() => setFollowMode(true)}
          style={{
            position: "absolute",
            top: 12,
            right: 12,
            zIndex: 10,
            border: "1px solid #E8E4DF",
            background: "#FFFBF7",
            color: "#1A1816",
            fontSize: 12,
            fontWeight: 600,
            padding: "8px 14px",
            borderRadius: 999,
            boxShadow: "0 2px 8px rgba(0,0,0,0.08)",
            cursor: "pointer",
          }}
        >
          Recenter on truck
        </button>
      )}

      {hasPosition && etaOverlayMinutes != null && (
        <div
          style={{
            position: "absolute",
            bottom: "12px",
            left: "12px",
            zIndex: 10,
            pointerEvents: "none",
          }}
        >
          <div className="max-w-[220px] rounded-lg border border-[#E8E4DF] bg-[#FFFBF7] px-3 py-2 text-[#1A1816] shadow-lg">
            <span className="text-lg font-bold tabular-nums text-[var(--tx)]">
              {etaOverlayMinutes} min
            </span>
            <span className="ml-1.5 text-[12px] text-[#4F4B47]">estimated arrival</span>
            {distanceRemainingM != null && distanceRemainingM > 0 && (
              <p className="mt-0.5 text-[11px] text-[#4F4B47]">
                {formatDistClientM(distanceRemainingM)} remaining
              </p>
            )}
            {isNavigating && (
              <p className="mt-1 text-[10px] text-[#6B6560]">
                Crew is navigating in the Yugo app
              </p>
            )}
          </div>
        </div>
      )}
    </Map>
  );
}
