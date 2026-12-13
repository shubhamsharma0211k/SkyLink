import React, { useMemo, useState } from 'react';
import { X, ArmchairIcon, CreditCard, CheckCircle2, ArrowRight, ArrowLeft } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { isAdmin } from '../lib/admin';
import { buildSeatLayout, fareFor, formatINR, formatDate } from '../lib/utils';
import { useT } from '../i18n';

const STEPS = ['Seats', 'Passengers', 'Payment', 'Confirmation'];

function isFutureCardExpiry(expiry) {
  const m = String(expiry || '').trim().match(/^(\d{2})\/(\d{2})$/);
  if (!m) return false;
  const month = Number(m[1]);
  const year = 2000 + Number(m[2]);
  if (month < 1 || month > 12) return false;
  const now = new Date();
  const curYear = now.getFullYear();
  const curMonth = now.getMonth() + 1;
  return year > curYear || (year === curYear && month > curMonth);
}

function ageFromDob(dob) {
  if (!dob) return '';
  const birth = new Date(dob);
  if (isNaN(birth)) return '';
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  const m = today.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) age -= 1;
  return age > 0 ? String(age) : '';
}

export default function BookingModal({ flight, cls, extraLegs = [], passengerCount, onClose }) {
  const app = useApp();
  const t = useT();
  if (isAdmin(app.currentUser)) {
    return (
      <div className="modal-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
        <div className="glass modal modal--sm anim-pop-in">
          <div className="modal__body">
            <button className="modal__close" onClick={onClose} aria-label={t('Close')}><X size={18} /></button>
            <h3 className="modal__title">{t('Booking Restricted')}</h3>
            <p className="modal__subtitle">{t('Admin accounts can view flights but cannot book flights.')}</p>
            <button className="btn-primary" onClick={onClose}>{t('Close')}</button>
          </div>
        </div>
      </div>
    );
  }
  const legs = useMemo(() => [{ flight, cls }, ...extraLegs], [flight, cls, extraLegs]);
  const isMulti = legs.length > 1;
  const [stepIdx, setStepIdx] = useState(0);
  const [activeLegIdx, setActiveLegIdx] = useState(0);
  const [seatsByLeg, setSeatsByLeg] = useState(() => legs.map(() => []));
  const [passengers, setPassengers] = useState(() => {
    const u = app.currentUser;
    const full = u ? `${u.firstName || ''} ${u.lastName || ''}`.trim() : '';
    const age = u ? ageFromDob(u.dob) : '';
    return Array.from({ length: passengerCount }, (_, i) => (i === 0 ? { name: full, age } : { name: '', age: '' }));
  });
  const [contact, setContact] = useState({ email: app.currentUser?.email || '', phone: app.currentUser?.phone || '' });
  const [card, setCard] = useState({ name: '', number: '', expiry: '', cvv: '' });
  const [selectedVoucherId, setSelectedVoucherId] = useState('');
  const [error, setError] = useState('');
  const [confirmedBookings, setConfirmedBookings] = useState([]);

  const availableVouchers = (app.currentUser?.vouchers || []).filter((v) => !v.used && v.maxAmount > 0);
  const selectedVoucher = availableVouchers.find((v) => v.id === selectedVoucherId) || null;
  const legTotals = legs.map((l) => fareFor(l.flight, l.cls) * passengerCount);
  const total = legTotals.reduce((s, n) => s + n, 0);
  const voucherDiscount = selectedVoucher ? Math.min(total, selectedVoucher.maxAmount) : 0;
  const payableTotal = Math.max(0, total - voucherDiscount);
  const currentLeg = legs[activeLegIdx] || legs[0];
  const seats = seatsByLeg[activeLegIdx] || [];

  function toggleSeat(seat) {
    if (currentLeg.flight.seatsBooked.includes(seat.id)) return;
    if (seat.cls !== currentLeg.cls) return;
    setSeatsByLeg((prev) => prev.map((arr, idx) => {
      if (idx !== activeLegIdx) return arr;
      if (arr.includes(seat.id)) return arr.filter((s) => s !== seat.id);
      if (arr.length >= passengerCount) return arr;
      return [...arr, seat.id];
    }));
  }

  async function goNext() {
    setError('');
    if (stepIdx === 0) {
      const missingIdx = seatsByLeg.findIndex((s) => s.length !== passengerCount);
      if (missingIdx !== -1) {
        setActiveLegIdx(missingIdx);
        return setError(t('Please select {0} seat(s) for Flight {1} ({2} chosen).', passengerCount, missingIdx + 1, seatsByLeg[missingIdx].length));
      }
    }
    if (stepIdx === 1) {
      if (passengers.some((p) => !p.name.trim() || !p.age)) return setError(t('Please enter name and age for every passenger.'));
      if (!contact.email || !contact.phone) return setError(t('Please provide a contact email and phone number.'));
    }
    if (stepIdx === 2) {
      if (payableTotal > 0) {
        if (!card.name || card.number.replace(/\s/g, '').length < 12 || !card.expiry || card.cvv.length < 3) {
          return setError(t('Please enter valid card details to continue.'));
        }
        if (!isFutureCardExpiry(card.expiry)) {
          return setError(t('Card expiry date (MM/YY) must be later than the current month.'));
        }
      }
      const created = [];
      for (let i = 0; i < legs.length; i += 1) {
        const l = legs[i];
        const res = await app.createBooking({
          flightId: l.flight.id,
          departDate: l.flight.departDate,
          cls: l.cls,
          seats: seatsByLeg[i],
          passengers,
          contact,
          amount: legTotals[i],
          voucherId: i === 0 ? (selectedVoucher?.id || null) : null,
        });
        if (!res.ok) return setError(t(res.message));
        created.push({ booking: res.booking, flight: l.flight });
      }
      setConfirmedBookings(created);
      app.notify(
        created.length > 1
          ? t('{0} flights booked — PNRs: {1}', created.length, created.map((c) => c.booking.pnr).join(', '))
          : t('Booking confirmed — PNR {0}', created[0].booking.pnr)
      );
    }
    setStepIdx((i) => Math.min(i + 1, STEPS.length - 1));
  }

  function goBack() {
    setError('');
    setStepIdx((i) => Math.max(i - 1, 0));
  }

  return (
    <div className="modal-overlay" onMouseDown={(e) => e.target === e.currentTarget && stepIdx < 3 && onClose()}>
      <div className="glass modal modal--lg anim-pop-in">
        <button className="modal__close" onClick={onClose} aria-label={t('Close')}><X size={18} /></button>
        <div className="booking-header">
          <div className="label-eyebrow">
            {isMulti
              ? t('Multi-City Booking · {0} Flights', legs.length)
              : `${t('Book')} · ${flight.flightNo} · ${flight.from} → ${flight.to}`}
          </div>
          <div className="booking-steps">
            {STEPS.map((s, i) => (
              <span key={s} className={`booking-step ${i === stepIdx ? 'booking-step--active' : i < stepIdx ? 'booking-step--done' : ''}`}>
                {i + 1}. {t(s)}
              </span>
            ))}
          </div>
        </div>

        {stepIdx === 0 && (
          <>
            {isMulti && (
              <div className="auth-tabs" style={{ margin: '12px 28px 0', borderRadius: '10px', overflow: 'hidden' }}>
                {legs.map((l, idx) => (
                  <button
                    key={idx}
                    type="button"
                    className={`auth-tab ${activeLegIdx === idx ? 'auth-tab--active' : ''}`}
                    onClick={() => setActiveLegIdx(idx)}
                  >
                    {t('Flight {0}: {1} → {2}', idx + 1, l.flight.from, l.flight.to)} ({seatsByLeg[idx].length}/{passengerCount})
                  </button>
                ))}
              </div>
            )}
            <SeatStep flight={currentLeg.flight} seats={seats} toggleSeat={toggleSeat} passengerCount={passengerCount} cls={currentLeg.cls} />
          </>
        )}
        {stepIdx === 1 && (
          <PassengerStep
            passengers={passengers}
            setPassengers={setPassengers}
            contact={contact}
            setContact={setContact}
            seats={isMulti ? seatsByLeg.map((s, idx) => `F${idx + 1}: ${s.join(', ')}`) : seats}
          />
        )}
        {stepIdx === 2 && (
          <PaymentStep
            card={card}
            setCard={setCard}
            legs={legs}
            legTotals={legTotals}
            total={total}
            payableTotal={payableTotal}
            voucherDiscount={voucherDiscount}
            availableVouchers={availableVouchers}
            selectedVoucherId={selectedVoucherId}
            setSelectedVoucherId={setSelectedVoucherId}
            passengerCount={passengerCount}
          />
        )}
        {stepIdx === 3 && confirmedBookings.length > 0 && (
          <ConfirmStep confirmedBookings={confirmedBookings} onClose={onClose} />
        )}

        {error && <div className="form-error" style={{ margin: '16px 28px 0' }}>{error}</div>}

        {stepIdx < 3 && (
          <div className="modal-footer">
            <button className="btn-link btn-link--plain" onClick={stepIdx === 0 ? onClose : goBack}>
              <ArrowLeft size={13} className="modal-footer__back-icon" />{stepIdx === 0 ? t('Cancel') : t('Back')}
            </button>
            <div className="modal-footer__total">{t('Total')} <b>{formatINR(stepIdx === 2 ? payableTotal : total)}</b></div>
            <button className="btn-primary" onClick={goNext}>
              {stepIdx === 2 ? (payableTotal === 0 ? t('Confirm Free Booking') : t('Pay & Confirm')) : t('Continue')} <ArrowRight size={14} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function SeatStep({ flight, seats, toggleSeat, passengerCount, cls }) {
  const t = useT();
  const layout = useMemo(() => buildSeatLayout(), []);
  const rows = useMemo(() => [...new Set(layout.map((s) => s.row))], [layout]);
  return (
    <div className="booking-step-body">
      <p className="seat-step__intro"><ArmchairIcon size={14} className="icon-ice" />{t('Select {0} seat(s) for your {1} journey.', passengerCount, t(cls))}</p>
      <div className="seat-map">
        {rows.map((r) => (
          <div className="seat-row" key={r}>
            <span className="seat-row__label">{r}</span>
            {layout.filter((s) => s.row === r).map((s) => {
              const taken = flight.seatsBooked.includes(s.id);
              const selected = seats.includes(s.id);
              const wrongClass = s.cls !== cls;
              return (
                <button
                  type="button"
                  key={s.id}
                  disabled={taken || wrongClass}
                  onClick={() => toggleSeat(s)}
                  title={`${s.id} · ${t(s.cls)}${taken ? ` · ${t('booked')}` : wrongClass ? ` · ${t('not available for {0} booking', t(cls))}` : ''}`}
                  className={`seat-btn ${
                    taken
                      ? 'seat-btn--taken'
                      : wrongClass
                      ? 'seat-btn--wrong-class'
                      : selected
                      ? 'seat-btn--selected'
                      : s.cls === 'Business'
                      ? 'seat-btn--business'
                      : ''
                  }`}
                >{s.id}</button>
              );
            })}
          </div>
        ))}
      </div>
      <div className="seat-legend">
        <span className="seat-legend__item"><i className="seat-legend__swatch" />{t('Economy')}</span>
        <span className="seat-legend__item"><i className="seat-legend__swatch seat-legend__swatch--business" />{t('Business')}</span>
        <span className="seat-legend__item"><i className="seat-legend__swatch seat-legend__swatch--selected" />{t('Selected')}</span>
        <span className="seat-legend__item"><i className="seat-legend__swatch seat-legend__swatch--booked" />{t('Booked')}</span>
        <span className="seat-legend__item"><i className="seat-legend__swatch seat-legend__swatch--wrong-class" />{t('Not in your fare')}</span>
      </div>
    </div>
  );
}

function PassengerStep({ passengers, setPassengers, contact, setContact, seats }) {
  const t = useT();
  function update(i, key, val) {
    setPassengers((prev) => prev.map((p, idx) => (idx === i ? { ...p, [key]: val } : p)));
  }
  return (
    <div className="booking-step-body">
      <p className="passenger-step__intro">{t('Enter passenger details as they appear on ID. Seats:')} {seats.join(', ')}</p>
      <div className="passenger-form-list">
        {passengers.map((p, i) => (
          <div key={i}>
            <b className="passenger-form-item__title">{t('Passenger')} {i + 1} · {t('Seat')} {seats[i]}</b>
            <div className="form-grid-2">
              <label><span className="field-label">{t('Full Name')}</span><input value={p.name} onChange={(e) => update(i, 'name', e.target.value)} className="field-input" /></label>
              <label><span className="field-label">{t('Age')}</span><input type="number" min="0" max="120" value={p.age} onChange={(e) => update(i, 'age', e.target.value)} className="field-input" /></label>
            </div>
          </div>
        ))}
      </div>
      <div className="form-grid-2 form-grid-2--spaced">
        <label><span className="field-label">{t('Contact Email')}</span><input type="email" value={contact.email} onChange={(e) => setContact((c) => ({ ...c, email: e.target.value }))} className="field-input" /></label>
        <label><span className="field-label">{t('Contact Phone')}</span><input value={contact.phone} onChange={(e) => setContact((c) => ({ ...c, phone: e.target.value }))} className="field-input" /></label>
      </div>
    </div>
  );
}

function PaymentStep({ card, setCard, legs, legTotals, total, payableTotal, voucherDiscount, availableVouchers, selectedVoucherId, setSelectedVoucherId, passengerCount }) {
  const t = useT();
  return (
    <div className="payment-grid">
      <div className="fare-summary">
        <div className="label-eyebrow">{t('Fare Summary')}</div>
        {legs.map((l, idx) => (
          <div className="fare-summary__row" key={idx}>
            <span>{l.flight.flightNo} ({l.flight.from}→{l.flight.to}, {t(l.cls)} × {passengerCount})</span>
            <b>{formatINR(legTotals[idx])}</b>
          </div>
        ))}
        <div className="fare-summary__row"><span>{t('Taxes & fees')}</span><b>{t('Included')}</b></div>
        {availableVouchers.length > 0 && (
          <label style={{ display: 'block', margin: '10px 0' }}>
            <span className="field-label">{t('Apply Flight Voucher')}</span>
            <select className="field-input" value={selectedVoucherId} onChange={(e) => setSelectedVoucherId(e.target.value)}>
              <option value="">{t('No voucher')}</option>
              {availableVouchers.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.title} ({v.code} · {t('up to {0}', formatINR(v.maxAmount))})
                </option>
              ))}
            </select>
          </label>
        )}
        {voucherDiscount > 0 && (
          <div className="fare-summary__row" style={{ color: '#22c55e' }}><span>{t('Voucher discount')}</span><b>-{formatINR(voucherDiscount)}</b></div>
        )}
        <div className="fare-summary__total"><span>{t('Total payable')}</span><b>{formatINR(payableTotal)}</b></div>
      </div>
      <div>
        <div className="label-eyebrow card-form__label"><CreditCard size={13} />{t('Card Details')}</div>
        {payableTotal === 0 ? (
          <p className="card-form__note" style={{ color: '#22c55e', marginTop: '10px' }}>
            {t('Your Free Flight Voucher covers 100% of this booking. Click Confirm Free Booking below!')}
          </p>
        ) : (
          <>
            <div className="card-form-fields">
              <label><span className="field-label">{t('Name on Card')}</span><input value={card.name} onChange={(e) => setCard((c) => ({ ...c, name: e.target.value }))} className="field-input" /></label>
              <label><span className="field-label">{t('Card Number')}</span><input inputMode="numeric" maxLength={16} placeholder="4242424242424242" value={card.number} onChange={(e) => setCard((c) => ({ ...c, number: e.target.value.replace(/\D/g, '').slice(0, 16) }))} className="field-input" /></label>
              <div className="form-grid-2">
                <label><span className="field-label">{t('Expiry (MM/YY)')}</span><input placeholder="09/29" maxLength={5} value={card.expiry} onChange={(e) => setCard((c) => ({ ...c, expiry: e.target.value }))} className="field-input" /></label>
                <label><span className="field-label">{t('CVV')}</span><input inputMode="numeric" maxLength={4} placeholder="123" value={card.cvv} onChange={(e) => setCard((c) => ({ ...c, cvv: e.target.value }))} className="field-input" /></label>
              </div>
            </div>
            <p className="card-form__note">{t('This is a demo payment form — no real transaction is made.')}</p>
          </>
        )}
      </div>
    </div>
  );
}

function ConfirmStep({ confirmedBookings, onClose }) {
  const t = useT();
  const first = confirmedBookings[0];
  return (
    <div className="confirm-step">
      <CheckCircle2 size={40} className="icon-ice" />
      <h3 className="confirm-step__title">
        {confirmedBookings.length > 1 ? t('{0} Bookings confirmed', confirmedBookings.length) : t('Booking confirmed')}
      </h3>
      <p className="confirm-step__subtitle">{t('A confirmation has been sent to {0}.', first.booking.contact.email)}</p>
      {confirmedBookings.map(({ booking, flight }, idx) => (
        <div key={booking.id} style={{ width: '100%', marginTop: idx > 0 ? '14px' : '0' }}>
          <div className="confirm-step__pnr-box">
            <span className="confirm-step__pnr-label">
              {confirmedBookings.length > 1 ? `${t('Flight')} ${idx + 1} · ${t('PNR / Booking Reference')}` : t('PNR / Booking Reference')}
            </span>
            <b className="confirm-step__pnr">{booking.pnr}</b>
          </div>
          <div className="confirm-details">
            <div><small className="detail-item__label">{t('Flight')}</small><b className="detail-item__value">{flight.flightNo}</b></div>
            <div><small className="detail-item__label">{t('Route')}</small><b className="detail-item__value">{flight.from} → {flight.to}</b></div>
            <div><small className="detail-item__label">{t('Departs')}</small><b className="detail-item__value">{formatDate(flight.departDate)} · {flight.departTime}</b></div>
            <div><small className="detail-item__label">{t('Class')}</small><b className="detail-item__value">{t(booking.cls)}</b></div>
            <div><small className="detail-item__label">{t('Seats')}</small><b className="detail-item__value">{booking.seats.join(', ')}</b></div>
            <div><small className="detail-item__label">{t('Amount Paid')}</small><b className="detail-item__value">{formatINR(booking.amount)}</b></div>
          </div>
        </div>
      ))}
      <button className="btn-primary confirm-step__done" onClick={onClose}>{t('Done')}</button>
    </div>
  );
}
