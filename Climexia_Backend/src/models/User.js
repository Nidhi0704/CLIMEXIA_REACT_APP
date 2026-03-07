const mongoose = require('mongoose');
const bcrypt   = require('bcryptjs');

const addressSchema = new mongoose.Schema({
  label:     { type: String, default: 'Home' },
  line1:     String,
  area:      String,
  city:      { type: String, required: true },
  state:     { type: String, required: true },
  pincode:   { type: String, required: true },
  landmark:  String,
  lat:       Number,
  lng:       Number,
  isDefault: { type: Boolean, default: false },
}, { _id: true });

const userSchema = new mongoose.Schema(
  {
    firstName: { type: String, required: [true, 'First name required'], trim: true },
    lastName:  { type: String, required: [true, 'Last name required'],  trim: true },
    email: {
      type: String, lowercase: true, trim: true, sparse: true,
      match: [/^\S+@\S+\.\S+$/, 'Invalid email'],
    },
    phone: {
      type: String, required: [true, 'Phone required'], unique: true,
      match: [/^[6-9]\d{9}$/, 'Invalid Indian mobile'],
    },
    password:  { type: String, minlength: 8, select: false },
    avatar:    { type: String, default: null },

    city:  { type: String, required: [true, 'City required'] },
    state: { type: String, default: 'Maharashtra' },

    addresses: [addressSchema],

    walletBalance: { type: Number, default: 0, min: 0 },
    loyaltyPoints: { type: Number, default: 0, min: 0 },

    isActive:      { type: Boolean, default: true },
    isVerified:    { type: Boolean, default: false },
    isBlocked:     { type: Boolean, default: false },
    blockedReason: String,
    blockedBy:     { type: mongoose.Schema.Types.ObjectId, ref: 'Admin' },

    phoneOtp:        { type: String, select: false },
    phoneOtpExpires: { type: Date,   select: false },

    resetPasswordToken:   { type: String, select: false },
    resetPasswordExpires: { type: Date,   select: false },

    totalBookings:     { type: Number, default: 0 },
    totalOrders:       { type: Number, default: 0 },
    totalAmcContracts: { type: Number, default: 0 },
    totalSpend:        { type: Number, default: 0 },

    registeredVia: { type: String, enum: ['web', 'android', 'ios', 'admin'], default: 'web' },
    referralCode:  String,
    referredBy:    String,
    fcmToken:      { type: String, select: false },
    lastLoginAt:   Date,
  },
  { timestamps: true, toJSON: { virtuals: true } }
);

userSchema.index({ phone: 1 });
userSchema.index({ email: 1 }, { sparse: true });
userSchema.index({ city: 1, isActive: 1 });
userSchema.index({ createdAt: -1 });

userSchema.virtual('fullName').get(function () {
  return `${this.firstName} ${this.lastName}`;
});

userSchema.pre('save', async function (next) {
  if (!this.isModified('password') || !this.password) return next();
  this.password = await bcrypt.hash(this.password, 12);
  next();
});

userSchema.methods.comparePassword = async function (candidate) {
  return bcrypt.compare(candidate, this.password);
};

module.exports = mongoose.model('User', userSchema);