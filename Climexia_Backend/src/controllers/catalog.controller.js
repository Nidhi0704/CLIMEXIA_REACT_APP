const slugify = require('slugify');
const { Product, SparePart, Service } = require('../models/index');
const { asyncHandler, AppError, sendSuccess, sendCreated, sendPaginated, parsePagination } = require('../utils/response');

const makeSlug = (name) => slugify(name, { lower: true, strict: true }) + '-' + Date.now().toString(36);

// GET /api/products
exports.getProducts = asyncHandler(async (req, res) => {
  const { category, brand, minPrice, maxPrice, status = 'published',
          search, isFeatured, tonnageMin, tonnageMax, sortBy, sortOrder } = req.query;
  const { page, limit, skip } = parsePagination(req.query);
  const filter = {};
  if (req.admin) { if (status) filter.status = status; } else filter.status = 'published';
  if (category)         filter.category  = category;
  if (brand)            filter.brand     = new RegExp(brand, 'i');
  if (isFeatured === 'true') filter.isFeatured = true;
  if (minPrice || maxPrice) filter.price = {};
  if (minPrice) filter.price.$gte = +minPrice;
  if (maxPrice) filter.price.$lte = +maxPrice;
  if (tonnageMin || tonnageMax) filter.tonnage = {};
  if (tonnageMin) filter.tonnage.$gte = +tonnageMin;
  if (tonnageMax) filter.tonnage.$lte = +tonnageMax;
  if (search) filter.$text = { $search: search };
  const sortMap = { price: 'price', createdAt: 'createdAt', avgRating: 'avgRating', totalSold: 'totalSold' };
  const sort = sortMap[sortBy] ? { [sortMap[sortBy]]: sortOrder === 'asc' ? 1 : -1 } : { createdAt: -1 };
  const [data, total] = await Promise.all([
    Product.find(filter).sort(sort).skip(skip).limit(limit),
    Product.countDocuments(filter),
  ]);
  sendPaginated(res, { data, total, page, limit });
});

// GET /api/products/:id
exports.getProduct = asyncHandler(async (req, res) => {
  const product = await Product.findOne({
    $or: [
      { _id: req.params.id.match(/^[0-9a-fA-F]{24}$/) ? req.params.id : null },
      { slug: req.params.id },
    ],
  });
  if (!product) throw new AppError('Product not found.', 404);
  if (!req.admin) { product.views += 1; await product.save({ validateBeforeSave: false }); }
  sendSuccess(res, { product });
});

// POST /api/admin/products
exports.createProduct = asyncHandler(async (req, res) => {
  req.body.slug      = makeSlug(req.body.name);
  req.body.createdBy = req.admin._id;
  const product = await Product.create(req.body);
  sendCreated(res, { product }, 'Product created');
});

// PUT /api/admin/products/:id
exports.updateProduct = asyncHandler(async (req, res) => {
  req.body.updatedBy = req.admin._id;
  const product = await Product.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
  if (!product) throw new AppError('Product not found.', 404);
  sendSuccess(res, { product }, 'Product updated');
});

// PUT /api/admin/products/:id/publish
exports.publishProduct = asyncHandler(async (req, res) => {
  const { status } = req.body;
  const product = await Product.findByIdAndUpdate(req.params.id, { status, updatedBy: req.admin._id }, { new: true });
  if (!product) throw new AppError('Product not found.', 404);
  sendSuccess(res, { product }, `Product ${status}`);
});

// DELETE /api/admin/products/:id
exports.deleteProduct = asyncHandler(async (req, res) => {
  const product = await Product.findByIdAndDelete(req.params.id);
  if (!product) throw new AppError('Product not found.', 404);
  sendSuccess(res, {}, 'Product deleted');
});

// GET /api/parts
exports.getParts = asyncHandler(async (req, res) => {
  const { category, brand, search, status = 'active', minPrice, maxPrice } = req.query;
  const { page, limit, skip } = parsePagination(req.query);
  const filter = {};
  if (!req.admin) filter.status = 'active'; else if (status) filter.status = status;
  if (category)           filter.category = category;
  if (brand)              filter.brand    = new RegExp(brand, 'i');
  if (minPrice || maxPrice) filter.price  = {};
  if (minPrice) filter.price.$gte = +minPrice;
  if (maxPrice) filter.price.$lte = +maxPrice;
  if (search)   filter.$text = { $search: search };
  const [data, total] = await Promise.all([
    SparePart.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    SparePart.countDocuments(filter),
  ]);
  sendPaginated(res, { data, total, page, limit });
});

// GET /api/parts/:id
exports.getPart = asyncHandler(async (req, res) => {
  const part = await SparePart.findById(req.params.id);
  if (!part) throw new AppError('Spare part not found.', 404);
  sendSuccess(res, { part });
});

// POST /api/admin/parts
exports.createPart = asyncHandler(async (req, res) => {
  req.body.slug      = makeSlug(req.body.name);
  req.body.createdBy = req.admin._id;
  const part = await SparePart.create(req.body);
  sendCreated(res, { part }, 'Spare part created');
});

// PUT /api/admin/parts/:id
exports.updatePart = asyncHandler(async (req, res) => {
  const part = await SparePart.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
  if (!part) throw new AppError('Spare part not found.', 404);
  sendSuccess(res, { part }, 'Spare part updated');
});

// DELETE /api/admin/parts/:id
exports.deletePart = asyncHandler(async (req, res) => {
  const part = await SparePart.findByIdAndDelete(req.params.id);
  if (!part) throw new AppError('Spare part not found.', 404);
  sendSuccess(res, {}, 'Spare part deleted');
});

// GET /api/services
exports.getServices = asyncHandler(async (req, res) => {
  const { category, isFeatured, search } = req.query;
  const { page, limit, skip } = parsePagination(req.query);
  const filter = {};
  if (!req.admin) filter.isActive = true;
  if (category)         filter.category  = category;
  if (isFeatured === 'true') filter.isFeatured = true;
  if (search)           filter.$text = { $search: search };
  const [data, total] = await Promise.all([
    Service.find(filter).sort({ isFeatured: -1, createdAt: -1 }).skip(skip).limit(limit),
    Service.countDocuments(filter),
  ]);
  sendPaginated(res, { data, total, page, limit });
});

// GET /api/services/:id
exports.getService = asyncHandler(async (req, res) => {
  const svc = await Service.findById(req.params.id);
  if (!svc) throw new AppError('Service not found.', 404);
  sendSuccess(res, { service: svc });
});

// POST /api/admin/services
exports.createService = asyncHandler(async (req, res) => {
  req.body.slug      = makeSlug(req.body.name);
  req.body.createdBy = req.admin._id;
  const svc = await Service.create(req.body);
  sendCreated(res, { service: svc }, 'Service created');
});

// PUT /api/admin/services/:id
exports.updateService = asyncHandler(async (req, res) => {
  const svc = await Service.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
  if (!svc) throw new AppError('Service not found.', 404);
  sendSuccess(res, { service: svc }, 'Service updated');
});

// DELETE /api/admin/services/:id
exports.deleteService = asyncHandler(async (req, res) => {
  const svc = await Service.findByIdAndDelete(req.params.id);
  if (!svc) throw new AppError('Service not found.', 404);
  sendSuccess(res, {}, 'Service deleted');
});