import React, { lazy, Suspense, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowRight, Award, ChevronDown, LayoutDashboard, LogOut, Menu, Plane, Ticket, UserCheck, UserRound, X } from 'lucide-react';
import { AppProvider, useApp } from './context/AppContext';
import CinematicHero from './components/CinematicHero';
import FlightSearch from './components/FlightSearch';
import Destinations from './components/Destinations';
import WhySkyLink from './components/WhySkyLink';
import Footer from './components/Footer';
import AuthModal from './components/AuthModal';
import EnquiryModal from './components/EnquiryModal';
import AdminApp from './admin/AdminApp';
import WeatherSection from './components/WeatherSection';
const MapSection = lazy(() => import('./components/MapSection')); // Leaflet loads in its own chunk
import FaqSection from './components/FaqSection';
import ErrorBoundary from './components/ErrorBoundary';
import { TermsPage, PrivacyPage, RefundsPage, ContactPage, NotFoundPage } from './components/InfoPages';
import { BookingsPage, MilestonesPage, TravelProfilePage } from './components/AccountPage';
import { isAdmin } from './lib/admin';
import { LangProvider, LanguageSwitch, useLang } from './i18n';
import './styles.css';

const navLinks = [
  { href: '#flights', label: 'Flights' },
  { href: '#destinations', label: 'Destinations' },
  { href: '#map', label: 'Map' },
  { href: '#weather', label: 'Weather' },
  { href: '#experience', label: 'Experience' },
]; // labels are translated where rendered

function Nav({ menu, setMenu }) {
  const app = useApp();
  const { t } = useLang();
  const [accountOpen, setAccountOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const user = app.currentUser;

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <header className={`site-header ${scrolled ? 'site-header--scrolled' : ''}`}>
      <a className="site-header__brand" href="#">
        <Plane size={17} className="icon-ice" />
        SkyLink
      </a>

      <nav className="site-nav">
        {navLinks.map((l) => (
          <a key={l.href} href={l.href} className="site-nav__link">
            {t(l.label)}
          </a>
        ))}
        {!isAdmin(user) && (
          <button className="site-nav__button" onClick={() => app.setEnquiryOpen(true)}>
            {t('Track Booking')}
          </button>
        )}
        <a href="#footer" className="site-nav__link">{t('Support')}</a>
        {!user && <a href="#/admin" className="site-nav__link">{t('Admin Login')}</a>}
      </nav>

      <div className="site-header__actions">
        <LanguageSwitch />
        {user ? (
          <div className="account-menu">
            <button
              className="account-trigger"
              onClick={() => setAccountOpen((v) => !v)}
            >
              <UserRound size={15} className="icon-ice" /> {user.firstName} <ChevronDown size={13} className={`account-trigger__chevron ${accountOpen ? 'account-trigger__chevron--open' : ''}`} />
            </button>
            <AccountDropdown open={accountOpen}>
              {!isAdmin(user) && (
                <>
                  <DropdownItem icon={<Ticket size={14} />} onClick={() => { window.location.hash = '#/bookings'; setAccountOpen(false); }}>{t('My Bookings')}</DropdownItem>
                  <DropdownItem icon={<Award size={14} />} onClick={() => { window.location.hash = '#/milestones'; setAccountOpen(false); }}>{t('Rewards & Milestones')}</DropdownItem>
                </>
              )}
              <DropdownItem icon={<UserCheck size={14} />} onClick={() => { window.location.hash = '#/profile'; setAccountOpen(false); }}>{t('My Profile')}</DropdownItem>
              {!isAdmin(user) && (
                <DropdownItem icon={<Ticket size={14} />} onClick={() => { app.setEnquiryOpen(true); setAccountOpen(false); }}>{t('Track / Cancel by PNR')}</DropdownItem>
              )}
              {isAdmin(user) && (
                <DropdownItem icon={<LayoutDashboard size={14} />} onClick={() => { window.location.hash = '#/admin'; setAccountOpen(false); }}>{t('Admin Dashboard')}</DropdownItem>
              )}
              <DropdownItem icon={<LogOut size={14} />} onClick={() => { app.logout(); setAccountOpen(false); }}>{t('Logout')}</DropdownItem>
            </AccountDropdown>
          </div>
        ) : (
          <button
            className="signin-btn"
            onClick={() => app.setAuthModal('signin')}
          >
            <UserRound size={15} /> {t('Sign In')}
          </button>
        )}

        <a
          href="#flights"
          className="book-cta"
          onClick={() => setMenu(false)}
        >
          {t(isAdmin(user) ? 'View Flights' : 'Book a Flight')} <ArrowRight size={14} />
        </a>

        <button
          className="menu-toggle"
          onClick={() => setMenu(!menu)}
          aria-label={t('Menu')}
        >
          {menu ? <X /> : <Menu />}
        </button>
      </div>

      {menu && (
        <nav className="mobile-nav anim-drop-in">
          {navLinks.map((l) => (
            <a key={l.href} href={l.href} className="mobile-nav__link" onClick={() => setMenu(false)}>
              {t(l.label)}
            </a>
          ))}
          {!isAdmin(user) && (
            <button className="mobile-nav__link" onClick={() => { app.setEnquiryOpen(true); setMenu(false); }}>
              {t('Track Booking')}
            </button>
          )}
          <a href="#footer" className="mobile-nav__link" onClick={() => setMenu(false)}>{t('Support')}</a>
          {!user && <a href="#/admin" className="mobile-nav__link" onClick={() => setMenu(false)}>{t('Admin Login')}</a>}
          <LanguageSwitch className="lang-switch--mobile" />
          <div className="mobile-nav__divider" />
          {user ? (
            <>
              {!isAdmin(user) && (
                <>
                  <button className="mobile-nav__link" onClick={() => { window.location.hash = '#/bookings'; setMenu(false); }}>{t('My Bookings')}</button>
                  <button className="mobile-nav__link" onClick={() => { window.location.hash = '#/milestones'; setMenu(false); }}>{t('Rewards & Milestones')}</button>
                </>
              )}
              <button className="mobile-nav__link" onClick={() => { window.location.hash = '#/profile'; setMenu(false); }}>{t('My Profile')}</button>
              {isAdmin(user) && (
                <button className="mobile-nav__link" onClick={() => { window.location.hash = '#/admin'; setMenu(false); }}>{t('Admin Dashboard')}</button>
              )}
              <button className="mobile-nav__link" onClick={() => { app.logout(); setMenu(false); }}>{t('Logout')}</button>
            </>
          ) : (
            <button className="mobile-nav__link" onClick={() => { app.setAuthModal('signin'); setMenu(false); }}>{t('Sign In')}</button>
          )}
        </nav>
      )}
    </header>
  );
}

function AccountDropdown({ open, children }) {
  if (!open) return null;
  return (
    <div className="glass account-dropdown anim-drop-in">
      {children}
    </div>
  );
}

function DropdownItem({ icon, onClick, children }) {
  return (
    <button
      className="dropdown-item"
      onClick={onClick}
    >
      {icon} {children}
    </button>
  );
}

function Toast() {
  const app = useApp();
  const { t } = useLang();
  const [shown, setShown] = useState(null);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (app.toast) {
      setShown(app.toast);
      setLeaving(false);
    } else if (shown) {
      setLeaving(true);
      const t = setTimeout(() => setShown(null), 250);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [app.toast]);

  if (!shown) return null;
  return (
    <div key={shown.key} className={`glass toast ${leaving ? 'anim-toast-out' : 'anim-toast-in'}`}>
      {t(shown.message)}
    </div>
  );
}



function App() {
  const { t } = useLang();
  const [menu, setMenu] = useState(false);
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main">{t('Skip to content')}</a>
      <Nav menu={menu} setMenu={setMenu} />
      <main id="main">
        <CinematicHero />
        <FlightSearch />
        <Destinations />
        <Suspense fallback={<section className="map-section" id="map" aria-hidden="true" />}>
          <MapSection />
        </Suspense>
        <WeatherSection />
        <WhySkyLink />
        <FaqSection />
      </main>
      <Footer />
      <AuthModal />
      <EnquiryModal />
      <Toast />
    </div>
  );
}

// Hash routing: "#/admin/..." opens the admin area, anything else is the public site.
function Root() {
  const [hash, setHash] = useState(window.location.hash);
  useEffect(() => {
    const onChange = () => setHash(window.location.hash);
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  const m = hash.match(/^#\/admin(?:\/(.*))?$/);
  if (m) return <AdminApp segments={(m[1] || '').split('/').filter(Boolean)} />;

  // Other "#/page" routes are information pages; unknown ones show the 404 screen.
  const pages = {
    '#/terms': TermsPage,
    '#/privacy': PrivacyPage,
    '#/refunds': RefundsPage,
    '#/contact': ContactPage,
    '#/bookings': BookingsPage,
    '#/milestones': MilestonesPage,
    '#/profile': TravelProfilePage,
    '#/account': BookingsPage,
  };
  if (hash.startsWith('#/')) {
    const Page = pages[hash.replace(/\/+$/, '')] || NotFoundPage;
    return <Page />;
  }
  return <App />;
}

createRoot(document.getElementById('root')).render(
  <ErrorBoundary>
    <LangProvider>
      <AppProvider>
        <Root />
      </AppProvider>
    </LangProvider>
  </ErrorBoundary>
);
