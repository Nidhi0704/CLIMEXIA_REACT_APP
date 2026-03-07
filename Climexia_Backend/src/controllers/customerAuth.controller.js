const crypto = require('crypto');
const User   = require('../models/User');
const { generateTokens, verifyRefresh, setRefreshCookie, clearRefreshCookie } = require('../utils/jwt');
const { asyncHandler, AppError, sendSuccess, sendCreated } = require('../utils/response');
const { sendWelcomeEmail } = require('../utils/mailer');

// POST /api/auth/register
exports.register = asyncHandler(async (req, res) => {
  const { firstName, lastName, phone, email, password, city, state } = req.body;
  const exists = await User.findOne({ phone });
  if (exists) throw new AppError('An account with this phone number already exists.', 409);
  const user = await User.create({
    firstName, lastName, phone, email, password, city,
    state: state || 'Maharashtra',
    registeredVia: req.body.source || 'web',
  });
  const tokens = generateTokens({ id: user._id, userType: 'customer' });
  setRefreshCookie(res, tokens.refreshToken);
  if (email) await sendWelcomeEmail(email, user.fullName);
  sendCreated(res, {
    user: { _id: user._id, firstName, lastName, phone, email, city, walletBalance: 0, loyaltyPoints: 0 },
    accessToken: tokens.accessToken,
  }, 'Account created successfully');
});

// POST /api/auth/login
exports.login = asyncHandler(async (req, res) => {
  const { phone, password } = req.body;
  if (!phone || !password) throw new AppError('Phone and password required.', 400);
  const user = await User.findOne({ phone }).select('+password');
  if (!user) throw new AppError('Invalid credentials.', 401);
  const valid = await user.comparePassword(password);
  if (!valid) throw new AppError('Invalid credentials.', 401);
  if (!user.isActive) throw new AppError('Account deactivated. Contact support.', 403);
  if (user.isBlocked) throw new AppError('Account blocked. Contact support.', 403);
  user.lastLoginAt = new Date();
  await user.save({ validateBeforeSave: false });
  const tokens = generateTokens({ id: user._id, userType: 'customer' });
  setRefreshCookie(res, tokens.refreshToken);
  sendSuccess(res, {
    user: { _id: user._id, firstName: user.firstName, lastName: user.lastName,
            phone: user.phone, email: user.email, city: user.city,
            walletBalance: user.walletBalance, loyaltyPoints: user.loyaltyPoints },
    accessToken: tokens.accessToken,
  }, 'Login successful');
});

// POST /api/auth/send-otp
exports.sendOtp = asyncHandler(async (req, res) => {
  const { phone } = req.body;
  if (!phone) throw new AppError('Phone number required.', 400);
  const otp     = Math.floor(100000 + Math.random() * 900000).toString();
  const expires = new Date(Date.now() + 10 * 60 * 1000);
  await User.findOneAndUpdate({ phone }, { phoneOtp: otp, phoneOtpExpires: expires }, { upsert: false });
  console.log(`[OTP] ${phone}: ${otp}`); // Remove in production, use SMS provider
  sendSuccess(res, { message: 'OTP sent successfully' });
});

// POST /api/auth/verify-otp
exports.verifyOtp = asyncHandler(async (req, res) => {
  const { phone, otp } = req.body;
  const user = await User.findOne({ phone }).select('+phoneOtp +phoneOtpExpires');
  if (!user) throw new AppError('No account found with this phone.', 404);
  if (!user.phoneOtp || user.phoneOtp !== otp) throw new AppError('Invalid OTP.', 400);
  if (user.phoneOtpExpires < Date.now()) throw new AppError('OTP expired. Request a new one.', 400);
  user.phoneOtp        = undefined;
  user.phoneOtpExpires = undefined;
  user.isVerified      = true;
  await user.save({ validateBeforeSave: false });
  const tokens = generateTokens({ id: user._id, userType: 'customer' });
  setRefreshCookie(res, tokens.refreshToken);
  sendSuccess(res, { user: { _id: user._id, firstName: user.firstName, phone }, accessToken: tokens.accessToken }, 'OTP verified');
});

// POST /api/auth/logout
exports.logout = asyncHandler(async (req, res) => {
  clearRefreshCookie(res);
  sendSuccess(res, {}, 'Logged out');
});

// POST /api/auth/refresh
exports.refreshToken = asyncHandler(async (req, res) => {
  const token = req.cookies?.refreshToken;
  if (!token) throw new AppError('No refresh token.', 401);
  const decoded = verifyRefresh(token);
  const user    = await User.findById(decoded.id);
  if (!user || !user.isActive) throw new AppError('User not found or inactive.', 401);
  const tokens  = generateTokens({ id: user._id, userType: 'customer' });
  setRefreshCookie(res, tokens.refreshToken);
  sendSuccess(res, { accessToken: tokens.accessToken }, 'Token refreshed');
});

// GET /api/auth/me
exports.getMe = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id);
  sendSuccess(res, { user });
});

// PUT /api/auth/profile
exports.updateProfile = asyncHandler(async (req, res) => {
  const { firstName, lastName, email, city, state } = req.body;
  const user = await User.findById(req.user._id);
  if (firstName) user.firstName = firstName;
  if (lastName)  user.lastName  = lastName;
  if (email)     user.email     = email;
  if (city)      user.city      = city;
  if (state)     user.state     = state;
  await user.save();
  sendSuccess(res, { user }, 'Profile updated');
});

// POST /api/auth/address
exports.addAddress = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id);
  if (req.body.isDefault) user.addresses.forEach(a => { a.isDefault = false; });
  user.addresses.push(req.body);
  await user.save();
  sendCreated(res, { addresses: user.addresses }, 'Address added');
});

// PUT /api/auth/address/:addrId
exports.updateAddress = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id);
  const addr = user.addresses.id(req.params.addrId);
  if (!addr) throw new AppError('Address not found.', 404);
  Object.assign(addr, req.body);
  if (req.body.isDefault) user.addresses.forEach(a => { if (a._id.toString() !== req.params.addrId) a.isDefault = false; });
  await user.save();
  sendSuccess(res, { addresses: user.addresses }, 'Address updated');
});

// DELETE /api/auth/address/:addrId
exports.deleteAddress = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id);
  user.addresses = user.addresses.filter(a => a._id.toString() !== req.params.addrId);
  await user.save();
  sendSuccess(res, { addresses: user.addresses }, 'Address deleted');
});