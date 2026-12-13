import React, { useEffect, useMemo, useState } from 'react';
import { Clock, Download, Pencil, Plus, Trash2, Users } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatINR, formatDate, toDateInput, addDays } from '../../lib/utils';
import { downloadCSV, fullName, goAdmin } from '../../lib/admin';
import { Card, ConfirmDialog, DataTable, Field, Modal, PageHeader, Pill, SearchBox, Select } from '../ui';

const blank = () => ({ flightNo: '', from: '', to: '', departDate: toDateInput(addDays(new Date(), 7)), departTime: '09:00', arriveTime: '12:00', duration: '', economyPrice: '', businessPrice: '' });

export default function FlightsPage({ mode }) {
  const app = useApp();
  const { flights, bookings } = app;
  const [q, setQ] = useState('');
  const [date, setDate] = useState('');
  const [form, setForm] = useState(null); // { id?, data }
  const [statusFlight, setStatusFlight] = useState(null);
  const [manifestFlight, setManifestFlight] = useState(null);
  const [del, setDel] = useState(null);

  // /admin/flights/new (used by the Overview quick action) opens the create form.
  useEffect(() => {
    if (mode === 'new') { setForm({ data: blank() }); goAdmin('flights'); }
  }, [mode]);

  const live = useMemo(() => {
    const c = {};
    bookings.forEach((b) => { if (b.status === 'Confirmed') c[b.flightId] = (c[b.flightId] || 0) + 1; });
    return c;
  }, [bookings]);

  const rows = useMemo(() => {
    const n = q.trim().toLowerCase();
    return flights.filter((f) => {
      if (date && f.departDate !== date) return false;
      if (!n) return true;
      return `${f.flightNo} ${f.from} ${f.to} ${f.fromCity} ${f.toCity}`.toLowerCase().includes(n);
    });
  }, [flights, q, date]);

  const columns = [
    { key: 'flightNo', label: 'Flight', sortable: true, render: (f) => {
      const st = f.status || (f.delayed ? 'Delayed' : 'On Time');
      const tone = st === 'Cancelled' ? 'danger' : st === 'Delayed' ? 'warn' : st === 'Boarding' ? 'info' : 'ok';
      return (
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
          <b>{f.flightNo}</b>
          <Pill tone={tone}>{st === 'Delayed' ? `Delayed +${f.delayMinutes || 60}m` : st}</Pill>
        </div>
      );
    } },
    { key: 'route', label: 'Route', sortable: true, sortValue: (f) => `${f.from}${f.to}`, render: (f) => (<div className="adm-cell-user"><b>{f.from} → {f.to}</b><small>{f.fromCity} to {f.toCity}</small></div>) },
    { key: 'departDate', label: 'Departs', sortable: true, render: (f) => `${formatDate(f.departDate)} · ${f.departTime}` },
    { key: 'economyPrice', label: 'Economy', sortable: true, render: (f) => formatINR(f.economyPrice) },
    { key: 'businessPrice', label: 'Business', sortable: true, render: (f) => formatINR(f.businessPrice) },
    { key: 'seats', label: 'Seats sold', sortable: true, sortValue: (f) => f.seatsBooked.length, render: (f) => <Pill tone={live[f.id] ? 'info' : 'neutral'}>{f.seatsBooked.length}</Pill> },
    {
      key: 'actions', label: 'Actions', render: (f) => (
        <div className="adm-actions">
          <button className="adm-icon-btn" onClick={() => setManifestFlight(f)} aria-label={`Manifest ${f.flightNo}`} title="Passenger manifest"><Users size={15} /></button>
          <button className="adm-icon-btn" onClick={() => setStatusFlight(f)} aria-label={`Status ${f.flightNo}`} title="Flight status / delay"><Clock size={15} /></button>
          <button className="adm-icon-btn" onClick={() => setForm({ id: f.id, data: { ...f } })} aria-label={`Edit ${f.flightNo}`} title="Edit"><Pencil size={15} /></button>
          <button className="adm-icon-btn adm-icon-btn--danger" onClick={() => setDel(f)} aria-label={`Delete ${f.flightNo}`} title="Delete"><Trash2 size={15} /></button>
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Flights"
        subtitle={`${flights.length.toLocaleString('en-IN')} scheduled flights`}
        actions={<button className="adm-btn adm-btn--primary" onClick={() => setForm({ data: blank() })}><Plus size={15} /> Add flight</button>}
      />
      <Card>
        <div className="adm-toolbar">
          <SearchBox value={q} onChange={setQ} placeholder="Search flight no., airport or city" />
          <label className="adm-date"><span>Date</span><input type="date" className="adm-select" value={date} onChange={(e) => setDate(e.target.value)} /></label>
          {(q || date) && <button className="adm-btn" onClick={() => { setQ(''); setDate(''); }}>Clear</button>}
        </div>
        <DataTable columns={columns} rows={rows} defaultSort={{ key: 'departDate', dir: 'asc' }} emptyTitle="No flights found" emptyText={flights.length ? 'Try a different search or date.' : 'Add your first flight to start taking bookings.'} />
      </Card>

      {form && <FlightForm initial={form} onClose={() => setForm(null)} />}
      {statusFlight && <FlightStatusModal flight={statusFlight} onClose={() => setStatusFlight(null)} />}
      {manifestFlight && <ManifestModal flight={manifestFlight} onClose={() => setManifestFlight(null)} />}
      {del && (
        <ConfirmDialog
          danger
          title="Delete flight?"
          message={`${del.flightNo} (${del.from} → ${del.to}, ${formatDate(del.departDate)}) will be removed. Flights with confirmed bookings can't be deleted.`}
          confirmLabel="Delete"
          onCancel={() => setDel(null)}
          onConfirm={async () => { const r = await app.adminDeleteFlight(del.id); app.notify(r.ok ? 'Flight deleted.' : r.message, r.ok ? 'ok' : 'error'); setDel(null); }}
        />
      )}
    </>
  );
}

function FlightForm({ initial, onClose }) {
  const app = useApp();
  const [d, setD] = useState(initial.data);
  const [error, setError] = useState('');
  const set = (k) => (e) => setD((x) => ({ ...x, [k]: e.target.value }));

  async function save(e) {
    e.preventDefault();
    const r = await app.adminSaveFlight(d, initial.id);
    if (!r.ok) return setError(r.message);
    app.notify(initial.id ? 'Flight updated.' : 'Flight created.');
    onClose();
  }

  return (
    <Modal
      title={initial.id ? `Edit ${initial.data.flightNo}` : 'Add flight'}
      size="lg"
      onClose={onClose}
      footer={(<><button className="adm-btn" onClick={onClose}>Cancel</button><button className="adm-btn adm-btn--primary" onClick={save}>{initial.id ? 'Save changes' : 'Create flight'}</button></>)}
    >
      <form onSubmit={save} noValidate>
        <div className="adm-grid-3">
          <Field label="Flight no."><input className="field-input" value={d.flightNo} onChange={set('flightNo')} placeholder="SL 101" /></Field>
          <Field label="From (code)"><input className="field-input" value={d.from} onChange={set('from')} placeholder="DEL" maxLength={3} /></Field>
          <Field label="To (code)"><input className="field-input" value={d.to} onChange={set('to')} placeholder="BOM" maxLength={3} /></Field>
          <Field label="Date"><input className="field-input" type="date" value={d.departDate} onChange={set('departDate')} /></Field>
          <Field label="Departs"><input className="field-input" type="time" value={d.departTime} onChange={set('departTime')} /></Field>
          <Field label="Arrives"><input className="field-input" type="time" value={d.arriveTime} onChange={set('arriveTime')} /></Field>
          <Field label="Duration"><input className="field-input" value={d.duration} onChange={set('duration')} placeholder="2h 10m" /></Field>
          <Field label="Economy (₹)"><input className="field-input" type="number" min="1" value={d.economyPrice} onChange={set('economyPrice')} /></Field>
          <Field label="Business (₹)"><input className="field-input" type="number" min="1" value={d.businessPrice} onChange={set('businessPrice')} /></Field>
        </div>
        {error && <div className="form-error" role="alert">{error}</div>}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

function FlightStatusModal({ flight, onClose }) {
  const app = useApp();
  const [status, setStatus] = useState(flight.status || (flight.delayed ? 'Delayed' : 'On Time'));
  const [minutes, setMinutes] = useState(flight.delayMinutes || 60);
  const [reason, setReason] = useState(flight.delayReason || 'Operational delay');

  async function submit(e) {
    e.preventDefault();
    const r = await app.adminSetFlightStatus(flight.id, { status, delayMinutes: minutes, delayReason: reason });
    if (!r.ok) {
      app.notify(r.message, 'error');
      return;
    }
    if (status === 'Delayed') {
      app.notify(`Flight ${flight.flightNo} marked Delayed. +100 pts awarded to ${r.rewardedCount} registered passenger(s).`);
    } else if (status === 'Cancelled') {
      app.notify(`Flight ${flight.flightNo} cancelled. ${r.cancelledCount} booking(s) refunded 100%.`);
    } else {
      app.notify(`Flight ${flight.flightNo} status updated to ${status}.`);
    }
    onClose();
  }

  return (
    <Modal
      title={`${flight.flightNo} · Flight Status`}
      onClose={onClose}
      footer={(
        <>
          <button className="adm-btn" onClick={onClose}>Cancel</button>
          <button className="adm-btn adm-btn--primary" onClick={submit}>Update Status</button>
        </>
      )}
    >
      <form onSubmit={submit} noValidate>
        <p className="adm-muted" style={{ marginBottom: '12px' }}>
          {flight.from} → {flight.to} · {formatDate(flight.departDate)} {flight.departTime}
        </p>
        <Field label="Flight Status">
          <Select
            label="Flight Status"
            value={status}
            onChange={setStatus}
            options={[
              { value: 'On Time', label: 'On Time' },
              { value: 'Boarding', label: 'Boarding' },
              { value: 'Delayed', label: 'Delayed (+100 free pts to passengers)' },
              { value: 'Cancelled', label: 'Cancelled (100% refund & return points)' },
            ]}
          />
        </Field>
        {status === 'Delayed' && (
          <div className="adm-grid-2" style={{ marginTop: '12px' }}>
            <Field label="Delay (minutes)">
              <input className="field-input" type="number" min="15" max="1440" value={minutes} onChange={(e) => setMinutes(e.target.value)} />
            </Field>
            <Field label="Reason">
              <input className="field-input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Weather / Operational delay" />
            </Field>
          </div>
        )}
        {status === 'Cancelled' && (
          <p className="adm-note" style={{ marginTop: '12px' }}>
            Cancelling this flight will automatically cancel all confirmed bookings, refund 100%, release seats, and return points/vouchers.
          </p>
        )}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

function ManifestModal({ flight, onClose }) {
  const app = useApp();
  const usersById = useMemo(() => Object.fromEntries(app.users.map((u) => [u.id, u])), [app.users]);
  const confirmed = useMemo(
    () => app.bookings.filter((b) => b.flightId === flight.id && b.status === 'Confirmed'),
    [app.bookings, flight.id]
  );

  function exportManifest() {
    downloadCSV(
      `manifest-${flight.flightNo.replace(/\s+/g, '')}-${flight.departDate}.csv`,
      ['PNR', 'Class', 'Seats', 'Passengers', 'Member ID', 'Passport / ID', 'Meal Preference', 'Contact Email', 'Contact Phone'],
      confirmed.map((b) => {
        const u = b.userId ? usersById[b.userId] : null;
        const tp = u?.travelProfile || {};
        return [
          b.pnr,
          b.cls,
          b.seats.join(', '),
          (b.passengers || []).map((p) => `${p.name} (${p.age})`).join('; '),
          u?.memberId || 'Guest',
          tp.passportNumber || '—',
          tp.mealPreference || 'Standard',
          b.contact?.email || '',
          b.contact?.phone || '',
        ];
      })
    );
  }

  return (
    <Modal
      title={`Passenger Manifest · ${flight.flightNo}`}
      size="lg"
      onClose={onClose}
      footer={(
        <>
          {confirmed.length > 0 && (
            <button className="adm-btn" onClick={exportManifest}><Download size={14} /> Export Manifest CSV</button>
          )}
          <button className="adm-btn adm-btn--primary" onClick={onClose}>Close</button>
        </>
      )}
    >
      <p className="adm-muted" style={{ marginBottom: '12px' }}>
        {flight.from} → {flight.to} · {formatDate(flight.departDate)} {flight.departTime} · <b>{flight.seatsBooked.length}/32</b> seats booked ({confirmed.length} confirmed booking{confirmed.length === 1 ? '' : 's'})
      </p>
      {confirmed.length === 0 ? (
        <p className="adm-muted">No confirmed passengers on this flight yet.</p>
      ) : (
        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead>
              <tr>
                <th>PNR</th>
                <th>Passengers</th>
                <th>Seats</th>
                <th>Member / Passport</th>
                <th>Meal</th>
                <th>Contact</th>
              </tr>
            </thead>
            <tbody>
              {confirmed.map((b) => {
                const u = b.userId ? usersById[b.userId] : null;
                const tp = u?.travelProfile || {};
                return (
                  <tr key={b.id}>
                    <td><b>{b.pnr}</b><br /><small>{b.cls}</small></td>
                    <td>{(b.passengers || []).map((p) => `${p.name} (${p.age})`).join(', ')}</td>
                    <td><Pill tone="info">{b.seats.join(', ')}</Pill></td>
                    <td>{u ? fullName(u) : 'Guest'}<br /><small>{u?.memberId || '—'} · {tp.passportNumber || 'No ID'}</small></td>
                    <td>{tp.mealPreference || 'Standard'}</td>
                    <td>{b.contact?.email}<br /><small>{b.contact?.phone}</small></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Modal>
  );
}
