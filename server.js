const express = require('express');
const fs      = require('fs');
const path    = require('path');

const app = express();
const PORT           = process.env.PORT            || 3000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD  || 'basebody2024';
const DATA_FILE      = process.env.DATA_FILE       || path.join(__dirname, 'data.json');
const PAY_PER_VIDEO  = 30;

// ── JSON FILE DATABASE ─────────────────────────────────────────────────────
// Format: { nextId: number, submissions: Submission[] }
function loadDB() {
  if (!fs.existsSync(DATA_FILE)) return { nextId: 1, submissions: [] };
  try { return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')); }
  catch { return { nextId: 1, submissions: [] }; }
}
function saveDB(db) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(db, null, 2));
}

let DB = loadDB();

// ── MIDDLEWARE ─────────────────────────────────────────────────────────────
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

function requireAdmin(req, res, next) {
  if (req.headers['x-admin-password'] !== ADMIN_PASSWORD)
    return res.status(401).json({ error: 'Unauthorized' });
  next();
}

// ── CREATOR ROUTES ─────────────────────────────────────────────────────────

// POST /api/submissions
app.post('/api/submissions', (req, res) => {
  const { creator_name, video_link, notes } = req.body;
  if (!creator_name?.trim()) return res.status(400).json({ error: 'creator_name is required' });
  if (!video_link?.trim())   return res.status(400).json({ error: 'video_link is required' });
  if (!video_link.startsWith('http')) return res.status(400).json({ error: 'video_link must be a valid URL' });

  const record = {
    id:             DB.nextId++,
    creator_name:   creator_name.trim(),
    video_link:     video_link.trim(),
    notes:          (notes || '').trim(),
    submitted_date: new Date().toISOString().split('T')[0],
    status:         'Pending',
    payment_amount: 0,
    created_at:     new Date().toISOString(),
  };
  DB.submissions.push(record);
  saveDB(DB);
  res.status(201).json({ id: record.id, status: record.status });
});

// GET /api/submissions?creator=name
app.get('/api/submissions', (req, res) => {
  const { creator } = req.query;
  if (!creator?.trim()) return res.status(400).json({ error: 'creator param is required' });
  const q = creator.trim().toLowerCase();
  const results = DB.submissions
    .filter(s => s.creator_name.toLowerCase().includes(q))
    .sort((a, b) => b.submitted_date.localeCompare(a.submitted_date) || b.id - a.id);
  res.json(results);
});

// ── ADMIN ROUTES ───────────────────────────────────────────────────────────

// POST /api/admin/login
app.post('/api/admin/login', (req, res) => {
  if (req.body?.password === ADMIN_PASSWORD) return res.json({ ok: true });
  res.status(401).json({ error: 'Incorrect password' });
});

// GET /api/admin/submissions
app.get('/api/admin/submissions', requireAdmin, (req, res) => {
  const { creator, status } = req.query;
  let results = DB.submissions.slice();
  if (creator?.trim()) {
    const q = creator.trim().toLowerCase();
    results = results.filter(s => s.creator_name.toLowerCase().includes(q));
  }
  if (status?.trim()) results = results.filter(s => s.status === status.trim());
  results.sort((a, b) => b.submitted_date.localeCompare(a.submitted_date) || b.id - a.id);
  res.json(results);
});

// GET /api/admin/stats
app.get('/api/admin/stats', requireAdmin, (req, res) => {
  const stats = { total: 0, Pending: 0, Approved: 0, Posted: 0, Paid: 0, Rejected: 0, totalPaidOut: 0 };
  DB.submissions.forEach(s => {
    stats.total++;
    stats[s.status] = (stats[s.status] || 0) + 1;
    if (s.status === 'Paid') stats.totalPaidOut += PAY_PER_VIDEO;
  });
  res.json(stats);
});

// PATCH /api/admin/submissions/:id
app.patch('/api/admin/submissions/:id', requireAdmin, (req, res) => {
  const id = parseInt(req.params.id, 10);
  const rec = DB.submissions.find(s => s.id === id);
  if (!rec) return res.status(404).json({ error: 'Not found' });

  const valid = ['Pending', 'Approved', 'Posted', 'Paid', 'Rejected'];
  const { status, notes } = req.body;
  if (status && !valid.includes(status)) return res.status(400).json({ error: 'Invalid status' });

  if (status) rec.status = status;
  if (notes !== undefined) rec.notes = notes;
  if (rec.status === 'Paid') rec.payment_amount = PAY_PER_VIDEO;

  saveDB(DB);
  res.json({ id: rec.id, status: rec.status, payment_amount: rec.payment_amount });
});

// ── START ──────────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`✅  UGC Tracker  →  http://localhost:${PORT}`);
  console.log(`    Admin password: ${ADMIN_PASSWORD}`);
  console.log(`    Data file: ${DATA_FILE}`);
});
