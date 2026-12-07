import { useState, useEffect } from 'react';
import './App.css';

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:5001/api';
const DEFAULT_STATIONS = [
  { code: 'JP', name: 'Jaipur Jn' },
  { code: 'NDLS', name: 'New Delhi' },
  { code: 'AII', name: 'Ajmer Jn' },
  { code: 'ADI', name: 'Ahmedabad Jn' },
  { code: 'MMCT', name: 'Mumbai Central' },
  { code: 'KOTA', name: 'Kota Jn' },
  { code: 'BPL', name: 'Bhopal Jn' },
  { code: 'SBC', name: 'KSR Bengaluru' },
  { code: 'CNB', name: 'Kanpur Central' },
  { code: 'HWH', name: 'Howrah Jn' },
  { code: 'AWR', name: 'Alwar Jn' },
  { code: 'GGN', name: 'Gurugram' },
  { code: 'BRC', name: 'Vadodara Jn' },
  { code: 'UDZ', name: 'Udaipur City' },
];

function getTomorrowDate() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return d.toISOString().split('T')[0];
}

function App() {
  const [activeTab, setActiveTab] = useState('home');

  // Auth States
  const [user, setUser] = useState(() => {
    const saved = localStorage.getItem('railx_user');
    return saved ? JSON.parse(saved) : null;
  });
  const [token, setToken] = useState(() => localStorage.getItem('railx_token') || '');
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [isRegisterMode, setIsRegisterMode] = useState(true);
  const [authName, setAuthName] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authError, setAuthError] = useState('');

  // Search States
  const [stations, setStations] = useState(DEFAULT_STATIONS);
  const [fromCode, setFromCode] = useState('JP');
  const [toCode, setToCode] = useState('NDLS');
  const [isSwapping, setIsSwapping] = useState(false);
  const [date, setDate] = useState(getTomorrowDate());
  const [quota, setQuota] = useState('GENERAL');
  const [classFilter, setClassFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState('DEPARTURE');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [availableTrains, setAvailableTrains] = useState([]);
  const [hasSearched, setHasSearched] = useState(false);

  // Train Schedule Modal
  const [scheduleTrain, setScheduleTrain] = useState(null);
// Live Train Running Status Modal
  const [liveTrain, setLiveTrain] = useState(null);
  const [liveProgress, setLiveProgress] = useState(38);
  const [liveDelayMins, setLiveDelayMins] = useState(0);
  // Coach Position & Platform Rake Guide Modal
  const [rakeTrain, setRakeTrain] = useState(null);
  const [selectedCoach, setSelectedCoach] = useState('');
  const [reverseDirection, setReverseDirection] = useState(false);
  // Multi-Passenger + Payment Modal
  const [bookingContext, setBookingContext] = useState(null);
  const [bookingStep, setBookingStep] = useState(1);
  const [passengers, setPassengers] = useState([
    { name: '', age: '', gender: 'Male', berthPref: 'Lower' },
  ]);
  const [paymentMethod, setPaymentMethod] = useState('UPI');
  const [upiId, setUpiId] = useState('aditya@upi');
  const [isProcessingPay, setIsProcessingPay] = useState(false);
  const [latestTicket, setLatestTicket] = useState(null);

  // Bookings & E-Ticket Modal
  const [bookings, setBookings] = useState([]);
  const [eTicketModal, setETicketModal] = useState(null);

  // PNR Check
  const [pnrInput, setPnrInput] = useState('');
  const [pnrResult, setPnrResult] = useState(null);
  const [pnrError, setPnrError] = useState('');

  useEffect(() => {
    fetch(`${API_BASE}/stations`)
      .then((r) => r.json())
      .then((data) => Array.isArray(data) && setStations(data))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (token) {
      fetchBookings();
    } else {
      setBookings([]);
    }
  }, [token]);

  const fetchBookings = async () => {
    try {
      const res = await fetch(`${API_BASE}/bookings`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setBookings(data);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleSwapStations = () => {
    setIsSwapping(true);
    setFromCode(toCode);
    setToCode(fromCode);
    setTimeout(() => setIsSwapping(false), 350);
  };

  const handleSearch = async (e) => {
    if (e) e.preventDefault();
    setLatestTicket(null);
    setError('');

    if (!fromCode || !toCode || !date) {
      setError('Please select Source, Destination, and Journey Date.');
      return;
    }
    if (fromCode === toCode) {
      setError('Source and Destination stations must be different.');
      return;
    }

    setLoading(true);
    setHasSearched(true);
    try {
      const res = await fetch(
        `${API_BASE}/trains/search?from=${fromCode}&to=${toCode}&quota=${quota}`
      );
      const data = await res.json();
      if (!res.ok) {
        setError(data.message || 'Unable to fetch trains. Please try again.');
        setAvailableTrains([]);
        return;
      }

      if (Array.isArray(data) && data.length > 0) {
        setAvailableTrains(data);
        return;
      }

      // Direct train nahi mili toh 1-Stop Via Junction trains search karein
      const hubs = ['NDLS', 'JP', 'BPL', 'CNB', 'MMCT', 'ADI'].filter(
        (h) => h !== fromCode && h !== toCode
      );
      for (const hub of hubs) {
        const [r1, r2] = await Promise.all([
          fetch(`${API_BASE}/trains/search?from=${fromCode}&to=${hub}&quota=${quota}`),
          fetch(`${API_BASE}/trains/search?from=${hub}&to=${toCode}&quota=${quota}`),
        ]);
        if (r1.ok && r2.ok) {
          const leg1 = await r1.json();
          const leg2 = await r2.json();
          if (leg1.length > 0 && leg2.length > 0) {
            setAvailableTrains([
              ...leg1.map((t) => ({ ...t, name: `${t.name} [Via ${hub} • Leg 1]` })),
              ...leg2.map((t) => ({ ...t, name: `${t.name} [Via ${hub} • Leg 2]` })),
            ]);
            return;
          }
        }
      }
      setAvailableTrains([]);
        return;
      }
      setAvailableTrains(data);
    } catch (err) {
      setError('Unable to connect to the server. Ensure the backend is running on port 5001.');
    } finally {
      setLoading(false);
    }
  };

  // Auth Handlers
  const handleAuthSubmit = async (e) => {
    e.preventDefault();
    setAuthError('');
    const endpoint = isRegisterMode ? '/auth/register' : '/auth/login';
    const payload = isRegisterMode
      ? { name: authName, email: authEmail, password: authPassword }
      : { email: authEmail, password: authPassword };

    try {
      const res = await fetch(`${API_BASE}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.message || 'Authentication failed.');
        return;
      }
      localStorage.setItem('railx_token', data.token);
      localStorage.setItem('railx_user', JSON.stringify(data.user));
      setToken(data.token);
      setUser(data.user);
      setShowAuthModal(false);
      setAuthName('');
      setAuthEmail('');
      setAuthPassword('');
    } catch (err) {
      setAuthError('Unable to connect to the authentication server.');
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('railx_token');
    localStorage.removeItem('railx_user');
    setToken('');
    setUser(null);
    setBookings([]);
    setActiveTab('home');
  };

  // Multi-Passenger Booking Flow
  const openBookingModal = (train, coach) => {
    if (!user) {
      setAuthError('');
      setShowAuthModal(true);
      return;
    }
    setBookingContext({ train, coach });
    setBookingStep(1);
    setPassengers([{ name: user.name, age: '', gender: 'Male', berthPref: 'Lower' }]);
  };

  const addPassengerRow = () => {
    if (passengers.length >= 4) return;
    setPassengers([
      ...passengers,
      { name: '', age: '', gender: 'Male', berthPref: 'Upper' },
    ]);
  };

  const removePassengerRow = (idx) => {
    if (passengers.length <= 1) return;
    setPassengers(passengers.filter((_, i) => i !== idx));
  };

  const updatePassenger = (idx, field, value) => {
    setPassengers(
      passengers.map((p, i) => (i === idx ? { ...p, [field]: value } : p))
    );
  };

  const proceedToPayment = (e) => {
    e.preventDefault();
    for (const p of passengers) {
      if (!p.name.trim() || !p.age || Number(p.age) <= 0) {
        alert('Please enter a valid name and age for all passengers.');
        return;
      }
    }
    setBookingStep(2);
  };

  const completePaymentAndBook = async () => {
    const { train, coach } = bookingContext;
    setIsProcessingPay(true);

    try {
      const res = await fetch(`${API_BASE}/bookings`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          trainId: train.id,
          fromCode: train.fromCode,
          fromName: train.fromName,
          toCode: train.toCode,
          toName: train.toName,
          date,
          departure: train.departure,
          arrival: train.arrival,
          duration: train.duration,
          distance: train.distance,
          coachType: coach.type,
          quota,
          unitFare: coach.price,
          passengers,
          paymentMethod,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        const msg = data.message || 'Booking failed. Please try again.';
        if (
          res.status === 401 ||
          res.status === 403 ||
          res.status === 404 ||
          /failed to book|token|session|user|unauthorized/i.test(msg)
        ) {
          localStorage.removeItem('railx_user');
          localStorage.removeItem('railx_token');
          setUser(null);
          setToken('');
          setBookingContext(null);
          setIsProcessingPay(false);
          setIsRegisterMode(false);
          setAuthError('Session expired after server update. Please Sign In again.');
          setShowAuthModal(true);
          return;
        }
        alert(msg);
        setIsProcessingPay(false);
        return;
      }

      setBookings([data, ...bookings]);
      setLatestTicket(data);
      setBookingContext(null);
      handleSearch();
    } catch (err) {
      alert('Server error while processing payment and booking.');
    } finally {
      setIsProcessingPay(false);
    }
  };

  const handleCancelTicket = async (pnr) => {
    if (!window.confirm(`Are you sure you want to cancel PNR ${pnr}?`)) return;
    try {
      const res = await fetch(`${API_BASE}/bookings/${pnr}/cancel`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        fetchBookings();
        if (hasSearched) handleSearch();
      }
    } catch (err) {
      alert('Unable to cancel ticket. Please try again.');
    }
  };

  const handlePnrCheck = async (e) => {
    e.preventDefault();
    setPnrError('');
    setPnrResult(null);
    if (!pnrInput.trim()) return;

    try {
      const res = await fetch(`${API_BASE}/pnr/${pnrInput.trim()}`);
      const data = await res.json();
      if (!res.ok) {
        setPnrError(data.message || 'No record found for this PNR number.');
        return;
      }
      setPnrResult(data);
    } catch (err) {
      setPnrError('Unable to fetch PNR status from server.');
    }
  };

  const filteredTrains = availableTrains
    .filter((train) =>
      classFilter === 'ALL'
        ? true
        : train.classes.some((c) => c.type === classFilter)
    )
    .sort((a, b) => {
      if (sortBy === 'DEPARTURE') return a.departure.localeCompare(b.departure);
      if (sortBy === 'PRICE') {
        const minA = Math.min(...a.classes.map((c) => c.price));
        const minB = Math.min(...b.classes.map((c) => c.price));
        return minA - minB;
      }
      return 0;
    });

  const convenienceFee =
    bookingContext && ['SL', '2S'].includes(bookingContext.coach.type) ? 17.7 : 35.4;
  const baseFare = bookingContext ? bookingContext.coach.price * passengers.length : 0;
  const totalPayable = (baseFare + convenienceFee).toFixed(2);

  return (
    <div className="app-container">
      {/* Glassmorphic Top Navbar */}
      <nav className="navbar no-print">
        <div className="logo" onClick={() => setActiveTab('home')}>
          <span className="logo-icon-3d">🚄</span>
          <span>RailX</span>
          <span className="logo-badge">IRCTC PRO</span>
        </div>

        <div className="nav-links">
          <button
            className={`nav-btn ${activeTab === 'home' ? 'active' : ''}`}
            onClick={() => setActiveTab('home')}
          >
            Book Ticket
          </button>
          <button
            className={`nav-btn ${activeTab === 'bookings' ? 'active' : ''}`}
            onClick={() => {
              if (!user) setShowAuthModal(true);
              else setActiveTab('bookings');
            }}
          >
            My Bookings
            {bookings.length > 0 && <span className="nav-count">{bookings.length}</span>}
          </button>
          <button
            className={`nav-btn ${activeTab === 'pnr' ? 'active' : ''}`}
            onClick={() => setActiveTab('pnr')}
          >
            PNR Enquiry
          </button>

          {user ? (
            <div className="user-pill">
              <span className="user-avatar">{user.name.charAt(0).toUpperCase()}</span>
              <span className="user-name">{user.name}</span>
              <button className="logout-btn" onClick={handleLogout}>
                Logout
              </button>
            </div>
          ) : (
            <button
              className="login-nav-btn"
              onClick={() => {
                setAuthError('');
                setShowAuthModal(true);
              }}
            >
              Sign In / Register
            </button>
          )}
        </div>
      </nav>

      {/* TAB 1: 3D HERO SCENE + SEARCH & RESULTS */}
      {activeTab === 'home' && (
        <>
          <header className="hero-3d no-print">
            {/* Ambient Aurora Orbs */}
            <div className="orb orb-1"></div>
            <div className="orb orb-2"></div>
            <div className="orb orb-3"></div>

            {/* 2D/3D Animated High-Speed Train & Perspective Track */}
            <div className="train-scenery" aria-hidden="true">
              <div className="signal-post">
                <span className="signal-light green"></span>
              </div>

              <div className="moving-train-wrapper">
                <svg
                  className="vande-bharat-svg"
                  viewBox="0 0 680 68"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                >
                  {/* Speed Light Trail */}
                  <rect x="0" y="42" width="110" height="4" rx="2" fill="url(#trailGrad)" />
                  {/* Coach 3 */}
                  <rect x="115" y="16" width="145" height="36" rx="6" fill="#F8FAFC" />
                  <rect x="115" y="34" width="145" height="7" fill="#2563EB" />
                  <rect x="115" y="41" width="145" height="3" fill="#F97316" />
                  <rect x="128" y="21" width="22" height="10" rx="2" fill="#0F172A" />
                  <rect x="158" y="21" width="22" height="10" rx="2" fill="#38BDF8" />
                  <rect x="188" y="21" width="22" height="10" rx="2" fill="#0F172A" />
                  <rect x="218" y="21" width="22" height="10" rx="2" fill="#38BDF8" />
                  {/* Coupler */}
                  <rect x="260" y="24" width="8" height="24" fill="#334155" />
                  {/* Coach 2 */}
                  <rect x="268" y="16" width="150" height="36" rx="6" fill="#F8FAFC" />
                  <rect x="268" y="34" width="150" height="7" fill="#2563EB" />
                  <rect x="268" y="41" width="150" height="3" fill="#F97316" />
                  <rect x="282" y="21" width="22" height="10" rx="2" fill="#38BDF8" />
                  <rect x="312" y="21" width="22" height="10" rx="2" fill="#0F172A" />
                  <rect x="342" y="21" width="22" height="10" rx="2" fill="#38BDF8" />
                  <rect x="372" y="21" width="22" height="10" rx="2" fill="#0F172A" />
                  {/* Coupler */}
                  <rect x="418" y="24" width="8" height="24" fill="#334155" />
                  {/* Aerodynamic Engine Nose */}
                  <path
                    d="M426 16H555C588 16 626 30 642 44C645 47 642 52 636 52H426V16Z"
                    fill="#F8FAFC"
                  />
                  <path
                    d="M426 34H622C631 37 638 41 641 44H426V34Z"
                    fill="#2563EB"
                  />
                  <path d="M426 44H641L638 47H426V44Z" fill="#F97316" />
                  {/* Cockpit Windshield */}
                  <path
                    d="M565 20H586C602 20 616 26 624 33H565V20Z"
                    fill="#0F172A"
                  />
                  {/* Passenger Windows */}
                  <rect x="440" y="21" width="24" height="10" rx="2" fill="#38BDF8" />
                  <rect x="472" y="21" width="24" height="10" rx="2" fill="#0F172A" />
                  <rect x="504" y="21" width="24" height="10" rx="2" fill="#38BDF8" />
                  {/* Headlight Beam */}
                  <polygon points="640,42 680,34 680,54 640,48" fill="url(#beamGrad)" />
                  {/* Wheels */}
                  <circle cx="145" cy="54" r="5" fill="#1E293B" />
                  <circle cx="230" cy="54" r="5" fill="#1E293B" />
                  <circle cx="298" cy="54" r="5" fill="#1E293B" />
                  <circle cx="388" cy="54" r="5" fill="#1E293B" />
                  <circle cx="458" cy="54" r="5" fill="#1E293B" />
                  <circle cx="575" cy="54" r="5" fill="#1E293B" />
                  <defs>
                    <linearGradient id="trailGrad" x1="0" y1="0" x2="110" y2="0" gradientUnits="userSpaceOnUse">
                      <stop stopColor="#38BDF8" stopOpacity="0" />
                      <stop offset="1" stopColor="#38BDF8" stopOpacity="0.85" />
                    </linearGradient>
                    <linearGradient id="beamGrad" x1="640" y1="44" x2="680" y2="44" gradientUnits="userSpaceOnUse">
                      <stop stopColor="#FDE047" stopOpacity="0.9" />
                      <stop offset="1" stopColor="#FDE047" stopOpacity="0" />
                    </linearGradient>
                  </defs>
                </svg>
              </div>

              {/* 3D Perspective Viaduct Track */}
              <div className="track-bridge-3d">
                <div className="rail-line"></div>
                <div className="sleepers-moving"></div>
              </div>
            </div>

            <div className="hero-content">
              <div className="hero-pill-badge">NEXT-GEN INDIAN RAILWAYS RESERVATION</div>
              <h1>Book Your Journey in Seconds</h1>
              <p>
                Live Corridor Availability • Multi-Passenger Berth Selection • Instant E-Ticket
              </p>

              {/* 3D Glassmorphic Search Console */}
              <form className="glass-search-console" onSubmit={handleSearch}>
                <div className="search-grid">
                  <div className="field-card">
                    <label>FROM STATION</label>
                    <select value={fromCode} onChange={(e) => setFromCode(e.target.value)}>
                      {stations.map((st) => (
                        <option key={st.code} value={st.code}>
                          {st.code} — {st.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    type="button"
                    className={`swap-3d-btn ${isSwapping ? 'spin' : ''}`}
                    title="Swap Source & Destination"
                    onClick={handleSwapStations}
                  >
                    ⇄
                  </button>

                  <div className="field-card">
                    <label>TO STATION</label>
                    <select value={toCode} onChange={(e) => setToCode(e.target.value)}>
                      {stations.map((st) => (
                        <option key={st.code} value={st.code}>
                          {st.code} — {st.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="field-card">
                    <label>DEPARTURE DATE</label>
                    <input
                      type="date"
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                    />
                  </div>

                  <div className="field-card">
                    <label>BOOKING QUOTA</label>
                    <select value={quota} onChange={(e) => setQuota(e.target.value)}>
                      <option value="GENERAL">GENERAL (GN)</option>
                      <option value="TATKAL">TATKAL (TQ)</option>
                      <option value="LADIES">LADIES (LD)</option>
                      <option value="SENIOR CITIZEN">SENIOR CITIZEN (SS)</option>
                    </select>
                  </div>
                </div>

                <div className="console-bottom-bar">
                  <div className="popular-chips">
                    <span>Trending Corridors:</span>
                    {[
                      ['JP', 'NDLS'],
                      ['MMCT', 'NDLS'],
                      ['ADI', 'JP'],
                      ['SBC', 'JP'],
                      ['HWH', 'NDLS'],
                    ].map(([src, dst]) => (
                      <button
                        key={`${src}-${dst}`}
                        type="button"
                        className={fromCode === src && toCode === dst ? 'chip active' : 'chip'}
                        onClick={() => {
                          setFromCode(src);
                          setToCode(dst);
                        }}
                      >
                        {src} → {dst}
                      </button>
                    ))}
                  </div>

                  <button type="submit" className="cta-3d-btn" disabled={loading}>
                    {loading ? 'Scanning Routes...' : 'Search Trains →'}
                  </button>
                </div>
              </form>

              {error && <div className="error-toast">{error}</div>}
            </div>
          </header>

          <main className="main-content no-print">
            {latestTicket && (
              <div className="success-card-3d">
                <div>
                  <span className="success-tag">BOOKING CONFIRMED</span>
                  <h3>
                    PNR {latestTicket.pnr} • {latestTicket.trainNumber} {latestTicket.trainName}
                  </h3>
                  <p>
                    {latestTicket.fromCode} → {latestTicket.toCode} ({latestTicket.date}) •{' '}
                    {latestTicket.passengers.length} Passenger(s) • Paid ₹{latestTicket.totalFare}
                  </p>
                </div>
                <div className="banner-actions">
                  <button
                    className="eticket-btn"
                    onClick={() => setETicketModal(latestTicket)}
                  >
                    Open E-Ticket
                  </button>
                  <button
                    className="view-bookings-btn"
                    onClick={() => setActiveTab('bookings')}
                  >
                    My Bookings →
                  </button>
                </div>
              </div>
            )}

            {hasSearched && (
              <>
                <div className="filter-bar">
                  <div className="route-summary-title">
                    <span className="pulse-dot"></span>
                    <strong>
                      {filteredTrains.length} Trains Available ({fromCode} → {toCode} • {quota})
                    </strong>
                  </div>
                  <div className="filter-controls">
                    <select
                      value={classFilter}
                      onChange={(e) => setClassFilter(e.target.value)}
                    >
                      <option value="ALL">All Classes</option>
                      <option value="SL">Sleeper (SL)</option>
                      <option value="3A">AC 3 Tier (3A)</option>
                      <option value="2A">AC 2 Tier (2A)</option>
                      <option value="1A">AC First Class (1A)</option>
                      <option value="CC">AC Chair Car (CC)</option>
                      <option value="EC">Exec. Chair Car (EC)</option>
                      <option value="2S">Second Sitting (2S)</option>
                    </select>

                    <select value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
                      <option value="DEPARTURE">Sort: Departure Time</option>
                      <option value="PRICE">Sort: Lowest Fare</option>
                    </select>
                  </div>
                </div>

                {filteredTrains.length === 0 ? (
                  <div className="empty-state">
                    <p style={{ marginBottom: '12px' }}>
                      No direct or 1-stop connecting trains found right now (or the live server is waking up from sleep).
                    </p>
                    <button
                      type="button"
                      onClick={() => handleSearch()}
                      style={{
                        padding: '9px 18px',
                        borderRadius: '8px',
                        border: '1px solid rgba(59, 130, 246, 0.5)',
                        background: 'rgba(59, 130, 246, 0.16)',
                        color: '#60a5fa',
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      🔄 Wake Server & Retry Search
                    </button>
                  </div>
                ) : (
                  <div className="train-list">
                    {filteredTrains.map((train, index) => (
                      <div
                        key={train.id}
                        className="train-card-3d"
                        style={{ animationDelay: `${index * 0.08}s` }}
                      >
                        <div className="train-header-bar">
                          <div className="train-title">
                            <span className="train-number">{train.number}</span>
                            <h3>{train.name}</h3>
                            <span className="train-type-tag">{train.trainType}</span>
                          </div>
                          <div className="train-meta">
                            <span className="runs-on">Runs: {train.daysOfRun}</span>
                            <button
                              className="schedule-link"
                              onClick={() => setScheduleTrain(train)}
                            >
                              Route & Timings
                            </button>
                            <button
                      type="button"
                      onClick={() => {
                        setRakeTrain(train);
                        const firstClass = train.classes?.[0]?.type || 'B1';
                        const defaultMap = {
                          '1A': 'H1',
                          '2A': 'A1',
                          '3A': 'B1',
                          SL: 'S1',
                          CC: 'C1',
                          EC: 'E1',
                          '2S': 'D1',
                        };
                        setSelectedCoach(defaultMap[firstClass] || 'B1');
                        setReverseDirection(false);
                      }}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        padding: '8px 14px',
                        borderRadius: '8px',
                        border: '1px solid rgba(245, 158, 11, 0.45)',
                        background: 'rgba(245, 158, 11, 0.12)',
                        color: '#fbbf24',
                        fontWeight: 600,
                        fontSize: '0.85rem',
                        cursor: 'pointer',
                      }}
                    >
                      🧭 Coach Position
                    </button>
                            <button
                      type="button"
                      onClick={() => {
                        setLiveTrain(train);
                        setLiveProgress(38);
                        setLiveDelayMins(
                          ['VANDE BHARAT', 'SHATABDI', 'RAJDHANI'].includes(train.trainType) ? 0 : 8
                        );
                      }}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        padding: '8px 14px',
                        borderRadius: '8px',
                        border: '1px solid rgba(16, 185, 129, 0.45)',
                        background: 'rgba(16, 185, 129, 0.12)',
                        color: '#10b981',
                        fontWeight: 600,
                        fontSize: '0.85rem',
                        cursor: 'pointer',
                      }}
                    >
                      <span
                        style={{
                          width: '8px',
                          height: '8px',
                          borderRadius: '50%',
                          background: '#10b981',
                          display: 'inline-block',
                        }}
                      />
                      Live Status
                    </button>
                          </div>
                        </div>

                        <div className="train-timings-row">
                          <div className="station-block">
                            <strong>{train.departure}</strong>
                            <span>
                              {train.fromName} ({train.fromCode})
                            </span>
                          </div>

                          <div className="animated-route-track">
                            <span className="dur-badge">{train.duration}</span>
                            <div className="track-rail">
                              <span className="moving-dot"></span>
                            </div>
                            <span className="dist-badge">{train.distance} km</span>
                          </div>

                          <div className="station-block">
                            <strong>{train.arrival}</strong>
                            <span>
                              {train.toName} ({train.toCode})
                            </span>
                          </div>
                        </div>

                        <div className="coach-list">
                          {train.classes.map((coach) => (
                            <div
                              key={coach.type}
                              className={`coach-tile-3d status-${coach.statusCategory.toLowerCase()}`}
                            >
                              <div className="coach-top">
                                <span className="coach-type">{coach.type}</span>
                                <span className="coach-price">₹{coach.price}</span>
                              </div>
                              <p
                                className={`avail-tag ${coach.statusCategory.toLowerCase()}`}
                              >
                                {coach.statusText}
                              </p>
                              <button
                                className="book-btn"
                                onClick={() => openBookingModal(train, coach)}
                              >
                                Book Now
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </main>
        </>
      )}

      {/* TAB 2: MY BOOKINGS */}
      {activeTab === 'bookings' && (
        <main className="main-content no-print">
          <h2 className="page-title">Booked Ticket History ({bookings.length})</h2>
          {bookings.length === 0 ? (
            <div className="empty-state">
              <p>You have not booked any tickets yet.</p>
              <button className="cta-3d-btn" onClick={() => setActiveTab('home')}>
                Search & Book Trains
              </button>
            </div>
          ) : (
            <div className="train-list">
              {bookings.map((ticket, index) => (
                <div
                  key={ticket.pnr}
                  className="train-card-3d"
                  style={{ animationDelay: `${index * 0.06}s` }}
                >
                  <div className="ticket-header">
                    <div>
                      <span className="train-number">PNR: {ticket.pnr}</span>
                      <span className="quota-pill">{ticket.quota}</span>
                      <h3>
                        {ticket.trainNumber} — {ticket.trainName}
                      </h3>
                    </div>
                    <span
                      className={`status-badge ${ticket.status
                        .toLowerCase()
                        .replace(' ', '-')}`}
                    >
                      {ticket.status}
                    </span>
                  </div>

                  <div className="ticket-details">
                    <p>
                      <strong>Journey:</strong> {ticket.fromName} ({ticket.fromCode}) →{' '}
                      {ticket.toName} ({ticket.toCode}) | <strong>Date:</strong> {ticket.date} ({ticket.departure} - {ticket.arrival})
                    </p>
                    <p>
                      <strong>Class:</strong> {ticket.coachType} |{' '}
                      <strong>Total Paid:</strong> ₹{ticket.totalFare} ({ticket.paymentMethod})
                    </p>
                  </div>

                  <table className="pax-mini-table">
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>Passenger Name</th>
                        <th>Age / Gender</th>
                        <th>Booking Status</th>
                        <th>Current Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ticket.passengers.map((p, i) => (
                        <tr key={i}>
                          <td>{i + 1}</td>
                          <td>{p.name}</td>
                          <td>
                            {p.age} / {p.gender}
                          </td>
                          <td>{p.bookingStatus}</td>
                          <td>
                            <strong>{p.currentStatus}</strong>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>

                  <div className="ticket-actions">
                    <button
                      className="eticket-btn"
                      onClick={() => setETicketModal(ticket)}
                    >
                      View / Print E-Ticket
                    </button>
                    {ticket.status !== 'CANCELLED' && (
                      <button
                        className="cancel-btn"
                        onClick={() => handleCancelTicket(ticket.pnr)}
                      >
                        Cancel Ticket
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </main>
      )}

      {/* TAB 3: PNR STATUS ENQUIRY */}
      {activeTab === 'pnr' && (
        <main className="main-content no-print">
          <div className="pnr-box">
            <h2>Current Status Enquiry (PNR)</h2>
            <p>Enter your 10-digit PNR number to view live reservation status:</p>
            <form className="pnr-form" onSubmit={handlePnrCheck}>
              <input
                type="text"
                placeholder="Enter 10-digit PNR"
                value={pnrInput}
                onChange={(e) => setPnrInput(e.target.value)}
              />
              <button type="submit" className="cta-3d-btn">
                Get Status
              </button>
            </form>

            {pnrError && <div className="error-toast">{pnrError}</div>}

            {pnrResult && (
              <div className="pnr-result-card">
                <div className="ticket-header">
                  <h3>
                    {pnrResult.trainNumber} — {pnrResult.trainName}
                  </h3>
                  <span
                    className={`status-badge ${pnrResult.status
                      .toLowerCase()
                      .replace(' ', '-')}`}
                  >
                    {pnrResult.status}
                  </span>
                </div>
                <p>
                  <strong>Route:</strong> {pnrResult.fromName} ({pnrResult.fromCode}) →{' '}
                  {pnrResult.toName} ({pnrResult.toCode}) | <strong>Date:</strong> {pnrResult.date}
                </p>
                <p>
                  <strong>Class & Quota:</strong> {pnrResult.coachType} | {pnrResult.quota}
                </p>
                <table className="pax-mini-table">
                  <thead>
                    <tr>
                      <th>S.No</th>
                      <th>Passenger</th>
                      <th>Booking Status</th>
                      <th>Current Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pnrResult.passengers.map((p, idx) => (
                      <tr key={idx}>
                        <td>{idx + 1}</td>
                        <td>
                          {p.name} ({p.age}y, {p.gender})
                        </td>
                        <td>{p.bookingStatus}</td>
                        <td>
                          <strong>{p.currentStatus}</strong>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </main>
      )}

      {/* TRAIN SCHEDULE MODAL */}
      {scheduleTrain && (
        <div className="modal-overlay no-print">
          <div className="modal-card modal-wide modal-animate">
            <h3>
              Train Route: {scheduleTrain.number} — {scheduleTrain.name}
            </h3>
            <p className="modal-subtitle">
              Runs On: {scheduleTrain.daysOfRun} | Total Distance: {scheduleTrain.distance} km
            </p>
            <table className="pax-mini-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Station Code</th>
                  <th>Station Name</th>
                  <th>Arrival</th>
                  <th>Departure</th>
                  <th>Distance</th>
                </tr>
              </thead>
              <tbody>
                {scheduleTrain.route.map((stop, idx) => (
                  <tr key={stop.code}>
                    <td>{idx + 1}</td>
                    <td>
                      <strong>{stop.code}</strong>
                    </td>
                    <td>{stop.name}</td>
                    <td>{stop.arr}</td>
                    <td>{stop.dep}</td>
                    <td>{stop.dist} km</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="modal-actions">
              <button className="close-btn" onClick={() => setScheduleTrain(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
      

      {/* LIVE TRAIN RUNNING STATUS MODAL */}
      {liveTrain &&
        (() => {
          const stops = liveTrain.route || [];
          const totalStops = stops.length;
          const activeIdx = Math.min(
            totalStops - 1,
            Math.floor((liveProgress / 100) * (totalStops - 1))
          );
          const currentStop = stops[activeIdx] || {};
          const nextStop = stops[activeIdx + 1];
          const startDist = stops[0]?.dist || 0;

          const addDelay = (timeStr, delay) => {
            if (!timeStr || timeStr === 'Start' || timeStr === 'End' || !timeStr.includes(':')) {
              return timeStr;
            }
            const [h, m] = timeStr.split(':').map(Number);
            const total = (h * 60 + m + delay) % (24 * 60);
            return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
          };

          return (
            <div
              onClick={(e) => e.target === e.currentTarget && setLiveTrain(null)}
              style={{
                position: 'fixed',
                inset: 0,
                background: 'rgba(2, 6, 23, 0.78)',
                backdropFilter: 'blur(6px)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '16px',
                zIndex: 1000,
              }}
            >
              <div
                style={{
                  background: '#0f172a',
                  border: '1px solid rgba(148, 163, 184, 0.2)',
                  borderRadius: '16px',
                  width: '100%',
                  maxWidth: '580px',
                  maxHeight: '88vh',
                  overflowY: 'auto',
                  padding: '22px',
                  color: '#f8fafc',
                  boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.65)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px' }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <span
                        style={{
                          background: '#1d4ed8',
                          color: '#fff',
                          fontSize: '0.75rem',
                          fontWeight: 700,
                          padding: '3px 8px',
                          borderRadius: '6px',
                        }}
                      >
                        {liveTrain.number}
                      </span>
                      <span
                        style={{
                          background: liveDelayMins === 0 ? 'rgba(16,185,129,0.16)' : 'rgba(245,158,11,0.16)',
                          color: liveDelayMins === 0 ? '#10b981' : '#f59e0b',
                          fontSize: '0.75rem',
                          fontWeight: 700,
                          padding: '3px 8px',
                          borderRadius: '6px',
                        }}
                      >
                        {liveDelayMins === 0 ? '● ON TIME' : `● DELAYED BY ${liveDelayMins} MIN`}
                      </span>
                    </div>
                    <h3 style={{ margin: '8px 0 2px', fontSize: '1.2rem' }}>{liveTrain.name}</h3>
                    <p style={{ margin: 0, fontSize: '0.82rem', color: '#94a3b8' }}>
                      {liveTrain.fromName} ({liveTrain.fromCode}) → {liveTrain.toName} ({liveTrain.toCode})
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setLiveTrain(null)}
                    style={{
                      background: 'rgba(148, 163, 184, 0.12)',
                      border: 'none',
                      color: '#cbd5e1',
                      width: '32px',
                      height: '32px',
                      borderRadius: '8px',
                      cursor: 'pointer',
                      fontSize: '1rem',
                    }}
                  >
                    ✕
                  </button>
                </div>

                <div
                  style={{
                    marginTop: '16px',
                    padding: '12px 14px',
                    borderRadius: '10px',
                    background: 'linear-gradient(135deg, rgba(16,185,129,0.14), rgba(37,99,235,0.14))',
                    border: '1px solid rgba(16,185,129,0.3)',
                    fontSize: '0.88rem',
                  }}
                >
                  <div style={{ fontWeight: 700, color: '#34d399' }}>
                    🚆 {liveProgress >= 100
                      ? `Arrived at Destination: ${currentStop.name} (${currentStop.code})`
                      : `Crossed ${currentStop.name} (${currentStop.code})`}
                  </div>
                  <div style={{ color: '#cbd5e1', fontSize: '0.8rem', marginTop: '3px' }}>
                    {nextStop
                      ? `Next Stop: ${nextStop.name} (${nextStop.code}) • Platform #${(activeIdx % 4) + 1}`
                      : 'Journey Completed • All coaches terminated safely'}
                  </div>
                </div>

                <div
                  style={{
                    marginTop: '14px',
                    padding: '10px 14px',
                    borderRadius: '10px',
                    background: '#1e293b',
                    border: '1px solid rgba(148,163,184,0.14)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', color: '#94a3b8', marginBottom: '6px' }}>
                    <span>Live GPS Progress Simulator ({liveProgress}%)</span>
                    <button
                      type="button"
                      onClick={() => setLiveDelayMins((d) => (d === 0 ? 12 : 0))}
                      style={{
                        background: 'transparent',
                        border: '1px solid rgba(148,163,184,0.3)',
                        color: '#e2e8f0',
                        borderRadius: '5px',
                        padding: '1px 8px',
                        fontSize: '0.72rem',
                        cursor: 'pointer',
                      }}
                    >
                      Toggle Delay
                    </button>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={liveProgress}
                    onChange={(e) => setLiveProgress(Number(e.target.value))}
                    style={{ width: '100%', accentColor: '#10b981', cursor: 'pointer' }}
                  />
                </div>

                <div style={{ marginTop: '18px', display: 'flex', flexDirection: 'column' }}>
                  {stops.map((stop, idx) => {
                    const isPassed = idx <= activeIdx;
                    const isCurrent = idx === activeIdx;
                    const relDist = Math.abs((stop.dist || 0) - startDist);
                    const schedTime = idx === 0 ? liveTrain.departure : stop.arr === 'End' ? liveTrain.arrival : stop.arr;
                    const etaTime = addDelay(schedTime, liveDelayMins);

                    return (
                      <div
                        key={stop.code}
                        style={{
                          display: 'grid',
                          gridTemplateColumns: '64px 28px 1fr auto',
                          alignItems: 'stretch',
                          minHeight: '58px',
                        }}
                      >
                        <div style={{ textAlign: 'right', paddingRight: '10px', fontSize: '0.8rem' }}>
                          <div style={{ fontWeight: 700, color: isPassed ? '#f8fafc' : '#94a3b8' }}>{etaTime}</div>
                          {liveDelayMins > 0 && schedTime !== etaTime && (
                            <div style={{ fontSize: '0.7rem', color: '#64748b', textDecoration: 'line-through' }}>
                              {schedTime}
                            </div>
                          )}
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                          <div
                            style={{
                              width: isCurrent ? '16px' : '11px',
                              height: isCurrent ? '16px' : '11px',
                              borderRadius: '50%',
                              background: isCurrent ? '#10b981' : isPassed ? '#3b82f6' : '#334155',
                              border: isCurrent ? '3px solid rgba(16,185,129,0.35)' : '2px solid #0f172a',
                              zIndex: 2,
                              marginTop: '3px',
                            }}
                          />
                          {idx < totalStops - 1 && (
                            <div
                              style={{
                                width: '3px',
                                flex: 1,
                                background: idx < activeIdx ? '#3b82f6' : 'rgba(148,163,184,0.2)',
                                margin: '2px 0',
                              }}
                            />
                          )}
                        </div>

                        <div style={{ paddingLeft: '10px', paddingBottom: '14px' }}>
                          <div style={{ fontWeight: isCurrent ? 700 : 600, fontSize: '0.9rem', color: isCurrent ? '#34d399' : '#f1f5f9' }}>
                            {stop.name}{' '}
                            <span style={{ fontSize: '0.75rem', color: '#94a3b8', fontWeight: 500 }}>({stop.code})</span>
                          </div>
                          <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '2px' }}>
                            {relDist} km • PF #{(idx % 4) + 1}
                          </div>
                        </div>

                        <div style={{ fontSize: '0.72rem', fontWeight: 600, paddingTop: '2px' }}>
                          {isCurrent ? (
                            <span style={{ color: '#10b981' }}>● LIVE HERE</span>
                          ) : isPassed ? (
                            <span style={{ color: '#60a5fa' }}>Departed</span>
                          ) : (
                            <span style={{ color: '#64748b' }}>Upcoming</span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          );
        

      
        })()}

      {/* COACH POSITION & PLATFORM RAKE GUIDE MODAL */}
      {rakeTrain &&
        (() => {
          const availableTypes = (rakeTrain.classes || []).map((c) => c.type);
          const buildRake = () => {
            if (rakeTrain.trainType === 'VANDE BHARAT') {
              return [
                { code: 'ENG', label: 'Nose Engine', type: 'LOCO' },
                { code: 'C1', label: 'AC Chair Car', type: 'CC' },
                { code: 'C2', label: 'AC Chair Car', type: 'CC' },
                { code: 'C3', label: 'AC Chair Car', type: 'CC' },
                { code: 'E1', label: 'Executive', type: 'EC' },
                { code: 'E2', label: 'Executive', type: 'EC' },
                { code: 'C4', label: 'AC Chair Car', type: 'CC' },
                { code: 'C5', label: 'AC Chair Car', type: 'CC' },
                { code: 'C6', label: 'AC Chair Car', type: 'CC' },
                { code: 'C7', label: 'AC Chair Car', type: 'CC' },
              ];
            }

            const rake = [{ code: 'ENG', label: 'Locomotive', type: 'LOCO' }];
            if (rakeTrain.trainType !== 'SHATABDI') {
              rake.push({ code: 'SLR', label: 'Guard / Luggage', type: 'GEN' });
              rake.push({ code: 'GS1', label: 'General Unreserved', type: 'GEN' });
            } else {
              rake.push({ code: 'EOG', label: 'Power Car', type: 'GEN' });
            }

            if (availableTypes.includes('1A')) {
              rake.push({ code: 'H1', label: 'First AC (1A)', type: '1A' });
            }
            if (availableTypes.includes('2A')) {
              rake.push({ code: 'A1', label: 'AC 2 Tier (2A)', type: '2A' });
              rake.push({ code: 'A2', label: 'AC 2 Tier (2A)', type: '2A' });
            }
            if (availableTypes.includes('3A')) {
              rake.push({ code: 'B1', label: 'AC 3 Tier (3A)', type: '3A' });
              rake.push({ code: 'B2', label: 'AC 3 Tier (3A)', type: '3A' });
              rake.push({ code: 'B3', label: 'AC 3 Tier (3A)', type: '3A' });
            }
            if (availableTypes.includes('EC')) {
              rake.push({ code: 'E1', label: 'Executive Chair (EC)', type: 'EC' });
            }
            if (availableTypes.includes('CC')) {
              rake.push({ code: 'C1', label: 'AC Chair Car (CC)', type: 'CC' });
              rake.push({ code: 'C2', label: 'AC Chair Car (CC)', type: 'CC' });
              rake.push({ code: 'C3', label: 'AC Chair Car (CC)', type: 'CC' });
            }

            if (rake.length > 5) {
              rake.push({ code: 'PC', label: 'Pantry Car', type: 'PANTRY' });
            }

            if (availableTypes.includes('SL')) {
              rake.push({ code: 'S1', label: 'Sleeper (SL)', type: 'SL' });
              rake.push({ code: 'S2', label: 'Sleeper (SL)', type: 'SL' });
              rake.push({ code: 'S3', label: 'Sleeper (SL)', type: 'SL' });
              rake.push({ code: 'S4', label: 'Sleeper (SL)', type: 'SL' });
            }
            if (availableTypes.includes('2S')) {
              rake.push({ code: 'D1', label: 'Second Sitting (2S)', type: '2S' });
              rake.push({ code: 'D2', label: 'Second Sitting (2S)', type: '2S' });
            }

            rake.push({ code: 'GS2', label: 'General Unreserved', type: 'GEN' });
            rake.push({ code: 'EOG', label: 'Rear Power Car', type: 'GEN' });
            return rake;
          };

          const baseRake = buildRake();
          const displayRake = reverseDirection ? [...baseRake].reverse() : baseRake;
          const engineIdx = baseRake.findIndex((c) => c.code === selectedCoach);
          const posFromEngine = engineIdx > 0 ? engineIdx : 1;
          const metersFromEngine = posFromEngine * 24;
          const ratio = posFromEngine / Math.max(1, baseRake.length - 1);
          const platformZone =
            ratio <= 0.35
              ? 'Front Zone (Near North Foot Overbridge)'
              : ratio <= 0.7
              ? 'Middle Zone (Near Main Escalator & Lift)'
              : 'Rear Zone (Near South Exit / Parcel Office)';
          const activeCoachObj = baseRake.find((c) => c.code === selectedCoach) || baseRake[1];

          return (
            <div
              onClick={(e) => e.target === e.currentTarget && setRakeTrain(null)}
              style={{
                position: 'fixed',
                inset: 0,
                background: 'rgba(2, 6, 23, 0.8)',
                backdropFilter: 'blur(6px)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '16px',
                zIndex: 1000,
              }}
            >
              <div
                style={{
                  background: '#0f172a',
                  border: '1px solid rgba(148, 163, 184, 0.22)',
                  borderRadius: '16px',
                  width: '100%',
                  maxWidth: '680px',
                  maxHeight: '88vh',
                  overflowY: 'auto',
                  padding: '22px',
                  color: '#f8fafc',
                  boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.7)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px' }}>
                  <div>
                    <span
                      style={{
                        background: 'rgba(245, 158, 11, 0.16)',
                        color: '#fbbf24',
                        fontSize: '0.74rem',
                        fontWeight: 700,
                        padding: '3px 9px',
                        borderRadius: '6px',
                      }}
                    >
                      PLATFORM COACH LOCATOR • {rakeTrain.number}
                    </span>
                    <h3 style={{ margin: '8px 0 2px', fontSize: '1.2rem' }}>{rakeTrain.name}</h3>
                    <p style={{ margin: 0, fontSize: '0.82rem', color: '#94a3b8' }}>
                      Tap any coach below to see its exact halting spot on the platform
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setRakeTrain(null)}
                    style={{
                      background: 'rgba(148, 163, 184, 0.12)',
                      border: 'none',
                      color: '#cbd5e1',
                      width: '32px',
                      height: '32px',
                      borderRadius: '8px',
                      cursor: 'pointer',
                      fontSize: '1rem',
                    }}
                  >
                    ✕
                  </button>
                </div>

                <div
                  style={{
                    marginTop: '16px',
                    padding: '14px 16px',
                    borderRadius: '12px',
                    background: 'linear-gradient(135deg, rgba(245,158,11,0.15), rgba(37,99,235,0.15))',
                    border: '1px solid rgba(245,158,11,0.35)',
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
                    gap: '12px',
                  }}
                >
                  <div>
                    <div style={{ fontSize: '0.74rem', color: '#94a3b8' }}>SELECTED COACH</div>
                    <div style={{ fontSize: '1.25rem', fontWeight: 800, color: '#fbbf24' }}>
                      {activeCoachObj?.code}{' '}
                      <span style={{ fontSize: '0.82rem', fontWeight: 500, color: '#e2e8f0' }}>
                        ({activeCoachObj?.label})
                      </span>
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: '0.74rem', color: '#94a3b8' }}>POSITION FROM ENGINE</div>
                    <div style={{ fontSize: '1.05rem', fontWeight: 700, color: '#f8fafc' }}>
                      Coach #{posFromEngine} (~{metersFromEngine}m)
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: '0.74rem', color: '#94a3b8' }}>BOARDING ZONE</div>
                    <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#34d399' }}>
                      {platformZone}
                    </div>
                  </div>
                </div>

                <div
                  style={{
                    marginTop: '14px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '8px',
                    fontSize: '0.8rem',
                    color: '#94a3b8',
                  }}
                >
                  <span>
                    Train Direction:{' '}
                    <strong style={{ color: '#e2e8f0' }}>
                      {reverseDirection ? 'Guard ← Engine (Right to Left)' : 'Engine → Guard (Left to Right)'}
                    </strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => setReverseDirection((r) => !r)}
                    style={{
                      background: '#1e293b',
                      border: '1px solid rgba(148,163,184,0.3)',
                      color: '#f8fafc',
                      padding: '5px 10px',
                      borderRadius: '7px',
                      fontSize: '0.76rem',
                      cursor: 'pointer',
                    }}
                  >
                    ⇄ Flip Platform Direction
                  </button>
                </div>

                <div
                  style={{
                    marginTop: '14px',
                    padding: '16px 12px',
                    background: '#020617',
                    borderRadius: '12px',
                    border: '1px solid rgba(148,163,184,0.16)',
                    overflowX: 'auto',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 'max-content' }}>
                    {displayRake.map((coach) => {
                      const isEngine = coach.type === 'LOCO';
                      const isSelected = coach.code === selectedCoach;
                      return (
                        <button
                          key={coach.code}
                          type="button"
                          disabled={isEngine}
                          onClick={() => setSelectedCoach(coach.code)}
                          style={{
                            minWidth: isEngine ? '64px' : '54px',
                            height: '58px',
                            borderRadius: isEngine ? '12px 6px 6px 12px' : '7px',
                            border: isSelected
                              ? '2px solid #fbbf24'
                              : isEngine
                              ? '1px solid #ef4444'
                              : '1px solid rgba(148,163,184,0.28)',
                            background: isSelected
                              ? 'rgba(245, 158, 11, 0.25)'
                              : isEngine
                              ? 'rgba(239, 68, 68, 0.2)'
                              : '#1e293b',
                            color: isSelected ? '#fde68a' : isEngine ? '#fca5a5' : '#e2e8f0',
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            justifyContent: 'center',
                            cursor: isEngine ? 'default' : 'pointer',
                            transform: isSelected ? 'translateY(-4px)' : 'none',
                            transition: 'all 0.15s ease',
                          }}
                        >
                          <span style={{ fontWeight: 800, fontSize: '0.85rem' }}>
                            {isEngine ? '🚂 ENG' : coach.code}
                          </span>
                          <span style={{ fontSize: '0.62rem', opacity: 0.8 }}>{coach.type}</span>
                        </button>
                      );
                    })}
                  </div>

                  <div
                    style={{
                      marginTop: '10px',
                      borderTop: '3px dashed #fbbf24',
                      paddingTop: '6px',
                      textAlign: 'center',
                      fontSize: '0.72rem',
                      letterSpacing: '0.12em',
                      color: '#94a3b8',
                    }}
                  >
                    PLATFORM EDGE • YELLOW SAFETY LINE
                  </div>
                </div>
              </div>
            </div>
          );
        })()}

      {/* MULTI-PASSENGER + PAYMENT MODAL */}
      
      {bookingContext && (
        <div className="modal-overlay no-print">
          <div className="modal-card modal-wide modal-animate">
            <div className="stepper">
              <span className={bookingStep === 1 ? 'step active' : 'step'}>
                1. Passenger Details
              </span>
              <span>→</span>
              <span className={bookingStep === 2 ? 'step active' : 'step'}>
                2. Review & Payment
              </span>
            </div>

            <p className="modal-subtitle">
              <strong>
                {bookingContext.train.number} {bookingContext.train.name}
              </strong>{' '}
              | {bookingContext.train.fromCode} → {bookingContext.train.toCode} | Class:{' '}
              <strong>{bookingContext.coach.type}</strong> | Quota: <strong>{quota}</strong> (
              {bookingContext.coach.statusText})
            </p>

            {bookingStep === 1 ? (
              <form onSubmit={proceedToPayment} className="modal-form">
                {passengers.map((pax, idx) => (
                  <div key={idx} className="pax-form-row">
                    <input
                      type="text"
                      placeholder={`Passenger ${idx + 1} Full Name`}
                      value={pax.name}
                      onChange={(e) => updatePassenger(idx, 'name', e.target.value)}
                      required
                    />
                    <input
                      type="number"
                      placeholder="Age"
                      min="1"
                      max="120"
                      className="age-input"
                      value={pax.age}
                      onChange={(e) => updatePassenger(idx, 'age', e.target.value)}
                      required
                    />
                    <select
                      value={pax.gender}
                      onChange={(e) => updatePassenger(idx, 'gender', e.target.value)}
                    >
                      <option value="Male">Male</option>
                      <option value="Female">Female</option>
                      <option value="Other">Other</option>
                    </select>
                    <select
                      value={pax.berthPref}
                      onChange={(e) => updatePassenger(idx, 'berthPref', e.target.value)}
                    >
                      <option value="No Preference">No Preference</option>
                      <option value="Lower">Lower Berth</option>
                      <option value="Middle">Middle Berth</option>
                      <option value="Upper">Upper Berth</option>
                      <option value="Side Lower">Side Lower</option>
                      <option value="Side Upper">Side Upper</option>
                      <option value="Window Side">Window Side</option>
                    </select>
                    {passengers.length > 1 && (
                      <button
                        type="button"
                        className="remove-pax-btn"
                        onClick={() => removePassengerRow(idx)}
                      >
                        ✕
                      </button>
                    )}
                  </div>
                ))}

                {passengers.length < 4 && (
                  <button
                    type="button"
                    className="add-pax-btn"
                    onClick={addPassengerRow}
                  >
                    + Add Passenger (Max 4)
                  </button>
                )}

                <div className="fare-summary-box">
                  <div>
                    Base Fare ({passengers.length} × ₹{bookingContext.coach.price}):{' '}
                    <strong>₹{baseFare}</strong>
                  </div>
                  <div>
                    IRCTC Convenience Fee (incl. GST): <strong>₹{convenienceFee}</strong>
                  </div>
                  <div className="total-line">
                    Total Payable: <strong>₹{totalPayable}</strong>
                  </div>
                </div>

                <div className="modal-actions">
                  <button
                    type="button"
                    className="close-btn"
                    onClick={() => setBookingContext(null)}
                  >
                    Cancel
                  </button>
                  <button type="submit" className="confirm-btn">
                    Continue to Payment →
                  </button>
                </div>
              </form>
            ) : (
              <div className="payment-box">
                <div className="payment-methods">
                  <button
                    type="button"
                    className={paymentMethod === 'UPI' ? 'pay-tab active' : 'pay-tab'}
                    onClick={() => setPaymentMethod('UPI')}
                  >
                    BHIM UPI / QR
                  </button>
                  <button
                    type="button"
                    className={paymentMethod === 'CARD' ? 'pay-tab active' : 'pay-tab'}
                    onClick={() => setPaymentMethod('CARD')}
                  >
                    Debit / Credit Card
                  </button>
                  <button
                    type="button"
                    className={
                      paymentMethod === 'NETBANKING' ? 'pay-tab active' : 'pay-tab'
                    }
                    onClick={() => setPaymentMethod('NETBANKING')}
                  >
                    Net Banking
                  </button>
                </div>

                {paymentMethod === 'UPI' && (
                  <div className="pay-fields">
                    <label>Enter UPI ID (Google Pay / PhonePe / Paytm)</label>
                    <input
                      type="text"
                      value={upiId}
                      onChange={(e) => setUpiId(e.target.value)}
                      placeholder="yourname@upi"
                    />
                  </div>
                )}

                {paymentMethod === 'CARD' && (
                  <div className="pay-fields">
                    <label>Card Number</label>
                    <input type="text" defaultValue="4532 •••• •••• 8891" />
                  </div>
                )}

                {paymentMethod === 'NETBANKING' && (
                  <div className="pay-fields">
                    <label>Select Bank</label>
                    <select>
                      <option>State Bank of India (SBI)</option>
                      <option>HDFC Bank</option>
                      <option>ICICI Bank</option>
                    </select>
                  </div>
                )}

                <div className="fare-summary-box">
                  <div className="total-line">
                    Amount to Pay: <strong>₹{totalPayable}</strong>
                  </div>
                </div>

                <div className="modal-actions">
                  <button
                    type="button"
                    className="close-btn"
                    onClick={() => setBookingStep(1)}
                  >
                    ← Back
                  </button>
                  <button
                    type="button"
                    className="confirm-btn"
                    disabled={isProcessingPay}
                    onClick={completePaymentAndBook}
                  >
                    {isProcessingPay
                      ? 'Processing Payment...'
                      : `Pay ₹${totalPayable} & Issue Ticket`}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* OFFICIAL IRCTC E-TICKET MODAL (PERFORATED BOARDING PASS STYLE) */}
      {eTicketModal && (
        <div className="modal-overlay">
          <div className="modal-card modal-wide eticket-sheet modal-animate">
            <div className="ers-header">
              <div>
                <h2>IRCTC Electronic Reservation Slip (ERS)</h2>
                <p>RailX Authorised Indian Railways E-Ticketing</p>
              </div>
              <div className="ers-pnr">
                <span>PNR NUMBER</span>
                <strong>{eTicketModal.pnr}</strong>
              </div>
            </div>

            <div className="ers-grid">
              <div>
                <span>Train No. / Name</span>
                <strong>
                  {eTicketModal.trainNumber} / {eTicketModal.trainName}
                </strong>
              </div>
              <div>
                <span>Journey Date</span>
                <strong>{eTicketModal.date}</strong>
              </div>
              <div>
                <span>Class / Quota</span>
                <strong>
                  {eTicketModal.coachType} / {eTicketModal.quota}
                </strong>
              </div>
              <div>
                <span>From Station</span>
                <strong>
                  {eTicketModal.fromName} ({eTicketModal.fromCode}) — {eTicketModal.departure}
                </strong>
              </div>
              <div>
                <span>To Station</span>
                <strong>
                  {eTicketModal.toName} ({eTicketModal.toCode}) — {eTicketModal.arrival}
                </strong>
              </div>
              <div>
                <span>Distance / Duration</span>
                <strong>
                  {eTicketModal.distance} km / {eTicketModal.duration}
                </strong>
              </div>
            </div>

            <h4 className="ers-sec-title">Passenger Details</h4>
            <table className="pax-mini-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Name</th>
                  <th>Age</th>
                  <th>Gender</th>
                  <th>Booking Status</th>
                  <th>Current Status</th>
                </tr>
              </thead>
              <tbody>
                {eTicketModal.passengers.map((p, i) => (
                  <tr key={i}>
                    <td>{i + 1}</td>
                    <td>{p.name}</td>
                    <td>{p.age}</td>
                    <td>{p.gender}</td>
                    <td>{p.bookingStatus}</td>
                    <td>
                      <strong>{p.currentStatus}</strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="ers-payment">
              <span>Payment Mode: {eTicketModal.paymentMethod}</span>
              <span>Ticket Fare: ₹{eTicketModal.baseFare}</span>
              <span>Convenience Fee: ₹{eTicketModal.convenienceFee}</span>
              <strong>Total Fare: ₹{eTicketModal.totalFare}</strong>
            </div>

            <div className="modal-actions no-print">
              <button className="close-btn" onClick={() => setETicketModal(null)}>
                Close
              </button>
              <button className="confirm-btn" onClick={() => window.print()}>
                Print / Save PDF
              </button>
            </div>
          </div>
        </div>
      )}

      {/* LOGIN / REGISTER MODAL */}
      {showAuthModal && (
        <div className="modal-overlay no-print">
          <div className="modal-card modal-animate">
            <h3>{isRegisterMode ? 'Create RailX Account' : 'Sign In to RailX'}</h3>
            <p className="modal-subtitle">
              {isRegisterMode
                ? 'Create a RailX profile to book and manage tickets.'
                : 'Sign in with your registered email and password.'}
            </p>
            {authError && <div className="auth-error">{authError}</div>}

            <form onSubmit={handleAuthSubmit} className="modal-form">
              {isRegisterMode && (
                <>
                  <label>Full Name</label>
                  <input
                    type="text"
                    placeholder="Enter your full name"
                    value={authName}
                    onChange={(e) => setAuthName(e.target.value)}
                    required
                  />
                </>
              )}
              <label>Email Address</label>
              <input
                type="email"
                placeholder="you@example.com"
                value={authEmail}
                onChange={(e) => setAuthEmail(e.target.value)}
                required
              />
              <label>Password</label>
              <input
                type="password"
                placeholder="••••••••"
                value={authPassword}
                onChange={(e) => setAuthPassword(e.target.value)}
                required
              />
              <div className="modal-actions">
                <button
                  type="button"
                  className="close-btn"
                  onClick={() => setShowAuthModal(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="confirm-btn">
                  {isRegisterMode ? 'Create Account' : 'Sign In'}
                </button>
              </div>
            </form>

            <p className="auth-switch">
              {isRegisterMode ? 'Already have an account?' : "Don't have an account?"}{' '}
              <button
                type="button"
                onClick={() => {
                  setIsRegisterMode(!isRegisterMode);
                  setAuthError('');
                }}
              >
                {isRegisterMode ? 'Sign In' : 'Create Account'}
              </button>
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;