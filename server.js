require('dotenv').config();
const express = require('express');
const cors = require('cors');

const { connectDb, getDb, listPublicCollections } = require('./src/db');
const { hash } = require('./src/hash');
const { sendOtpEmail } = require('./src/mailer');
const { ensureOtpIndex, putOtp, getOtp, removeOtp } = require('./src/otp');
const { readGoogleSheetAsRows } = require('./src/googleSheetCsv');

const ADMIN_ID_REGEX = /^[a-zA-Z][a-zA-Z0-9._-]*@gate99\.com$/;
const SETTINGS_TABLE = 'Settings';

const app = express();

// ---------- CORS ----------
// db-connector.js posts with Content-Type: text/plain to dodge the
// preflight — we still need to send back CORS headers so the browser
// is allowed to read the response.
const allowedOrigin = process.env.ALLOWED_ORIGIN || '*';
app.use(cors({ origin: allowedOrigin === '*' ? true : allowedOrigin.split(',') }));

// Body may arrive as text/plain (dbPost) — parse it as raw text, then
// JSON.parse manually, same as Code.gs's JSON.parse(e.postData.contents).
app.use(express.text({ type: ['text/plain', 'application/json'], limit: '2mb' }));

function jsonOut(res, obj) {
  res.json(obj);
}

function err(res, message) {
  jsonOut(res, { status: 'error', message });
}

// ---------- table helpers (a "table" = a MongoDB collection) ----------
async function readTableRows(tableName) {
  const rows = await getDb().collection(tableName).find({}).toArray();
  return rows.map((r) => {
    const copy = Object.assign({}, r);
    delete copy._id; // internal Mongo id, not part of the original Sheets shape
    return copy;
  });
}

async function appendRow(tableName, record) {
  await getDb().collection(tableName).insertOne(Object.assign({}, record));
}

async function findRowByKey(tableName, keyField, keyValue) {
  const needle = String(keyValue).toLowerCase().trim();
  const rows = await readTableRows(tableName);
  return rows.find((r) => String(r[keyField] || '').toLowerCase().trim() === needle) || null;
}

async function getSettingsMap() {
  const rows = await readTableRows(SETTINGS_TABLE);
  const map = {};
  rows.forEach((r) => { map[r.key] = r.value; });
  return map;
}

// =====================================================================
// GET  (mirrors Code.gs doGet — same ?action=... query params)
// =====================================================================
app.get('/', async (req, res) => {
  const action = req.query.action;
  try {
    if (action === 'ping') {
      const tables = await listPublicCollections();
      return jsonOut(res, { status: 'ok', dbName: getDb().databaseName, tables });
    }

    if (action === 'listTables') {
      const tables = await listPublicCollections();
      return jsonOut(res, { status: 'success', tables });
    }

    if (action === 'getAll') {
      const table = req.query.table;
      if (!table) return err(res, 'table parameter chahiye');
      const rows = await readTableRows(table);
      const cleaned = rows.map((r) => { const c = Object.assign({}, r); delete c.passwordHash; return c; });
      return jsonOut(res, { status: 'success', data: cleaned });
    }

    if (action === 'checkAdminIdExists') {
      const aid = String(req.query.adminId || '').toLowerCase().trim();
      const rows = await readTableRows('Admin Logs');
      const exists = rows.some((r) => String(r.adminId || '').toLowerCase().trim() === aid);
      return jsonOut(res, { status: 'success', exists });
    }

    if (action === 'sendOtp') {
      const { email, purpose, name } = req.query;
      if (!email) return err(res, 'email chahiye');
      const otp = String(Math.floor(100000 + Math.random() * 900000));
      await putOtp(email, purpose, otp);
      try {
        await sendOtpEmail(email, otp, name);
      } catch (mailErr) {
        return err(res, 'OTP email bhejne me dikkat hui: ' + mailErr.message + ' (.env me SMTP settings check karein).');
      }
      return jsonOut(res, { status: 'success', message: 'OTP bhej diya gaya hai' });
    }

    if (action === 'verifyOtp') {
      const { email, otp, purpose } = req.query;
      if (!email || !otp) return err(res, 'email aur otp dono chahiye');
      const cached = await getOtp(email, purpose);
      if (!cached) return err(res, 'OTP expire ho gaya ya bheja hi nahi gaya. Dobara "Send OTP" try karein.');
      if (String(cached) !== String(otp).trim()) return err(res, 'OTP galat hai');
      await removeOtp(email, purpose);
      return jsonOut(res, { status: 'success', message: 'OTP verify ho gaya' });
    }

    if (action === 'login') {
      const { username, password, otp } = req.query;
      if (!username || !password || !otp) return err(res, 'Username, Password aur OTP teeno chahiye');
      const uname = username.trim().toLowerCase();
      const isAdmin = /@gate99\.com$/.test(uname);
      const tableName = isAdmin ? 'Admin Logs' : 'Students';
      const idField = isAdmin ? 'adminId' : 'email';

      const match = await findRowByKey(tableName, idField, uname);
      if (!match) return err(res, 'Username ya password galat hai');
      if (String(match.passwordHash) !== hash(password)) return err(res, 'Username ya password galat hai');

      const cachedOtp = await getOtp(match.email || uname, 'login');
      if (!cachedOtp || String(cachedOtp) !== String(otp).trim()) {
        return err(res, 'OTP galat ya expire ho gaya hai');
      }
      await removeOtp(match.email || uname, 'login');

      const profile = Object.assign({}, match);
      delete profile.passwordHash;
      return jsonOut(res, { status: 'success', role: isAdmin ? 'admin' : 'student', profile });
    }

    if (action === 'getSettings') {
      return jsonOut(res, { status: 'success', settings: await getSettingsMap() });
    }

    if (action === 'getPyqSheet') {
      const { sheetUrl, tabName } = req.query;
      if (!sheetUrl) return err(res, 'sheetUrl chahiye');
      try {
        const questions = await readGoogleSheetAsRows(sheetUrl, tabName);
        return jsonOut(res, { status: 'success', questions });
      } catch (sheetErr) {
        return err(res, sheetErr.message);
      }
    }

    if (action === 'getFeedback') {
      const settings = await getSettingsMap();
      try {
        const data = settings.feedbackSheetUrl
          ? await readGoogleSheetAsRows(settings.feedbackSheetUrl)
          : await readTableRows('Feedback');
        return jsonOut(res, { status: 'success', data });
      } catch (feedbackErr) {
        return err(res, feedbackErr.message);
      }
    }

    return err(res, 'Unknown action: ' + action);
  } catch (e) {
    return err(res, e.message);
  }
});

// =====================================================================
// POST  (mirrors Code.gs doPost — same __action body field)
// =====================================================================
app.post('/', async (req, res) => {
  let data;
  try {
    data = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
  } catch (e) {
    return err(res, 'Body JSON parse nahi hui');
  }

  const action = data.__action;
  try {
    if (action === 'writeRow') {
      if (!data.table || !data.data) return err(res, 'table aur data dono chahiye');
      await appendRow(data.table, data.data);
      return jsonOut(res, { status: 'success', message: data.table + ' me row add ho gayi' });
    }

    if (action === 'updateRow') {
      const { table, keyField, keyValue, patch } = data;
      const col = getDb().collection(table);
      const needle = String(keyValue).toLowerCase().trim();
      const rows = await col.find({}).toArray();
      const target = rows.find((r) => String(r[keyField] || '').toLowerCase().trim() === needle);
      if (!target) return err(res, keyField + ' = ' + keyValue + ' nahi mila');
      await col.updateOne({ _id: target._id }, { $set: patch });
      return jsonOut(res, { status: 'success', message: 'Update ho gaya' });
    }

    if (action === 'deleteRow') {
      const { table, keyField, keyValue } = data;
      const col = getDb().collection(table);
      const needle = String(keyValue).toLowerCase().trim();
      const rows = await col.find({}).toArray();
      const target = rows.find((r) => String(r[keyField] || '').toLowerCase().trim() === needle);
      if (!target) return err(res, keyField + ' = ' + keyValue + ' nahi mila');
      await col.deleteOne({ _id: target._id });
      return jsonOut(res, { status: 'success', message: 'Delete ho gaya' });
    }

    if (action === 'adminRegister') {
      const adminId = String(data.adminId || '').trim().toLowerCase();
      if (!ADMIN_ID_REGEX.test(adminId)) {
        return err(res, 'Admin ID "name@gate99.com" format me hona chahiye (e.g. rahul@gate99.com)');
      }
      if (!data.adminName || !data.email || !data.mobile || !data.password) {
        return err(res, 'Sabhi fields (Admin Name, Email, Mobile, Password) bharna zaroori hai');
      }
      const dup = await findRowByKey('Admin Logs', 'adminId', adminId);
      if (dup) return err(res, 'Ye Admin ID pehle se registered hai');
      await appendRow('Admin Logs', {
        adminId, adminName: data.adminName, email: data.email, mobile: data.mobile,
        passwordHash: hash(data.password), registeredAt: new Date().toISOString()
      });
      return jsonOut(res, { status: 'success', message: 'Admin registered ho gaya', adminId });
    }

    if (action === 'generateCourse') {
      const courseId = String(data.courseId || '').trim().toUpperCase();
      if (!courseId || !data.courseName || data.fees === undefined || data.fees === '') {
        return err(res, 'Course ID, Course Name aur Fees teeno chahiye');
      }
      const dup = await findRowByKey('Courses', 'courseId', courseId);
      if (dup) return err(res, 'Course ID "' + courseId + '" pehle se maujood hai — modify karke use update karein');
      await appendRow('Courses', {
        courseId, courseName: data.courseName, fees: Number(data.fees),
        videoLectures: JSON.stringify(data.videoLectures || []), createdAt: new Date().toISOString()
      });
      return jsonOut(res, { status: 'success', message: 'Course "' + courseId + '" generate ho gaya' });
    }

    if (action === 'updateCourse') {
      const courseId = String(data.courseId || '').trim().toUpperCase();
      if (!courseId) return err(res, 'courseId chahiye');
      const col = getDb().collection('Courses');
      const existing = await findRowByKey('Courses', 'courseId', courseId);
      if (!existing) return err(res, 'Course "' + courseId + '" nahi mila');
      const patch = {};
      if (data.courseName !== undefined) patch.courseName = data.courseName;
      if (data.fees !== undefined) patch.fees = Number(data.fees);
      if (data.videoLectures !== undefined) patch.videoLectures = JSON.stringify(data.videoLectures);
      if (data.fullLengthTests !== undefined) patch.fullLengthTests = JSON.stringify(data.fullLengthTests);
      if (data.subjectTests !== undefined) patch.subjectTests = JSON.stringify(data.subjectTests);
      if (data.topicTests !== undefined) patch.topicTests = JSON.stringify(data.topicTests);
      await col.updateOne({ courseId: existing.courseId }, { $set: patch });
      return jsonOut(res, { status: 'success', message: 'Course update ho gaya' });
    }

    if (action === 'saveSetting') {
      const { key, value } = data;
      if (!key) return err(res, 'key chahiye');
      const col = getDb().collection(SETTINGS_TABLE);
      await col.updateOne({ key }, { $set: { key, value } }, { upsert: true });
      return jsonOut(res, { status: 'success', message: 'Setting save ho gayi' });
    }

    if (action === 'studentRegister') {
      const email = String(data.email || '').trim().toLowerCase();
      if (!email || !data.name || !data.mobile || !data.password) {
        return err(res, 'Naam, Email, Mobile aur Password sabhi zaroori hain');
      }
      const dup = await findRowByKey('Students', 'email', email);
      if (dup) return err(res, 'Ye email pehle se registered hai — seedha login karein');
      await appendRow('Students', {
        sid: email, name: data.name, email, mobile: data.mobile,
        passwordHash: hash(data.password), registeredAt: new Date().toISOString()
      });
      return jsonOut(res, { status: 'success', message: 'Registration ho gaya — ab login karein' });
    }

    if (action === 'enrollCourse') {
      if (!data.sid || !data.cid) return err(res, 'sid aur cid dono chahiye');
      await appendRow('Enroll Logs', {
        sid: data.sid, cid: data.cid, fees: data.fees !== undefined ? Number(data.fees) : '',
        paymentId: data.paymentId || '', enrolledAt: new Date().toISOString()
      });
      return jsonOut(res, { status: 'success', message: 'Enrollment ho gayi — course ab unlock hai' });
    }

    if (action === 'submitTestAttempt') {
      if (!data.sid || !data.cid || !data.testName) return err(res, 'sid, cid aur testName chahiye');
      await appendRow('Test Attempts', {
        sid: data.sid, cid: data.cid, testName: data.testName,
        score: data.score, total: data.total, submittedAt: new Date().toISOString()
      });
      return jsonOut(res, { status: 'success', message: 'Attempt save ho gaya' });
    }

    if (action === 'submitFeedback') {
      // Note: unlike Code.gs, we can't write into an external Google
      // Sheet without Google OAuth, so feedback always lands in the
      // local "Feedback" collection regardless of Settings.feedbackSheetUrl.
      await appendRow('Feedback', {
        sid: data.sid || '', sname: data.sname || '', cid: data.cid || '', cname: data.cname || '',
        mobile: data.mobile || '', email: data.email || '', message: data.message || '',
        submittedAt: new Date().toISOString()
      });
      return jsonOut(res, { status: 'success', message: 'Feedback submit ho gaya, dhanyawad!' });
    }

    return err(res, 'Unknown action: ' + action);
  } catch (e) {
    return err(res, e.message);
  }
});

app.get('/health', (req, res) => res.json({ status: 'ok' }));

const PORT = process.env.PORT || 3000;

// Start the HTTP server FIRST (so Railway sees the app as "up" and its
// health checks pass), then connect to MongoDB with retries in the
// background. If MONGODB_URI is missing/wrong, the process no longer
// crashes — every DB-dependent request will just return a clear error
// until the connection succeeds.
app.listen(PORT, () => {
  console.log(`[server] GATE99 backend chal raha hai: port ${PORT}`);
});

async function connectWithRetry(attempt = 1) {
  try {
    await connectDb();
    await ensureOtpIndex();
    console.log('[startup] MongoDB Atlas connected, OTP index ready.');
  } catch (e) {
    console.error(`[startup] MongoDB connect attempt ${attempt} fail hui:`, e.message);
    if (!process.env.MONGODB_URI) {
      console.error('[startup] MONGODB_URI environment variable set nahi hai — Railway > Variables tab check karein.');
    }
    const delay = Math.min(30000, attempt * 5000); // backoff up to 30s
    setTimeout(() => connectWithRetry(attempt + 1), delay);
  }
}

connectWithRetry();
