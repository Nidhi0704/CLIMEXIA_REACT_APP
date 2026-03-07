const mongoose = require('mongoose');
const bcrypt   = require('bcryptjs');

const partnerSchema = new mongoose.Schema(
  {
    partnerType: {
      type: String,
      enum: ['technician', 'dealer', 'contractor', 'service_company'],
      required: true, default: 'technician',
    },
    firstName: { type: String, required: true, trim: true },
    lastName:  { type: String, required: true, trim: true },
    email:     { type: String, lowercase: true, trim: true, sparse: true },
    phone: {
      type: String, required: true, unique: true,
      match: [/^[6-9]\d{9}$/, 'Invalid Indian mobile'],
    },
    password:    { type: String, minlength: 8, select: false },
    avatar:      String,
    companyName: String,
    gstNumber:   String,

    city:          { type: String, required: true },
    state:         { type: String, default: 'Maharashtra' },
    serviceAreas:  [String],
    serviceRadius: { type: Number, default: 20 },

    skills: [{
      type: String,
      enum: ['split_ac','cassette_ac','ducted_ac','vrf_vrv','chiller',
             'ahu_fcu','package_unit','cooling_tower','electrical','plumbing'],
    }],
    experienceYears: { type: Number, default: 0 },

    documents: [{
      docType: {
        type: String,
        enum: ['aadhaar','pan','gst','hvac_cert','itc_cert','company_reg','other'],
      },
      fileUrl:        String,
      status:         { type: String, enum: ['pending','approved','rejected'], default: 'pending' },
      rejectedReason: String,
      verifiedBy:     { type: mongoose.Schema.Types.ObjectId, ref: 'Admin' },
      verifiedAt:     Date,
    }],
    kycStatus: {
      type: String,
      enum: ['incomplete','submitted','verified','rejected'],
      default: 'incomplete',
    },

    bankDetails: {
      accountHolder: String,
      bankName:      String,
      accountNumber: { type: String, select: false },
      ifscCode:      String,
      accountType:   { type: String, enum: ['savings','current'], default: 'savings' },
      isVerified:    { type: Boolean, default: false },
    },
    upiId: String,

    approvalStatus: {
      type: String,
      enum: ['pending','approved','rejected','suspended'],
      default: 'pending',
    },
    approvedBy:      { type: mongoose.Schema.Types.ObjectId, ref: 'Admin' },
    approvedAt:      Date,
    rejectionReason: String,

    isActive:      { type: Boolean, default: false },
    isOnline:      { type: Boolean, default: false },
    isBlocked:     { type: Boolean, default: false },
    blockedReason: String,

    totalEarnings:  { type: Number, default: 0 },
    walletBalance:  { type: Number, default: 0 },
    pendingPayout:  { type: Number, default: 0 },
    commissionRate: { type: Number, default: 15 },

    totalJobsDone:     { type: Number, default: 0 },
    totalJobsAccepted: { type: Number, default: 0 },
    totalJobsDeclined: { type: Number, default: 0 },
    avgRating:         { type: Number, default: 0 },
    totalReviews:      { type: Number, default: 0 },

    partnerLevel: {
      type: String, enum: ['bronze','silver','gold','platinum'], default: 'bronze',
    },

    phoneOtp:             { type: String, select: false },
    phoneOtpExpires:      { type: Date,   select: false },
    resetPasswordToken:   { type: String, select: false },
    resetPasswordExpires: { type: Date,   select: false },
    fcmToken:             { type: String, select: false },
    lastLoginAt:          Date,
    registeredVia:        { type: String, enum: ['app','web','admin'], default: 'app' },
    adminNotes:           String,
  },
  { timestamps: true, toJSON: { virtuals: true } }
);

partnerSchema.index({ phone: 1 });
partnerSchema.index({ city: 1, approvalStatus: 1, isActive: 1 });
partnerSchema.index({ skills: 1 });
partnerSchema.index({ partnerType: 1 });

partnerSchema.virtual('fullName').get(function () {
  return `${this.firstName} ${this.lastName}`;
});

partnerSchema.pre('save', async function (next) {
  if (!this.isModified('password') || !this.password) return next();
  this.password = await bcrypt.hash(this.password, 12);
  next();
});

partnerSchema.methods.comparePassword = async function (candidate) {
  return bcrypt.compare(candidate, this.password);
};

module.exports = mongoose.model('Partner', partnerSchema);