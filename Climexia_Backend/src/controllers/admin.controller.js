const { AMC, Order, AuditLog, Notification } = require('../models/index');
const User    = require('../models/User');
const Partner = require('../models/Partner');
const { asyncHandler, AppError, sendSuccess, sendCreated, sendPaginated, parsePagination } = require('../utils/response');

// ── AMC ───────────────────────────────────────────────────────────────────────

exports.createAMC = asyncHandler(async (req, res) => {
  const { planType, planName, siteInfo, equipment, scope, slaType,
          annualValue, discount = 0, contractDurationYears = 1, startDate } = req.body;
  const gst      = Math.round(annualValue * 0.18);
  const total    = annualValue + gst - discount;
  const start    = new Date(startDate);
  const end      = new Date(start);
  end.setFullYear(end.getFullYear() + contractDurationYears);
  const totalUnits   = equipment.reduce((s, e) => s + (e.qty || 1), 0);
  const totalTonnage = equipment.reduce((s, e) => s + (e.tonnage || 0) * (e.qty || 1), 0);
  const amc = await AMC.create({
    customer: req.user._id, planType, planName, siteInfo, equipment, scope, slaType,
    totalUnits, totalTonnage, annualValue, gstAmount: gst, totalPayable: total, discount,
    contractDurationYears, startDate: start, endDate: end, source: req.body.source || 'web',
    ppmTotal: slaType === 'mission_critical' ? 12 : slaType === 'premium' ? 6 : slaType === 'standard' ? 4 : 2,
  });
  await User.findByIdAndUpdate(req.user._id, { $inc: { totalAmcContracts: 1 } });
  const populated = await AMC.findById(amc._id).populate('customer','firstName lastName phone email');
  sendCreated(res, { amc: populated }, 'AMC proposal submitted');
});

exports.myAMCs = asyncHandler(async (req, res) => {
  const { status } = req.query;
  const { page, limit, skip } = parsePagination(req.query);
  const filter = { customer: req.user._id };
  if (status) filter.status = status;
  const [data, total] = await Promise.all([
    AMC.find(filter).populate('assignedPartner','firstName lastName phone').sort({ createdAt: -1 }).skip(skip).limit(limit),
    AMC.countDocuments(filter),
  ]);
  sendPaginated(res, { data, total, page, limit });
});

exports.getAMC = asyncHandler(async (req, res) => {
  const amc = await AMC.findById(req.params.id)
    .populate('customer','firstName lastName phone email city')
    .populate('assignedPartner','firstName lastName phone avgRating')
    .populate('managedBy','name email');
  if (!amc) throw new AppError('AMC contract not found.', 404);
  if (req.user && amc.customer._id.toString() !== req.user._id.toString())
    throw new AppError('Access denied.', 403);
  sendSuccess(res, { amc });
});

exports.adminListAMC = asyncHandler(async (req, res) => {
  const { status, planType, from, to } = req.query;
  const { page, limit, skip } = parsePagination(req.query);
  const filter = { ...(req.cityFilter || {}) };
  if (status)   filter.status   = status;
  if (planType) filter.planType = planType;
  if (from || to) { filter.createdAt = {}; if (from) filter.createdAt.$gte = new Date(from); if (to) filter.createdAt.$lte = new Date(to); }
  const [data, total] = await Promise.all([
    AMC.find(filter).populate('customer','firstName lastName phone city').populate('assignedPartner','firstName lastName').sort({ createdAt: -1 }).skip(skip).limit(limit),
    AMC.countDocuments(filter),
  ]);
  sendPaginated(res, { data, total, page, limit });
});

exports.activateAMC = asyncHandler(async (req, res) => {
  const amc = await AMC.findByIdAndUpdate(req.params.id, {
    status: 'active', paymentStatus: 'paid', managedBy: req.admin._id,
    ...(req.body.assignedPartner && { assignedPartner: req.body.assignedPartner }),
  }, { new: true });
  if (!amc) throw new AppError('AMC not found.', 404);
  await Notification.create({
    recipient: amc.customer, recipientModel: 'User',
    title: 'AMC Contract Activated! ✅',
    message: `Your ${amc.planName} is now active. Contract ID: ${amc.contractId}`,
    type: 'amc', data: { amcId: amc._id },
  });
  sendSuccess(res, { amc }, 'AMC activated');
});

exports.renewAMC = asyncHandler(async (req, res) => {
  const old = await AMC.findById(req.params.id);
  if (!old) throw new AppError('AMC not found.', 404);
  const newStart = new Date(old.endDate);
  const newEnd   = new Date(newStart);
  newEnd.setFullYear(newEnd.getFullYear() + (old.contractDurationYears || 1));
  old.status = 'renewed';
  await old.save();
  const renewed = await AMC.create({
    ...old.toObject(),
    _id: undefined, contractId: undefined, proposalNumber: undefined,
    status: 'active', startDate: newStart, endDate: newEnd,
    ppmDone: 0, createdAt: undefined, updatedAt: undefined,
  });
  sendSuccess(res, { amc: renewed }, 'AMC renewed');
});

// ── ORDERS ────────────────────────────────────────────────────────────────────

exports.createOrder = asyncHandler(async (req, res) => {
  const { items, shippingAddress, paymentMethod } = req.body;
  let subtotal = 0, gstTotal = 0;
  const processedItems = items.map(i => {
    const itemGst   = Math.round(i.unitPrice * i.quantity * (i.gstRate || 18) / 100);
    const itemTotal = i.unitPrice * i.quantity;
    subtotal  += itemTotal; gstTotal += itemGst;
    return { ...i, totalPrice: itemTotal, gstAmount: itemGst };
  });
  const shippingFee = subtotal > 10000 ? 0 : 199;
  const totalAmount = subtotal + gstTotal + shippingFee - (req.body.discountAmount || 0);
  const order = await Order.create({
    customer: req.user._id, items: processedItems, shippingAddress,
    subtotal, gstTotal, shippingFee, discountAmount: req.body.discountAmount || 0,
    totalAmount, paymentMethod, source: 'web',
    statusHistory: [{ status: 'placed', note: 'Order placed' }],
  });
  await User.findByIdAndUpdate(req.user._id, { $inc: { totalOrders: 1, totalSpend: totalAmount } });
  const populated = await Order.findById(order._id).populate('customer','firstName lastName phone');
  sendCreated(res, { order: populated }, 'Order placed successfully');
});

exports.myOrders = asyncHandler(async (req, res) => {
  const { status } = req.query;
  const { page, limit, skip } = parsePagination(req.query);
  const filter = { customer: req.user._id };
  if (status) filter.status = status;
  const [data, total] = await Promise.all([
    Order.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    Order.countDocuments(filter),
  ]);
  sendPaginated(res, { data, total, page, limit });
});

exports.adminListOrders = asyncHandler(async (req, res) => {
  const { status, from, to } = req.query;
  const { page, limit, skip } = parsePagination(req.query);
  const filter = {};
  if (status) filter.status = status;
  if (from || to) { filter.createdAt = {}; if (from) filter.createdAt.$gte = new Date(from); if (to) filter.createdAt.$lte = new Date(to); }
  const [data, total] = await Promise.all([
    Order.find(filter).populate('customer','firstName lastName phone').sort({ createdAt: -1 }).skip(skip).limit(limit),
    Order.countDocuments(filter),
  ]);
  sendPaginated(res, { data, total, page, limit });
});

exports.updateOrderStatus = asyncHandler(async (req, res) => {
  const { status, note, trackingNumber, courierPartner } = req.body;
  const order = await Order.findById(req.params.id);
  if (!order) throw new AppError('Order not found.', 404);
  order.status = status;
  if (trackingNumber) order.trackingNumber = trackingNumber;
  if (courierPartner) order.courierPartner = courierPartner;
  if (status === 'delivered') order.deliveredAt = new Date();
  order.fulfilledBy = req.admin._id;
  order.statusHistory.push({ status, note: note || `Status → ${status}` });
  await order.save();
  await Notification.create({
    recipient: order.customer, recipientModel: 'User',
    title: `Order Update: ${status.replace('_', ' ')}`,
    message: `Your order ${order.orderId} is now ${status}. ${trackingNumber ? 'Tracking: ' + trackingNumber : ''}`,
    type: 'order', data: { orderId: order._id },
  });
  sendSuccess(res, { order }, 'Order status updated');
});

// ── PARTNER MANAGEMENT ────────────────────────────────────────────────────────

exports.adminListPartners = asyncHandler(async (req, res) => {
  const { approvalStatus, city, partnerType, search, kycStatus } = req.query;
  const { page, limit, skip } = parsePagination(req.query);
  const filter = { ...(req.cityFilter || {}) };
  if (approvalStatus) filter.approvalStatus = approvalStatus;
  if (city)           filter.city = new RegExp(city, 'i');
  if (partnerType)    filter.partnerType    = partnerType;
  if (kycStatus)      filter.kycStatus      = kycStatus;
  if (search) filter.$or = [{ firstName: new RegExp(search,'i') }, { lastName: new RegExp(search,'i') }, { phone: new RegExp(search,'i') }];
  const [data, total] = await Promise.all([
    Partner.find(filter).select('-bankDetails.accountNumber').sort({ createdAt: -1 }).skip(skip).limit(limit),
    Partner.countDocuments(filter),
  ]);
  sendPaginated(res, { data, total, page, limit });
});

exports.adminGetPartner = asyncHandler(async (req, res) => {
  const partner = await Partner.findById(req.params.id).select('-bankDetails.accountNumber');
  if (!partner) throw new AppError('Partner not found.', 404);
  sendSuccess(res, { partner });
});

exports.approvePartner = asyncHandler(async (req, res) => {
  const partner = await Partner.findById(req.params.id);
  if (!partner) throw new AppError('Partner not found.', 404);
  partner.approvalStatus = 'approved';
  partner.isActive       = true;
  partner.approvedBy     = req.admin._id;
  partner.approvedAt     = new Date();
  await partner.save();
  await Notification.create({
    recipient: partner._id, recipientModel: 'Partner',
    title: '🎉 Welcome to Climexia Partner Network!',
    message: 'Your account has been approved. You can now receive and accept jobs.',
    type: 'system',
  });
  await AuditLog.create({ action: 'partner.approve', actorId: req.admin._id, actorModel: 'Admin', actorName: req.admin.name, targetId: partner._id, description: `Approved partner: ${partner.fullName}`, ipAddress: req.ip });
  sendSuccess(res, { partner }, 'Partner approved');
});

exports.rejectPartner = asyncHandler(async (req, res) => {
  const partner = await Partner.findById(req.params.id);
  if (!partner) throw new AppError('Partner not found.', 404);
  partner.approvalStatus  = 'rejected';
  partner.rejectionReason = req.body.reason || 'Does not meet requirements';
  await partner.save();
  sendSuccess(res, {}, 'Partner rejected');
});

exports.blockPartner = asyncHandler(async (req, res) => {
  const partner = await Partner.findById(req.params.id);
  if (!partner) throw new AppError('Partner not found.', 404);
  partner.isBlocked     = !partner.isBlocked;
  partner.blockedReason = partner.isBlocked ? (req.body.reason || 'Blocked by admin') : undefined;
  await partner.save();
  sendSuccess(res, { isBlocked: partner.isBlocked }, `Partner ${partner.isBlocked ? 'blocked' : 'unblocked'}`);
});

exports.verifyKyc = asyncHandler(async (req, res) => {
  const { docId, status, rejectedReason } = req.body;
  const partner = await Partner.findById(req.params.id);
  if (!partner) throw new AppError('Partner not found.', 404);
  const doc = partner.documents.id(docId);
  if (!doc) throw new AppError('Document not found.', 404);
  doc.status     = status;
  doc.verifiedBy = req.admin._id;
  doc.verifiedAt = new Date();
  if (status === 'rejected') doc.rejectedReason = rejectedReason;
  const allApproved = partner.documents.every(d => d.status === 'approved');
  if (allApproved) { partner.kycStatus = 'verified'; partner.isActive = true; }
  await partner.save();
  sendSuccess(res, { kycStatus: partner.kycStatus }, `Document ${status}`);
});

// ── CUSTOMER MANAGEMENT ───────────────────────────────────────────────────────

exports.adminListUsers = asyncHandler(async (req, res) => {
  const { city, isActive, isBlocked, search } = req.query;
  const { page, limit, skip } = parsePagination(req.query);
  const filter = {};
  if (city)              filter.city      = new RegExp(city, 'i');
  if (isActive  !== undefined) filter.isActive  = isActive  === 'true';
  if (isBlocked !== undefined) filter.isBlocked = isBlocked === 'true';
  if (search) filter.$or = [{ firstName: new RegExp(search,'i') }, { lastName: new RegExp(search,'i') }, { phone: new RegExp(search,'i') }, { email: new RegExp(search,'i') }];
  const [data, total] = await Promise.all([
    User.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    User.countDocuments(filter),
  ]);
  sendPaginated(res, { data, total, page, limit });
});

exports.adminGetUser = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id);
  if (!user) throw new AppError('User not found.', 404);
  sendSuccess(res, { user });
});

exports.blockUser = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id);
  if (!user) throw new AppError('User not found.', 404);
  user.isBlocked     = !user.isBlocked;
  user.blockedReason = user.isBlocked ? (req.body.reason || 'Blocked by admin') : undefined;
  user.blockedBy     = user.isBlocked ? req.admin._id : undefined;
  await user.save();
  sendSuccess(res, { isBlocked: user.isBlocked }, `User ${user.isBlocked ? 'blocked' : 'unblocked'}`);
});