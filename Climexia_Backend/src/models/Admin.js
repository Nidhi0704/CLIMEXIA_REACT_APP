const mongoose = require('mongoose');
const bcrypt   = require('bcryptjs');
const { ROLES, ROLE_DEFAULT_PERMISSIONS } = require('../config/roles');

const adminSchema = new mongoose.Schema(
  {
    name: {
      type: String, required: [true, 'Name required'],
      trim: true, maxlength: [80, 'Name max 80 chars'],
    },
    email: {
      type: String, required: [true, 'Email required'],
      unique: true, lowercase: true, trim: true,
      match: [/^\S+@\S+\.\S+$/, 'Invalid email'],
    },
    phone: {
      type: String, required: [true, 'Phone required'],
      match: [/^[6-9]\d{9}$/, 'Invalid Indian mobile'],
    },
    password: {
      type: String, required: [true, 'Password required'],
      minlength: [8, 'Min 8 characters'], select: false,
    },
    avatar: { type: String, default: null },

    role: {
      type: String,
      enum: Object.values(ROLES),
      default: ROLES.VIEWER,
    },
    isSuperAdmin: { type: Boolean, default: false },

    useCustomPermissions: { type: Boolean, default: false },
    customPermissions:    { type: [String], default: [] },

    assignedCities:  [{ type: String }],
    allowedModules:  [{ type: String }],

    isActive: { type: Boolean, default: true },

    createdBy:      { type: mongoose.Schema.Types.ObjectId, ref: 'Admin' },
    lastModifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin' },
    adminNotes:     { type: String, maxlength: 500 },

    resetPasswordToken:   { type: String, select: false },
    resetPasswordExpires: { type: Date,   select: false },
    lastLoginAt:      Date,
    lastLoginIp:      String,
    loginCount:       { type: Number, default: 0 },
    failedLoginCount: { type: Number, default: 0, select: false },
    lockUntil:        { type: Date,   select: false },
  },
  { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

adminSchema.index({ email: 1 });
adminSchema.index({ role: 1, isActive: 1 });

adminSchema.pre('save', async function (next) {
  if (!this.isModified('password')) return next();
  this.password = await bcrypt.hash(this.password, 12);
  next();
});

adminSchema.methods.comparePassword = async function (candidate) {
  return bcrypt.compare(candidate, this.password);
};

adminSchema.virtual('permissions').get(function () {
  if (this.isSuperAdmin) return require('../config/roles').PERMISSIONS;
  if (this.useCustomPermissions) return this.customPermissions;
  return ROLE_DEFAULT_PERMISSIONS[this.role] || [];
});

adminSchema.methods.can = function (permission) {
  if (this.isSuperAdmin) return true;
  const perms = this.useCustomPermissions
    ? this.customPermissions
    : ROLE_DEFAULT_PERMISSIONS[this.role] || [];
  return perms.includes(permission);
};

adminSchema.methods.canAny = function (...permissionList) {
  return permissionList.some((p) => this.can(p));
};

adminSchema.methods.toSafe = function () {
  const obj = this.toObject({ virtuals: true });
  delete obj.password;
  delete obj.resetPasswordToken;
  delete obj.resetPasswordExpires;
  delete obj.failedLoginCount;
  delete obj.lockUntil;
  return obj;
};

module.exports = mongoose.model('Admin', adminSchema);