// Tiny shared store so the flight search, destination popups and the map section can talk to
// each other without prop-drilling. `from` / `to` are airport codes. Every update bumps `nonce`.
import { useSyncExternalStore } from 'react';

let state = { from: null, to: null, nonce: 0 };
const subs = new Set();

export const getRoute = () => state;

export function setRoute(patch) {
  if ((patch.from === undefined || patch.from === state.from) && (patch.to === undefined || patch.to === state.to)) return;
  state = { ...state, ...patch, nonce: state.nonce + 1 };
  subs.forEach((fn) => fn());
}

const subscribe = (fn) => { subs.add(fn); return () => subs.delete(fn); };
export const useRoute = () => useSyncExternalStore(subscribe, getRoute);

export function scrollToMap() {
  const el = document.getElementById('map');
  if (el) el.scrollIntoView({ behavior: 'smooth' });
}
