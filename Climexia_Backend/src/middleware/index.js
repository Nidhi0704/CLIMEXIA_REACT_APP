const multer       = require('multer');
const path         = require('path');
const { v4: uuid } = require('uuid');
const { verifyAccess }          = require('../utils/jwt');
const { AppError, sendError }   = require('../utils/response');
const { validationResult }      = require('express-validator');
const Admin   = require('../models/Admin');
const User    = require('../models/User');
const Partner = require('../models/Partner');
const { AuditLog } = require('../models/index');

// ── Token Extractor ───────────────────────────────────────────────────────────
const extractToken = (req) => {
  if (req.headers.authorization?.startsWith('Bearer '))
    return req.headers.authorization.slice(7);
  return req.cookies?.accessToken || null;
};

// ── Admin Auth ────────────────────────────────────────────────────────────────
const adminAuth = async (req, res, next) => {
  try {
    const token = extractToken(req);
    if (!token) return next(new AppError('Authentication required. Please login.', 401));
    const decoded = verifyAccess(token);
    if (decoded.userType !== 'admin') return next(new AppError('Invalid token type.', 401));
    const admin = await Admin.findById(decoded.id).select('+customPermissions +useCustomPermissions');
    if (!admin)          return next(new AppError('Admin account not found.', 401));
    if (!admin.isActive) return next(new AppError('Your account is deactivated.', 403));
    req.admin    = admin;
    req.userType = 'admin';
    next();
  } catch (err) {
    if (err.name === 'JsonWebTokenError') return next(new AppError('Invalid token.', 401));
    if (err.name === 'TokenExpiredError') return next(new AppError('Token expired. Please login again.', 401));
    next(err);
  }
};

// ── Customer Auth ─────────────────────────────────────────────────────────────
const customerAuth = async (req, res, next) => {
  try {
    const token = extractToken(req);
    if (!token) return next(new AppError('Please login to continue.', 401));
    const decoded = verifyAccess(token);
    if (decoded.userType !== 'customer') return next(new AppError('Invalid token type.', 401));
    const user = await User.findById(decoded.id);
    if (!user)          return next(new AppError('Account not found.', 401));
    if (!user.isActive) return next(new AppError('Account deactivated.', 403));
    if (user.isBlocked) return next(new AppError('Account blocked. Contact support.', 403));
    req.user     = user;
    req.userType = 'customer';
    next();
  } catch (err) {
    if (err.name === 'JsonWebTokenError') return next(new AppError('Invalid token.', 401));
    if (err.name === 'TokenExpiredError') return next(new AppError('Session expired.', 401));
    next(err);
  }
};

// ── Partner Auth ──────────────────────────────────────────────────────────────
const partnerAuth = async (req, res, next) => {
  try {
    const token = extractToken(req);
    if (!token) return next(new AppError('Please login to continue.', 401));
    const decoded = verifyAccess(token);
    if (decoded.userType !== 'partner') return next(new AppError('Invalid token type.', 401));
    const partner = await Partner.findById(decoded.id);
    if (!partner)          return next(new AppError('Account not found.', 401));
    if (!partner.isActive) return next(new AppError('Account not active. Approval pending.', 403));
    if (partner.isBlocked) return next(new AppError('Account suspended.', 403));
    req.partner  = partner;
    req.userType = 'partner';
    next();
  } catch (err) {
    if (err.name === 'JsonWebTokenError') return next(new AppError('Invalid token.', 401));
    if (err.name === 'TokenExpiredError') return next(new AppError('Session expired.', 401));
    next(err);
  }
};

// ── Permission Guard ──────────────────────────────────────────────────────────
const authorize = (...required) => (req, res, next) => {
  if (!req.admin) return next(new AppError('Admin authentication required.', 401));
  if (req.admin.isSuperAdmin) return next();
  const hasAny = required.some((p) => req.admin.can(p));
  if (!hasAny)
    return next(new AppError(`Access denied. Required: ${required.join(' OR ')}`, 403));
  next();
};

// ── Role Guard ────────────────────────────────────────────────────────────────
const requireRole = (...roles) => (req, res, next) => {
  if (!req.admin) return next(new AppError('Admin auth required.', 401));
  if (req.admin.isSuperAdmin) return next();
  if (!roles.includes(req.admin.role))
    return next(new AppError(`Role '${req.admin.role}' cannot perform this action.`, 403));
  next();
};

// ── Super Admin Only ──────────────────────────────────────────────────────────
const superAdminOnly = (req, res, next) => {
  if (!req.admin?.isSuperAdmin)
    return next(new AppError('Super Admin access required.', 403));
  next();
};

// ── City Scope Guard ──────────────────────────────────────────────────────────
const cityScope = (cityField = 'address.city') => (req, res, next) => {
  if (!req.admin) return next(new AppError('Admin auth required.', 401));
  if (req.admin.isSuperAdmin || req.admin.role !== 'city_manager') return next();
  const cities = req.admin.assignedCities || [];
  if (!cities.length) return next(new AppError('No cities assigned to your account.', 403));
  req.cityFilter = { [cityField]: { $in: cities } };
  next();
};

// ── Audit Log Middleware ──────────────────────────────────────────────────────
const auditLog = (action) => async (req, res, next) => {
  const _json = res.json.bind(res);
  res.json = async (body) => {
    if (req.admin && body?.success !== false) {
      try {
        await AuditLog.create({
          action,
          actorId:     req.admin._id,
          actorModel:  'Admin',
          actorName:   req.admin.name,
          actorRole:   req.admin.role,
          targetId:    req.params?.id || body?.data?._id,
          description: `${req.admin.name} → ${action}`,
          ipAddress:   req.ip,
          userAgent:   req.get('User-Agent'),
          status:      'success',
        });
      } catch (_) { /* non-blocking */ }
    }
    return _json(body);
  };
  next();
};

// ── Optional Auth ─────────────────────────────────────────────────────────────
const optionalAuth = async (req, res, next) => {
  const token = extractToken(req);
  if (!token) return next();
  try {
    const d = verifyAccess(token);
    if (d.userType === 'customer')     req.user    = await User.findById(d.id);
    else if (d.userType === 'partner') req.partner = await Partner.findById(d.id);
    else if (d.userType === 'admin')   req.admin   = await Admin.findById(d.id).select('+customPermissions');
  } catch (_) { /* ignore */ }
  next();
};

// ── Validate Request (express-validator) ──────────────────────────────────────
const validateRequest = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return sendError(res, 'Validation failed', 400,
      errors.array().map((e) => `${e.path}: ${e.msg}`)
    );
  }
  next();
};

// ── Multer Upload Helpers ─────────────────────────────────────────────────────
const makeFilter = (exts) => (req, file, cb) => {
  const ext = path.extname(file.originalname).toLowerCase();
  exts.includes(ext) ? cb(null, true) : cb(new AppError(`File type ${ext} not allowed`, 400), false);
};

const diskStorage = (dest) => multer.diskStorage({
  destination: (req, file, cb) => {
    const fs = require('fs');
    fs.mkdirSync(dest, { recursive: true });
    cb(null, dest);
  },
  filename: (req, file, cb) => cb(null, `${uuid()}${path.extname(file.originalname).toLowerCase()}`),
});

const MAX = () => (parseInt(process.env.MAX_FILE_SIZE_MB) || 5) * 1024 * 1024;

const uploadImages    = multer({ storage: diskStorage('./uploads/products'), limits: { fileSize: MAX() }, fileFilter: makeFilter(['.jpg','.jpeg','.png','.webp']) });
const uploadParts     = multer({ storage: diskStorage('./uploads/parts'),    limits: { fileSize: MAX() }, fileFilter: makeFilter(['.jpg','.jpeg','.png','.webp']) });
const uploadDocuments = multer({ storage: diskStorage('./uploads/docs'),     limits: { fileSize: MAX() }, fileFilter: makeFilter(['.jpg','.jpeg','.png','.pdf']) });
const uploadAvatar    = multer({ storage: diskStorage('./uploads/avatars'),  limits: { fileSize: 2 * 1024 * 1024 }, fileFilter: makeFilter(['.jpg','.jpeg','.png']) });

// ── Global Error Handler ──────────────────────────────────────────────────────
const errorHandler = (err, req, res, next) => {
  let statusCode = err.statusCode || 500;
  let message    = err.message    || 'Internal Server Error';

  if (err.name === 'CastError')       { statusCode = 400; message = `Invalid ${err.path}: ${err.value}`; }
  if (err.code  === 11000)            { statusCode = 409; const f = Object.keys(err.keyValue || {})[0]; message = `${f} '${err.keyValue?.[f]}' already exists.`; }
  if (err.name === 'ValidationError') { statusCode = 400; message = Object.values(err.errors).map(e => e.message).join('. '); }
  if (err.name === 'JsonWebTokenError')  { statusCode = 401; message = 'Invalid token.'; }
  if (err.name === 'TokenExpiredError')  { statusCode = 401; message = 'Token expired.'; }
  if (err.code  === 'LIMIT_FILE_SIZE')   { statusCode = 413; message = `File too large. Max ${process.env.MAX_FILE_SIZE_MB || 5}MB`; }

  const isDev = process.env.NODE_ENV === 'development';
  res.status(statusCode).json({
    success: false, message,
    ...(isDev && { stack: err.stack }),
    timestamp: new Date().toISOString(),
  });
};

// ── 404 Handler ───────────────────────────────────────────────────────────────
const notFound = (req, res, next) =>
  next(new AppError(`Not found: ${req.method} ${req.originalUrl}`, 404));

module.exports = {
  adminAuth, customerAuth, partnerAuth,
  authorize, requireRole, superAdminOnly, cityScope,
  auditLog, optionalAuth, validateRequest,
  uploadImages, uploadParts, uploadDocuments, uploadAvatar,
  errorHandler, notFound,
};