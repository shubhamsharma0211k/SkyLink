// Free, offline geo helpers for the route map: distance, great-circle arc and an
// estimated flight time. Plus a keyless place lookup (OpenStreetMap Nominatim).

const R = 6371; // Earth radius, km
const rad = (d) => (d * Math.PI) / 180;
const deg = (r) => (r * 180) / Math.PI;

export function distanceKm(a, b) {
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

// Points along the great-circle path a → b as [lat, lon]. Longitudes are "unwrapped" so the
// line stays continuous across the 180° meridian (e.g. Delhi → Los Angeles over the Pacific).
export function greatCircle(a, b, steps = 72) {
  const φ1 = rad(a.lat), λ1 = rad(a.lon), φ2 = rad(b.lat), λ2 = rad(b.lon);
  const d = distanceKm(a, b) / R;
  const sinD = Math.sin(d);
  if (d < 1e-6 || sinD < 1e-6) return [[a.lat, a.lon], [b.lat, b.lon]];

  const pts = [];
  let prev = a.lon;
  for (let i = 0; i <= steps; i++) {
    const f = i / steps;
    const A = Math.sin((1 - f) * d) / sinD;
    const B = Math.sin(f * d) / sinD;
    const x = A * Math.cos(φ1) * Math.cos(λ1) + B * Math.cos(φ2) * Math.cos(λ2);
    const y = A * Math.cos(φ1) * Math.sin(λ1) + B * Math.cos(φ2) * Math.sin(λ2);
    const z = A * Math.sin(φ1) + B * Math.sin(φ2);
    let lon = deg(Math.atan2(y, x));
    while (lon - prev > 180) lon -= 360;
    while (lon - prev < -180) lon += 360;
    prev = lon;
    pts.push([deg(Math.atan2(z, Math.hypot(x, y))), lon]);
  }
  return pts;
}

// Rough non-stop estimate: ~850 km/h cruise + 30 min for taxi, climb and descent.
export function flightMinutes(km) {
  const raw = 30 + (km / 850) * 60;
  return Math.max(30, Math.round(raw / 5) * 5);
}

export function formatDuration(mins) {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`;
}

// Hours the destination clock is ahead of the origin (negative = behind), or null if unknown.
export function tzOffset(from, to) {
  if (typeof from.tz !== 'number' || typeof to.tz !== 'number') return null;
  return to.tz - from.tz;
}

export function formatOffset(hours) {
  const abs = Math.abs(hours);
  const h = Math.floor(abs);
  const m = Math.round((abs - h) * 60);
  return m ? `${h}h ${m}m` : `${h}h`;
}

// Free place search for anything not in the airport list (OpenStreetMap Nominatim, no key).
// Only called when the person presses search, well within Nominatim's 1 request/second policy.
export async function geocodePlace(query) {
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&accept-language=en&q=${encodeURIComponent(query)}`;
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error('geocode-failed');
  const [hit] = await res.json();
  if (!hit) return null;
  const parts = hit.display_name.split(',').map((s) => s.trim());
  return {
    name: parts[0],
    detail: parts.length > 1 ? parts[parts.length - 1] : '',
    lat: parseFloat(hit.lat),
    lon: parseFloat(hit.lon),
  };
}
