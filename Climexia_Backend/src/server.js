require('dotenv').config();

const express       = require('express');
const helmet        = require('helmet');
const cors          = require('cors');
const compression   = require('compression');
const cookieParser  = require('cookie-parser');
const mongoSanitize = require('express-mongo-sanitize');
const rateLimit     = require('express-rate-limit');
const morgan        = require('morgan');
const path          = require('path');

const connectDB                  = require('./config/db');
const routes                     = require('./routes/index');
const { errorHandler, notFound } = require('./middleware/index');

const app  = express();
const PORT = process.env.PORT || 5000;

// ── Connect Database ──────────────────────────────────────────────────────────
connectDB();

// ── Security Headers ──────────────────────────────────────────────────────────
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));

// ── CORS ──────────────────────────────────────────────────────────────────────
const allowedOrigins = [
  process.env.FRONTEND_URL    || 'https://climexia-saurabh.netlify.app',
  process.env.ADMIN_PANEL_URL || 'http://localhost:3001',
  'http://localhost:3000',
  'http://localhost:5173',
];
app.use(cors({
  origin: (origin, cb) => {
    if (!origin || allowedOrigins.includes(origin)) return cb(null, true);
    cb(new Error(`CORS blocked: ${origin}`));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}));
app.options('*', cors());

// ── Global Rate Limiter ───────────────────────────────────────────────────────
app.use('/api', rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000,
  max:      parseInt(process.env.RATE_LIMIT_MAX)        || 100,
  standardHeaders: true,
  legacyHeaders:   false,
  message: { success: false, message: 'Too many requests. Please slow down.' },
}));

// ── Body Parsers ──────────────────────────────────────────────────────────────
app.use(compression());
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));
app.use(cookieParser());
app.use(mongoSanitize());

// ── Request Logging ───────────────────────────────────────────────────────────
app.use(process.env.NODE_ENV === 'development' ? morgan('dev') : morgan('combined'));

// ── Static Uploads ────────────────────────────────────────────────────────────
app.use('/uploads', express.static(path.join(__dirname, '../uploads')));

// ── API Routes ────────────────────────────────────────────────────────────────
app.use('/api', routes);

// ── Root Health Check ─────────────────────────────────────────────────────────
app.get('/', (req, res) => {
  res.json({
    service:  'Climexia HVAC Platform API',
    version:  '2.0.0',
    status:   'running',
    docs:     '/api/health',
    frontend: 'https://climexia-saurabh.netlify.app',
  });
});

// ── Error Handlers ────────────────────────────────────────────────────────────
app.use(notFound);
app.use(errorHandler);

// ── Start Server ──────────────────────────────────────────────────────────────
const server = app.listen(PORT, () => {
  console.log(`\x1b[36m
╔══════════════════════════════════════════════════╗
║   🌡️  CLIMEXIA API v2.0.0 — RUNNING               ║
╠══════════════════════════════════════════════════╣
║  Port : ${String(PORT).padEnd(41)}║
║  Env  : ${(process.env.NODE_ENV || 'development').padEnd(41)}║
╚══════════════════════════════════════════════════╝\x1b[0m`);
});

process.on('SIGTERM', () => server.close(() => process.exit(0)));
process.on('unhandledRejection', (err) => {
  console.error('\x1b[31m[CRASH] Unhandled Rejection:', err.message, '\x1b[0m');
  server.close(() => process.exit(1));
});

module.exports = app;