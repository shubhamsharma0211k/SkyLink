import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { ArrowLeftRight, Clock, Plane, Route, Search } from 'lucide-react';
import CityAutocomplete from './CityAutocomplete';
import { airportByCode, resolveCode, searchAirports } from '../data/airports';
import { distanceKm, flightMinutes, formatDuration, formatOffset, geocodePlace, greatCircle, tzOffset } from '../lib/geo';
import { getRoute, useRoute } from '../lib/routeStore';
import { useReveal } from '../lib/useReveal';
import { useT } from '../i18n';

const HOME_CODE = 'DEL';

const fromAirport = (a) => ({ name: a.city, code: a.code, detail: a.country, lat: a.lat, lon: a.lon, tz: a.tz });

// Turn what the person typed (or picked) into a place: a picked airport, a matching airport,
// or - for anything else - a free OpenStreetMap place lookup.
async function resolvePlace(query, picked) {
  if (picked) return fromAirport(picked);
  const q = query.trim();
  if (!q) return null;
  const a = airportByCode(resolveCode(q, '')) || searchAirports(q, { limit: 1 })[0];
  if (a) return fromAirport(a);
  const hit = await geocodePlace(q);
  return hit ? { name: hit.name, code: null, detail: hit.detail, lat: hit.lat, lon: hit.lon, tz: undefined } : null;
}

// Route map section: search a destination, see it on a free OpenStreetMap (Leaflet) map with the
// estimated flight time. It also follows the cities picked in the flight search.
export default function MapSection() {
  const t = useT();
  const shared = useRoute();
  const [headerRef, headerVisible] = useReveal({ amount: 0.2 });
  const label = (a) => `${t(a.city)} (${a.code})`;

  // Start from whatever the flight search / a destination popup already chose.
  const start = getRoute();
  const startFrom = (start.from && airportByCode(start.from)) || airportByCode(HOME_CODE);
  const startTo = start.to ? airportByCode(start.to) : null;

  const [fromQuery, setFromQuery] = useState(label(startFrom));
  const [fromPicked, setFromPicked] = useState(startFrom);
  const [toQuery, setToQuery] = useState(startTo ? label(startTo) : '');
  const [toPicked, setToPicked] = useState(startTo);
  const [route, setRoute] = useState(null); // { from, to|null }
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const reqId = useRef(0);

  async function go(fq, fp, tq, tp) {
    const id = ++reqId.current;
    setError('');
    if (!fq.trim()) { setError(t('Enter the city you are flying from.')); return; }
    setBusy(true);
    try {
      const [from, to] = await Promise.all([resolvePlace(fq, fp), tq.trim() ? resolvePlace(tq, tp) : null]);
      if (id !== reqId.current) return;
      if (!from) { setRoute(null); setError(t('We could not find “{0}”.', fq)); return; }
      if (tq.trim() && !to) setError(t('We could not find “{0}”.', tq));
      setRoute({ from, to });
    } catch {
      if (id === reqId.current) setError(t('Searching other places needs an internet connection. Pick a city from the list instead.'));
    } finally {
      if (id === reqId.current) setBusy(false);
    }
  }

  // First paint.
  useEffect(() => { go(label(startFrom), startFrom, startTo ? label(startTo) : '', startTo); /* eslint-disable-next-line */ }, []);

  // Follow changes made elsewhere (flight search, destination popup).
  const seen = useRef(shared.nonce);
  useEffect(() => {
    if (shared.nonce === seen.current) return;
    seen.current = shared.nonce;
    const f = shared.from ? airportByCode(shared.from) : fromPicked;
    const to = shared.to ? airportByCode(shared.to) : toPicked;
    if (!f) return;
    setFromPicked(f); setFromQuery(label(f));
    setToPicked(to); setToQuery(to ? label(to) : '');
    go(label(f), f, to ? label(to) : '', to);
    /* eslint-disable-next-line */
  }, [shared.nonce]);

  function pickTo(a) {
    const q = label(a);
    setToPicked(a); setToQuery(q);
    go(fromQuery, fromPicked, q, a);
  }

  function swap() {
    if (!toQuery.trim()) return;
    setFromQuery(toQuery); setFromPicked(toPicked);
    setToQuery(fromQuery); setToPicked(fromPicked);
    go(toQuery, toPicked, fromQuery, fromPicked);
  }

  const submit = () => go(fromQuery, fromPicked, toQuery, toPicked);

  // Numbers for the result card.
  const info = useMemo(() => {
    if (!route || !route.to) return null;
    const km = distanceKm(route.from, route.to);
    return { km, mins: flightMinutes(km), arc: greatCircle(route.from, route.to), offset: tzOffset(route.from, route.to) };
  }, [route]);
  const same = info && info.km < 25;

  const nameOf = (p) => (p.code ? `${t(p.name)} (${p.code})` : p.name);
  const fromLabel = route ? nameOf(route.from) : '';
  const toLabel = route && route.to ? nameOf(route.to) : '';
  const timeText = info && !same ? `≈ ${formatDuration(info.mins)}` : '';

  function goToFlights() {
    const el = document.getElementById('flights');
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  }

  return (
    <section className="map-section" id="map" aria-labelledby="map-title">
      <div ref={headerRef} className={`destinations__header reveal ${headerVisible ? 'reveal--visible' : ''}`}>
        <div>
          <span className="label-eyebrow">{t('03 / Route map')}</span>
          <h2 className="destinations__title" id="map-title">
            {t('See the route.')}<br /><em>{t('Know the time.')}</em>
          </h2>
        </div>
        <p className="destinations__subtitle">{t('Search a destination to see it on the map and how long the flight takes.')}</p>
      </div>

      <div className="map-card">
        <div className="map-modal__head">
          <form className="map-search" onSubmit={(e) => { e.preventDefault(); submit(); }}>
            <div className="map-field">
              <CityAutocomplete
                label={t('From')}
                value={fromQuery}
                onChange={(v) => { setFromQuery(v); setFromPicked(null); }}
                onSelect={(a) => { const q = label(a); setFromQuery(q); setFromPicked(a); go(q, a, toQuery, toPicked); }}
                placeholder={label(airportByCode(HOME_CODE))}
                onSubmit={submit}
                emptyText={t('No airport match. Press Enter to search the map for this place.')}
              />
            </div>
            <button type="button" className="map-swap" onClick={swap} aria-label={t('Swap airports')}><ArrowLeftRight size={15} /></button>
            <div className="map-field">
              <CityAutocomplete
                label={t('To')}
                value={toQuery}
                onChange={(v) => { setToQuery(v); setToPicked(null); }}
                onSelect={pickTo}
                placeholder={t('Search any city or place')}
                onSubmit={submit}
                emptyText={t('No airport match. Press Enter to search the map for this place.')}
              />
            </div>
            <button type="submit" className="btn-primary map-search__go" disabled={busy}>
              <Search size={14} /> {busy ? t('Searching…') : t('Show on map')}
            </button>
          </form>
          {error && <p className="map-modal__error" role="alert">{error}</p>}
        </div>

        <div className="map-modal__body">
          <div className="map-modal__map">
            <RouteMap
              from={route?.from}
              to={route?.to}
              arc={same ? null : info?.arc}
              fromLabel={fromLabel}
              toLabel={toLabel}
              timeText={timeText}
            />
            {!route?.to && <div className="map-modal__hint">{t('Pick a destination to draw the route.')}</div>}
          </div>

          <aside className="map-side">
            {info && !same ? (
              <div className="map-result">
                <div className="map-result__route">
                  <span>{fromLabel}</span><Plane size={14} className="icon-ice" /><span>{toLabel}</span>
                </div>
                <div className="map-result__time"><Clock size={18} className="icon-ice" /> {formatDuration(info.mins)}</div>
                <div className="map-result__caption">{t('Estimated non-stop flight time')}</div>
                <dl className="map-result__facts">
                  <div><dt><Route size={13} /> {t('Distance')}</dt><dd>{Math.round(info.km).toLocaleString()} km</dd></div>
                  {info.offset !== null && (
                    <div>
                      <dt><Clock size={13} /> {t('Time difference')}</dt>
                      <dd>
                        {info.offset === 0
                          ? t('Same time zone')
                          : info.offset > 0
                            ? t('{0} ahead', formatOffset(info.offset))
                            : t('{0} behind', formatOffset(info.offset))}
                      </dd>
                    </div>
                  )}
                </dl>
                <p className="map-result__note">{t('An estimate from the straight-line distance. Real flights vary with the route, winds and layovers.')}</p>
                <div className="map-result__actions">
                  <button type="button" className="btn-primary" onClick={goToFlights}>{t('Search Flights')}</button>
                </div>
              </div>
            ) : (
              <div className="map-result map-result--empty">
                {same ? t('Those two places are the same. Choose a different destination.') : t('Your flight time will appear here once you pick a destination.')}
              </div>
            )}
          </aside>
        </div>
      </div>
    </section>
  );
}

// Leaflet + OpenStreetMap tiles. Free, no API key.
function RouteMap({ from, to, arc, fromLabel, toLabel, timeText }) {
  const elRef = useRef(null);
  const mapRef = useRef(null);
  const layerRef = useRef(null);

  useEffect(() => {
    const map = L.map(elRef.current, { zoomControl: true, worldCopyJump: false, minZoom: 2 }).setView([22, 40], 2);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
    }).addTo(map);
    layerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;
    // The modal animates in, so re-measure once it settles and whenever it resizes.
    const ro = new ResizeObserver(() => map.invalidateSize());
    ro.observe(elRef.current);
    return () => { ro.disconnect(); map.remove(); mapRef.current = null; };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();
    if (!from) return;

    const text = (s, cls) => { const el = document.createElement('span'); el.className = cls; el.textContent = s; return el; };
    const pin = (lat, lon, kind, name) =>
      L.marker([lat, lon], { icon: L.divIcon({ className: `map-pin map-pin--${kind}`, iconSize: [18, 18], iconAnchor: [9, 9] }), keyboard: false })
        .bindTooltip(text(name, 'map-tip__text'), { permanent: true, direction: 'top', offset: [0, -10], className: 'map-tip' })
        .addTo(layer);

    pin(from.lat, from.lon, 'from', fromLabel);

    if (!to || !arc) {
      map.setView([from.lat, from.lon], to ? 6 : 4, { animate: true });
      if (to) pin(to.lat, to.lon, 'to', toLabel);
      return;
    }

    L.polyline(arc, { color: '#2b8fb0', weight: 3, opacity: 0.9, dashArray: '8 8' }).addTo(layer);
    const end = arc[arc.length - 1];
    pin(end[0], end[1], 'to', toLabel);

    const mid = arc[Math.floor(arc.length / 2)];
    L.marker(mid, {
      interactive: false,
      keyboard: false,
      icon: L.divIcon({ className: 'map-time-wrap', html: text(timeText, 'map-time'), iconSize: [0, 0] }),
    }).addTo(layer);

    map.fitBounds(L.latLngBounds(arc), { padding: [70, 70], maxZoom: 6, animate: true });
  }, [from, to, arc, fromLabel, toLabel, timeText]);

  return <div ref={elRef} className="map-modal__canvas" />;
}
