const mongoose = require('mongoose');

const connectDB = async () => {
  try {
    const conn = await mongoose.connect(process.env.MONGO_URI, {
      serverSelectionTimeoutMS: 5000,
    });
    console.log(`\x1b[32m[DB] Connected → ${conn.connection.host}\x1b[0m`);
  } catch (err) {
    console.error(`\x1b[31m[DB] Connection failed: ${err.message}\x1b[0m`);
    process.exit(1);
  }
};

mongoose.connection.on('disconnected', () =>
  console.warn('\x1b[33m[DB] Disconnected\x1b[0m')
);
mongoose.connection.on('reconnected', () =>
  console.log('\x1b[32m[DB] Reconnected\x1b[0m')
);

module.exports = connectDB;