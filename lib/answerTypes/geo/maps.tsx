"use client";

// Leaflet maps (client-only – always import this module via next/dynamic with ssr: false).
import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect, useMemo } from "react";
import { MapContainer, Marker, Polyline, TileLayer, useMap, useMapEvents } from "react-leaflet";
import { formatKm } from "@/lib/ranking";

import type { MapView } from "./view";

const TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>-bidragydere';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const pinHeight = (size: number) => Math.round(size * 1.35);

function pinIcon(color: string, opts: { id?: string; label?: string; sub?: string; anim?: string; size?: number; facit?: boolean } = {}) {
  const s = opts.size ?? 36;
  const h = pinHeight(s);
  const svg = opts.facit
    ? `<svg viewBox="0 0 36 48" width="${s}" height="${h}"><path d="M18 47C18 47 33 28 33 17A15 15 0 0 0 3 17C3 28 18 47 18 47Z" fill="#d9b97a" stroke="#04110b" stroke-width="2.5"/><path d="M18 8l2.6 5.6 6 .6-4.5 4 1.3 6-5.4-3.1-5.4 3.1 1.3-6-4.5-4 6-.6z" fill="#04110b"/></svg>`
    : `<svg viewBox="0 0 36 48" width="${s}" height="${h}"><path d="M18 47C18 47 33 28 33 17A15 15 0 0 0 3 17C3 28 18 47 18 47Z" fill="${color}" stroke="#04110b" stroke-width="2.5"/><circle cx="18" cy="17" r="6" fill="#04110b" opacity=".75"/></svg>`;
  const pulse = opts.facit ? `<span class="geo-facit-pulse"></span><span class="geo-facit-pulse geo-facit-pulse--late"></span>` : "";
  const label = opts.label
    ? `<span class="geo-pin-label${opts.facit ? " geo-pin-label--facit" : ""}"${
        opts.id ? ` data-pin="${esc(opts.id)}"` : ""
      } style="--c:${color}">${esc(opts.label)}${
        opts.sub ? `<span class="geo-pin-sub">${esc(opts.sub)}</span>` : ""
      }</span>`
    : "";
  return L.divIcon({
    className: "geo-pin",
    html: `<div class="geo-pin-inner ${opts.anim ?? ""}">${pulse}${svg}${label}</div>`,
    iconSize: [s, h],
    iconAnchor: [s / 2, h],
  });
}

/** Keeps Leaflet's size in sync with its (flex) container. */
function AutoResize() {
  const map = useMap();
  useEffect(() => {
    const el = map.getContainer();
    const ro = new ResizeObserver(() => map.invalidateSize());
    ro.observe(el);
    return () => ro.disconnect();
  }, [map]);
  return null;
}

// ───────────────────────── team input ─────────────────────────

function ClickToPin({ onPick, disabled }: { onPick: (p: { lat: number; lng: number }) => void; disabled: boolean }) {
  useMapEvents({
    click(e) {
      if (disabled) return;
      const w = e.latlng.wrap();
      onPick({ lat: w.lat, lng: w.lng });
    },
  });
  return null;
}

export function PickMap({
  start,
  value,
  onPick,
  disabled,
  color,
}: {
  start: MapView;
  value: { lat: number; lng: number } | null;
  onPick: (p: { lat: number; lng: number }) => void;
  disabled: boolean;
  color: string;
}) {
  const icon = useMemo(() => pinIcon(color, { anim: "geo-pop" }), [color]);
  return (
    <MapContainer
      center={[start.lat, start.lng]}
      zoom={start.zoom}
      worldCopyJump
      className="h-full w-full"
      attributionControl
    >
      <TileLayer url={TILE_URL} attribution={ATTRIBUTION} maxZoom={19} />
      <AutoResize />
      <ClickToPin onPick={onPick} disabled={disabled} />
      {value && (
        <Marker
          position={[value.lat, value.lng]}
          icon={icon}
          draggable={!disabled}
          eventHandlers={{
            dragend: (e) => {
              const w = (e.target as L.Marker).getLatLng().wrap();
              onPick({ lat: w.lat, lng: w.lng });
            },
          }}
        />
      )}
    </MapContainer>
  );
}

// ───────────────────────── quiz editor (quizmaster) ─────────────────────────

function ViewReporter({ onView }: { onView: (v: MapView) => void }) {
  useMapEvents({
    moveend(e) {
      const m = e.target as L.Map;
      const c = m.getCenter().wrap();
      onView({ lat: Math.round(c.lat * 1e4) / 1e4, lng: Math.round(c.lng * 1e4) / 1e4, zoom: m.getZoom() });
    },
  });
  return null;
}

function FlyToFocus({ focus }: { focus: { lat: number; lng: number; n: number } | null }) {
  const map = useMap();
  useEffect(() => {
    if (focus) map.flyTo([focus.lat, focus.lng], Math.max(map.getZoom(), 13), { duration: 1.2 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus?.n]);
  return null;
}

/** Click to set the facit; reports the current view so it can be saved as mapStart. `focus` flies the map to a point. */
export function EditorMap({
  start,
  facit,
  onPick,
  onView,
  focus = null,
}: {
  start: MapView;
  facit: { lat: number; lng: number; label?: string } | null;
  onPick: (p: { lat: number; lng: number }) => void;
  onView: (v: MapView) => void;
  focus?: { lat: number; lng: number; n: number } | null;
}) {
  const icon = useMemo(() => pinIcon("#d9b97a", { facit: true, size: 30, label: facit?.label || undefined }), [facit?.label]);
  return (
    <MapContainer center={[start.lat, start.lng]} zoom={start.zoom} worldCopyJump className="h-full w-full">
      <TileLayer url={TILE_URL} attribution={ATTRIBUTION} maxZoom={19} />
      <AutoResize />
      <ClickToPin onPick={onPick} disabled={false} />
      <ViewReporter onView={onView} />
      <FlyToFocus focus={focus} />
      {facit && (
        <Marker
          position={[facit.lat, facit.lng]}
          icon={icon}
          draggable
          eventHandlers={{
            dragend: (e) => {
              const w = (e.target as L.Marker).getLatLng().wrap();
              onPick({ lat: w.lat, lng: w.lng });
            },
          }}
        />
      )}
    </MapContainer>
  );
}

// ───────────────────────── results (display + admin) ─────────────────────────

export interface ResultPin {
  id: string;
  name: string;
  color: string;
  lat: number;
  lng: number;
  distanceKm: number | null;
}

/** Zoom for the close-up on the facit – close enough to see the exact spot (a square, a building). */
const FOCUS_ZOOM = 13;

function FitTo({
  points,
  fallback,
  big,
  focus,
  fitKey,
}: {
  points: [number, number][];
  fallback: MapView;
  big: boolean;
  focus: [number, number] | null;
  fitKey: string;
}) {
  const map = useMap();
  useEffect(() => {
    if (focus) {
      map.flyTo(focus, FOCUS_ZOOM, { duration: 2.2 });
    } else if (points.length === 0) {
      map.flyTo([fallback.lat, fallback.lng], fallback.zoom, { duration: 1 });
    } else if (points.length === 1) {
      map.flyTo(points[0], Math.max(map.getZoom(), 8), { duration: 1.2 });
    } else if (big) {
      // room for the name labels above the pins, for wide labels at the sides and for the facit banner at the bottom
      const { x: w, y: h } = map.getSize();
      map.flyToBounds(L.latLngBounds(points), {
        paddingTopLeft: [w * 0.12, h * 0.16],
        paddingBottomRight: [w * 0.12, h * 0.2],
        maxZoom: 13,
        duration: 1.3,
      });
    } else {
      map.flyToBounds(L.latLngBounds(points), { padding: [30, 30], maxZoom: 13, duration: 1.3 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitKey]);
  return null;
}

interface LabelSpot {
  id: string;
  lat: number;
  lng: number;
  size: number;
}

/**
 * Teams that pin close to each other get overlapping name labels. After every zoom/move (and render) this lifts
 * labels that would collide – lowest pins keep their place, the others are stacked above with a thin leader line
 * (CSS var --lift on the label). Measured from the DOM, so it works for any label length and font size.
 */
function Declutter({ spots }: { spots: LabelSpot[] }) {
  const map = useMap();
  const run = () => {
    const root = map.getContainer();
    const gap = 4;
    const items = spots
      .map((s) => {
        const el = root.querySelector<HTMLElement>(`.geo-pin-label[data-pin="${CSS.escape(s.id)}"]`);
        const pt = map.latLngToContainerPoint([s.lat, s.lng]);
        return { s, el, pt, ph: pinHeight(s.size) };
      })
      .sort((a, b) => b.pt.y - a.pt.y);
    // the pins themselves are obstacles too – a label must not cover another team's pin
    const taken = items.map(({ s, pt, ph }) => ({ l: pt.x - s.size / 2, r: pt.x + s.size / 2, t: pt.y - ph, b: pt.y }));
    for (const { el, pt, ph } of items) {
      if (!el) continue;
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      const base = pt.y - ph - gap; // bottom of the label when not lifted
      let lift = 0;
      for (let tries = 0; tries < 12; tries++) {
        const box = { l: pt.x - w / 2, r: pt.x + w / 2, t: base - lift - h, b: base - lift };
        const hit = taken.find((o) => box.l < o.r + gap && box.r > o.l - gap && box.t < o.b + gap && box.b > o.t - gap);
        if (!hit) {
          taken.push(box);
          break;
        }
        lift = base - (hit.t - gap);
      }
      el.style.setProperty("--lift", `${Math.max(0, Math.round(lift))}px`);
    }
  };
  useMapEvents({ zoomend: run, moveend: run, resize: run });
  // icons are rebuilt on every render (which resets --lift) → run after each one
  useEffect(run);
  return null;
}

export function ResultMap({
  start,
  pins,
  facit,
  showLines,
  focusFacit = false,
  big = true,
  interactive = false,
}: {
  start: MapView;
  pins: ResultPin[];
  facit: { lat: number; lng: number; label: string } | null;
  showLines: boolean;
  /** Fly in close on the facit (the moment it is revealed) instead of fitting every pin. */
  focusFacit?: boolean;
  big?: boolean;
  interactive?: boolean;
}) {
  const pts: [number, number][] = pins.map((p) => [p.lat, p.lng]);
  if (facit) pts.push([facit.lat, facit.lng]);
  const fitKey = `${pins.map((p) => `${p.id}:${p.lat.toFixed(4)},${p.lng.toFixed(4)}`).join("|")}|${facit ? "f" : ""}|${focusFacit && facit ? "focus" : "all"}`;
  const size = big ? 40 : 26;
  const facitSize = big ? size + 16 : size + 8;
  return (
    <MapContainer
      center={[start.lat, start.lng]}
      zoom={start.zoom}
      worldCopyJump
      zoomControl={interactive}
      dragging={interactive}
      scrollWheelZoom={interactive}
      doubleClickZoom={interactive}
      touchZoom={interactive}
      className={`h-full w-full ${big ? "geo-big" : "geo-small"}`}
    >
      <TileLayer url={TILE_URL} attribution={ATTRIBUTION} maxZoom={19} />
      <AutoResize />
      <FitTo points={pts} fallback={start} big={big} focus={focusFacit && facit ? [facit.lat, facit.lng] : null} fitKey={fitKey} />
      {showLines &&
        facit &&
        pins.map((p) => (
          <Polyline
            key={`l-${p.id}`}
            positions={[
              [p.lat, p.lng],
              [facit.lat, facit.lng],
            ]}
            pathOptions={{ color: p.color, weight: big ? 4 : 2.5, dashArray: "10 8", opacity: 0.9, className: "geo-line" }}
          />
        ))}
      {/* the distance sits in the team's own label (a chip on the line lands on top of the pins when a team is close) */}
      {pins.map((p, i) => (
        <Marker
          key={p.id}
          position={[p.lat, p.lng]}
          icon={pinIcon(p.color, {
            id: p.id,
            label: p.name,
            sub: showLines && facit && p.distanceKm !== null ? formatKm(p.distanceKm) : undefined,
            anim: big ? `geo-pop geo-delay-${Math.min(i, 7)}` : "",
            size,
          })}
          interactive={false}
        />
      ))}
      {facit && (
        <Marker
          position={[facit.lat, facit.lng]}
          // the big screen names the facit in a banner below the map – a label here would only cover the teams
          icon={pinIcon("#d9b97a", { id: "facit", label: big ? undefined : facit.label, anim: big ? "geo-drop" : "", size: facitSize, facit: true })}
          // always on top – <Declutter> lifts team labels clear of it, so nothing hides the answer
          zIndexOffset={3000}
          interactive={false}
        />
      )}
      <Declutter
        spots={[
          ...pins.map((p) => ({ id: p.id, lat: p.lat, lng: p.lng, size })),
          ...(facit ? [{ id: "facit", lat: facit.lat, lng: facit.lng, size: facitSize }] : []),
        ]}
      />
    </MapContainer>
  );
}
