require('dotenv').config({ quiet: true });
const path = require('path');

// Prevent server crashes on unhandled network timeouts or rejections
process.on('unhandledRejection', (reason, promise) => {
    console.warn('[SERVER] Handled unhandled rejection:', reason?.message || reason);
});

process.on('uncaughtException', (err) => {
    console.warn('[SERVER] Handled uncaught exception:', err?.message || err);
});

const express = require('express');
const cors = require('cors');
const fs = require('fs');
const crypto = require('crypto');
const nodemailer = require('nodemailer');
const ExcelJS = require('exceljs');
const { exec } = require('child_process');
const util = require('util');
const execAsync = util.promisify(exec);
const { syncData, loadDataFromMega, loadDataFromMegaBatch, syncMediaToMega, deleteMediaFromMega, deleteFolderFromMega, createMegaFolder, loadMediaFromMega } = require('./sync');

const app = express();
const PORT = process.env.PORT || 3000;
app.set('trust proxy', 1);

app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));

app.get('/KCH-Connect.apk', (req, res) => {
    const apkPath = path.join(__dirname, 'public', 'KCH-Connect.apk');
    if (!fs.existsSync(apkPath)) return res.status(404).send('KCH-Connect.apk is not available on this server.');
    res.setHeader('Content-Type', 'application/vnd.android.package-archive');
    res.setHeader('Content-Disposition', 'attachment; filename="KCH-Connect.apk"');
    res.sendFile(apkPath);
});

// Serve static frontend in production (if built)
app.use(express.static(path.join(__dirname, 'frontend', 'dist')));
app.get('/Kanz-al-Marjaan.ttf', (req, res) => {
    res.type('font/ttf').sendFile(path.join(__dirname, 'Kanz-al-Marjaan.ttf'));
});

// --- Serve Uploads with Mega Cloud Fallback ---
async function serveUploadedMedia(req, res, download = false) {
    const filename = path.basename(req.params.filename || '');
    if (!filename || filename !== req.params.filename) {
        return res.status(400).json({ error: 'Invalid media filename.' });
    }

    const filePath = path.join(UPLOAD_DIR, filename);
    if (fs.existsSync(filePath)) {
        res.setHeader('Cache-Control', 'public, max-age=3600');
        if (download) return res.download(filePath);
        return res.sendFile(filePath);
    }

    try {
        console.log(`[MEDIA FALLBACK] Local file ${filename} missing. Fetching from Mega...`);
        const mediaBuffer = await loadMediaFromMega(filename);
        if (mediaBuffer) {
            console.log(`[MEDIA FALLBACK] Successfully loaded ${filename} from Mega.`);
            res.setHeader('Cache-Control', 'public, max-age=3600');
            if (download) res.attachment(filename);
            return res.type(path.extname(filename) || 'application/octet-stream').send(mediaBuffer);
        }
    } catch (e) {
        console.error(`[MEDIA FALLBACK] Error loading ${filename} from Mega:`, e.message);
    }

    return res.status(404).json({ error: 'Media file not found locally or on cloud storage.' });
}

app.get('/uploads/:filename', serveUploadedMedia);

app.use(express.static(path.join(__dirname, 'public')));

const DATA_DIR = path.resolve(process.env.KCH_DATA_DIR || path.join(__dirname, 'data'));
const UPLOAD_DIR = path.join(__dirname, 'public', 'uploads');
if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
}
if (!fs.existsSync(UPLOAD_DIR)) {
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

const STUDENTS_FILE = path.join(DATA_DIR, 'students.json');
const TEACHERS_FILE = path.join(DATA_DIR, 'teachers.json');
const ATTENDANCE_FILE = path.join(DATA_DIR, 'attendance.json');
const HIFZ_ATTENDANCE_FILE = path.join(DATA_DIR, 'hifz-attendance.json');
const LEAVES_FILE = path.join(DATA_DIR, 'leaves.json');
const GALLERY_FILE = path.join(DATA_DIR, 'gallery.json');
const ANNOUNCEMENTS_FILE = path.join(DATA_DIR, 'announcements.json');
const MUHAFFEZIN_FILE = path.join(DATA_DIR, 'muhaffezin.json');
const ALUMNI_FILE = path.join(DATA_DIR, 'alumni.json');
const ALUMNI_HIFZ_ATTENDANCE_FILE = path.join(DATA_DIR, 'alumni-hifz-attendance.json');
const CREDENTIALS_FILE = path.join(DATA_DIR, 'credentials.json');
const DEFAULT_MUHAFFEZ_PASSWORD = process.env.DEFAULT_MUHAFFEZ_PASSWORD || 'hifz515253';
const DEFAULT_TEACHER_PASSWORD = process.env.DEFAULT_TEACHER_PASSWORD || 'School5253';
const DEFAULT_STUDENT_PASSWORD = process.env.DEFAULT_STUDENT_PASSWORD || '515253';
const DEFAULT_ALUMNI_PASSWORD = process.env.DEFAULT_ALUMNI_PASSWORD || '515253';
const TOKEN_SECRET_FILE = path.join(DATA_DIR, '.token-secret');
const TOKEN_SECRET = process.env.AUTH_TOKEN_SECRET || (() => {
    if (!fs.existsSync(TOKEN_SECRET_FILE)) fs.writeFileSync(TOKEN_SECRET_FILE, crypto.randomBytes(48));
    return fs.readFileSync(TOKEN_SECRET_FILE);
})();

// Helper to read JSON file safely
function readJSON(file, defaultVal = null) {
    try {
        if (!fs.existsSync(file)) return defaultVal;
        const content = fs.readFileSync(file, 'utf8');
        if (!content || !content.trim()) return defaultVal;
        return JSON.parse(content);
    } catch (e) {
        console.error(`Error reading ${file}:`, e.message);
        return defaultVal;
    }
}

// Helper to write JSON file safely (Atomic write via tmp file)
function writeJSON(file, data) {
    try {
        const tempFile = file + '.tmp';
        fs.writeFileSync(tempFile, JSON.stringify(data, null, 2), 'utf8');
        fs.renameSync(tempFile, file);
        return true;
    } catch (e) {
        console.error(`Error writing to ${file}:`, e);
        return false;
    }
}

function studentIdentifiersConflict(students, id, rollId, exceptIndex = -1) {
    const requestedIds = new Set([String(id || '').trim(), String(rollId || '').trim()].filter(Boolean));
    return students.some((student, index) =>
        index !== exceptIndex &&
        [student.id, student.rollId].some(value => requestedIds.has(String(value || '').trim()))
    );
}

const ATTENDANCE_STATUSES = new Set(['Present', 'Absent', 'Leave', 'Late', 'N/A']);

function identityKey(value) {
    return String(value ?? '').trim();
}

function normalizeMuhaffezAlumniIds(alumniIds, alumni) {
    const validIds = new Set(alumni.flatMap(person => [person.id, person.rollId])
        .map(value => String(value ?? '').trim()).filter(Boolean));
    const normalized = [...new Set((Array.isArray(alumniIds) ? alumniIds : [])
        .map(value => String(value ?? '').trim()).filter(Boolean))];
    return {
        normalized,
        unmatched: normalized.filter(id => !validIds.has(id))
    };
}

function normalizeMuhaffezStudentIds(studentIds, students) {
    const validIds = new Set(students
        .flatMap(student => [student.id, student.rollId])
        .map(value => String(value ?? '').trim())
        .filter(Boolean));
    const normalized = [...new Set((Array.isArray(studentIds) ? studentIds : [])
        .map(value => String(value ?? '').trim())
        .filter(Boolean))];
    return {
        normalized,
        unmatched: normalized.filter(id => !validIds.has(id))
    };
}

function teacherAssignedClasses(teacher) {
    const assignedClasses = Array.isArray(teacher?.assignedClasses)
        ? teacher.assignedClasses
        : teacher?.assignedClasses == null
            ? []
            : String(teacher.assignedClasses).split(',');
    const classes = assignedClasses.length
        ? assignedClasses
        : [teacher?.assignedClass].filter(Boolean);
    return classes.map(value => String(value ?? '').trim()).filter(Boolean);
}

function loginIdentifierTaken(ids) {
    const requestedIds = new Set(ids.map(value => String(value || '').trim()).filter(Boolean));
    if (requestedIds.has(String(process.env.ADMIN_ID || 'admin'))) return true;

    const students = readJSON(STUDENTS_FILE, []);
    const teachers = readJSON(TEACHERS_FILE, []);
    const muhaffezin = readJSON(MUHAFFEZIN_FILE, []);
    const alumni = readJSON(ALUMNI_FILE, []);
    return students.some(student =>
        [student.id, student.rollId].some(value => requestedIds.has(String(value || '').trim()))
    ) || teachers.some(teacher =>
        requestedIds.has(String(teacher.id || '').trim())
    ) || muhaffezin.some(muhaffez =>
        requestedIds.has(String(muhaffez.id || '').trim())
    ) || alumni.some(item =>
        [item.id, item.rollId].some(value => requestedIds.has(String(value || '').trim()))
    );
}

const scrypt = require('util').promisify(crypto.scrypt);

async function hashPassword(password) {
    const salt = crypto.randomBytes(16);
    const hash = await scrypt(password, salt, 64);
    return { salt: salt.toString('hex'), hash: hash.toString('hex') };
}

async function passwordMatches(password, credential) {
    if (!credential || !credential.salt || !credential.hash) return false;
    const hash = await scrypt(password, Buffer.from(credential.salt, 'hex'), 64);
    const expected = Buffer.from(credential.hash, 'hex');
    return expected.length === hash.length && crypto.timingSafeEqual(expected, hash);
}

function credentialKey(role, id) {
    return `${role}:${String(id)}`;
}

function strongPassword(password) {
    return typeof password === 'string' &&
        /[a-z]/.test(password) && /[A-Z]/.test(password) &&
        /\d/.test(password) && /[^A-Za-z0-9]/.test(password) &&
        !/\s/.test(password);
}

async function ensureCredentialStore() {
    const records = readJSON(CREDENTIALS_FILE, { accounts: {}, audit: [] });
    records.accounts = records.accounts || {};
    records.audit = records.audit || [];
    const students = readJSON(STUDENTS_FILE, []);
    const teachers = readJSON(TEACHERS_FILE, []);
    const muhaffezin = readJSON(MUHAFFEZIN_FILE, []);
    const alumni = readJSON(ALUMNI_FILE, []);
    let recordsChanged = false;
    let studentsChanged = false;
    let alumniChanged = false;

    const addDefault = async (role, id, password) => {
        const key = credentialKey(role, id);
        if (!records.accounts[key]) {
            const hashed = await hashPassword(password);
            records.accounts[key] = { ...hashed, version: 1 };
            recordsChanged = true;
        }
    };

    await addDefault('admin', process.env.ADMIN_ID || 'admin', process.env.ADMIN_PASSWORD || 'admin');
    for (const teacher of teachers) {
        if (teacher.id) await addDefault('teacher', teacher.id, DEFAULT_TEACHER_PASSWORD);
    }
    for (const muhaffez of muhaffezin) {
        if (muhaffez.id) await addDefault('muhaffez', muhaffez.id, DEFAULT_MUHAFFEZ_PASSWORD);
    }
    for (const person of alumni) {
        const id = person.rollId || person.id;
        if (id) await addDefault('alumni', id, person.password || DEFAULT_ALUMNI_PASSWORD);
        if (Object.prototype.hasOwnProperty.call(person, 'password')) {
            delete person.password;
            alumniChanged = true;
        }
    }
    for (const student of students) {
        const id = student.rollId || student.id;
        if (!id) continue;
        const key = credentialKey('student', id);
        if (!records.accounts[key]) {
            const hashed = await hashPassword(student.password || DEFAULT_STUDENT_PASSWORD);
            records.accounts[key] = { ...hashed, version: 1 };
            recordsChanged = true;
        }
        if (Object.prototype.hasOwnProperty.call(student, 'password')) {
            delete student.password;
            studentsChanged = true;
        }
    }
    if (studentsChanged && !writeJSON(STUDENTS_FILE, students)) {
        throw new Error('Failed to remove legacy plaintext student passwords.');
    }
    if (alumniChanged && !writeJSON(ALUMNI_FILE, alumni)) {
        throw new Error('Failed to remove legacy plaintext alumni passwords.');
    }
    if (recordsChanged && !writeJSON(CREDENTIALS_FILE, records)) {
        throw new Error('Failed to persist password hashes.');
    }
    if (recordsChanged) syncData('credentials', records);
    if (studentsChanged) syncData('students', students);
    if (alumniChanged) syncData('alumni', alumni);
    return records;
}

function createToken(user, version) {
    const payload = Buffer.from(JSON.stringify({
        sub: String(user.id),
        role: user.role,
        version,
        exp: Math.floor(Date.now() / 1000) + 60 * 60 * 12
    })).toString('base64url');
    const signature = crypto.createHmac('sha256', TOKEN_SECRET).update(payload).digest('base64url');
    return `${payload}.${signature}`;
}

async function authenticate(req, res, next) {
    const authorization = req.headers.authorization || '';
    const token = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
    const [payload, signature] = token.split('.');
    if (!payload || !signature) return res.status(401).json({ error: 'Authentication required.' });
    const expected = crypto.createHmac('sha256', TOKEN_SECRET).update(payload).digest();
    let received;
    try {
        received = Buffer.from(signature, 'base64url');
    } catch (error) {
        return res.status(401).json({ error: 'Invalid session.' });
    }
    if (received.length !== expected.length || !crypto.timingSafeEqual(received, expected)) {
        return res.status(401).json({ error: 'Invalid session.' });
    }
    try {
        const session = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
        if (!session.sub || !session.role || session.exp <= Date.now() / 1000) {
            return res.status(401).json({ error: 'Session expired.' });
        }
        const records = await ensureCredentialStore();
        const credential = records.accounts[credentialKey(session.role, session.sub)];
        if (!credential || credential.version !== session.version) {
            return res.status(401).json({ error: 'Session expired. Please sign in again.' });
        }
        req.user = { id: session.sub, role: session.role };
        next();
    } catch (error) {
        console.error('[AUTH] Session validation failed:', error.message);
        res.status(500).json({ error: 'Unable to validate session.' });
    }
}

function requireRole(...roles) {
    return (req, res, next) => {
        if (!req.user || !roles.includes(req.user.role)) {
            return res.status(403).json({ error: 'Forbidden for this role.' });
        }
        next();
    };
}

function visibleStudentsFor(user, students, teachers, muhaffezin) {
    if (user.role === 'admin') return students;
    if (user.role === 'student') {
        return students.filter(student => String(student.rollId || student.id) === String(user.id) || String(student.id) === String(user.id));
    }
    if (user.role === 'teacher') {
        const teacher = teachers.find(item => String(item.id) === String(user.id));
        const classes = teacherAssignedClasses(teacher);
        return students.filter(student => classes.includes(String(student.grade ?? '').trim()));
    }
    if (user.role === 'muhaffez') {
        const muhaffez = muhaffezin.find(item => String(item.id) === String(user.id));
        const ids = new Set((muhaffez?.studentIds || []).map(value => String(value ?? '').trim()));
        return students.filter(student =>
            ids.has(String(student.id ?? '').trim()) || ids.has(String(student.rollId ?? '').trim())
        );
    }
    return [];
}

function attendanceTargetsFor(user, targetType) {
    const students = visibleStudentsFor(user, readJSON(STUDENTS_FILE, []), readJSON(TEACHERS_FILE, []), readJSON(MUHAFFEZIN_FILE, []));
    if (targetType === 'teachers') {
        const teachers = readJSON(TEACHERS_FILE, []);
        return user.role === 'admin' ? teachers : user.role === 'teacher' ? teachers.filter(item => String(item.id) === String(user.id)) : [];
    }
    if (targetType === 'muhaffezin') {
        const muhaffezin = readJSON(MUHAFFEZIN_FILE, []);
        return user.role === 'admin' ? muhaffezin : user.role === 'muhaffez' ? muhaffezin.filter(item => String(item.id) === String(user.id)) : [];
    }
    return students;
}

function sanitizeStudents(students) {
    return students.map(({ password, ...student }) => student);
}

function sanitizeStudentsForUser(students, user) {
    return sanitizeStudents(students).map(student => {
        if (user.role === 'muhaffez') {
            return Object.fromEntries(
                Object.entries(student).filter(([key]) => !/(dob|dateofbirth|birthdate|birthday)/i.test(key))
            );
        }
        return student;
    });
}

function appendPasswordAudit(records, actor, target, action) {
    records.audit.push({
        actor: `${actor.role}:${actor.id}`,
        target,
        action,
        at: new Date().toISOString()
    });
    records.audit = records.audit.slice(-500);
}

// --- Startup Mega Cloud Storage Initialization ---
async function initializeDataFromMegaStartup() {
    const dataTypes = [
        { type: 'students', file: STUDENTS_FILE, defaultVal: [] },
        { type: 'teachers', file: TEACHERS_FILE, defaultVal: [] },
        { type: 'muhaffezin', file: MUHAFFEZIN_FILE, defaultVal: [] },
        { type: 'alumni', file: ALUMNI_FILE, defaultVal: [] },
        { type: 'credentials', file: CREDENTIALS_FILE, defaultVal: {} },
        { type: 'attendance', file: ATTENDANCE_FILE, defaultVal: {} },
        { type: 'hifz-attendance', file: HIFZ_ATTENDANCE_FILE, defaultVal: {} },
        { type: 'alumni-hifz-attendance', file: ALUMNI_HIFZ_ATTENDANCE_FILE, defaultVal: {} },
        { type: 'leaves', file: LEAVES_FILE, defaultVal: [] },
        { type: 'gallery', file: GALLERY_FILE, defaultVal: [{ id: 1, name: 'Madrasa Events 2026', date: '2026-01-01', items: [] }] },
        { type: 'announcements', file: ANNOUNCEMENTS_FILE, defaultVal: [] }
    ];

    console.log(`[STARTUP] Checking local data files against Mega Cloud Storage...`);
    for (const item of dataTypes) {
        const exists = fs.existsSync(item.file);
        const content = exists ? fs.readFileSync(item.file, 'utf8').trim() : '';
        if (!exists || !content) {
            console.log(`[STARTUP] Local ${item.type}.json missing or empty. Fetching from Mega Cloud Storage...`);
            const cloudData = await loadDataFromMega(item.type);
            if (cloudData !== null && cloudData !== undefined) {
                writeJSON(item.file, cloudData);
                console.log(`[STARTUP] Successfully restored ${item.type}.json from Mega Cloud Storage.`);
            } else {
                console.log(`[STARTUP] No cloud backup found for ${item.type} on Mega. Initializing with default values.`);
                writeJSON(item.file, item.defaultVal);
            }
        } else {
            console.log(`[STARTUP] Local ${item.type}.json verified.`);
        }
    }
}

// Restore missing local data before creating credential hashes or serving requests.
const startupDataPromise = initializeDataFromMegaStartup().catch(err => {
    console.error(`[STARTUP] Error during Mega Cloud Storage initialization sync:`, err.message);
});

// ---------------- API ROUTES ----------------

const loginAttempts = new Map();

function recordLoginFailure(clientIp, attempt, now) {
    const sameWindow = attempt && attempt.windowStarted > now - 15 * 60 * 1000;
    const count = sameWindow ? attempt.count + 1 : 1;
    loginAttempts.set(clientIp, {
        count,
        windowStarted: sameWindow ? attempt.windowStarted : now,
        blockedUntil: count >= 10 ? now + 15 * 60 * 1000 : 0
    });
    if (loginAttempts.size > 5000) {
        for (const [ip, state] of loginAttempts) {
            if (state.windowStarted <= now - 15 * 60 * 1000 && state.blockedUntil <= now) loginAttempts.delete(ip);
        }
    }
}

app.post('/api/auth/login', async (req, res) => {
    try {
        const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
        const now = Date.now();
        const attempt = loginAttempts.get(clientIp);
        if (attempt && attempt.blockedUntil > now) {
            res.setHeader('Retry-After', String(Math.ceil((attempt.blockedUntil - now) / 1000)));
            return res.status(429).json({ error: 'Too many sign-in attempts. Try again later.' });
        }
        const id = String(req.body.id || '').trim();
        const password = String(req.body.password || '');
        if (!id || !password) return res.status(400).json({ error: 'ID and password are required.' });
        const students = readJSON(STUDENTS_FILE, []);
        const teachers = readJSON(TEACHERS_FILE, []);
        const muhaffezin = readJSON(MUHAFFEZIN_FILE, []);
        const alumni = readJSON(ALUMNI_FILE, []);
        let account;
        if (id === String(process.env.ADMIN_ID || 'admin')) {
            account = { id, role: 'admin', name: 'Super Admin' };
        } else {
            const teacher = teachers.find(item => String(item.id) === id);
            const muhaffez = muhaffezin.find(item => String(item.id) === id);
            const student = students.find(item => String(item.rollId) === id || String(item.id) === id);
            const alumniPerson = alumni.find(item => String(item.rollId) === id || String(item.id) === id);
            if (teacher) account = { id: teacher.id, role: 'teacher', name: teacher.name };
            else if (muhaffez) account = { id: muhaffez.id, role: 'muhaffez', name: muhaffez.name };
            else if (student) account = { id: student.rollId || student.id, role: 'student', name: student.name };
            else if (alumniPerson) account = { id: alumniPerson.rollId || alumniPerson.id, role: 'alumni', name: alumniPerson.name };
        }
        if (!account) {
            recordLoginFailure(clientIp, attempt, now);
            return res.status(401).json({ error: 'Invalid credentials.' });
        }
        const records = await ensureCredentialStore();
        const key = credentialKey(account.role, account.id);
        const credential = records.accounts[key];
        if (!await passwordMatches(password, credential)) {
            recordLoginFailure(clientIp, attempt, now);
            return res.status(401).json({ error: 'Invalid credentials.' });
        }
        loginAttempts.delete(clientIp);
        if (loginAttempts.size > 5000) {
            for (const [ip, state] of loginAttempts) {
                if (!state.blockedUntil || state.blockedUntil <= now) loginAttempts.delete(ip);
            }
        }
        res.json({
            token: createToken(account, credential.version),
            user: {
                id: String(account.id),
                role: account.role,
                name: account.name,
                studentId: account.role === 'student' ? String(account.id) : account.role === 'alumni' ? String(account.id) : undefined
            }
        });
    } catch (error) {
        console.error('[AUTH] Login failed:', error.message);
        res.status(500).json({ error: 'Unable to sign in.' });
    }
});

app.use('/api', (req, res, next) => {
    if (req.method === 'POST' && req.path === '/auth/admin-recovery') return next();
    return authenticate(req, res, next);
});

app.get('/api/auth/me', (req, res) => {
    const records = readJSON(STUDENTS_FILE, []);
    const teachers = readJSON(TEACHERS_FILE, []);
    const muhaffezin = readJSON(MUHAFFEZIN_FILE, []);
    const alumni = readJSON(ALUMNI_FILE, []);
    const user = req.user.role === 'admin'
        ? { id: req.user.id, name: 'Super Admin', role: 'admin' }
        : req.user.role === 'teacher'
            ? teachers.find(item => String(item.id) === req.user.id)
            : req.user.role === 'muhaffez'
                ? muhaffezin.find(item => String(item.id) === req.user.id)
                : req.user.role === 'alumni'
                    ? alumni.find(item => String(item.rollId || item.id) === req.user.id)
                    : records.find(item => String(item.rollId || item.id) === req.user.id);
    if (!user) return res.status(401).json({ error: 'Account no longer exists.' });
    res.json({
        id: String(req.user.id),
        role: req.user.role,
        name: user.name,
        studentId: ['student', 'alumni'].includes(req.user.role) ? req.user.id : undefined
    });
});

app.post('/api/auth/password', async (req, res) => {
    const { currentPassword, newPassword } = req.body;
    if (!strongPassword(newPassword)) {
        return res.status(400).json({ error: 'Password must include uppercase, lowercase, a number, and a symbol; spaces are not allowed.' });
    }
    const records = await ensureCredentialStore();
    const key = credentialKey(req.user.role, req.user.id);
    const credential = records.accounts[key];
    if (!await passwordMatches(String(currentPassword || ''), credential)) {
        return res.status(403).json({ error: 'Current password is incorrect.' });
    }
    const hashed = await hashPassword(newPassword);
    records.accounts[key] = { ...hashed, version: (credential.version || 0) + 1 };
    appendPasswordAudit(records, req.user, key, 'self-service-change');
    if (!writeJSON(CREDENTIALS_FILE, records)) return res.status(500).json({ error: 'Failed to update password.' });
    syncData('credentials', records);
    res.json({ success: true, message: 'Password changed. Sign in again.' });
});

app.post('/api/auth/admin-recovery', async (req, res) => {
    const recoveryKey = process.env.ADMIN_RECOVERY_KEY;
    if (!recoveryKey) return res.status(503).json({ error: 'Admin recovery is not configured.' });
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const attempt = loginAttempts.get(clientIp);
    if (attempt && attempt.blockedUntil > now) {
        res.setHeader('Retry-After', String(Math.ceil((attempt.blockedUntil - now) / 1000)));
        return res.status(429).json({ error: 'Too many recovery attempts. Try again later.' });
    }
    const suppliedKey = String(req.body.recoveryKey || '');
    const suppliedBuffer = Buffer.from(suppliedKey);
    const expectedBuffer = Buffer.from(recoveryKey);
    if (suppliedBuffer.length !== expectedBuffer.length || !crypto.timingSafeEqual(suppliedBuffer, expectedBuffer)) {
        recordLoginFailure(clientIp, attempt, now);
        return res.status(403).json({ error: 'Invalid recovery credentials.' });
    }
    const { newPassword } = req.body;
    if (!strongPassword(newPassword)) return res.status(400).json({ error: 'Password must include uppercase, lowercase, a number, and a symbol; spaces are not allowed.' });
    const records = await ensureCredentialStore();
    const id = process.env.ADMIN_ID || 'admin';
    const key = credentialKey('admin', id);
    const old = records.accounts[key];
    const hashed = await hashPassword(newPassword);
    records.accounts[key] = { ...hashed, version: (old?.version || 0) + 1 };
    appendPasswordAudit(records, { role: 'recovery', id: 'configured-key' }, key, 'recovery-reset');
    if (!writeJSON(CREDENTIALS_FILE, records)) return res.status(500).json({ error: 'Failed to reset admin password.' });
    syncData('credentials', records);
    loginAttempts.delete(clientIp);
    res.json({ success: true, message: 'Admin password reset. Sign in again.' });
});

app.post('/api/admin/passwords/:role/:id', requireRole('admin'), async (req, res) => {
    const role = req.params.role;
    const id = String(req.params.id);
    const allowed = {
        teacher: readJSON(TEACHERS_FILE, []).some(item => String(item.id) === id),
        muhaffez: readJSON(MUHAFFEZIN_FILE, []).some(item => String(item.id) === id),
        student: readJSON(STUDENTS_FILE, []).some(item => String(item.rollId || item.id) === id),
        alumni: readJSON(ALUMNI_FILE, []).some(item => String(item.rollId || item.id) === id)
    };
    if (!Object.prototype.hasOwnProperty.call(allowed, role) || !allowed[role]) {
        return res.status(404).json({ error: 'Account not found.' });
    }
    const resetToDefault = req.body.resetToDefault === true;
    const defaults = {
        teacher: DEFAULT_TEACHER_PASSWORD,
        muhaffez: DEFAULT_MUHAFFEZ_PASSWORD,
        student: DEFAULT_STUDENT_PASSWORD,
        alumni: DEFAULT_ALUMNI_PASSWORD
    };
    const password = resetToDefault ? defaults[role] : req.body.password;
    if (!resetToDefault && !strongPassword(password)) {
        return res.status(400).json({ error: 'Password must include uppercase, lowercase, a number, and a symbol; spaces are not allowed.' });
    }
    const records = await ensureCredentialStore();
    const key = credentialKey(role, id);
    const old = records.accounts[key];
    const hashed = await hashPassword(String(password));
    records.accounts[key] = { ...hashed, version: (old?.version || 0) + 1 };
    appendPasswordAudit(records, req.user, key, resetToDefault ? 'admin-reset-default' : 'admin-set-password');
    if (!writeJSON(CREDENTIALS_FILE, records)) return res.status(500).json({ error: 'Failed to update password.' });
    syncData('credentials', records);
    res.json({ success: true, message: 'Password updated.' });
});

// --- Students CRUD ---
app.get('/api/students', (req, res) => {
    const students = readJSON(STUDENTS_FILE, []);
    const visible = visibleStudentsFor(
        req.user,
        students,
        readJSON(TEACHERS_FILE, []),
        readJSON(MUHAFFEZIN_FILE, [])
    );
    const seen = new Set();
    const uniqueStudents = visible.filter(s => {
        const key = s.rollId || s.id;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
    });
    res.json(sanitizeStudentsForUser(uniqueStudents, req.user));
});

app.post('/api/students', async (req, res) => {
    if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin access required.' });
    const students = readJSON(STUDENTS_FILE, []);
    const { initialPassword, ...studentData } = req.body || {};
    const newStudent = { ...studentData };

    if (!newStudent.name || !newStudent.rollId) {
        return res.status(400).json({ error: 'Name and Roll/ITS ID are required.' });
    }
    if (typeof initialPassword !== 'string' || initialPassword.length === 0) {
        return res.status(400).json({ error: 'Initial password is required.' });
    }
    if (Object.prototype.hasOwnProperty.call(newStudent, 'password')) {
        return res.status(400).json({ error: 'Student passwords are managed through the configured default reset.' });
    }

    newStudent.rollId = String(newStudent.rollId).trim();
    if (!newStudent.rollId) return res.status(400).json({ error: 'A non-empty Roll/ITS ID is required.' });
    newStudent.id = String(newStudent.id || '').trim() || `s_${Date.now()}`;
    if (studentIdentifiersConflict(students, newStudent.id, newStudent.rollId)) {
        return res.status(409).json({ error: `Student ID or ITS ID "${newStudent.rollId}" already exists.` });
    }
    if (loginIdentifierTaken([newStudent.id, newStudent.rollId])) {
        return res.status(409).json({ error: 'Student ID or ITS ID is already used by another account.' });
    }
    students.push(newStudent);

    if (!writeJSON(STUDENTS_FILE, students)) {
        return res.status(500).json({ error: 'Failed to add student.' });
    }

    try {
        const credentials = await ensureCredentialStore();
        const key = credentialKey('student', newStudent.rollId);
        const existingCredential = credentials.accounts[key];
        if (!existingCredential) {
            throw new Error('Student credential was not created.');
        }
        const hashed = await hashPassword(initialPassword);
        credentials.accounts[key] = { ...hashed, version: (existingCredential.version || 0) + 1 };
        appendPasswordAudit(credentials, req.user, key, 'admin-initial-set');
        if (!writeJSON(CREDENTIALS_FILE, credentials)) throw new Error('Failed to persist student credential.');
        syncData('credentials', credentials);
    } catch (error) {
        console.error('[AUTH] Could not initialize student credential:', error.message);
        return res.status(500).json({ error: 'Student was saved, but login credentials could not be initialized. Ask an admin to set or reset the password.' });
    }

    syncData('students', students);
    res.status(201).json({ success: true, student: newStudent });
});

app.put('/api/students/:id', async (req, res) => {
    if (!['admin', 'student'].includes(req.user.role)) return res.status(403).json({ error: 'Forbidden for this role.' });
    const { id } = req.params;
    const updatedData = { ...req.body };
    const suppliedPassword = updatedData.password;
    delete updatedData.password;
    if (suppliedPassword) return res.status(400).json({ error: 'Use the password endpoint to change passwords.' });
    const students = readJSON(STUDENTS_FILE, []);
    const index = students.findIndex(s => String(s.id) === String(id) || String(s.rollId) === String(id));

    if (index === -1) {
        return res.status(404).json({ error: 'Student not found.' });
    }
    if (req.user.role === 'student' && String(students[index].rollId || students[index].id) !== req.user.id) {
        return res.status(403).json({ error: 'Cannot update another student.' });
    }
    if (req.user.role === 'student' && Object.keys(updatedData).some(key => !['photo', 'hifzStatus'].includes(key))) {
        return res.status(403).json({ error: 'Students may only update their profile photo and Hifz status.' });
    }

    const previousRollId = students[index].rollId || students[index].id;
    const updatedStudent = { ...students[index], ...updatedData };
    if (updatedStudent.rollId !== undefined) updatedStudent.rollId = String(updatedStudent.rollId).trim();
    if (updatedStudent.id !== undefined) updatedStudent.id = String(updatedStudent.id).trim();
    if (studentIdentifiersConflict(students, updatedStudent.id, updatedStudent.rollId, index)) {
        return res.status(409).json({ error: 'Student ID or ITS ID is already assigned to another student.' });
    }
    students[index] = updatedStudent;

    if (writeJSON(STUDENTS_FILE, students)) {
        syncData('students', students);
        const nextRollId = students[index].rollId || students[index].id;
        if (String(previousRollId) !== String(nextRollId)) {
            const credentials = await ensureCredentialStore();
            const previousKey = credentialKey('student', previousRollId);
            const nextKey = credentialKey('student', nextRollId);
            if (credentials.accounts[previousKey]) {
                credentials.accounts[nextKey] = credentials.accounts[previousKey];
                delete credentials.accounts[previousKey];
                writeJSON(CREDENTIALS_FILE, credentials);
                syncData('credentials', credentials);
            }
        }
        res.json({ success: true, student: students[index] });
    } else {
        res.status(500).json({ error: 'Failed to update student.' });
    }
});

app.delete('/api/students/:id', (req, res) => {
    if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin access required.' });
    const { id } = req.params;
    let students = readJSON(STUDENTS_FILE, []);
    const filtered = students.filter(s => String(s.id) !== String(id) && String(s.rollId) !== String(id));

    if (filtered.length === students.length) {
        return res.status(404).json({ error: 'Student not found.' });
    }

    if (writeJSON(STUDENTS_FILE, filtered)) {
        syncData('students', filtered);
        const credentials = readJSON(CREDENTIALS_FILE, { accounts: {}, audit: [] });
        const deleted = students.find(student => String(student.id) === String(id) || String(student.rollId) === String(id));
        if (deleted) delete credentials.accounts[credentialKey('student', deleted.rollId || deleted.id)];
        writeJSON(CREDENTIALS_FILE, credentials);
        syncData('credentials', credentials);
        res.json({ success: true, message: 'Student deleted successfully.' });
    } else {
        res.status(500).json({ error: 'Failed to delete student.' });
    }
});

// --- Alumni CRUD (separate from regular students) ---
app.get('/api/alumni', (req, res) => {
    const alumni = readJSON(ALUMNI_FILE, []);
    let visible = [];
    if (req.user.role === 'admin') {
        visible = alumni;
    } else if (req.user.role === 'alumni') {
        visible = alumni.filter(person =>
            String(person.rollId || person.id) === req.user.id || String(person.id) === req.user.id
        );
    } else if (req.user.role === 'muhaffez') {
        const muhaffez = readJSON(MUHAFFEZIN_FILE, []).find(item => identityKey(item.id) === identityKey(req.user.id));
        const ids = new Set((muhaffez?.alumniIds || []).map(identityKey).filter(Boolean));
        visible = alumni.filter(person =>
            ids.has(identityKey(person.id)) || ids.has(identityKey(person.rollId))
        );
    }
    res.json(visible.map(({ password, ...person }) => person));
});

app.post('/api/alumni', async (req, res) => {
    if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin access required.' });
    const alumni = readJSON(ALUMNI_FILE, []);
    const { initialPassword, ...personData } = req.body || {};
    const rollId = String(personData.rollId || personData.id || '').trim();
    if (!personData.name || !rollId) return res.status(400).json({ error: 'Name and alumni ID are required.' });
    if (alumni.some(person =>
        [person.id, person.rollId].some(value => String(value || '').trim() === rollId)
    )) return res.status(409).json({ error: 'Alumni ID is already assigned.' });
    if (loginIdentifierTaken([rollId])) return res.status(409).json({ error: 'Alumni ID is already used by another account.' });
    const newPerson = { ...personData, id: rollId, rollId };
    delete newPerson.password;
    alumni.push(newPerson);
    if (!writeJSON(ALUMNI_FILE, alumni)) return res.status(500).json({ error: 'Failed to save alumni.' });
    syncData('alumni', alumni);
    const credentials = await ensureCredentialStore();
    const hashed = await hashPassword(initialPassword || DEFAULT_ALUMNI_PASSWORD);
    credentials.accounts[credentialKey('alumni', rollId)] = { ...hashed, version: 1 };
    if (!writeJSON(CREDENTIALS_FILE, credentials)) return res.status(500).json({ error: 'Alumni saved but failed to initialize its password.' });
    syncData('credentials', credentials);
    res.status(201).json({ success: true, alumni: newPerson });
});

app.put('/api/alumni/:id', async (req, res) => {
    const id = String(req.params.id);
    if (!['admin', 'alumni'].includes(req.user.role)) return res.status(403).json({ error: 'Forbidden for this role.' });
    const alumni = readJSON(ALUMNI_FILE, []);
    const index = alumni.findIndex(person =>
        String(person.id) === id || String(person.rollId) === id
    );
    if (index < 0) return res.status(404).json({ error: 'Alumni not found.' });
    if (req.user.role === 'alumni' && String(alumni[index].rollId || alumni[index].id) !== req.user.id) {
        return res.status(403).json({ error: 'Cannot update another alumni account.' });
    }
    const updatedData = { ...req.body };
    delete updatedData.password;
    if (req.user.role === 'alumni' && Object.keys(updatedData).some(key => !['photo', 'hifzStatus'].includes(key))) {
        return res.status(403).json({ error: 'Alumni may only update their profile photo and Hifz status.' });
    }
    const previousId = String(alumni[index].rollId || alumni[index].id);
    const updated = { ...alumni[index], ...updatedData };
    if (req.user.role === 'admin') {
        updated.id = String(updated.rollId || updated.id || '').trim();
        updated.rollId = String(updated.rollId || updated.id || '').trim();
    }
    if (!updated.rollId || !updated.name) return res.status(400).json({ error: 'Name and alumni ID are required.' });
    if (alumni.some((person, personIndex) =>
        personIndex !== index && [person.id, person.rollId].some(value =>
            String(value || '').trim() === String(updated.rollId)
        )
    )) return res.status(409).json({ error: 'Alumni ID is already assigned.' });
    alumni[index] = updated;
    if (!writeJSON(ALUMNI_FILE, alumni)) return res.status(500).json({ error: 'Failed to update alumni.' });
    syncData('alumni', alumni);
    const nextId = String(updated.rollId || updated.id);
    if (req.user.role === 'admin' && previousId !== nextId) {
        const credentials = await ensureCredentialStore();
        const previousKey = credentialKey('alumni', previousId);
        const nextKey = credentialKey('alumni', nextId);
        if (credentials.accounts[previousKey]) {
            credentials.accounts[nextKey] = credentials.accounts[previousKey];
            delete credentials.accounts[previousKey];
            writeJSON(CREDENTIALS_FILE, credentials);
            syncData('credentials', credentials);
        }
    }
    res.json({ success: true, alumni: updated });
});

app.delete('/api/alumni/:id', (req, res) => {
    if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin access required.' });
    const id = String(req.params.id);
    const alumni = readJSON(ALUMNI_FILE, []);
    const deleted = alumni.find(person =>
        String(person.id) === id || String(person.rollId) === id
    );
    if (!deleted) return res.status(404).json({ error: 'Alumni not found.' });
    const filtered = alumni.filter(person =>
        String(person.id) !== id && String(person.rollId) !== id
    );
    if (!writeJSON(ALUMNI_FILE, filtered)) return res.status(500).json({ error: 'Failed to delete alumni.' });
    syncData('alumni', filtered);
    const credentials = readJSON(CREDENTIALS_FILE, { accounts: {}, audit: [] });
    delete credentials.accounts[credentialKey('alumni', deleted.rollId || deleted.id)];
    writeJSON(CREDENTIALS_FILE, credentials);
    syncData('credentials', credentials);
    res.json({ success: true, message: 'Alumni deleted successfully.' });
});

// --- Teachers CRUD ---
app.get('/api/teachers', (req, res) => {
    const teachers = readJSON(TEACHERS_FILE, []);
    if (req.user.role === 'admin') return res.json(teachers);
    if (req.user.role === 'teacher') return res.json(teachers.filter(item => String(item.id) === req.user.id));
    if (req.user.role === 'student') {
        const student = readJSON(STUDENTS_FILE, []).find(item => String(item.rollId || item.id) === req.user.id);
        return res.json(teachers.filter(item => teacherAssignedClasses(item).includes(String(student?.grade ?? '').trim())));
    }
    res.json([]);
});

app.post('/api/teachers', async (req, res) => {
    if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin access required.' });
    const teachers = readJSON(TEACHERS_FILE, []);
    if (Object.prototype.hasOwnProperty.call(req.body || {}, 'password')) {
        return res.status(400).json({ error: 'Teacher passwords are managed through the configured default reset.' });
    }
    const { initialPassword, ...teacherData } = req.body || {};
    const newTeacher = { ...teacherData, id: String(teacherData.id ?? '').trim() };

    if (!newTeacher.name || !newTeacher.id) {
        return res.status(400).json({ error: 'Teacher Name and ID are required.' });
    }
    if (typeof initialPassword !== 'string' || initialPassword.length === 0) {
        return res.status(400).json({ error: 'Initial password is required.' });
    }
    if (teachers.some(teacher => String(teacher.id || '').trim() === newTeacher.id)) {
        return res.status(409).json({ error: `Teacher ID "${newTeacher.id}" already exists.` });
    }
    if (loginIdentifierTaken([newTeacher.id])) {
        return res.status(409).json({ error: 'Teacher ID is already used by another account.' });
    }

    teachers.push(newTeacher);

    if (!writeJSON(TEACHERS_FILE, teachers)) {
        return res.status(500).json({ error: 'Failed to add teacher.' });
    }

    try {
        const credentials = await ensureCredentialStore();
        const key = credentialKey('teacher', newTeacher.id);
        const existingCredential = credentials.accounts[key];
        if (!existingCredential) {
            throw new Error('Teacher credential was not created.');
        }
        const hashed = await hashPassword(initialPassword);
        credentials.accounts[key] = { ...hashed, version: (existingCredential.version || 0) + 1 };
        appendPasswordAudit(credentials, req.user, key, 'admin-initial-set');
        if (!writeJSON(CREDENTIALS_FILE, credentials)) throw new Error('Failed to persist teacher credential.');
        syncData('credentials', credentials);
    } catch (error) {
        console.error('[AUTH] Could not initialize teacher credential:', error.message);
        return res.status(500).json({ error: 'Teacher was saved, but login credentials could not be initialized. Ask an admin to set or reset the password.' });
    }

    const synced = await syncData('teachers', teachers);
    res.status(201).json({ success: true, teacher: newTeacher, synced });
});

app.put('/api/teachers/:id', async (req, res) => {
    if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin access required.' });
    const { id } = req.params;
    const updatedData = req.body;
    if (Object.prototype.hasOwnProperty.call(updatedData || {}, 'password')) {
        return res.status(400).json({ error: 'Use the configured default reset to change a teacher password.' });
    }
    const teachers = readJSON(TEACHERS_FILE, []);
    const index = teachers.findIndex(t => String(t.id) === String(id));

    if (index === -1) {
        return res.status(404).json({ error: 'Teacher not found.' });
    }
    if (updatedData.id !== undefined && String(updatedData.id) !== String(id)) {
        return res.status(400).json({ error: 'Teacher IDs cannot be changed after account creation.' });
    }

    teachers[index] = { ...teachers[index], ...updatedData };

    if (writeJSON(TEACHERS_FILE, teachers)) {
        const synced = await syncData('teachers', teachers);
        res.json({ success: true, teacher: teachers[index], synced });
    } else {
        res.status(500).json({ error: 'Failed to update teacher.' });
    }
});

app.delete('/api/teachers/:id', async (req, res) => {
    if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin access required.' });
    const { id } = req.params;
    let teachers = readJSON(TEACHERS_FILE, []);
    const filtered = teachers.filter(t => String(t.id) !== String(id));

    if (filtered.length === teachers.length) {
        return res.status(404).json({ error: 'Teacher not found.' });
    }

    if (writeJSON(TEACHERS_FILE, filtered)) {
        const synced = await syncData('teachers', filtered);
        const credentials = readJSON(CREDENTIALS_FILE, { accounts: {}, audit: [] });
        delete credentials.accounts[credentialKey('teacher', id)];
        writeJSON(CREDENTIALS_FILE, credentials);
        syncData('credentials', credentials);
        res.json({ success: true, message: 'Teacher deleted successfully.', synced });
    } else {
        res.status(500).json({ error: 'Failed to delete teacher.' });
    }
});

app.get('/api/muhaffezin', (req, res) => {
    const muhaffezin = readJSON(MUHAFFEZIN_FILE, []);
    if (req.user.role === 'admin') return res.json(muhaffezin);
    if (req.user.role === 'muhaffez') return res.json(muhaffezin.filter(item => identityKey(item.id) === identityKey(req.user.id)));
    if (req.user.role === 'student') {
        const student = readJSON(STUDENTS_FILE, []).find(item => String(item.rollId || item.id) === req.user.id);
        return res.json(muhaffezin.filter(item => (item.studentIds || []).map(String).includes(String(student?.rollId || student?.id))));
    }
    if (req.user.role === 'alumni') {
        return res.json(muhaffezin.filter(item => (item.alumniIds || []).map(String).includes(req.user.id)));
    }
    res.json([]);
});

app.post('/api/muhaffezin', requireRole('admin'), async (req, res) => {
    if (Object.prototype.hasOwnProperty.call(req.body || {}, 'password')) {
        return res.status(400).json({ error: 'Muhaffiz passwords are managed through the configured default reset.' });
    }
    const { id, name, phone = '', studentIds = [], alumniIds = [] } = req.body || {};
    if (id === undefined || id === null || !name) return res.status(400).json({ error: 'Muhaffez ID and name are required.' });
    const muhaffezin = readJSON(MUHAFFEZIN_FILE, []);
    const normalizedId = String(id).trim();
    if (!normalizedId) return res.status(400).json({ error: 'A non-empty Muhaffiz ID is required.' });
    if (muhaffezin.some(item => String(item.id || '').trim() === normalizedId)) {
        return res.status(409).json({ error: `Muhaffiz ID "${normalizedId}" already exists.` });
    }
    if (loginIdentifierTaken([normalizedId])) {
        return res.status(409).json({ error: 'Muhaffiz ID is already used by another account.' });
    }
    const students = readJSON(STUDENTS_FILE, []);
    const { normalized, unmatched } = normalizeMuhaffezStudentIds(studentIds, students);
    if (unmatched.length) {
        return res.status(400).json({ error: `Unknown student ID(s): ${unmatched.join(', ')}.` });
    }
    const alumniNormalized = normalizeMuhaffezAlumniIds(alumniIds, readJSON(ALUMNI_FILE, []));
    if (alumniNormalized.unmatched.length) {
        return res.status(400).json({ error: `Unknown alumni ID(s): ${alumniNormalized.unmatched.join(', ')}.` });
    }
    const muhaffez = { id: normalizedId, name: String(name).trim(), phone, studentIds: normalized, alumniIds: alumniNormalized.normalized };
    muhaffezin.push(muhaffez);
    if (!writeJSON(MUHAFFEZIN_FILE, muhaffezin)) return res.status(500).json({ error: 'Failed to save Muhaffez.' });
    const synced = await syncData('muhaffezin', muhaffezin);
    const credentials = await ensureCredentialStore();
    const hashed = await hashPassword(DEFAULT_MUHAFFEZ_PASSWORD);
    credentials.accounts[credentialKey('muhaffez', muhaffez.id)] = { ...hashed, version: 1 };
    if (!writeJSON(CREDENTIALS_FILE, credentials)) return res.status(500).json({ error: 'Muhaffez saved but failed to initialize its password.' });
    syncData('credentials', credentials);
    res.status(201).json({ success: true, muhaffez, synced });
});

app.put('/api/muhaffezin/:id', requireRole('admin'), async (req, res) => {
    if (Object.prototype.hasOwnProperty.call(req.body || {}, 'password')) {
        return res.status(400).json({ error: 'Use the configured default reset to change a Muhaffiz password.' });
    }
    const id = String(req.params.id);
    const muhaffezin = readJSON(MUHAFFEZIN_FILE, []);
    const index = muhaffezin.findIndex(item => String(item.id) === id);
    if (index < 0) return res.status(404).json({ error: 'Muhaffez not found.' });
    const students = readJSON(STUDENTS_FILE, []);
    const { normalized, unmatched } = normalizeMuhaffezStudentIds(req.body.studentIds, students);
    if (unmatched.length) {
        return res.status(400).json({ error: `Unknown student ID(s): ${unmatched.join(', ')}.` });
    }
    const alumniNormalized = normalizeMuhaffezAlumniIds(req.body.alumniIds, readJSON(ALUMNI_FILE, []));
    if (alumniNormalized.unmatched.length) {
        return res.status(400).json({ error: `Unknown alumni ID(s): ${alumniNormalized.unmatched.join(', ')}.` });
    }
    muhaffezin[index] = {
        ...muhaffezin[index],
        name: req.body.name === undefined ? muhaffezin[index].name : String(req.body.name).trim(),
        phone: req.body.phone === undefined ? muhaffezin[index].phone : req.body.phone,
        studentIds: normalized,
        alumniIds: alumniNormalized.normalized
    };
    if (!writeJSON(MUHAFFEZIN_FILE, muhaffezin)) return res.status(500).json({ error: 'Failed to update Muhaffez.' });
    const synced = await syncData('muhaffezin', muhaffezin);
    res.json({ success: true, muhaffez: muhaffezin[index], synced });
});

app.delete('/api/muhaffezin/:id', requireRole('admin'), async (req, res) => {
    const id = String(req.params.id);
    const muhaffezin = readJSON(MUHAFFEZIN_FILE, []);
    const filtered = muhaffezin.filter(item => String(item.id) !== id);
    if (filtered.length === muhaffezin.length) return res.status(404).json({ error: 'Muhaffez not found.' });
    if (!writeJSON(MUHAFFEZIN_FILE, filtered)) return res.status(500).json({ error: 'Failed to delete Muhaffez.' });
    const synced = await syncData('muhaffezin', filtered);
    const credentials = readJSON(CREDENTIALS_FILE, { accounts: {}, audit: [] });
    delete credentials.accounts[credentialKey('muhaffez', id)];
    writeJSON(CREDENTIALS_FILE, credentials);
    syncData('credentials', credentials);
    res.json({ success: true, synced });
});

// --- Email Notification Setup ---
// --- WhatsApp Automated Alerts Setup ---
let client = null;
// WhatsApp initialization commented out to keep terminal clean

const emailFrom = process.env.EMAIL_FROM || process.env.EMAIL_USER || '';
const emailDomain = (emailFrom.match(/@([^>]+)/) || [])[1] || '';
const emailTransporter = nodemailer.createTransport({
    host: process.env.EMAIL_HOST || 'smtp.gmail.com',
    port: Number(process.env.EMAIL_PORT || 465),
    secure: process.env.EMAIL_SECURE ? process.env.EMAIL_SECURE === 'true' : true,
    auth: {
        user: process.env.EMAIL_USER || emailFrom,
        pass: process.env.EMAIL_PASSWORD || process.env.EMAIL_PASS || process.env.GMAIL_PASS || ''
    }
});

async function sendAbsentEmail(student, date) {
    const recipient = student.email || student.parentEmail;
    if (!recipient) return;
    if (!emailFrom || !emailTransporter.options.auth.pass) {
        console.warn(`[Email] Absence notice skipped; mail transport is not configured for student ${student.id || student.rollId}.`);
        return;
    }
    try {
        const url = 'https://kch-connect-0dvm.onrender.com/';
        const studentClass = student.grade ? `Class ${student.grade}` : 'your class';
        const subject = `📋 ABSENTEE NOTICE - ${student.name} - ${date}`;
        const text = `📋 ABSENTEE NOTICE\n\nDear Parents,\n\nYour ward, ${student.name} from ${studentClass}, was marked absent on ${date} without prior intimation.\n\nPlease note that regular attendance and punctuality are extremely important for your child's educational progress and moral growth.\n\nKindly submit a leave request here: ${url}\n\nKindly ensure your child attends madrasa tomorrow with all pending work completed.\n\nRegards,\nMadrasa Wajihiyah Khachroad`;
        const escapeHtml = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
        const html = `<p><strong>📋 ABSENTEE NOTICE</strong></p><p>Dear Parents,</p><p>Your ward, ${escapeHtml(student.name)} from ${escapeHtml(studentClass)}, was marked absent on ${escapeHtml(date)} without prior intimation.</p><p>Please note that regular attendance and punctuality are extremely important for your child's educational progress and moral growth.</p><p>Kindly submit a leave request here: <a href="${url}">${url}</a></p><p>Kindly ensure your child attends madrasa tomorrow with all pending work completed.</p><p>Regards,<br>Madrasa Wajihiyah Khachroad</p>`;
        await emailTransporter.sendMail({
            from: `"Madrasa Wajihiyah Khachroad" <${emailFrom}>`,
            sender: process.env.EMAIL_SENDER || emailFrom,
            replyTo: process.env.EMAIL_REPLY_TO || emailFrom,
            to: recipient,
            subject,
            text,
            html,
            messageId: `<absence-${crypto.createHash('sha256').update(`${student.id || student.rollId}-${date}`).digest('hex').slice(0, 24)}@${emailDomain || 'localhost'}>`
        });
        console.log(`[Email] Sent absence notice for student ${student.id || student.rollId}.`);
    } catch (e) {
        console.error(`[Email] Failed to send absence notice for student ${student.id || student.rollId}:`, e.message);
    }
}

// --- Attendance Routes ---
app.get('/api/attendance', (req, res) => {
    const data = readJSON(ATTENDANCE_FILE, {});
    let visible = attendanceTargetsFor(req.user, req.query.scope || 'students');
    if (req.query.classify && req.query.classify !== 'All') {
        visible = visible.filter(target => String(target.grade || '') === String(req.query.classify));
    }
    const keys = new Set(visible.flatMap(student => [String(student.id), String(student.rollId)]));
    const attendance = {};
    for (const [date, records] of Object.entries(data)) {
        attendance[date] = Object.fromEntries(Object.entries(records || {}).filter(([id]) => keys.has(String(id))));
    }
    res.json(attendance);
});

app.post('/api/attendance', (req, res) => {
    if (!['admin', 'teacher', 'muhaffez'].includes(req.user.role)) return res.status(403).json({ error: 'Attendance marking is not allowed for this role.' });
    const { date, records, targetType = 'students' } = req.body;
    if (!date || !records || typeof records !== 'object' || Array.isArray(records)) {
        return res.status(400).json({ error: 'Date and records are required.' });
    }

    const attendance = readJSON(ATTENDANCE_FILE, {});
    if (targetType !== 'students' && req.user.role !== 'admin') return res.status(403).json({ error: 'Only admins can mark staff attendance.' });
    const visible = attendanceTargetsFor(req.user, targetType);
    const allowed = new Set(visible.flatMap(student => [String(student.id), String(student.rollId)]));
    for (const [id, status] of Object.entries(records)) {
        if (!allowed.has(String(id))) return res.status(403).json({ error: 'Cannot mark attendance for an unassigned student.' });
        if (!ATTENDANCE_STATUSES.has(status)) return res.status(400).json({ error: 'Invalid attendance status.' });
    }
    const previousDate = attendance[date] || {};
    attendance[date] = { ...previousDate, ...records };

    if (writeJSON(ATTENDANCE_FILE, attendance)) {
        syncData('attendance', attendance);
        const studentRecords = readJSON(STUDENTS_FILE, []);
        Object.entries(records).forEach(([id, status]) => {
            if (status !== 'Absent' || previousDate[id] === 'Absent' || targetType !== 'students') return;
            const student = studentRecords.find(item => String(item.id) === String(id) || String(item.rollId) === String(id));
            if (student) sendAbsentEmail(student, date).catch(error => console.error('[Email] Absence notice failed:', error.message));
        });
        res.json({ success: true, attendance });
    } else {
        res.status(500).json({ error: 'Failed to save attendance.' });
    }
});

app.get('/api/hifz-attendance', (req, res) => {
    if (!['admin', 'student', 'teacher', 'muhaffez'].includes(req.user.role)) return res.status(403).json({ error: 'Hifz attendance is not available for this role.' });
    const data = readJSON(HIFZ_ATTENDANCE_FILE, {});
    let visible = attendanceTargetsFor(req.user, 'students');
    if (req.query.classify && req.query.classify !== 'All') {
        visible = visible.filter(target => String(target.grade || '') === String(req.query.classify));
    }
    const keys = new Set(visible.flatMap(student => [String(student.id), String(student.rollId)]));
    const attendance = {};
    for (const [date, records] of Object.entries(data)) {
        attendance[date] = Object.fromEntries(Object.entries(records || {}).filter(([id]) => keys.has(String(id))));
    }
    res.json(attendance);
});

app.post('/api/hifz-attendance', (req, res) => {
    if (!['admin', 'muhaffez'].includes(req.user.role)) return res.status(403).json({ error: 'Hifz attendance marking is not allowed for this role.' });
    const { date, records } = req.body;
    if (!date || !records || typeof records !== 'object' || Array.isArray(records)) {
        return res.status(400).json({ error: 'Date and records are required.' });
    }
    const visible = visibleStudentsFor(req.user, readJSON(STUDENTS_FILE, []), readJSON(TEACHERS_FILE, []), readJSON(MUHAFFEZIN_FILE, []));
    const allowed = new Set(visible.flatMap(student => [String(student.id), String(student.rollId)]));
    for (const [id, status] of Object.entries(records)) {
        if (!allowed.has(String(id))) return res.status(403).json({ error: 'Cannot mark Hifz attendance for an unassigned student.' });
        if (!ATTENDANCE_STATUSES.has(status)) return res.status(400).json({ error: 'Invalid attendance status.' });
    }
    const attendance = readJSON(HIFZ_ATTENDANCE_FILE, {});
    attendance[date] = { ...(attendance[date] || {}), ...records };
    if (!writeJSON(HIFZ_ATTENDANCE_FILE, attendance)) return res.status(500).json({ error: 'Failed to save Hifz attendance.' });
    syncData('hifz-attendance', attendance);
    res.json({ success: true });
});

app.get('/api/alumni-hifz-attendance', (req, res) => {
    if (!['admin', 'alumni', 'muhaffez'].includes(req.user.role)) {
        return res.status(403).json({ error: 'Alumni Hifz attendance is not available for this role.' });
    }
    const alumni = readJSON(ALUMNI_FILE, []);
    let visible = [];
    if (req.user.role === 'admin') {
        visible = alumni;
    } else if (req.user.role === 'alumni') {
        visible = alumni.filter(person =>
            String(person.rollId || person.id) === req.user.id || String(person.id) === req.user.id
        );
    } else {
        const muhaffez = readJSON(MUHAFFEZIN_FILE, []).find(item => identityKey(item.id) === identityKey(req.user.id));
        const ids = new Set((muhaffez?.alumniIds || []).map(identityKey).filter(Boolean));
        visible = alumni.filter(person => ids.has(identityKey(person.id)) || ids.has(identityKey(person.rollId)));
    }
    const keys = new Set(visible.flatMap(person => [String(person.id), String(person.rollId)]));
    const data = readJSON(ALUMNI_HIFZ_ATTENDANCE_FILE, {});
    const attendance = {};
    for (const [date, records] of Object.entries(data)) {
        attendance[date] = Object.fromEntries(Object.entries(records || {}).filter(([id]) => keys.has(String(id))));
    }
    res.json(attendance);
});

app.post('/api/alumni-hifz-attendance', (req, res) => {
    if (!['admin', 'muhaffez'].includes(req.user.role)) {
        return res.status(403).json({ error: 'Alumni Hifz attendance marking is not allowed for this role.' });
    }
    const { date, records } = req.body;
    if (!date || !records || typeof records !== 'object' || Array.isArray(records)) {
        return res.status(400).json({ error: 'Date and records are required.' });
    }
    const alumni = readJSON(ALUMNI_FILE, []);
    let allowedAlumni = alumni;
    if (req.user.role === 'muhaffez') {
        const muhaffez = readJSON(MUHAFFEZIN_FILE, []).find(item => identityKey(item.id) === identityKey(req.user.id));
        const ids = new Set((muhaffez?.alumniIds || []).map(identityKey).filter(Boolean));
        allowedAlumni = alumni.filter(person => ids.has(identityKey(person.id)) || ids.has(identityKey(person.rollId)));
    }
    const allowed = new Set(allowedAlumni.flatMap(person => [String(person.id), String(person.rollId)]));
    for (const [id, status] of Object.entries(records)) {
        if (!allowed.has(String(id))) return res.status(403).json({ error: 'Cannot mark attendance for an unassigned alumni student.' });
        if (!ATTENDANCE_STATUSES.has(status)) return res.status(400).json({ error: 'Invalid attendance status.' });
    }
    const attendance = readJSON(ALUMNI_HIFZ_ATTENDANCE_FILE, {});
    attendance[date] = { ...(attendance[date] || {}), ...records };
    if (!writeJSON(ALUMNI_HIFZ_ATTENDANCE_FILE, attendance)) return res.status(500).json({ error: 'Failed to save alumni Hifz attendance.' });
    syncData('alumni-hifz-attendance', attendance);
    res.json({ success: true });
});

app.post('/api/whatsapp/send-absent', async (req, res) => {
    const { date, absentList } = req.body;
    if (!absentList || !Array.isArray(absentList)) {
        return res.status(400).json({ error: 'absentList array required.' });
    }
    if (!['admin', 'teacher', 'muhaffez'].includes(req.user.role)) return res.status(403).json({ error: 'Not allowed to create absentee drafts.' });
    const targetDate = date || new Date().toISOString().split('T')[0];
    const students = visibleStudentsFor(req.user, readJSON(STUDENTS_FILE, []), readJSON(TEACHERS_FILE, []), readJSON(MUHAFFEZIN_FILE, []));
    const requestedIds = new Set(absentList.map(item => String(typeof item === 'object' ? item.id || item.rollId : item)));
    const drafts = students.filter(student => requestedIds.has(String(student.id)) || requestedIds.has(String(student.rollId))).map(student => {
        const studentClass = student.grade ? `Class ${student.grade}` : 'your class';
        const message = `📋 ABSENTEE NOTICE\n\nDear Parents,\n\nYour ward, ${student.name} from ${studentClass}, was marked absent on ${targetDate} without prior intimation.\n\nPlease note that regular attendance and punctuality are extremely important for your child's educational progress and moral growth.\n\nKindly submit a leave request here: https://kch-connect-0dvm.onrender.com/\n\nKindly ensure your child attends madrasa tomorrow with all pending work completed.\n\nRegards,\nMadrasa Wajihiyah Khachroad`;
        return { studentId: student.id, phone: student.phone || student.contactNos || '', message };
    });
    res.json({ success: true, drafts });
});

// --- Leaves Routes ---
app.get('/api/leaves', (req, res) => {
    const leaves = readJSON(LEAVES_FILE, []);
    if (req.user.role === 'alumni') {
        const scopedLeaves = leaves.filter(leave => String(leave.sId) === req.user.id);
        return res.json(filterLeavesByClassify(scopedLeaves, req.query.classify));
    }
    const visible = visibleStudentsFor(req.user, readJSON(STUDENTS_FILE, []), readJSON(TEACHERS_FILE, []), readJSON(MUHAFFEZIN_FILE, []));
    const keys = new Set(visible.flatMap(student => [String(student.id), String(student.rollId)]));
    const scopedLeaves = leaves.filter(leave => keys.has(String(leave.sId)));
    res.json(filterLeavesByClassify(scopedLeaves, req.query.classify));
});

app.post('/api/leaves', (req, res) => {
    if (!['admin', 'student', 'alumni'].includes(req.user.role)) return res.status(403).json({ error: 'Leave submission is not allowed for this role.' });
    const leave = req.body;
    if (!leave || !leave.sId || !leave.start || !leave.end) {
        return res.status(400).json({ error: 'Missing required leave fields.' });
    }
    if (req.user.role === 'student' && String(leave.sId) !== req.user.id) {
        const student = readJSON(STUDENTS_FILE, []).find(item => String(item.rollId || item.id) === req.user.id);
        if (!student || String(leave.sId) !== String(student.id)) return res.status(403).json({ error: 'Cannot submit a leave request for another student.' });
    }
    if (req.user.role === 'alumni' && String(leave.sId) !== req.user.id) {
        return res.status(403).json({ error: 'Cannot submit a leave request for another alumni account.' });
    }

    const leaves = readJSON(LEAVES_FILE, []);
    const newLeave = {
        id: leave.id || `${leave.sId}_${leave.start}_${Date.now()}`,
        sId: leave.sId,
        type: leave.type || 'Other',
        reason: leave.reason || '',
        start: leave.start,
        end: leave.end,
        status: 'Pending',
        rejReason: leave.rejReason || '',
        submittedAt: leave.submittedAt || new Date().toISOString()
    };

    leaves.push(newLeave);

    if (writeJSON(LEAVES_FILE, leaves)) {
        syncData('leaves', leaves);
        res.json({ success: true, leave: newLeave });
    } else {
        res.status(500).json({ error: 'Failed to submit leave.' });
    }
});

app.put('/api/leaves/:id', (req, res) => {
    if (!['admin', 'teacher'].includes(req.user.role)) return res.status(403).json({ error: 'Only admins and teachers can approve or reject leave requests.' });
    const { id } = req.params;
    const { status, rejReason } = req.body;
    if (status !== undefined && !['Pending', 'Approved', 'Rejected'].includes(status)) {
        return res.status(400).json({ error: 'Invalid leave status.' });
    }
    if (status === 'Rejected' && (typeof rejReason !== 'string' || rejReason.trim().length < 3)) {
        return res.status(400).json({ error: 'A rejection reason of at least 3 characters is required.' });
    }

    const leaves = readJSON(LEAVES_FILE, []);
    const leaveIndex = leaves.findIndex(l => l.id === id);

    if (leaveIndex === -1) {
        return res.status(404).json({ error: 'Leave request not found.' });
    }
    if (req.user.role === 'teacher') {
        const visible = visibleStudentsFor(req.user, readJSON(STUDENTS_FILE, []), readJSON(TEACHERS_FILE, []), []);
        if (!visible.some(student => [student.id, student.rollId].map(String).includes(String(leaves[leaveIndex].sId)))) {
            return res.status(403).json({ error: 'Cannot update leave requests outside your assigned classes.' });
        }
    }

    leaves[leaveIndex].status = status || leaves[leaveIndex].status;
    if (rejReason !== undefined) {
        leaves[leaveIndex].rejReason = String(rejReason).trim().slice(0, 1000);
    }

    // Auto update attendance on approval
    if (status === 'Approved') {
        const leave = leaves[leaveIndex];
        const attendance = readJSON(ATTENDANCE_FILE, {});
        const students = readJSON(STUDENTS_FILE, []);
        const student = students.find(s => String(s.id) === String(leave.sId) || String(s.rollId) === String(leave.sId));
        const targetIds = [leave.sId];
        if (student) {
            targetIds.push(String(student.id), String(student.rollId));
        }

        let currentDate = new Date(leave.start);
        const stopDate = new Date(leave.end);
        while (currentDate <= stopDate) {
            const dateStr = currentDate.toISOString().split('T')[0];
            if (!attendance[dateStr]) attendance[dateStr] = {};
            targetIds.forEach(id => {
                if (id) attendance[dateStr][id] = 'Leave';
            });
            currentDate.setDate(currentDate.getDate() + 1);
        }
        writeJSON(ATTENDANCE_FILE, attendance);
        syncData('attendance', attendance);
    }

    if (writeJSON(LEAVES_FILE, leaves)) {
        syncData('leaves', leaves);
        res.json({ success: true, leave: leaves[leaveIndex] });
    } else {
        res.status(500).json({ error: 'Failed to update leave.' });
    }
});

app.delete('/api/leaves/:id', (req, res) => {
    if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin access required.' });
    const { id } = req.params;
    let leaves = readJSON(LEAVES_FILE, []);
    const filtered = leaves.filter(l => l.id !== id);

    if (filtered.length === leaves.length) {
        return res.status(404).json({ error: 'Leave request not found.' });
    }

    if (writeJSON(LEAVES_FILE, filtered)) {
        syncData('leaves', filtered);
        res.json({ success: true, message: 'Leave deleted successfully.' });
    } else {
        res.status(500).json({ error: 'Failed to delete leave.' });
    }
});

function filterLeavesByClassify(leaves, classify) {
    if (!classify || classify === 'All') return leaves;
    const students = readJSON(STUDENTS_FILE, []);
    const byId = new Map(students.flatMap(student => [
        [String(student.id), student],
        [String(student.rollId), student]
    ]));
    return leaves.filter(leave => String(byId.get(String(leave.sId))?.grade || '') === String(classify));
}

// --- Media Upload Route ---
app.post('/api/upload', async (req, res) => {
    if (!['admin', 'student', 'alumni'].includes(req.user.role)) return res.status(403).json({ error: 'Upload is not allowed for this role.' });
    try {
        const { image, filename, folderName } = req.body;
        if (!image) {
            return res.status(400).json({ error: 'No image data provided.' });
        }
        const matches = image.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
        if (!matches || matches.length !== 3) {
            return res.status(400).json({ error: 'Invalid base64 string.' });
        }
        const ext = matches[1].split('/')[1] || 'jpg';
        const buffer = Buffer.from(matches[2], 'base64');
        const uniqueName = `media_${Date.now()}_${Math.random().toString(36).substring(2, 7)}.${ext}`;
        const filePath = path.join(UPLOAD_DIR, uniqueName);
        fs.writeFileSync(filePath, buffer);

        // Wait for cloud persistence before returning a URL on ephemeral hosts.
        if (process.env.MEGA_EMAIL && process.env.MEGA_PASSWORD) {
            const synced = await syncMediaToMega(uniqueName, buffer, folderName || null);
            if (!synced) {
                fs.unlinkSync(filePath);
                return res.status(502).json({ error: 'Media could not be saved to cloud storage. Please retry the upload.' });
            }
        }

        res.json({ success: true, url: `/uploads/${uniqueName}` });
    } catch (e) {
        console.error('Upload error:', e);
        res.status(500).json({ error: 'Failed to upload media file.' });
    }
});

// --- Media Delete Route ---
app.delete('/api/upload/:filename', async (req, res) => {
    if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin access required.' });
    try {
        const { filename } = req.params;
        const filePath = path.join(UPLOAD_DIR, filename);
        if (fs.existsSync(filePath)) {
            fs.unlinkSync(filePath);
        }
        await deleteMediaFromMega(filename);
        res.json({ success: true, message: 'Media deleted from local and Mega.' });
    } catch (e) {
        console.error('Delete media error:', e);
        res.status(500).json({ error: 'Failed to delete media file.' });
    }
});

// --- Folder Delete Route ---
app.delete('/api/folder/:folderName', async (req, res) => {
    if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin access required.' });
    try {
        const folderName = decodeURIComponent(req.params.folderName);
        await deleteFolderFromMega(folderName);
        res.json({ success: true, message: `Folder ${folderName} deleted from Mega.` });
    } catch (e) {
        console.error('Delete folder error:', e);
        res.status(500).json({ error: 'Failed to delete folder.' });
    }
});

// --- File Download Routes ---
function exportData(type, user, filters = {}) {
    let students = visibleStudentsFor(user, readJSON(STUDENTS_FILE, []), readJSON(TEACHERS_FILE, []), readJSON(MUHAFFEZIN_FILE, []));
    if (filters.classify && filters.classify !== 'All') {
        students = students.filter(student => String(student.grade || '') === String(filters.classify));
    }
    const visibleIds = new Set(students.flatMap(student => [String(student.id), String(student.rollId)]));
    if (type === 'students') return sanitizeStudentsForUser(students, user);
    if (type === 'teachers') {
        const teachers = readJSON(TEACHERS_FILE, []);
        if (user.role === 'admin') return teachers;
        if (user.role === 'teacher') return teachers.filter(item => String(item.id) === user.id);
        if (user.role === 'student') {
            const student = students[0];
            return teachers.filter(item => teacherAssignedClasses(item).includes(String(student?.grade ?? '').trim()));
        }
        return [];
    }
    if (type === 'muhaffezin') {
        const muhaffezin = readJSON(MUHAFFEZIN_FILE, []);
        if (user.role === 'admin') return muhaffezin;
        if (user.role === 'muhaffez') return muhaffezin.filter(item => String(item.id) === user.id);
        if (user.role === 'student') return muhaffezin.filter(item => (item.studentIds || []).some(id => visibleIds.has(String(id))));
        return [];
    }
    if (type === 'alumni') {
        const alumni = readJSON(ALUMNI_FILE, []);
        if (user.role === 'admin') return alumni.map(({ password, ...person }) => person);
        if (user.role === 'alumni') return alumni.filter(person =>
            String(person.rollId || person.id) === user.id
        ).map(({ password, ...person }) => person);
        if (user.role === 'muhaffez') {
            const muhaffez = readJSON(MUHAFFEZIN_FILE, []).find(item => String(item.id) === user.id);
            const ids = new Set((muhaffez?.alumniIds || []).map(String));
            return alumni.filter(person => ids.has(String(person.id)) || ids.has(String(person.rollId)))
                .map(({ password, ...person }) => person);
        }
        return [];
    }
    if (type === 'alumni-hifz-attendance') {
        const alumni = readJSON(ALUMNI_FILE, []);
        let visible = [];
        if (user.role === 'admin') visible = alumni;
        if (user.role === 'alumni') visible = alumni.filter(person => String(person.rollId || person.id) === user.id);
        if (user.role === 'muhaffez') {
            const muhaffez = readJSON(MUHAFFEZIN_FILE, []).find(item => String(item.id) === user.id);
            const ids = new Set((muhaffez?.alumniIds || []).map(String));
            visible = alumni.filter(person => ids.has(String(person.id)) || ids.has(String(person.rollId)));
        }
        const ids = new Set(visible.flatMap(person => [String(person.id), String(person.rollId)]));
        const data = readJSON(ALUMNI_HIFZ_ATTENDANCE_FILE, {});
        return Object.entries(data).filter(([date]) =>
            (!filters.fromDate || date >= filters.fromDate) && (!filters.toDate || date <= filters.toDate)
        ).flatMap(([date, records]) =>
            Object.entries(records || {}).filter(([id]) => ids.has(String(id)))
                .map(([id, status]) => ({ date, studentId: id, status }))
        );
    }
    if (type === 'attendance' || type === 'hifz-attendance') {
        const file = type === 'attendance' ? ATTENDANCE_FILE : HIFZ_ATTENDANCE_FILE;
        const data = readJSON(file, {});
        return Object.entries(data).filter(([date]) =>
            (!filters.fromDate || date >= filters.fromDate) && (!filters.toDate || date <= filters.toDate)
        ).flatMap(([date, records]) =>
            Object.entries(records || {})
                .filter(([id]) => visibleIds.has(String(id)))
                .map(([id, status]) => ({ date, studentId: id, status }))
        );
    }
    if (type === 'leaves') {
        return readJSON(LEAVES_FILE, []).filter(leave =>
            visibleIds.has(String(leave.sId)) &&
            (!filters.fromDate || leave.end >= filters.fromDate) &&
            (!filters.toDate || leave.start <= filters.toDate)
        );
    }
    if (type === 'gallery') return readJSON(GALLERY_FILE, []);
    if (type === 'announcements') return readJSON(ANNOUNCEMENTS_FILE, []);
    return null;
}

function csvCell(value) {
    let text = value === null || value === undefined ? '' : String(value);
    if (/^[=+\-@]/.test(text)) text = `'${text}`;
    return `"${text.replace(/"/g, '""')}"`;
}

async function sendExport(res, rows, type, format, fields) {
    if (!Array.isArray(rows)) return res.status(400).json({ error: 'This data type cannot be exported as a table.' });
    const columns = fields?.length ? fields : [...new Set(rows.flatMap(row => Object.keys(row || {})))];
    if (format === 'csv') {
        const lines = [columns.map(csvCell).join(',')];
        for (const row of rows) lines.push(columns.map(column => csvCell(row[column])).join(','));
        const csv = `\uFEFF${lines.join('\r\n')}`;
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="${type}.csv"`);
        return res.send(csv);
    }
    if (format !== 'xlsx') return res.status(400).json({ error: 'Format must be csv or xlsx.' });
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet(type, { views: [{ state: 'frozen', ySplit: 1 }] });
    sheet.columns = columns.map(key => ({
        header: key,
        key,
        width: Math.min(42, rows.reduce((width, row) => Math.max(width, String(row[key] ?? '').length + 2), Math.max(12, key.length + 4)))
    }));
    rows.forEach(row => sheet.addRow(columns.map(column => row?.[column] ?? '')));
    sheet.getRow(1).font = { name: 'Aptos', bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
    sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF17365D' } };
    sheet.eachRow(row => {
        row.eachCell(cell => { cell.font = { ...(cell.font || {}), name: 'Aptos', size: 10 }; });
    });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${type}.xlsx"`);
    res.send(Buffer.from(await workbook.xlsx.writeBuffer()));
}

app.get('/api/download/data/:type', async (req, res) => {
    if (req.user.role !== 'admin') return res.status(403).json({ error: 'Only admins can export data.' });
    const { type } = req.params;
    const allowedTypes = ['students', 'teachers', 'muhaffezin', 'alumni', 'attendance', 'hifz-attendance', 'alumni-hifz-attendance', 'leaves', 'gallery', 'announcements'];
    if (!allowedTypes.includes(type)) {
        return res.status(400).json({ error: 'Invalid data type.' });
    }
    const requestedFields = typeof req.query.fields === 'string' ? req.query.fields.split(',').filter(Boolean) : [];
    return sendExport(res, exportData(type, req.user, req.query), type, req.query.format || 'xlsx', requestedFields);
});

app.get('/api/download/attendance/monthly', async (req, res) => {
    if (req.user.role !== 'admin') return res.status(403).json({ error: 'Only admins can export attendance.' });
    const month = String(req.query.month || new Date().toISOString().slice(0, 7));
    const type = req.query.type === 'hifz-attendance' ? 'hifz-attendance' : 'attendance';
    if (!/^\d{4}-\d{2}$/.test(month) || Number(month.slice(5)) < 1 || Number(month.slice(5)) > 12) {
        return res.status(400).json({ error: 'month must use YYYY-MM format.' });
    }
    let visible = visibleStudentsFor(req.user, readJSON(STUDENTS_FILE, []), readJSON(TEACHERS_FILE, []), readJSON(MUHAFFEZIN_FILE, []));
    if (req.query.classify && req.query.classify !== 'All') {
        visible = visible.filter(student => String(student.grade || '') === String(req.query.classify));
    }
    const attendance = readJSON(type === 'attendance' ? ATTENDANCE_FILE : HIFZ_ATTENDANCE_FILE, {});
    const [year, monthNumber] = month.split('-');
    const days = new Date(Number(year), Number(monthNumber), 0).getDate();
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet(type === 'attendance' ? 'Attendance' : 'Hifz Attendance', { views: [{ state: 'frozen', xSplit: 4, ySplit: 1 }] });
    sheet.columns = [
        { header: 'ITS ID', key: 'rollId', width: 16 },
        { header: 'Student', key: 'name', width: 28 },
        { header: 'Arabic Name', key: 'arabicName', width: 28 },
        { header: 'Class', key: 'grade', width: 12 },
        ...Array.from({ length: days }, (_, index) => ({ header: String(index + 1), key: `d${index + 1}`, width: 5 }))
    ];
    for (const student of visible) {
        const row = { rollId: student.rollId || student.id, name: student.name, arabicName: student.arabicName || '', grade: student.grade || '' };
        for (let day = 1; day <= days; day++) {
            const dateKey = `${month}-${String(day).padStart(2, '0')}`;
            const raw = attendance[dateKey]?.[student.id] || attendance[dateKey]?.[student.rollId];
            row[`d${day}`] = raw === 'Present' || raw === 'P' ? 'P' : raw === 'Absent' || raw === 'A' ? 'A' : raw === 'Leave' || raw === 'L' ? 'L' : raw === 'Late' || raw === 'T' ? 'T' : '';
        }
        sheet.addRow(row);
    }
    sheet.getRow(1).font = { name: 'Aptos', bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };
    sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF17365D' } };
    sheet.eachRow((row, rowNumber) => row.eachCell((cell, columnNumber) => {
        cell.font = { ...(cell.font || {}), name: 'Aptos', size: rowNumber === 1 ? 10 : 9 };
        if (rowNumber > 1 && columnNumber >= 5) {
            const style = {
                P: ['FFC6EFCE', 'FF006100'],
                A: ['FFFFC7CE', 'FF9C0006'],
                L: ['FFBDD7EE', 'FF1F4E78']
            }[cell.value];
            if (style) {
                cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: style[0] } };
                cell.font = { name: 'Aptos', size: 9, bold: true, color: { argb: style[1] } };
            }
        }
    }));
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${type}-${month}.xlsx"`);
    res.send(Buffer.from(await workbook.xlsx.writeBuffer()));
});

app.post('/api/import/:type', requireRole('admin'), async (req, res) => {
    const { type } = req.params;
    if (!['students', 'teachers', 'muhaffezin', 'alumni'].includes(type)) return res.status(400).json({ error: 'Unsupported import type.' });
    const { filename, content } = req.body;
    if (typeof filename !== 'string' || typeof content !== 'string' || !/\.(xlsx|csv)$/i.test(filename)) {
        return res.status(400).json({ error: 'Upload an .xlsx or .csv file.' });
    }
    try {
        const buffer = Buffer.from(content, 'base64');
        const workbook = new ExcelJS.Workbook();
        if (/\.csv$/i.test(filename)) await workbook.csv.read(require('stream').Readable.from([buffer]));
        else await workbook.xlsx.load(buffer);
        const worksheet = workbook.worksheets[0];
        if (!worksheet || worksheet.rowCount < 2) return res.status(400).json({ error: 'The import file has no records.' });
        const headers = worksheet.getRow(1).values.slice(1).map(value => String(value || '').trim());
        const imported = [];
        const importedIdentities = new Set();
        for (let index = 2; index <= worksheet.rowCount; index++) {
            const values = worksheet.getRow(index).values.slice(1);
            if (!values.some(value => value !== null && value !== undefined && String(value).trim())) continue;
            const row = Object.fromEntries(headers.map((header, offset) => [header, values[offset]]));
            if (type === 'students') {
                if (!row.name || !row.rollId) return res.status(400).json({ error: `Row ${index}: name and rollId are required.` });
                const rollId = String(row.rollId).trim();
                const id = String(row.id || '').trim() || rollId;
                if (!rollId) return res.status(400).json({ error: `Row ${index}: rollId must not be blank.` });
                const rowIdentifiers = [...new Set([rollId, id])];
                if (rowIdentifiers.some(identifier => importedIdentities.has(identifier))) {
                    return res.status(409).json({ error: `Row ${index}: duplicate student ID or ITS ID in import file.` });
                }
                rowIdentifiers.forEach(identifier => importedIdentities.add(identifier));
                imported.push({ ...row, rollId, id });
            } else if (type === 'teachers') {
                if (!row.name || !row.id) return res.status(400).json({ error: `Row ${index}: name and id are required.` });
                const id = String(row.id).trim();
                if (!id) return res.status(400).json({ error: `Row ${index}: id must not be blank.` });
                if (importedIdentities.has(id)) return res.status(409).json({ error: `Row ${index}: duplicate teacher ID in import file.` });
                importedIdentities.add(id);
                imported.push({ ...row, id, assignedClasses: String(row.assignedClasses || '').split(',').map(value => value.trim()).filter(Boolean) });
            } else if (type === 'muhaffezin') {
                if (!row.name || !row.id) return res.status(400).json({ error: `Row ${index}: name and id are required.` });
                const id = String(row.id).trim();
                if (!id) return res.status(400).json({ error: `Row ${index}: id must not be blank.` });
                if (importedIdentities.has(id)) return res.status(409).json({ error: `Row ${index}: duplicate Muhaffiz ID in import file.` });
                importedIdentities.add(id);
                imported.push({ ...row, id, studentIds: String(row.studentIds || '').split(',').map(value => value.trim()).filter(Boolean), alumniIds: String(row.alumniIds || '').split(',').map(value => value.trim()).filter(Boolean) });
            } else if (type === 'alumni') {
                if (!row.name || !row.rollId) return res.status(400).json({ error: `Row ${index}: name and rollId are required.` });
                const rollId = String(row.rollId).trim();
                if (!rollId) return res.status(400).json({ error: `Row ${index}: rollId must not be blank.` });
                if (importedIdentities.has(rollId)) return res.status(409).json({ error: `Row ${index}: duplicate alumni ID in import file.` });
                importedIdentities.add(rollId);
                imported.push({ ...row, rollId, id: rollId });
            }
        }
        const file = type === 'students' ? STUDENTS_FILE : type === 'teachers' ? TEACHERS_FILE : type === 'alumni' ? ALUMNI_FILE : MUHAFFEZIN_FILE;
        const current = readJSON(file, []);
        const identity = type === 'students' || type === 'alumni' ? 'rollId' : 'id';
        const merged = new Map(current.map(item => [String(item[identity] || '').trim(), item]));
        imported.forEach(item => merged.set(String(item[identity]), { ...merged.get(String(item[identity])), ...item }));
        const output = [...merged.values()].map(item => { const clean = { ...item }; delete clean.password; return clean; });
        if (type === 'students' && output.some((student, index) => studentIdentifiersConflict(output, student.id, student.rollId, index))) {
            return res.status(409).json({ error: 'Import would create duplicate student IDs or ITS IDs.' });
        }
        if (!writeJSON(file, output)) return res.status(500).json({ error: `Failed to save ${type}.` });
        syncData(type, output);
        res.json({ success: true, imported: imported.length });
    } catch (error) {
        console.error(`[IMPORT] ${type} import failed:`, error.message);
        res.status(400).json({ error: 'Unable to read the import file. Check its format and column headers.' });
    }
});

app.post('/api/refresh', async (req, res) => {
    if (!process.env.MEGA_EMAIL || !process.env.MEGA_PASSWORD) {
        return res.status(503).json({ error: 'Mega Cloud Storage is not configured.' });
    }
    const types = ['students', 'teachers', 'muhaffezin', 'alumni', 'credentials', 'attendance', 'hifz-attendance', 'alumni-hifz-attendance', 'leaves', 'gallery', 'announcements'];
    let remoteData;
    try {
        remoteData = await loadDataFromMegaBatch(types);
    } catch (error) {
        console.error('[SYNC - Mega] Refresh failed:', error.message);
        return res.status(502).json({ error: 'Mega Cloud Storage refresh failed. Local records were left unchanged.' });
    }

    const refreshed = [];
    for (const type of types) {
        const data = remoteData[type];
        if (data === null || data === undefined) continue;
        if (writeJSON(path.join(DATA_DIR, `${type}.json`), data)) refreshed.push(type);
    }
    if (!refreshed.length) return res.status(502).json({ error: 'Mega Cloud Storage did not return any data. Local records were left unchanged.' });
    try {
        await ensureCredentialStore();
    } catch (error) {
        console.error('[SYNC - Mega] Credential refresh failed:', error.message);
        return res.status(500).json({ error: 'Records were refreshed, but account credentials could not be synchronized.' });
    }
    res.json({ success: true, refreshed });
});
app.get('/api/download/upload/:filename', (req, res) => {
    return serveUploadedMedia(req, res, true);
});

// --- Gallery Routes ---
app.get('/api/gallery', (req, res) => {
    const gallery = readJSON(GALLERY_FILE, [
        { id: 1, name: 'Madrasa Events 2026', date: '2026-01-01', items: [] },
        { id: 2, name: 'Classrooms & Activities', date: '2026-01-02', items: [] }
    ]);
    res.json(gallery);
});

app.post('/api/gallery', (req, res) => {
    if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin access required.' });
    const { folders } = req.body;
    if (!folders) {
        return res.status(400).json({ error: 'Folders data required.' });
    }
    if (folders.length > 0 && folders[0] && folders[0].name) {
        createMegaFolder(folders[0].name);
    }
    if (writeJSON(GALLERY_FILE, folders)) {
        syncData('gallery', folders);
        res.json({ success: true, gallery: folders });
    } else {
        res.status(500).json({ error: 'Failed to save gallery.' });
    }
});

// --- Announcements Routes ---
app.get('/api/announcements', (req, res) => {
    const announcements = readJSON(ANNOUNCEMENTS_FILE, []);
    res.json(announcements);
});

app.post('/api/announcements', (req, res) => {
    if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin access required.' });
    const announcements = readJSON(ANNOUNCEMENTS_FILE, []);
    const newAnnouncement = {
        id: Date.now(),
        title: req.body.title || '',
        message: req.body.message || '',
        date: req.body.date || new Date().toISOString().split('T')[0],
        author: req.body.author || 'Admin',
        mediaUrl: req.body.mediaUrl || null,
        mediaType: req.body.mediaType || null
    };
    announcements.unshift(newAnnouncement);
    if (newAnnouncement.title) {
        createMegaFolder(`Announcement_${newAnnouncement.title}`);
    }
    if (writeJSON(ANNOUNCEMENTS_FILE, announcements)) {
        syncData('announcements', announcements);
        res.status(201).json({ success: true, announcement: newAnnouncement });
    } else {
        res.status(500).json({ error: 'Failed to post announcement.' });
    }
});

app.delete('/api/announcements/:id', (req, res) => {
    if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin access required.' });
    const { id } = req.params;
    let announcements = readJSON(ANNOUNCEMENTS_FILE, []);
    const filtered = announcements.filter(a => String(a.id) !== String(id));
    if (writeJSON(ANNOUNCEMENTS_FILE, filtered)) {
        syncData('announcements', filtered);
        res.json({ success: true, message: 'Announcement deleted.' });
    } else {
        res.status(500).json({ error: 'Failed to delete announcement.' });
    }
});

// --- Explicit /app route ---
app.get('/app', (req, res) => {
    const reactIndex = path.join(__dirname, 'frontend', 'dist', 'index.html');
    if (fs.existsSync(reactIndex)) {
        return res.sendFile(reactIndex);
    }
    res.sendFile(path.join(__dirname, 'KCH Connect.html'));
});

// Fallback for any path that doesn't match API routes
app.get('/:catchall', (req, res) => {
    const reactIndex = path.join(__dirname, 'frontend', 'dist', 'index.html');
    if (fs.existsSync(reactIndex)) {
        res.sendFile(reactIndex);
    } else {
        res.sendFile(path.join(__dirname, 'KCH Connect.html'));
    }
});

async function startServer() {
    try {
        await startupDataPromise;
        await ensureCredentialStore();
    } catch (error) {
        console.error('[AUTH] Startup credential initialization failed:', error.message);
    }
    const server = app.listen(PORT, () => {
        console.log(`Server is running on http://localhost:${PORT}`);
    });

    server.on('error', (err) => {
        if (err.code === 'EADDRINUSE') {
            console.log(`[SERVER] Port ${PORT} is already in use. KCH Connect server is already running!`);
        } else {
            console.error(`[SERVER] Server error:`, err.message);
        }
    });

}

startServer();
