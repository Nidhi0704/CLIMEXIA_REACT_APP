class AppError extends Error {
  constructor(message, statusCode = 500) {
    super(message);
    this.statusCode   = statusCode;
    this.isOperational = true;
    Error.captureStackTrace(this, this.constructor);
  }
}

const asyncHandler = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);

const sendSuccess = (res, data = {}, message = 'Success', statusCode = 200) =>
  res.status(statusCode).json({ success: true, message, data, timestamp: new Date().toISOString() });

const sendCreated = (res, data = {}, message = 'Created successfully') =>
  sendSuccess(res, data, message, 201);

const sendPaginated = (res, { data, total, page, limit }) =>
  res.status(200).json({
    success: true, data,
    pagination: { total, page: +page, limit: +limit, pages: Math.ceil(total / limit) },
    timestamp: new Date().toISOString(),
  });

const sendError = (res, message = 'Server error', statusCode = 500, errors = null) => {
  const body = { success: false, message, timestamp: new Date().toISOString() };
  if (errors) body.errors = errors;
  return res.status(statusCode).json(body);
};

const parsePagination = (query) => {
  const page  = Math.max(1, parseInt(query.page)  || 1);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit) || 20));
  const skip  = (page - 1) * limit;
  return { page, limit, skip };
};

const parseSort = (query, allowed = [], defaultSort = { createdAt: -1 }) => {
  if (!query.sortBy || !allowed.includes(query.sortBy)) return defaultSort;
  return { [query.sortBy]: query.sortOrder === 'asc' ? 1 : -1 };
};

module.exports = { AppError, asyncHandler, sendSuccess, sendCreated, sendPaginated, sendError, parsePagination, parseSort };