// server.js
const express = require('express');
const bodyParser = require('body-parser');
const cors = require('cors');
const path = require('path');
const Database = require('better-sqlite3');

const app = express();
app.use(cors());
app.use(bodyParser.json());
app.use(express.static(path.join(__dirname, 'public')));

// Init SQLite DB
const db = new Database(path.join(__dirname, 'database.db'));
db.pragma('journal_mode = WAL');

// Create table if not exists
db.prepare(`CREATE TABLE IF NOT EXISTS measurements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nodeId TEXT NOT NULL,
  dateTime TEXT NOT NULL,
  temperature REAL NOT NULL,
  humidity REAL NOT NULL
)`).run();

// POST Measurements - add record
// Endpoint: POST /api/measurements
// body: { nodeId: string, temperature: number, humidity: number }
app.post('/api/measurements', (req, res) => {
  try {
    const { nodeId, temperature, humidity } = req.body;
    if (typeof nodeId !== 'string' || typeof temperature !== 'number' || typeof humidity !== 'number') {
      return res.status(400).json({ error: 'Invalid payload. Required { nodeId: string, temperature: number, humidity: number }' });
    }

    const dateTime = new Date().toISOString();
    const stmt = db.prepare(`INSERT INTO measurements (nodeId, dateTime, temperature, humidity) VALUES (?, ?, ?, ?)`);
    stmt.run(nodeId, dateTime, temperature, humidity);

    return res.status(201).json({ ok: true, record: { nodeId, dateTime, temperature, humidity } });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Internal error' });
  }
});

// GET Measurements - query by date range
// Endpoint: GET /api/measurements?dateFrom=...&dateTo=...
// Returns aggregated structure:
// { measurements: [{ nodeId, temperatures: [{dateTime, value}], humidities: [{dateTime, value}] }] }
app.get('/api/measurements', (req, res) => {
  try {
    const { dateFrom, dateTo } = req.query;
    if (!dateFrom || !dateTo) {
      return res.status(400).json({ error: 'Provide dateFrom and dateTo query parameters in ISO format.' });
    }
    const from = new Date(dateFrom);
    const to = new Date(dateTo);
    if (isNaN(from.getTime()) || isNaN(to.getTime())) {
      return res.status(400).json({ error: 'Invalid dateFrom or dateTo' });
    }

    const stmt = db.prepare(`SELECT nodeId, dateTime, temperature, humidity FROM measurements WHERE dateTime BETWEEN ? AND ? ORDER BY dateTime ASC`);
    const rows = stmt.all(dateFrom, dateTo);

    const map = new Map();
    rows.forEach(r => {
      const node = map.get(r.nodeId) || { nodeId: r.nodeId, temperatures: [], humidities: [] };
      node.temperatures.push({ dateTime: r.dateTime, value: r.temperature });
      node.humidities.push({ dateTime: r.dateTime, value: r.humidity });
      map.set(r.nodeId, node);
    });

    const measurements = Array.from(map.values());
    res.json({ measurements });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Internal error' });
  }
});

// Fallback: serve index.html for other routes
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server listening on http://localhost:${PORT}`));