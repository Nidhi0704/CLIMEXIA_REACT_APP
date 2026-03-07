const { Booking, AMC, Order, AuditLog, Ticket } = require('../models/index');
const User    = require('../models/User');
const Partner = require('../models/Partner');
const { asyncHandler, sendSuccess } = require('../utils/response');

// GET /api/admin/dashboard
exports.getDashboard = asyncHandler(async (req, res) => {
  const now        = new Date();
  const startMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const cityFilter = req.cityFilter || {};

  const [
    totalUsers, newUsersMonth,
    totalPartners, activePartners,
    totalBookings, bookingsToday, bookingsMonth,
    pendingBookings, completedBookings,
    totalAMC, activeAMC, expiringAMC,
    totalOrders, revenueMonth,
    openTickets,
  ] = await Promise.all([
    User.countDocuments({ isActive: true }),
    User.countDocuments({ createdAt: { $gte: startMonth } }),
    Partner.countDocuments({ isActive: true }),
    Partner.countDocuments({ isActive: true, isOnline: true }),
    Booking.countDocuments(cityFilter),
    Booking.countDocuments({ ...cityFilter, createdAt: { $gte: startToday } }),
    Booking.countDocuments({ ...cityFilter, createdAt: { $gte: startMonth } }),
    Booking.countDocuments({ ...cityFilter, status: 'pending' }),
    Booking.countDocuments({ ...cityFilter, status: 'completed' }),
    AMC.countDocuments(),
    AMC.countDocuments({ status: 'active' }),
    AMC.countDocuments({ status: 'active', endDate: { $lte: new Date(Date.now() + 30 * 86400000) } }),
    Order.countDocuments(),
    Order.aggregate([{ $match: { createdAt: { $gte: startMonth }, paymentStatus: 'paid' } }, { $group: { _id: null, total: { $sum: '$totalAmount' } } }]),
    Ticket.countDocuments({ status: { $in: ['open','in_progress'] } }),
  ]);

  const last7 = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(); d.setDate(d.getDate() - i);
    const from = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const to   = new Date(from); to.setDate(to.getDate() + 1);
    const [bkCount, bkRev] = await Promise.all([
      Booking.countDocuments({ createdAt: { $gte: from, $lt: to }, status: 'completed' }),
      Booking.aggregate([{ $match: { createdAt: { $gte: from, $lt: to }, paymentStatus: 'paid' } }, { $group: { _id: null, total: { $sum: '$totalAmount' } } }]),
    ]);
    last7.push({ date: from.toISOString().split('T')[0], bookings: bkCount, revenue: bkRev[0]?.total || 0 });
  }

  const pendingPartners = await Partner.countDocuments({ approvalStatus: 'pending' });

  sendSuccess(res, {
    overview: {
      users:    { total: totalUsers, newThisMonth: newUsersMonth },
      partners: { total: totalPartners, online: activePartners, pendingApproval: pendingPartners },
      bookings: { total: totalBookings, today: bookingsToday, thisMonth: bookingsMonth, pending: pendingBookings, completed: completedBookings },
      amc:      { total: totalAMC, active: activeAMC, expiringSoon: expiringAMC },
      orders:   { total: totalOrders },
      finance:  { revenueThisMonth: revenueMonth[0]?.total || 0 },
      support:  { openTickets },
    },
    charts: { last7Days: last7 },
    generatedAt: new Date(),
  });
});

// GET /api/admin/dashboard/recent
exports.getRecentActivity = asyncHandler(async (req, res) => {
  const [recentBookings, recentOrders, recentAMC, recentLogs] = await Promise.all([
    Booking.find({}).populate('customer','firstName lastName phone').populate('service','name').sort({ createdAt: -1 }).limit(10),
    Order.find({}).populate('customer','firstName lastName').sort({ createdAt: -1 }).limit(5),
    AMC.find({}).populate('customer','firstName lastName phone').sort({ createdAt: -1 }).limit(5),
    AuditLog.find({}).sort({ createdAt: -1 }).limit(20),
  ]);
  sendSuccess(res, { recentBookings, recentOrders, recentAMC, recentLogs });
});

// GET /api/admin/dashboard/stats/bookings
exports.bookingStats = asyncHandler(async (req, res) => {
  const months = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(); d.setMonth(d.getMonth() - i);
    const from = new Date(d.getFullYear(), d.getMonth(), 1);
    const to   = new Date(d.getFullYear(), d.getMonth() + 1, 0);
    const [total, completed, revenue] = await Promise.all([
      Booking.countDocuments({ createdAt: { $gte: from, $lte: to } }),
      Booking.countDocuments({ createdAt: { $gte: from, $lte: to }, status: 'completed' }),
      Booking.aggregate([{ $match: { createdAt: { $gte: from, $lte: to }, paymentStatus: 'paid' } }, { $group: { _id: null, total: { $sum: '$totalAmount' } } }]),
    ]);
    months.push({ month: from.toLocaleString('default',{ month:'short', year:'numeric' }), total, completed, revenue: revenue[0]?.total || 0 });
  }
  sendSuccess(res, { months });
});