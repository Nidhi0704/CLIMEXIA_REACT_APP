const express = require('express');
const router  = express.Router();

router.use('/admin/auth',      require('./adminAuth.routes'));
router.use('/auth',            require('./customerAuth.routes'));
router.use('/partner/auth',    require('./partnerAuth.routes'));

router.use('/products',        require('./product.routes'));
router.use('/admin/products',  require('./product.routes'));

router.use('/parts',           require('./part.routes'));
router.use('/admin/parts',     require('./part.routes'));

router.use('/services',        require('./service.routes'));
router.use('/admin/services',  require('./service.routes'));

router.use('/bookings',        require('./booking.routes'));
router.use('/admin/bookings',  require('./booking.routes'));

router.use('/amc',             require('./amc.routes'));
router.use('/admin/amc',       require('./amc.routes'));

router.use('/orders',          require('./order.routes'));
router.use('/admin/orders',    require('./order.routes'));

router.use('/admin/users',     require('./user.routes'));
router.use('/admin/partners',  require('./partner.routes'));
router.use('/admin/dashboard', require('./dashboard.routes'));

router.use('/support',         require('./support.routes'));
router.use('/admin/support',   require('./support.routes'));

router.use('/admin/audit',     require('./audit.routes'));
router.use('/notifications',   require('./notification.routes'));

// Health check
router.get('/health', (req, res) => res.json({
  status: 'ok', service: 'Climexia API', version: '2.0.0',
  timestamp: new Date().toISOString(),
  uptime: Math.floor(process.uptime()) + 's',
}));

module.exports = router;