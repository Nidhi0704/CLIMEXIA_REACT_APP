const { Ticket, Notification } = require('../models/index');
const { asyncHandler, AppError, sendSuccess, sendCreated, sendPaginated, parsePagination } = require('../utils/response');

// POST /api/support/tickets
exports.createTicket = asyncHandler(async (req, res) => {
  const { subject, description, category, priority, relatedBooking, relatedOrder } = req.body;
  const ticket = await Ticket.create({
    customer: req.user._id, subject, description, category, priority,
    relatedBooking, relatedOrder,
    messages: [{ sender: req.user._id, senderModel: 'User', senderName: req.user.fullName, message: description }],
  });
  sendCreated(res, { ticket }, 'Ticket raised. We will respond within 24 hours.');
});

// GET /api/support/tickets/my
exports.myTickets = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const [data, total] = await Promise.all([
    Ticket.find({ customer: req.user._id }).sort({ createdAt: -1 }).skip(skip).limit(limit),
    Ticket.countDocuments({ customer: req.user._id }),
  ]);
  sendPaginated(res, { data, total, page, limit });
});

// GET /api/admin/support/tickets
exports.adminListTickets = asyncHandler(async (req, res) => {
  const { status, priority, category, assignedTo } = req.query;
  const { page, limit, skip } = parsePagination(req.query);
  const filter = {};
  if (status)     filter.status     = status;
  if (priority)   filter.priority   = priority;
  if (category)   filter.category   = category;
  if (assignedTo) filter.assignedTo = assignedTo;
  const [data, total] = await Promise.all([
    Ticket.find(filter).populate('customer','firstName lastName phone').populate('assignedTo','name').sort({ createdAt: -1 }).skip(skip).limit(limit),
    Ticket.countDocuments(filter),
  ]);
  sendPaginated(res, { data, total, page, limit });
});

// GET /api/support/tickets/:id
exports.getTicket = asyncHandler(async (req, res) => {
  const ticket = await Ticket.findById(req.params.id)
    .populate('customer','firstName lastName phone')
    .populate('assignedTo','name email');
  if (!ticket) throw new AppError('Ticket not found.', 404);
  if (req.user && ticket.customer._id.toString() !== req.user._id.toString())
    throw new AppError('Access denied.', 403);
  sendSuccess(res, { ticket });
});

// POST /api/support/tickets/:id/reply
exports.replyTicket = asyncHandler(async (req, res) => {
  const ticket = await Ticket.findById(req.params.id);
  if (!ticket) throw new AppError('Ticket not found.', 404);
  const sender      = req.admin || req.user;
  const senderModel = req.admin ? 'Admin' : 'User';
  const senderName  = req.admin ? req.admin.name : req.user.fullName;
  ticket.messages.push({
    sender: sender._id, senderModel, senderName,
    message: req.body.message, isInternal: req.body.isInternal || false,
  });
  if (req.admin && ticket.status === 'open') ticket.status = 'in_progress';
  if (!req.admin) ticket.status = 'in_progress';
  await ticket.save();
  if (req.admin) {
    await Notification.create({
      recipient: ticket.customer, recipientModel: 'User',
      title: `Reply on Ticket ${ticket.ticketId}`,
      message: req.body.message.substring(0, 100),
      type: 'system', data: { ticketId: ticket._id },
    });
  }
  sendSuccess(res, { ticket }, 'Reply sent');
});

// PUT /api/admin/support/tickets/:id/assign
exports.assignTicket = asyncHandler(async (req, res) => {
  const ticket = await Ticket.findByIdAndUpdate(
    req.params.id,
    { assignedTo: req.body.adminId, status: 'in_progress' },
    { new: true }
  );
  if (!ticket) throw new AppError('Ticket not found.', 404);
  sendSuccess(res, { ticket }, 'Ticket assigned');
});

// PUT /api/admin/support/tickets/:id/close
exports.closeTicket = asyncHandler(async (req, res) => {
  const ticket = await Ticket.findById(req.params.id);
  if (!ticket) throw new AppError('Ticket not found.', 404);
  ticket.status     = 'closed';
  ticket.closedAt   = new Date();
  ticket.resolvedAt = ticket.resolvedAt || new Date();
  await ticket.save();
  sendSuccess(res, { ticket }, 'Ticket closed');
});