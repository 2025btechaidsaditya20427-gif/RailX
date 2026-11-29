const express = require('express');
const cors = require('cors');
const fs = require('fs');
const initSqlJs = require('sql.js');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const app = express();
const PORT = process.env.PORT || 5001;
const JWT_SECRET = process.env.JWT_SECRET || 'railx_super_secret_key_2026';

app.use(cors());
app.use(express.json());

let db;

const STATIONS = [
  { code: 'NDLS', name: 'New Delhi' },
  { code: 'JP', name: 'Jaipur Jn' },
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

async function initDB() {
  const SQL = await initSqlJs();
  const dbPath = './railx.db';
  const fileBuffer = fs.existsSync(dbPath) ? fs.readFileSync(dbPath) : null;
  const rawDb = fileBuffer ? new SQL.Database(fileBuffer) : new SQL.Database();

  const persist = () => {
    const data = rawDb.export();
    fs.writeFileSync(dbPath, Buffer.from(data));
  };

  db = {
    async exec(sql) {
      rawDb.exec(sql);
      persist();
    },
    async get(sql, params = []) {
      const stmt = rawDb.prepare(sql);
      stmt.bind(params.map((p) => (p === undefined ? null : p)));
      const row = stmt.step() ? stmt.getAsObject() : undefined;
      stmt.free();
      return row;
    },
    async all(sql, params = []) {
      const stmt = rawDb.prepare(sql);
      stmt.bind(params.map((p) => (p === undefined ? null : p)));
      const rows = [];
      while (stmt.step()) {
        rows.push(stmt.getAsObject());
      }
      stmt.free();
      return rows;
    },
    async run(sql, params = []) {
      rawDb.run(
        sql,
        params.map((p) => (p === undefined ? null : p))
      );
      const res = rawDb.exec('SELECT last_insert_rowid() AS id');
      const lastID = res[0]?.values?.[0]?.[0] || 0;
      persist();
      return { lastID };
    },
  };

  await db.exec('PRAGMA foreign_keys = ON;');

  await db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);

  const tableInfo = await db.all('PRAGMA table_info(trains)');
  const hasRouteJson = tableInfo.some((col) => col.name === 'route_json');

  if (!hasRouteJson) {
    await db.exec('DROP TABLE IF EXISTS bookings;');
    await db.exec('DROP TABLE IF EXISTS coaches;');
    await db.exec('DROP TABLE IF EXISTS trains;');
  }

  await db.exec(`
    CREATE TABLE IF NOT EXISTS trains (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      number TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      train_type TEXT NOT NULL,
      days_of_run TEXT NOT NULL,
      route_json TEXT NOT NULL
    );
  `);

  await db.exec(`
    CREATE TABLE IF NOT EXISTS coaches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      train_id INTEGER NOT NULL,
      type TEXT NOT NULL,
      rate_per_km REAL NOT NULL,
      seats INTEGER NOT NULL,
      FOREIGN KEY (train_id) REFERENCES trains(id) ON DELETE CASCADE
    );
  `);

  await db.exec(`
    CREATE TABLE IF NOT EXISTS bookings (
      pnr TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      train_id INTEGER NOT NULL,
      train_number TEXT NOT NULL,
      train_name TEXT NOT NULL,
      from_code TEXT NOT NULL,
      from_name TEXT NOT NULL,
      to_code TEXT NOT NULL,
      to_name TEXT NOT NULL,
      journey_date TEXT NOT NULL,
      departure TEXT NOT NULL,
      arrival TEXT NOT NULL,
      duration TEXT NOT NULL,
      distance INTEGER NOT NULL,
      coach_type TEXT NOT NULL,
      quota TEXT NOT NULL,
      passengers_json TEXT NOT NULL,
      base_fare INTEGER NOT NULL,
      convenience_fee REAL NOT NULL,
      total_fare REAL NOT NULL,
      payment_method TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );
  `);

  const countRow = await db.get('SELECT COUNT(*) AS count FROM trains');
  if (countRow.count === 0) {
    const seedTrains = [
      {
        number: '12015',
        name: 'Ajmer Shatabdi Express',
        train_type: 'SHATABDI',
        days_of_run: 'M T W T F S S',
        route: [
          { code: 'NDLS', name: 'New Delhi', arr: 'Start', dep: '06:10', dist: 0 },
          { code: 'GGN', name: 'Gurugram', arr: '06:40', dep: '06:42', dist: 32 },
          { code: 'AWR', name: 'Alwar Jn', arr: '08:22', dep: '08:25', dist: 157 },
          { code: 'JP', name: 'Jaipur Jn', arr: '10:35', dep: '10:40', dist: 308 },
          { code: 'AII', name: 'Ajmer Jn', arr: '12:55', dep: 'End', dist: 443 },
        ],
        classes: [
          { type: 'CC', rate: 2.85, seats: 18 },
          { type: 'EC', rate: 5.2, seats: 6 },
        ],
      },
      {
        number: '20977',
        name: 'Ajmer - Delhi Vande Bharat',
        train_type: 'VANDE BHARAT',
        days_of_run: 'M T - T F S S',
        route: [
          { code: 'AII', name: 'Ajmer Jn', arr: 'Start', dep: '06:20', dist: 0 },
          { code: 'JP', name: 'Jaipur Jn', arr: '07:45', dep: '07:50', dist: 135 },
          { code: 'AWR', name: 'Alwar Jn', arr: '09:33', dep: '09:35', dist: 286 },
          { code: 'GGN', name: 'Gurugram', arr: '11:13', dep: '11:15', dist: 411 },
          { code: 'NDLS', name: 'New Delhi', arr: '11:45', dep: 'End', dist: 443 },
        ],
        classes: [
          { type: 'CC', rate: 3.2, seats: 14 },
          { type: 'EC', rate: 5.9, seats: 4 },
        ],
      },
      {
        number: '12985',
        name: 'Jaipur Double Decker Exp',
        train_type: 'SUPERFAST',
        days_of_run: 'M T W T F S S',
        route: [
          { code: 'JP', name: 'Jaipur Jn', arr: 'Start', dep: '06:00', dist: 0 },
          { code: 'AWR', name: 'Alwar Jn', arr: '07:52', dep: '07:55', dist: 151 },
          { code: 'GGN', name: 'Gurugram', arr: '09:43', dep: '09:45', dist: 276 },
          { code: 'NDLS', name: 'New Delhi', arr: '10:30', dep: 'End', dist: 308 },
        ],
        classes: [
          { type: 'CC', rate: 1.85, seats: 22 },
          { type: '2S', rate: 0.75, seats: 12 },
        ],
      },
      {
        number: '12413',
        name: 'Pooja Superfast Express',
        train_type: 'SUPERFAST',
        days_of_run: 'M T W T F S S',
        route: [
          { code: 'AII', name: 'Ajmer Jn', arr: 'Start', dep: '14:10', dist: 0 },
          { code: 'JP', name: 'Jaipur Jn', arr: '16:05', dep: '16:15', dist: 135 },
          { code: 'AWR', name: 'Alwar Jn', arr: '18:22', dep: '18:25', dist: 286 },
          { code: 'NDLS', name: 'New Delhi', arr: '21:45', dep: 'End', dist: 443 },
        ],
        classes: [
          { type: 'SL', rate: 0.85, seats: 2 },
          { type: '3A', rate: 2.1, seats: 8 },
          { type: '2A', rate: 3.0, seats: 4 },
        ],
      },
      {
        number: '12957',
        name: 'Swarna Jayanti Rajdhani',
        train_type: 'RAJDHANI',
        days_of_run: 'M T W T F S S',
        route: [
          { code: 'ADI', name: 'Ahmedabad Jn', arr: 'Start', dep: '19:05', dist: 0 },
          { code: 'UDZ', name: 'Udaipur City', arr: '23:00', dep: '23:10', dist: 298 },
          { code: 'AII', name: 'Ajmer Jn', arr: '02:05', dep: '02:15', dist: 560 },
          { code: 'JP', name: 'Jaipur Jn', arr: '04:00', dep: '04:10', dist: 695 },
          { code: 'NDLS', name: 'New Delhi', arr: '08:30', dep: 'End', dist: 1003 },
        ],
        classes: [
          { type: '3A', rate: 2.25, seats: 12 },
          { type: '2A', rate: 3.15, seats: 5 },
          { type: '1A', rate: 5.1, seats: 2 },
        ],
      },
      {
        number: '12951',
        name: 'Mumbai Central Rajdhani',
        train_type: 'RAJDHANI',
        days_of_run: 'M T W T F S S',
        route: [
          { code: 'MMCT', name: 'Mumbai Central', arr: 'Start', dep: '17:00', dist: 0 },
          { code: 'BRC', name: 'Vadodara Jn', arr: '20:55', dep: '21:05', dist: 392 },
          { code: 'KOTA', name: 'Kota Jn', arr: '03:10', dep: '03:15', dist: 920 },
          { code: 'NDLS', name: 'New Delhi', arr: '08:32', dep: 'End', dist: 1384 },
        ],
        classes: [
          { type: '3A', rate: 2.3, seats: 10 },
          { type: '2A', rate: 3.2, seats: 4 },
          { type: '1A', rate: 5.15, seats: 2 },
        ],
      },
      {
        number: '12975',
        name: 'Mysuru - Jaipur Superfast',
        train_type: 'SUPERFAST',
        days_of_run: '- - - T - S -',
        route: [
          { code: 'SBC', name: 'KSR Bengaluru', arr: 'Start', dep: '13:00', dist: 0 },
          { code: 'BPL', name: 'Bhopal Jn', arr: '16:30', dep: '16:40', dist: 1740 },
          { code: 'KOTA', name: 'Kota Jn', arr: '01:05', dep: '01:15', dist: 2180 },
          { code: 'JP', name: 'Jaipur Jn', arr: '06:45', dep: 'End', dist: 2420 },
        ],
        classes: [
          { type: 'SL', rate: 0.72, seats: 16 },
          { type: '3A', rate: 1.9, seats: 7 },
          { type: '2A', rate: 2.75, seats: 3 },
        ],
      },
      {
        number: '12301',
        name: 'Howrah - New Delhi Rajdhani',
        train_type: 'RAJDHANI',
        days_of_run: 'M T W T F S S',
        route: [
          { code: 'HWH', name: 'Howrah Jn', arr: 'Start', dep: '16:50', dist: 0 },
          { code: 'CNB', name: 'Kanpur Central', arr: '04:40', dep: '04:45', dist: 1018 },
          { code: 'NDLS', name: 'New Delhi', arr: '10:05', dep: 'End', dist: 1451 },
        ],
        classes: [
          { type: '3A', rate: 2.25, seats: 11 },
          { type: '2A', rate: 3.15, seats: 5 },
          { type: '1A', rate: 5.1, seats: 2 },
        ],
      },
    ];

    for (const t of seedTrains) {
      const res = await db.run(
        'INSERT INTO trains (number, name, train_type, days_of_run, route_json) VALUES (?, ?, ?, ?, ?)',
        [t.number, t.name, t.train_type, t.days_of_run, JSON.stringify(t.route)]
      );
      for (const c of t.classes) {
        await db.run(
          'INSERT INTO coaches (train_id, type, rate_per_km, seats) VALUES (?, ?, ?, ?)',
          [res.lastID, c.type, c.rate, c.seats]
        );
      }
    }
    console.log('Seeded initial railway routes and train schedules.');
  }
}

function calcDuration(depStr, arrStr, distance) {
  if (!depStr || !arrStr || depStr === 'Start' || arrStr === 'End') {
    const mins = Math.round((distance / 68) * 60);
    return `${Math.floor(mins / 60)}h ${String(mins % 60).padStart(2, '0')}m`;
  }
  const [dh, dm] = depStr.split(':').map(Number);
  const [ah, am] = arrStr.split(':').map(Number);
  let diff = ah * 60 + am - (dh * 60 + dm);
  if (diff <= 0) diff += 24 * 60;
  if (distance > 1200 && diff < 720) diff += 24 * 60;
  return `${Math.floor(diff / 60)}h ${String(diff % 60).padStart(2, '0')}m`;
}

function allocateBerth(coachType, berthPref) {
  const coachPrefix = {
    SL: 'S',
    '3A': 'B',
    '2A': 'A',
    '1A': 'H',
    CC: 'C',
    EC: 'E',
    '2S': 'D',
  }[coachType] || 'B';

  const prefCodeMap = {
    Lower: 'LB',
    Middle: 'MB',
    Upper: 'UB',
    'Side Lower': 'SL',
    'Side Upper': 'SU',
    'Window Side': 'WS',
  };

  const coachNum = Math.floor(1 + Math.random() * 6);
  const berthNo = Math.floor(1 + Math.random() * 64);
  const resolvedPref =
    prefCodeMap[berthPref] ||
    (['CC', 'EC', '2S'].includes(coachType) ? 'WS' : ['LB', 'MB', 'UB', 'SL'][berthNo % 4]);

  return {
    coach: `${coachPrefix}${coachNum}`,
    berthNo,
    berthType: resolvedPref,
  };
}

async function getQueueCounts(trainId, coachType) {
  const activeBookings = await db.all(
    "SELECT passengers_json FROM bookings WHERE train_id = ? AND coach_type = ? AND status != 'CANCELLED'",
    [trainId, coachType]
  );
  let racCount = 0;
  let wlCount = 0;
  for (const b of activeBookings) {
    const paxList = JSON.parse(b.passengers_json);
    for (const p of paxList) {
      if (p.currentStatus.startsWith('RAC')) racCount++;
      if (p.currentStatus.startsWith('WL')) wlCount++;
    }
  }
  return { racCount, wlCount };
}

function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  if (!token) return res.status(401).json({ message: 'Please log in to continue.' });

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) return res.status(403).json({ message: 'Session expired. Please log in again.' });
    req.user = user;
    next();
  });
}

function formatBooking(row) {
  return {
    pnr: row.pnr,
    trainId: row.train_id,
    trainNumber: row.train_number,
    trainName: row.train_name,
    fromCode: row.from_code,
    fromName: row.from_name,
    toCode: row.to_code,
    toName: row.to_name,
    date: row.journey_date,
    departure: row.departure,
    arrival: row.arrival,
    duration: row.duration,
    distance: row.distance,
    coachType: row.coach_type,
    quota: row.quota,
    passengers: JSON.parse(row.passengers_json),
    baseFare: row.base_fare,
    convenienceFee: row.convenience_fee,
    totalFare: row.total_fare,
    paymentMethod: row.payment_method,
    status: row.status,
    bookedAt: row.created_at,
  };
}

// --- AUTH ROUTES ---
app.post('/api/auth/register', async (req, res) => {
  const { name, email, password } = req.body;
  if (!name || !email || !password) {
    return res.status(400).json({ message: 'Name, email, and password are required.' });
  }
  try {
    const existing = await db.get('SELECT * FROM users WHERE email = ?', [email.toLowerCase().trim()]);
    if (existing) return res.status(400).json({ message: 'An account with this email already exists.' });

    const hashed = await bcrypt.hash(password, 10);
    const result = await db.run('INSERT INTO users (name, email, password) VALUES (?, ?, ?)', [
      name.trim(),
      email.toLowerCase().trim(),
      hashed,
    ]);
    const user = { id: result.lastID, name: name.trim(), email: email.toLowerCase().trim() };
    const token = jwt.sign(user, JWT_SECRET, { expiresIn: '7d' });
    res.status(201).json({ token, user });
  } catch (err) {
    res.status(500).json({ message: 'Registration failed. Please try again.' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body;
  try {
    const dbUser = await db.get('SELECT * FROM users WHERE email = ?', [email.toLowerCase().trim()]);
    if (!dbUser || !(await bcrypt.compare(password, dbUser.password))) {
      return res.status(400).json({ message: 'Invalid email or password.' });
    }
    const user = { id: dbUser.id, name: dbUser.name, email: dbUser.email };
    const token = jwt.sign(user, JWT_SECRET, { expiresIn: '7d' });
    res.json({ token, user });
  } catch (err) {
    res.status(500).json({ message: 'Login failed. Please try again.' });
  }
});

// --- STATIONS & TRAIN SEARCH ---
app.get('/api/stations', (req, res) => {
  res.json(STATIONS);
});

app.get('/api/trains/search', async (req, res) => {
  const { from, to, quota = 'GENERAL' } = req.query;
  if (!from || !to) {
    return res.status(400).json({ message: 'Please select both source and destination stations.' });
  }
  if (from === to) {
    return res.status(400).json({ message: 'Source and destination stations cannot be the same.' });
  }

  try {
    const allTrains = await db.all('SELECT * FROM trains');
    const allCoaches = await db.all('SELECT * FROM coaches');
    const matched = [];

    for (const train of allTrains) {
      const route = JSON.parse(train.route_json);
      const fromIdx = route.findIndex((s) => s.code === from.toUpperCase());
      const toIdx = route.findIndex((s) => s.code === to.toUpperCase());

      if (fromIdx === -1 || toIdx === -1) continue;

      const isReverse = fromIdx > toIdx;
      const segment = isReverse
        ? route.slice(toIdx, fromIdx + 1).reverse()
        : route.slice(fromIdx, toIdx + 1);

      const startStop = segment[0];
      const endStop = segment[segment.length - 1];
      const distance = Math.abs(endStop.dist - startStop.dist);

      const depTime = isReverse
        ? `${String((parseInt(startStop.arr.split(':')[0] || '08', 10) + 6) % 24).padStart(2, '0')}:15`
        : startStop.dep === 'Start'
        ? '06:30'
        : startStop.dep;

      const duration = calcDuration(
        isReverse ? null : depTime,
        isReverse ? null : endStop.arr,
        distance
      );

      const [dh, dm] = depTime.split(':').map(Number);
      const [durH, durM] = duration.replace('m', '').split('h ').map(Number);
      const totalMins = dh * 60 + dm + durH * 60 + durM;
      const arrTime = isReverse
        ? `${String(Math.floor(totalMins / 60) % 24).padStart(2, '0')}:${String(totalMins % 60).padStart(2, '0')}`
        : endStop.arr === 'End'
        ? `${String(Math.floor(totalMins / 60) % 24).padStart(2, '0')}:${String(totalMins % 60).padStart(2, '0')}`
        : endStop.arr;

      const trainCoaches = allCoaches.filter((c) => c.train_id === train.id);
      const classes = [];

      for (const c of trainCoaches) {
        let basePrice = Math.max(120, Math.round(distance * c.rate_per_km));
        if (quota === 'TATKAL') basePrice = Math.round(basePrice * 1.3);
        if (quota === 'SENIOR CITIZEN') basePrice = Math.round(basePrice * 0.6);

        let statusText = `AVL ${c.seats}`;
        let statusCategory = 'AVL';

        if (c.seats <= 0) {
          const { racCount, wlCount } = await getQueueCounts(train.id, c.type);
          if (racCount < 4) {
            statusText = `RAC ${racCount + 1}`;
            statusCategory = 'RAC';
          } else {
            statusText = `WL ${wlCount + 1}`;
            statusCategory = 'WL';
          }
        }

        classes.push({
          type: c.type,
          price: basePrice,
          seats: c.seats,
          statusText,
          statusCategory,
        });
      }

      matched.push({
        id: train.id,
        number: train.number,
        name: train.name,
        trainType: train.train_type,
        daysOfRun: train.days_of_run,
        fromCode: startStop.code,
        fromName: startStop.name,
        toCode: endStop.code,
        toName: endStop.name,
        departure: depTime,
        arrival: arrTime,
        duration,
        distance,
        route: segment,
        classes,
      });
    }

    res.json(matched);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Failed to search trains. Please try again.' });
  }
});

// --- BOOKING WITH MULTI-PASSENGER + RAC/WL ---
app.post('/api/bookings', authenticateToken, async (req, res) => {
  const {
    trainId,
    fromCode,
    fromName,
    toCode,
    toName,
    date,
    departure,
    arrival,
    duration,
    distance,
    coachType,
    quota,
    unitFare,
    passengers,
    paymentMethod,
  } = req.body;

  if (!passengers || passengers.length === 0 || passengers.length > 4) {
    return res.status(400).json({ message: 'Please provide details for 1 to 4 passengers.' });
  }

  try {
    const train = await db.get('SELECT * FROM trains WHERE id = ?', [trainId]);
    const coach = await db.get('SELECT * FROM coaches WHERE train_id = ? AND type = ?', [
      trainId,
      coachType,
    ]);
    if (!train || !coach) return res.status(404).json({ message: 'Train or coach class not found.' });

    let remainingSeats = coach.seats;
    let { racCount, wlCount } = await getQueueCounts(trainId, coachType);
    const allocatedPassengers = [];

    for (const pax of passengers) {
      if (remainingSeats > 0) {
        remainingSeats -= 1;
        const berth = allocateBerth(coachType, pax.berthPref);
        allocatedPassengers.push({
          name: pax.name.trim(),
          age: Number(pax.age),
          gender: pax.gender,
          berthPref: pax.berthPref || 'No Preference',
          bookingStatus: `CNF/${berth.coach}/${berth.berthNo}/${berth.berthType}`,
          currentStatus: `CNF/${berth.coach}/${berth.berthNo}/${berth.berthType}`,
        });
      } else if (racCount < 4) {
        racCount += 1;
        allocatedPassengers.push({
          name: pax.name.trim(),
          age: Number(pax.age),
          gender: pax.gender,
          berthPref: pax.berthPref || 'No Preference',
          bookingStatus: `RAC ${racCount}`,
          currentStatus: `RAC ${racCount}`,
        });
      } else {
        wlCount += 1;
        allocatedPassengers.push({
          name: pax.name.trim(),
          age: Number(pax.age),
          gender: pax.gender,
          berthPref: pax.berthPref || 'No Preference',
          bookingStatus: `WL ${wlCount}`,
          currentStatus: `WL ${wlCount}`,
        });
      }
    }

    await db.run('UPDATE coaches SET seats = ? WHERE id = ?', [remainingSeats, coach.id]);

    const baseFare = unitFare * passengers.length;
    const convenienceFee = ['SL', '2S'].includes(coachType) ? 17.7 : 35.4;
    const totalFare = Number((baseFare + convenienceFee).toFixed(2));
    const pnr = String(Math.floor(2000000000 + Math.random() * 7000000000));

    const overallStatus = allocatedPassengers.every((p) => p.currentStatus.startsWith('CNF'))
      ? 'CONFIRMED'
      : allocatedPassengers.some((p) => p.currentStatus.startsWith('RAC'))
      ? 'RAC'
      : 'WAITING LIST';

    await db.run(
      `INSERT INTO bookings (
        pnr, user_id, train_id, train_number, train_name, from_code, from_name, to_code, to_name,
        journey_date, departure, arrival, duration, distance, coach_type, quota, passengers_json,
        base_fare, convenience_fee, total_fare, payment_method, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        pnr,
        req.user.id,
        train.id,
        train.number,
        train.name,
        fromCode,
        fromName,
        toCode,
        toName,
        date,
        departure,
        arrival,
        duration,
        distance,
        coachType,
        quota,
        JSON.stringify(allocatedPassengers),
        baseFare,
        convenienceFee,
        totalFare,
        paymentMethod || 'UPI',
        overallStatus,
      ]
    );

    const saved = await db.get('SELECT * FROM bookings WHERE pnr = ?', [pnr]);
    res.status(201).json(formatBooking(saved));
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Failed to book ticket. Please try again.' });
  }
});

// --- CANCEL TICKET + AUTO-UPGRADE RAC/WL ---
app.patch('/api/bookings/:pnr/cancel', authenticateToken, async (req, res) => {
  try {
    const ticket = await db.get('SELECT * FROM bookings WHERE pnr = ? AND user_id = ?', [
      req.params.pnr,
      req.user.id,
    ]);
    if (!ticket) return res.status(404).json({ message: 'Booking not found.' });
    if (ticket.status === 'CANCELLED') {
      return res.status(400).json({ message: 'This ticket is already cancelled.' });
    }

    const paxList = JSON.parse(ticket.passengers_json);
    let freedConfirmedSeats = 0;

    const cancelledPax = paxList.map((p) => {
      if (p.currentStatus.startsWith('CNF')) freedConfirmedSeats += 1;
      return { ...p, currentStatus: 'CAN (Cancelled)' };
    });

    await db.run("UPDATE bookings SET status = 'CANCELLED', passengers_json = ? WHERE pnr = ?", [
      JSON.stringify(cancelledPax),
      ticket.pnr,
    ]);

    if (freedConfirmedSeats > 0) {
      const waitingBookings = await db.all(
        "SELECT * FROM bookings WHERE train_id = ? AND coach_type = ? AND status IN ('RAC', 'WAITING LIST') ORDER BY created_at ASC",
        [ticket.train_id, ticket.coach_type]
      );

      for (const wb of waitingBookings) {
        if (freedConfirmedSeats <= 0) break;
        const wPax = JSON.parse(wb.passengers_json);
        let modified = false;

        for (let i = 0; i < wPax.length; i++) {
          if (
            freedConfirmedSeats > 0 &&
            (wPax[i].currentStatus.startsWith('RAC') || wPax[i].currentStatus.startsWith('WL'))
          ) {
            const berth = allocateBerth(ticket.coach_type, wPax[i].berthPref);
            wPax[i].currentStatus = `CNF/${berth.coach}/${berth.berthNo}/${berth.berthType}`;
            freedConfirmedSeats -= 1;
            modified = true;
          }
        }

        if (modified) {
          const newStatus = wPax.every((p) => p.currentStatus.startsWith('CNF'))
            ? 'CONFIRMED'
            : wPax.some((p) => p.currentStatus.startsWith('RAC'))
            ? 'RAC'
            : 'WAITING LIST';

          await db.run('UPDATE bookings SET status = ?, passengers_json = ? WHERE pnr = ?', [
            newStatus,
            JSON.stringify(wPax),
            wb.pnr,
          ]);
        }
      }

      if (freedConfirmedSeats > 0) {
        await db.run('UPDATE coaches SET seats = seats + ? WHERE train_id = ? AND type = ?', [
          freedConfirmedSeats,
          ticket.train_id,
          ticket.coach_type,
        ]);
      }
    }

    const updated = await db.get('SELECT * FROM bookings WHERE pnr = ?', [ticket.pnr]);
    res.json(formatBooking(updated));
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Failed to cancel ticket.' });
  }
});

app.get('/api/bookings', authenticateToken, async (req, res) => {
  try {
    const rows = await db.all('SELECT * FROM bookings WHERE user_id = ? ORDER BY created_at DESC', [
      req.user.id,
    ]);
    res.json(rows.map(formatBooking));
  } catch (err) {
    res.status(500).json({ message: 'Failed to load bookings.' });
  }
});

app.get('/api/pnr/:pnr', async (req, res) => {
  try {
    const ticket = await db.get('SELECT * FROM bookings WHERE pnr = ?', [req.params.pnr.trim()]);
    if (!ticket) return res.status(404).json({ message: 'No booking found for the given PNR number.' });
    res.json(formatBooking(ticket));
  } catch (err) {
    res.status(500).json({ message: 'Failed to retrieve PNR status.' });
  }
});

initDB().then(() => {
  app.listen(PORT, () => {
    console.log(`RailX Reservation API running at http://localhost:${PORT}`);
  });
});