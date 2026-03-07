const { Booking, Notification } = require('../models/index');
const Partner = require('../models/Partner');
const User    = require('../models/User');
const { asyncHandler, AppError, sendSuccess, sendCreated, sendPaginated, parsePagination } = require('../utils/response');
const { sendBookingConfirmation } = require('../utils/mailer');

// POST /api/bookings
exports.createBooking = asyncHandler(async (req, res) => {
  const { serviceId, scheduledDate, scheduledTimeSlot, address,
          servicePrice, platformFee = 29, discountAmount = 0 } = req.body;
  const gst   = Math.round((servicePrice + platformFee) * 0.18);
  const total = servicePrice + platformFee + gst - discountAmount;
  const booking = await Booking.create({
    customer: req.user._id, service: serviceId,
    scheduledDate: new Date(scheduledDate), scheduledTimeSlot, address,
    servicePrice, platformFee, gstAmount: gst, discountAmount, totalAmount: total,
    partnerEarning: Math.round(servicePrice * 0.85),
    status: 'pending', source: req.body.source || 'web',
    statusHistory: [{ status: 'pending', updatedBy: req.user._id.toString(), updatedByModel: 'User', note: 'Booking created' }],
  });
  await User.findByIdAndUpdate(req.user._id, { $inc: { totalBookings: 1 } });
  await Notification.create({
    recipient: req.user._id, recipientModel: 'User',
    title: 'Booking Confirmed! 🎉',
    message: `Your booking ${booking.bookingId} is confirmed. We'll assign a technician shortly.`,
    type: 'booking', data: { bookingId: booking._id },
  });
  const populated = await Booking.findById(booking._id)
    .populate('service', 'name category price')
    .populate('customer', 'firstName lastName phone');
  await sendBookingConfirmation(req.user.email, req.user.fullName, booking);
  sendCreated(res, { booking: populated }, 'Booking confirmed');
});

// GET /api/bookings/my
exports.myBookings = asyncHandler(async (req, res) => {
  const { status } = req.query;
  const { page, limit, skip } = parsePagination(req.query);
  const filter = { customer: req.user._id };
  if (status) filter.status = status;
  const [data, total] = await Promise.all([
    Booking.find(filter).populate('service','name category icon').sort({ createdAt: -1 }).skip(skip).limit(limit),
    Booking.countDocuments(filter),
  ]);
  sendPaginated(res, { data, total, page, limit });
});

// GET /api/bookings/:id
exports.getBooking = asyncHandler(async (req, res) => {
  const booking = await Booking.findById(req.params.id)
    .populate('service', 'name category price icon')
    .populate('customer', 'firstName lastName phone email')
    .populate('assignedPartner', 'firstName lastName phone avgRating partnerLevel');
  if (!booking) throw new AppError('Booking not found.', 404);
  if (req.user && booking.customer._id.toString() !== req.user._id.toString())
    throw new AppError('Access denied.', 403);
  if (req.partner && booking.assignedPartner?._id.toString() !== req.partner._id.toString())
    throw new AppError('Access denied.', 403);
  sendSuccess(res, { booking });
});

// PUT /api/bookings/:id/cancel
exports.cancelBooking = asyncHandler(async (req, res) => {
  const booking = await Booking.findById(req.params.id);
  if (!booking) throw new AppError('Booking not found.', 404);
  if (booking.customer.toString() !== req.user._id.toString()) throw new AppError('Access denied.', 403);
  if (['completed','cancelled'].includes(booking.status))
    throw new AppError(`Cannot cancel a ${booking.status} booking.`, 400);
  booking.status             = 'cancelled';
  booking.cancelledBy        = 'customer';
  booking.cancellationReason = req.body.reason || 'Customer cancelled';
  booking.cancelledAt        = new Date();
  booking.statusHistory.push({ status: 'cancelled', updatedBy: req.user._id.toString(), updatedByModel: 'User', note: booking.cancellationReason });
  await booking.save();
  sendSuccess(res, { booking }, 'Booking cancelled');
});

// GET /api/bookings/partner/jobs
exports.partnerJobs = asyncHandler(async (req, res) => {
  const { status } = req.query;
  const { page, limit, skip } = parsePagination(req.query);
  const filter = { assignedPartner: req.partner._id };
  if (status) filter.status = status;
  const [data, total] = await Promise.all([
    Booking.find(filter)
      .populate('service','name category icon price')
      .populate('customer','firstName lastName phone')
      .sort({ scheduledDate: 1 }).skip(skip).limit(limit),
    Booking.countDocuments(filter),
  ]);
  sendPaginated(res, { data, total, page, limit });
});

// PUT /api/bookings/:id/accept
exports.acceptJob = asyncHandler(async (req, res) => {
  const booking = await Booking.findById(req.params.id);
  if (!booking) throw new AppError('Booking not found.', 404);
  if (booking.assignedPartner?.toString() !== req.partner._id.toString())
    throw new AppError('This job is not assigned to you.', 403);
  booking.status = 'partner_en_route';
  booking.statusHistory.push({ status: 'partner_en_route', updatedBy: req.partner._id.toString(), updatedByModel: 'Partner', note: 'Partner accepted and en route' });
  await booking.save();
  sendSuccess(res, { booking }, 'Job accepted');
});

// PUT /api/bookings/:id/complete
exports.completeJob = asyncHandler(async (req, res) => {
  const booking = await Booking.findById(req.params.id);
  if (!booking) throw new AppError('Booking not found.', 404);
  if (booking.assignedPartner?.toString() !== req.partner._id.toString())
    throw new AppError('Access denied.', 403);
  booking.status = 'completed';
  booking.serviceReport = {
    workDone:    req.body.workDone,
    partsUsed:   req.body.partsUsed || [],
    nextServiceRecommendation: req.body.nextServiceRecommendation,
    otpConfirmed: req.body.otpConfirmed || false,
    completedAt: new Date(),
  };
  booking.statusHistory.push({ status: 'completed', updatedBy: req.partner._id.toString(), updatedByModel: 'Partner', note: 'Service completed' });
  await booking.save();
  await Partner.findByIdAndUpdate(req.partner._id, {
    $inc: { totalJobsDone: 1, totalEarnings: booking.partnerEarning, walletBalance: booking.partnerEarning },
  });
  sendSuccess(res, { booking }, 'Job completed successfully');
});

// GET /api/admin/bookings
exports.adminListBookings = asyncHandler(async (req, res) => {
  const { status, partnerId, customerId, from, to, search } = req.query;
  const { page, limit, skip } = parsePagination(req.query);
  const filter = { ...(req.cityFilter || {}) };
  if (status)     filter.status           = status;
  if (partnerId)  filter.assignedPartner  = partnerId;
  if (customerId) filter.customer         = customerId;
  if (from || to) { filter.createdAt = {}; if (from) filter.createdAt.$gte = new Date(from); if (to) filter.createdAt.$lte = new Date(to); }
  if (search) filter.bookingId = new RegExp(search, 'i');
  const [data, total] = await Promise.all([
    Booking.find(filter)
      .populate('service','name category')
      .populate('customer','firstName lastName phone city')
      .populate('assignedPartner','firstName lastName phone')
      .sort({ createdAt: -1 }).skip(skip).limit(limit),
    Booking.countDocuments(filter),
  ]);
  sendPaginated(res, { data, total, page, limit });
});

// PUT /api/admin/bookings/:id/assign
exports.assignPartner = asyncHandler(async (req, res) => {
  const { partnerId } = req.body;
  const [booking, partner] = await Promise.all([
    Booking.findById(req.params.id),
    Partner.findById(partnerId),
  ]);
  if (!booking) throw new AppError('Booking not found.', 404);
  if (!partner) throw new AppError('Partner not found.', 404);
  if (!partner.isActive) throw new AppError('Partner is not active.', 400);
  booking.assignedPartner = partnerId;
  booking.assignedBy      = req.admin._id;
  booking.status          = 'assigned';
  booking.statusHistory.push({ status: 'assigned', updatedBy: req.admin.name, updatedByModel: 'Admin', note: `Assigned to ${partner.fullName}` });
  await booking.save();
  await Notification.create({
    recipient: partnerId, recipientModel: 'Partner',
    title: 'New Job Assigned!',
    message: `You've been assigned booking ${booking.bookingId}. Check the app for details.`,
    type: 'booking', data: { bookingId: booking._id },
  });
  sendSuccess(res, { booking }, 'Partner assigned');
});

// PUT /api/admin/bookings/:id/status
exports.updateBookingStatus = asyncHandler(async (req, res) => {
  const { status, note } = req.body;
  const booking = await Booking.findById(req.params.id);
  if (!booking) throw new AppError('Booking not found.', 404);
  booking.status = status;
  booking.statusHistory.push({ status, updatedBy: req.admin.name, updatedByModel: 'Admin', note: note || `Status → ${status}` });
  await booking.save();
  sendSuccess(res, { booking }, 'Status updated');
});

// POST /api/bookings/:id/review
exports.reviewBooking = asyncHandler(async (req, res) => {
  const { rating, comment } = req.body;
  const booking = await Booking.findById(req.params.id);
  if (!booking) throw new AppError('Booking not found.', 404);
  if (booking.customer.toString() !== req.user._id.toString()) throw new AppError('Access denied.', 403);
  if (booking.status !== 'completed') throw new AppError('Can only review completed bookings.', 400);
  booking.customerReview = { rating, comment, createdAt: new Date() };
  await booking.save();
  if (booking.assignedPartner) {
    const partner = await Partner.findById(booking.assignedPartner);
    if (partner) {
      const newTotal = partner.totalReviews + 1;
      partner.avgRating    = ((partner.avgRating * partner.totalReviews) + rating) / newTotal;
      partner.totalReviews = newTotal;
      await partner.save({ validateBeforeSave: false });
    }
  }
  sendSuccess(res, {}, 'Review submitted. Thank you!');
});