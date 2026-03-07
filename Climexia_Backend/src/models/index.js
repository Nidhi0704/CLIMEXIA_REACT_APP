const mongoose = require('mongoose');

// ─────────────────────────────────────────────────────────────────────────────
// PRODUCT
// ─────────────────────────────────────────────────────────────────────────────
const productSchema = new mongoose.Schema({
  name:     { type: String, required: true, trim: true },
  slug:     { type: String, unique: true },
  brand:    { type: String, required: true },
  model:    { type: String, required: true },
  category: {
    type: String, required: true,
    enum: ['split_ac','cassette_ac','ducted_ac','vrf_vrv','chiller','ahu','fcu','package_unit','cooling_tower'],
  },
  description:      { type: String, required: true },
  shortDescription: String,
  price:    { type: Number, required: true, min: 0 },
  mrp:      { type: Number, required: true, min: 0 },
  discount: { type: Number, default: 0 },
  tonnage:          { type: Number, required: true },
  refrigerant:      { type: String, enum: ['R-22','R-32','R-410A','R-134a','R-407C','R-513A','Water'] },
  energyRating:     { type: Number, min: 1, max: 5 },
  powerConsumption: Number,
  cop:              Number,
  airflow:          Number,
  noiseLevel:       Number,
  specifications:   [{ label: String, value: String }],
  images:  [{ url: String, key: String, isMain: { type: Boolean, default: false } }],
  stock:   { type: Number, default: 0 },
  sku:     { type: String, sparse: true },
  hsnCode: String,
  tags:         [String],
  isFeatured:   { type: Boolean, default: false },
  isBestseller: { type: Boolean, default: false },
  isNew:        { type: Boolean, default: false },
  status: { type: String, enum: ['draft','published','archived'], default: 'draft' },
  avgRating:    { type: Number, default: 0 },
  totalReviews: { type: Number, default: 0 },
  totalSold:    { type: Number, default: 0 },
  views:        { type: Number, default: 0 },
  gstRate:   { type: Number, default: 28 },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin' },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin' },
}, { timestamps: true, toJSON: { virtuals: true } });

productSchema.index({ category: 1, status: 1 });
productSchema.index({ brand: 1 });
productSchema.index({ isFeatured: 1, status: 1 });
productSchema.index({ '$**': 'text' });
productSchema.pre('save', function (next) {
  if (this.mrp > 0) this.discount = Math.round(((this.mrp - this.price) / this.mrp) * 100);
  next();
});

// ─────────────────────────────────────────────────────────────────────────────
// SPARE PART
// ─────────────────────────────────────────────────────────────────────────────
const sparePartSchema = new mongoose.Schema({
  name:        { type: String, required: true, trim: true },
  slug:        { type: String, unique: true },
  brand:       { type: String, required: true },
  modelNumber: { type: String, required: true },
  category: {
    type: String, required: true,
    enum: ['compressor','pcb_board','fan_motor','expansion_valve','air_filter',
           'capacitor','sensor','heat_exchanger','contactor','drain_pump','other'],
  },
  compatibility: [String],
  description:   String,
  price:    { type: Number, required: true },
  mrp:      { type: Number, required: true },
  discount: { type: Number, default: 0 },
  stock:    { type: Number, default: 0 },
  sku:      String,
  warranty: String,
  images:   [{ url: String, key: String }],
  isGenuineOem: { type: Boolean, default: false },
  status:       { type: String, enum: ['active','inactive'], default: 'active' },
  totalSold:    { type: Number, default: 0 },
  gstRate:      { type: Number, default: 18 },
  createdBy:    { type: mongoose.Schema.Types.ObjectId, ref: 'Admin' },
}, { timestamps: true });
sparePartSchema.index({ category: 1, status: 1 });
sparePartSchema.index({ '$**': 'text' });
sparePartSchema.pre('save', function (next) {
  if (this.mrp > 0) this.discount = Math.round(((this.mrp - this.price) / this.mrp) * 100);
  next();
});

// ─────────────────────────────────────────────────────────────────────────────
// SERVICE
// ─────────────────────────────────────────────────────────────────────────────
const serviceSchema = new mongoose.Schema({
  name:             { type: String, required: true, trim: true },
  slug:             { type: String, unique: true },
  category:         { type: String, enum: ['domestic','commercial','industrial'], required: true },
  subcategory:      String,
  description:      String,
  shortDescription: String,
  price:         { type: Number, default: 0 },
  mrp:           { type: Number, default: 0 },
  isPriceCustom: { type: Boolean, default: false },
  duration:      { type: Number, default: 60 },
  icon:          String,
  image:         String,
  isActive:      { type: Boolean, default: true },
  isFeatured:    { type: Boolean, default: false },
  avgRating:     { type: Number, default: 0 },
  totalBookings: { type: Number, default: 0 },
  gstRate:       { type: Number, default: 18 },
  tags:            [String],
  requiredSkills:  [String],
  createdBy:       { type: mongoose.Schema.Types.ObjectId, ref: 'Admin' },
}, { timestamps: true });
serviceSchema.index({ category: 1, isActive: 1 });
serviceSchema.index({ isFeatured: 1 });

// ─────────────────────────────────────────────────────────────────────────────
// BOOKING
// ─────────────────────────────────────────────────────────────────────────────
const bookingSchema = new mongoose.Schema({
  bookingId:       { type: String, unique: true },
  customer:        { type: mongoose.Schema.Types.ObjectId, ref: 'User',    required: true },
  service:         { type: mongoose.Schema.Types.ObjectId, ref: 'Service', required: true },
  assignedPartner: { type: mongoose.Schema.Types.ObjectId, ref: 'Partner' },
  assignedBy:      { type: mongoose.Schema.Types.ObjectId, ref: 'Admin'   },
  address: {
    label: String, line1: String, area: String,
    city: String,  state: String,  pincode: String,
    lat: Number,   lng: Number,
  },
  scheduledDate:     { type: Date,   required: true },
  scheduledTimeSlot: { type: String, required: true },
  status: {
    type: String,
    enum: ['pending','confirmed','assigned','partner_en_route','in_progress','completed','cancelled','no_show'],
    default: 'pending',
  },
  statusHistory: [{
    status: String, note: String,
    updatedBy: String, updatedByModel: String,
    timestamp: { type: Date, default: Date.now },
  }],
  servicePrice:   { type: Number, required: true },
  platformFee:    { type: Number, default: 29 },
  gstAmount:      { type: Number, default: 0 },
  discountAmount: { type: Number, default: 0 },
  totalAmount:    { type: Number, required: true },
  partnerEarning: { type: Number, default: 0 },
  paymentStatus:  { type: String, enum: ['pending','paid','refunded','failed'], default: 'pending' },
  paymentMethod:  String,
  paymentTxnId:   String,
  paidAt:         Date,
  cancelledBy:        String,
  cancellationReason: String,
  cancelledAt:        Date,
  serviceReport: {
    workDone:                    String,
    partsUsed:                   [String],
    nextServiceRecommendation:   String,
    otpConfirmed:                Boolean,
    photos:                      [String],
    completedAt:                 Date,
  },
  customerReview: {
    rating:    { type: Number, min: 1, max: 5 },
    comment:   String,
    createdAt: Date,
  },
  adminNotes: String,
  source: { type: String, enum: ['web','android','ios','admin'], default: 'web' },
}, { timestamps: true });
bookingSchema.index({ customer: 1, createdAt: -1 });
bookingSchema.index({ assignedPartner: 1, status: 1 });
bookingSchema.index({ status: 1, scheduledDate: 1 });
bookingSchema.pre('save', async function (next) {
  if (!this.bookingId) {
    const n = await mongoose.model('Booking').countDocuments();
    this.bookingId = `CLX-BK-${String(n + 1).padStart(6, '0')}`;
  }
  next();
});

// ─────────────────────────────────────────────────────────────────────────────
// AMC CONTRACT
// ─────────────────────────────────────────────────────────────────────────────
const amcSchema = new mongoose.Schema({
  contractId: { type: String, unique: true },
  customer:   { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  planType:   { type: String, enum: ['silver','gold','platinum','custom'], required: true },
  planName:   { type: String, required: true },
  siteInfo: {
    orgName: String, contactPerson: String,
    address: String, city: String, state: String,
    pincode: String, facilityType: String,
    totalArea: Number, floors: Number,
  },
  equipment: [{
    equipmentType: String, brand: String, modelNumber: String,
    serialNumber:  String, tonnage: Number, refrigerant: String,
    ageYears: Number, qty: { type: Number, default: 1 },
    installationDate: Date,
  }],
  totalTonnage: { type: Number, default: 0 },
  totalUnits:   { type: Number, default: 0 },
  scope: {
    ppmFrequency:        { type: String, default: 'quarterly' },
    includesFilters:     { type: Boolean, default: false },
    includesGas:         { type: Boolean, default: false },
    includesElectricals: { type: Boolean, default: false },
    includesCompressor:  { type: Boolean, default: false },
    emergencyCoverage:   { type: Boolean, default: false },
    onlinePortal:        { type: Boolean, default: false },
  },
  slaType:           { type: String, enum: ['basic','standard','premium','mission_critical'], default: 'standard' },
  responseTimeHours: { type: Number, default: 8 },
  uptimeGuarantee:   { type: Number, default: 95 },
  annualValue:           { type: Number, required: true },
  gstAmount:             { type: Number, default: 0 },
  totalPayable:          { type: Number, required: true },
  discount:              { type: Number, default: 0 },
  contractDurationYears: { type: Number, default: 1 },
  startDate: { type: Date, required: true },
  endDate:   { type: Date, required: true },
  status:        { type: String, enum: ['draft','active','expired','cancelled','renewed'], default: 'draft' },
  paymentStatus: { type: String, enum: ['pending','paid','partial','overdue'],            default: 'pending' },
  ppmSchedule: [{
    scheduledDate: Date, completedDate: Date,
    partner: { type: mongoose.Schema.Types.ObjectId, ref: 'Partner' },
    booking: { type: mongoose.Schema.Types.ObjectId, ref: 'Booking' },
    status:  { type: String, enum: ['scheduled','completed','missed'], default: 'scheduled' },
    report:  String,
  }],
  ppmDone:  { type: Number, default: 0 },
  ppmTotal: { type: Number, default: 4 },
  assignedPartner: { type: mongoose.Schema.Types.ObjectId, ref: 'Partner' },
  managedBy:       { type: mongoose.Schema.Types.ObjectId, ref: 'Admin'   },
  proposalNumber:  { type: String, sparse: true },
  notes:           String,
  source: { type: String, enum: ['web','app','admin','field'], default: 'web' },
}, { timestamps: true });
amcSchema.index({ customer: 1, status: 1 });
amcSchema.index({ status: 1, endDate: 1 });
amcSchema.pre('save', async function (next) {
  if (!this.contractId) {
    const n = await mongoose.model('AMC').countDocuments();
    this.contractId = `CLX-AMC-${String(n + 1).padStart(6, '0')}`;
  }
  if (!this.proposalNumber) {
    this.proposalNumber = `CLX-PROP-${Date.now()}`;
  }
  next();
});

// ─────────────────────────────────────────────────────────────────────────────
// ORDER
// ─────────────────────────────────────────────────────────────────────────────
const orderSchema = new mongoose.Schema({
  orderId:  { type: String, unique: true },
  customer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  items: [{
    itemType:  { type: String, enum: ['product','spare_part'] },
    itemRef:   { type: mongoose.Schema.Types.ObjectId, refPath: 'items.itemModel' },
    itemModel: { type: String, enum: ['Product','SparePart'] },
    name:       String,
    brand:      String,
    quantity:   { type: Number, default: 1 },
    unitPrice:  Number,
    totalPrice: Number,
    gstRate:    { type: Number, default: 18 },
    gstAmount:  Number,
  }],
  shippingAddress: {
    name: String, phone: String, line1: String,
    area: String, city: String,  state: String, pincode: String,
  },
  subtotal:       { type: Number, required: true },
  gstTotal:       { type: Number, default: 0 },
  shippingFee:    { type: Number, default: 0 },
  discountAmount: { type: Number, default: 0 },
  totalAmount:    { type: Number, required: true },
  paymentStatus:  { type: String, enum: ['pending','paid','failed','refunded'], default: 'pending' },
  paymentMethod:  String,
  paymentTxnId:   String,
  paidAt:         Date,
  status: {
    type: String,
    enum: ['placed','confirmed','processing','packed','shipped','out_for_delivery','delivered','cancelled','returned'],
    default: 'placed',
  },
  statusHistory:     [{ status: String, note: String, timestamp: { type: Date, default: Date.now } }],
  trackingNumber:    String,
  courierPartner:    String,
  estimatedDelivery: Date,
  deliveredAt:       Date,
  invoiceUrl:    String,
  invoiceNumber: String,
  fulfilledBy:   { type: mongoose.Schema.Types.ObjectId, ref: 'Admin' },
  notes:  String,
  source: { type: String, enum: ['web','android','ios','admin'], default: 'web' },
}, { timestamps: true });
orderSchema.index({ customer: 1, createdAt: -1 });
orderSchema.index({ status: 1 });
orderSchema.pre('save', async function (next) {
  if (!this.orderId) {
    const n = await mongoose.model('Order').countDocuments();
    this.orderId = `CLX-ORD-${String(n + 1).padStart(6, '0')}`;
  }
  next();
});

// ─────────────────────────────────────────────────────────────────────────────
// AUDIT LOG
// ─────────────────────────────────────────────────────────────────────────────
const auditLogSchema = new mongoose.Schema({
  action:      { type: String, required: true },
  actorId:     mongoose.Schema.Types.ObjectId,
  actorModel:  { type: String, enum: ['Admin','User','Partner'] },
  actorName:   String,
  actorRole:   String,
  targetId:    mongoose.Schema.Types.ObjectId,
  targetModel: String,
  description: String,
  changes:     mongoose.Schema.Types.Mixed,
  ipAddress:   String,
  userAgent:   String,
  status:      { type: String, enum: ['success','failure'], default: 'success' },
  errorMessage:String,
}, { timestamps: true });
auditLogSchema.index({ actorId: 1, createdAt: -1 });
auditLogSchema.index({ action: 1 });
auditLogSchema.index({ createdAt: -1 });

// ─────────────────────────────────────────────────────────────────────────────
// NOTIFICATION
// ─────────────────────────────────────────────────────────────────────────────
const notifSchema = new mongoose.Schema({
  recipient:      mongoose.Schema.Types.ObjectId,
  recipientModel: { type: String, enum: ['User','Partner','Admin'] },
  title:   { type: String, required: true },
  message: { type: String, required: true },
  type:    { type: String, enum: ['booking','amc','order','payment','promo','system','alert'], default: 'system' },
  data:    mongoose.Schema.Types.Mixed,
  isRead:  { type: Boolean, default: false },
  readAt:  Date,
  channel: { type: String, enum: ['push','sms','email','in_app'], default: 'in_app' },
  isSent:  { type: Boolean, default: false },
}, { timestamps: true });
notifSchema.index({ recipient: 1, isRead: 1, createdAt: -1 });

// ─────────────────────────────────────────────────────────────────────────────
// SUPPORT TICKET
// ─────────────────────────────────────────────────────────────────────────────
const ticketSchema = new mongoose.Schema({
  ticketId:       { type: String, unique: true },
  customer:       { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  relatedBooking: { type: mongoose.Schema.Types.ObjectId, ref: 'Booking' },
  relatedOrder:   { type: mongoose.Schema.Types.ObjectId, ref: 'Order'   },
  subject:     { type: String, required: true },
  description: { type: String, required: true },
  category: {
    type: String,
    enum: ['booking_issue','payment','product','amc','technician','refund','general','complaint'],
    default: 'general',
  },
  priority: { type: String, enum: ['low','medium','high','urgent'], default: 'medium' },
  status:   { type: String, enum: ['open','in_progress','waiting_customer','resolved','closed'], default: 'open' },
  assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin' },
  messages: [{
    sender:       mongoose.Schema.Types.ObjectId,
    senderModel:  { type: String, enum: ['User','Admin','Partner'] },
    senderName:   String,
    message:      String,
    attachments:  [String],
    isInternal:   { type: Boolean, default: false },
    timestamp:    { type: Date, default: Date.now },
  }],
  resolvedAt: Date,
  closedAt:   Date,
  csat:       { type: Number, min: 1, max: 5 },
}, { timestamps: true });
ticketSchema.index({ customer: 1, status: 1 });
ticketSchema.pre('save', async function (next) {
  if (!this.ticketId) {
    const n = await mongoose.model('Ticket').countDocuments();
    this.ticketId = `CLX-TKT-${String(n + 1).padStart(5, '0')}`;
  }
  next();
});

// ─────────────────────────────────────────────────────────────────────────────
// CITY
// ─────────────────────────────────────────────────────────────────────────────
const citySchema = new mongoose.Schema({
  name:          { type: String, required: true, trim: true },
  state:         { type: String, required: true },
  isActive:      { type: Boolean, default: true },
  serviceTypes:  [String],
  managerAdmin:  { type: mongoose.Schema.Types.ObjectId, ref: 'Admin' },
  launchDate:    Date,
  totalPartners: { type: Number, default: 0 },
  totalCustomers:{ type: Number, default: 0 },
}, { timestamps: true });

module.exports = {
  Product:      mongoose.model('Product',      productSchema),
  SparePart:    mongoose.model('SparePart',    sparePartSchema),
  Service:      mongoose.model('Service',      serviceSchema),
  Booking:      mongoose.model('Booking',      bookingSchema),
  AMC:          mongoose.model('AMC',          amcSchema),
  Order:        mongoose.model('Order',        orderSchema),
  AuditLog:     mongoose.model('AuditLog',     auditLogSchema),
  Notification: mongoose.model('Notification', notifSchema),
  Ticket:       mongoose.model('Ticket',       ticketSchema),
  City:         mongoose.model('City',         citySchema),
};