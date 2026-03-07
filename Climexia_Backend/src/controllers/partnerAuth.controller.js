const Partner = require('../models/Partner');
const { generateTokens, verifyRefresh, setRefreshCookie, clearRefreshCookie } = require('../utils/jwt');
const { asyncHandler, AppError, sendSuccess, sendCreated } = require('../utils/response');

// POST /api/partner/auth/register
exports.register = asyncHandler(async (req, res) => {
  const { firstName, lastName, phone, email, password, city, partnerType, skills, experienceYears } = req.body;
  const exists = await Partner.findOne({ phone });
  if (exists) throw new AppError('Account with this phone already exists.', 409);
  const partner = await Partner.create({
    firstName, lastName, phone, email, password, city, partnerType,
    skills: skills || [], experienceYears: experienceYears || 0, registeredVia: 'app',
  });
  sendCreated(res, {
    partner: { _id: partner._id, firstName, lastName, phone, city, partnerType, approvalStatus: 'pending' },
  }, 'Registration submitted. Our team will review and approve your account within 24-48 hours.');
});

// POST /api/partner/auth/login
exports.login = asyncHandler(async (req, res) => {
  const { phone, password } = req.body;
  if (!phone || !password) throw new AppError('Phone and password required.', 400);
  const partner = await Partner.findOne({ phone }).select('+password');
  if (!partner) throw new AppError('Invalid credentials.', 401);
  const valid = await partner.comparePassword(password);
  if (!valid) throw new AppError('Invalid credentials.', 401);
  if (partner.approvalStatus === 'pending')  throw new AppError('Your account is pending approval.', 403);
  if (partner.approvalStatus === 'rejected') throw new AppError(`Account rejected: ${partner.rejectionReason || 'Contact support'}`, 403);
  if (partner.isBlocked)                     throw new AppError(`Account suspended: ${partner.blockedReason}`, 403);
  partner.lastLoginAt = new Date();
  await partner.save({ validateBeforeSave: false });
  const tokens = generateTokens({ id: partner._id, userType: 'partner', partnerType: partner.partnerType });
  setRefreshCookie(res, tokens.refreshToken);
  sendSuccess(res, {
    partner: {
      _id: partner._id, firstName: partner.firstName, lastName: partner.lastName,
      phone: partner.phone, city: partner.city, partnerType: partner.partnerType,
      partnerLevel: partner.partnerLevel, avgRating: partner.avgRating,
      walletBalance: partner.walletBalance, totalJobsDone: partner.totalJobsDone,
    },
    accessToken: tokens.accessToken,
  }, 'Login successful');
});

// POST /api/partner/auth/logout
exports.logout = asyncHandler(async (req, res) => {
  clearRefreshCookie(res);
  sendSuccess(res, {}, 'Logged out');
});

// POST /api/partner/auth/refresh
exports.refreshToken = asyncHandler(async (req, res) => {
  const token   = req.cookies?.refreshToken;
  if (!token)   throw new AppError('No refresh token.', 401);
  const decoded = verifyRefresh(token);
  const partner = await Partner.findById(decoded.id);
  if (!partner || !partner.isActive) throw new AppError('Partner not found.', 401);
  const tokens  = generateTokens({ id: partner._id, userType: 'partner' });
  setRefreshCookie(res, tokens.refreshToken);
  sendSuccess(res, { accessToken: tokens.accessToken }, 'Token refreshed');
});

// GET /api/partner/auth/me
exports.getMe = asyncHandler(async (req, res) => {
  const partner = await Partner.findById(req.partner._id).select('-bankDetails.accountNumber');
  sendSuccess(res, { partner });
});

// PUT /api/partner/auth/profile
exports.updateProfile = asyncHandler(async (req, res) => {
  const allowed = ['firstName','lastName','email','city','skills','experienceYears','upiId','serviceAreas','serviceRadius'];
  const partner = await Partner.findById(req.partner._id);
  allowed.forEach(f => { if (req.body[f] !== undefined) partner[f] = req.body[f]; });
  await partner.save();
  sendSuccess(res, { partner }, 'Profile updated');
});

// PUT /api/partner/auth/toggle-online
exports.toggleOnline = asyncHandler(async (req, res) => {
  const partner = await Partner.findById(req.partner._id);
  partner.isOnline = !partner.isOnline;
  await partner.save({ validateBeforeSave: false });
  sendSuccess(res, { isOnline: partner.isOnline }, `You are now ${partner.isOnline ? 'Online' : 'Offline'}`);
});

// POST /api/partner/auth/upload-document
exports.uploadDocument = asyncHandler(async (req, res) => {
  if (!req.file) throw new AppError('No file uploaded.', 400);
  const { docType } = req.body;
  const partner = await Partner.findById(req.partner._id);
  const existing = partner.documents.find(d => d.docType === docType);
  const docEntry = { docType, fileUrl: `/uploads/docs/${req.file.filename}`, status: 'pending' };
  if (existing) { Object.assign(existing, docEntry); } else { partner.documents.push(docEntry); }
  partner.kycStatus = 'submitted';
  await partner.save();
  sendSuccess(res, { documents: partner.documents, kycStatus: partner.kycStatus }, 'Document uploaded');
});