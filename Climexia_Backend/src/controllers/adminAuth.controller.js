const crypto  = require('crypto');
const Admin   = require('../models/Admin');
const { AuditLog } = require('../models/index');
const { generateTokens, verifyRefresh, setRefreshCookie, clearRefreshCookie } = require('../utils/jwt');
const { asyncHandler, AppError, sendSuccess, sendCreated } = require('../utils/response');
const { sendPasswordReset, sendAdminCreated }              = require('../utils/mailer');
const { ROLES, ROLE_DEFAULT_PERMISSIONS, STAFF_ROLES }     = require('../config/roles');

// POST /api/admin/auth/login
exports.login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) throw new AppError('Email and password required.', 400);

  const admin = await Admin.findOne({ email: email.toLowerCase() })
    .select('+password +failedLoginCount +lockUntil');
  if (!admin) throw new AppError('Invalid credentials.', 401);

  if (admin.lockUntil && admin.lockUntil > Date.now())
    throw new AppError(`Account locked. Try after ${new Date(admin.lockUntil).toLocaleTimeString()}`, 423);

  const valid = await admin.comparePassword(password);
  if (!valid) {
    admin.failedLoginCount = (admin.failedLoginCount || 0) + 1;
    if (admin.failedLoginCount >= 5) {
      admin.lockUntil        = new Date(Date.now() + 15 * 60 * 1000);
      admin.failedLoginCount = 0;
    }
    await admin.save({ validateBeforeSave: false });
    throw new AppError('Invalid credentials.', 401);
  }

  if (!admin.isActive) throw new AppError('Your account is deactivated.', 403);

  admin.failedLoginCount = 0;
  admin.lockUntil        = undefined;
  admin.lastLoginAt      = new Date();
  admin.lastLoginIp      = req.ip;
  admin.loginCount       = (admin.loginCount || 0) + 1;
  await admin.save({ validateBeforeSave: false });

  const tokens = generateTokens({ id: admin._id, userType: 'admin', role: admin.role });
  setRefreshCookie(res, tokens.refreshToken);

  await AuditLog.create({
    action: 'admin.login', actorId: admin._id, actorModel: 'Admin',
    actorName: admin.name, actorRole: admin.role,
    description: `${admin.name} logged in`,
    ipAddress: req.ip, userAgent: req.get('User-Agent'), status: 'success',
  });

  sendSuccess(res, { admin: admin.toSafe(), accessToken: tokens.accessToken }, 'Login successful');
});

// POST /api/admin/auth/logout
exports.logout = asyncHandler(async (req, res) => {
  clearRefreshCookie(res);
  sendSuccess(res, {}, 'Logged out successfully');
});

// POST /api/admin/auth/refresh
exports.refreshToken = asyncHandler(async (req, res) => {
  const token = req.cookies?.refreshToken;
  if (!token) throw new AppError('No refresh token.', 401);
  const decoded = verifyRefresh(token);
  const admin   = await Admin.findById(decoded.id);
  if (!admin || !admin.isActive) throw new AppError('Admin not found or inactive.', 401);
  const tokens  = generateTokens({ id: admin._id, userType: 'admin', role: admin.role });
  setRefreshCookie(res, tokens.refreshToken);
  sendSuccess(res, { accessToken: tokens.accessToken }, 'Token refreshed');
});

// GET /api/admin/auth/me
exports.getMe = asyncHandler(async (req, res) => {
  const admin = await Admin.findById(req.admin._id)
    .select('+customPermissions +useCustomPermissions')
    .populate('createdBy', 'name email role');
  sendSuccess(res, { admin: admin.toSafe() });
});

// PUT /api/admin/auth/change-password
exports.changePassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  if (!currentPassword || !newPassword) throw new AppError('Both fields required.', 400);
  if (newPassword.length < 8) throw new AppError('New password must be at least 8 characters.', 400);
  const admin = await Admin.findById(req.admin._id).select('+password');
  const valid = await admin.comparePassword(currentPassword);
  if (!valid) throw new AppError('Current password is incorrect.', 400);
  admin.password = newPassword;
  await admin.save();
  sendSuccess(res, {}, 'Password changed successfully');
});

// POST /api/admin/auth/forgot-password
exports.forgotPassword = asyncHandler(async (req, res) => {
  const admin = await Admin.findOne({ email: req.body.email?.toLowerCase() });
  if (!admin) return sendSuccess(res, {}, 'If that email exists, a reset link has been sent.');
  const resetToken = crypto.randomBytes(32).toString('hex');
  admin.resetPasswordToken   = crypto.createHash('sha256').update(resetToken).digest('hex');
  admin.resetPasswordExpires = Date.now() + 15 * 60 * 1000;
  await admin.save({ validateBeforeSave: false });
  const resetUrl = `${process.env.ADMIN_PANEL_URL}/reset-password/${resetToken}`;
  await sendPasswordReset(admin.email, admin.name, resetUrl);
  sendSuccess(res, {}, 'Password reset link sent to your email.');
});

// POST /api/admin/auth/reset-password/:token
exports.resetPassword = asyncHandler(async (req, res) => {
  const hashed = crypto.createHash('sha256').update(req.params.token).digest('hex');
  const admin  = await Admin.findOne({
    resetPasswordToken: hashed, resetPasswordExpires: { $gt: Date.now() },
  });
  if (!admin) throw new AppError('Reset token is invalid or has expired.', 400);
  admin.password             = req.body.password;
  admin.resetPasswordToken   = undefined;
  admin.resetPasswordExpires = undefined;
  await admin.save();
  sendSuccess(res, {}, 'Password reset successful. Please login.');
});

// GET /api/admin/staff
exports.listAdmins = asyncHandler(async (req, res) => {
  const { role, isActive, search, page = 1, limit = 20 } = req.query;
  const filter = {};
  if (role)     filter.role = role;
  if (isActive !== undefined) filter.isActive = isActive === 'true';
  if (search)   filter.$or = [{ name: new RegExp(search, 'i') }, { email: new RegExp(search, 'i') }];
  const [admins, total] = await Promise.all([
    Admin.find(filter).populate('createdBy', 'name email').sort({ createdAt: -1 }).skip((page - 1) * +limit).limit(+limit),
    Admin.countDocuments(filter),
  ]);
  res.json({ success: true, data: admins.map(a => a.toSafe()), pagination: { total, page: +page, limit: +limit, pages: Math.ceil(total / limit) } });
});

// POST /api/admin/staff
exports.createAdmin = asyncHandler(async (req, res) => {
  const { name, email, phone, password, role, useCustomPermissions,
          customPermissions, assignedCities, allowedModules, adminNotes } = req.body;

  if (role === ROLES.SUPER_ADMIN) throw new AppError('Cannot create another super admin via API.', 403);
  if (!STAFF_ROLES.includes(role)) throw new AppError(`Invalid role: ${role}`, 400);

  const tempPassword = password || `Climexia@${Math.random().toString(36).slice(-8)}`;
  const admin = await Admin.create({
    name, email, phone, password: tempPassword, role,
    useCustomPermissions: useCustomPermissions || false,
    customPermissions: customPermissions || [],
    assignedCities:    assignedCities    || [],
    allowedModules:    allowedModules    || [],
    adminNotes,
    createdBy: req.admin._id,
  });

  await sendAdminCreated(admin.email, admin.name, tempPassword);
  await AuditLog.create({
    action: 'admin.create', actorId: req.admin._id, actorModel: 'Admin',
    actorName: req.admin.name, actorRole: req.admin.role,
    targetId: admin._id, description: `Created ${role}: ${admin.name}`,
    ipAddress: req.ip, status: 'success',
  });

  sendCreated(res, { admin: admin.toSafe() }, `${role} created successfully`);
});

// GET /api/admin/staff/:id
exports.getAdmin = asyncHandler(async (req, res) => {
  const admin = await Admin.findById(req.params.id)
    .select('+customPermissions +useCustomPermissions')
    .populate('createdBy', 'name email role');
  if (!admin) throw new AppError('Admin not found.', 404);
  sendSuccess(res, { admin: admin.toSafe() });
});

// PUT /api/admin/staff/:id
exports.updateAdmin = asyncHandler(async (req, res) => {
  const { name, phone, role, isActive, useCustomPermissions,
          customPermissions, assignedCities, allowedModules, adminNotes } = req.body;
  const admin = await Admin.findById(req.params.id);
  if (!admin) throw new AppError('Admin not found.', 404);
  if (admin.isSuperAdmin) throw new AppError('Cannot modify super admin.', 403);
  if (name)   admin.name   = name;
  if (phone)  admin.phone  = phone;
  if (role && role !== ROLES.SUPER_ADMIN) admin.role = role;
  if (isActive !== undefined) admin.isActive = isActive;
  if (useCustomPermissions !== undefined) admin.useCustomPermissions = useCustomPermissions;
  if (customPermissions) admin.customPermissions = customPermissions;
  if (assignedCities)    admin.assignedCities    = assignedCities;
  if (allowedModules)    admin.allowedModules     = allowedModules;
  if (adminNotes !== undefined) admin.adminNotes  = adminNotes;
  admin.lastModifiedBy = req.admin._id;
  await admin.save();
  sendSuccess(res, { admin: admin.toSafe() }, 'Admin updated successfully');
});

// PUT /api/admin/staff/:id/permissions
exports.setPermissions = asyncHandler(async (req, res) => {
  const { permissions, useCustomPermissions } = req.body;
  const admin = await Admin.findById(req.params.id);
  if (!admin) throw new AppError('Admin not found.', 404);
  if (admin.isSuperAdmin) throw new AppError('Cannot modify super admin permissions.', 403);
  admin.useCustomPermissions = useCustomPermissions !== false;
  admin.customPermissions    = permissions || [];
  admin.lastModifiedBy       = req.admin._id;
  await admin.save();
  sendSuccess(res, { permissions: admin.customPermissions, useCustomPermissions: admin.useCustomPermissions }, 'Permissions updated');
});

// DELETE /api/admin/staff/:id
exports.deleteAdmin = asyncHandler(async (req, res) => {
  const admin = await Admin.findById(req.params.id);
  if (!admin) throw new AppError('Admin not found.', 404);
  if (admin.isSuperAdmin) throw new AppError('Cannot delete super admin.', 403);
  await admin.deleteOne();
  sendSuccess(res, {}, 'Admin deleted successfully');
});

// GET /api/admin/staff/roles-list
exports.getRolesList = asyncHandler(async (req, res) => {
  const list = STAFF_ROLES.map((role) => ({
    role,
    defaultPermissions: ROLE_DEFAULT_PERMISSIONS[role] || [],
    totalPermissions:   (ROLE_DEFAULT_PERMISSIONS[role] || []).length,
  }));
  sendSuccess(res, { roles: list });
});

// GET /api/admin/staff/permissions-list
exports.getAllPermissions = asyncHandler(async (req, res) => {
  const { PERMISSIONS } = require('../config/roles');
  const grouped = {};
  Object.entries(PERMISSIONS).forEach(([key, value]) => {
    const mod = value.split(':')[0];
    if (!grouped[mod]) grouped[mod] = [];
    grouped[mod].push({ key, value });
  });
  sendSuccess(res, { permissions: grouped, total: Object.keys(PERMISSIONS).length });
});