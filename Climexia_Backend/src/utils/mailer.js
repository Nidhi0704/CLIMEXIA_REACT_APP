const nodemailer = require('nodemailer');

let transporter;

const getTransporter = () => {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host:   process.env.SMTP_HOST,
      port:   parseInt(process.env.SMTP_PORT) || 587,
      secure: process.env.SMTP_PORT === '465',
      auth:   { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    });
  }
  return transporter;
};

const sendMail = async ({ to, subject, html, text }) => {
  if (!process.env.SMTP_USER) {
    console.warn('[MAIL] SMTP not configured, skipping:', subject);
    return;
  }
  try {
    await getTransporter().sendMail({
      from: `"${process.env.FROM_NAME || 'Climexia'}" <${process.env.FROM_EMAIL}>`,
      to, subject, html, text,
    });
    console.log(`[MAIL] Sent: ${subject} → ${to}`);
  } catch (err) {
    console.error(`[MAIL] Failed: ${err.message}`);
  }
};

const sendWelcomeEmail = (to, name) =>
  sendMail({
    to, subject: 'Welcome to Climexia! 🎉',
    html: `<h2>Hi ${name},</h2><p>Welcome to <b>Climexia</b> — India's smartest HVAC platform. Your account is active.</p>`,
  });

const sendPasswordReset = (to, name, resetUrl) =>
  sendMail({
    to, subject: 'Reset Your Climexia Password',
    html: `<h2>Hi ${name},</h2><p>Click below to reset your password (valid 15 mins):</p><p><a href="${resetUrl}">${resetUrl}</a></p>`,
  });

const sendBookingConfirmation = (to, name, booking) =>
  sendMail({
    to, subject: `Booking Confirmed — ${booking.bookingId}`,
    html: `<h2>Hi ${name},</h2><p>Your booking <b>${booking.bookingId}</b> is confirmed for ${booking.scheduledDate}. We'll assign a technician shortly.</p>`,
  });

const sendAdminCreated = (to, name, tempPassword) =>
  sendMail({
    to, subject: 'Your Climexia Admin Account is Ready',
    html: `<h2>Hi ${name},</h2><p>Your admin account has been created. Login at <b>admin.climexia.in</b></p><p>Temp Password: <b>${tempPassword}</b><br>Please change it on first login.</p>`,
  });

module.exports = { sendMail, sendWelcomeEmail, sendPasswordReset, sendBookingConfirmation, sendAdminCreated };