const mongoose = require('mongoose');

mongoose.set('strictQuery', true);

const connectDB = async (retries = 5, delayMs = 3000) => {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const conn = await mongoose.connect(process.env.MONGODB_URI, {
        serverSelectionTimeoutMS: 10000,
      });
      console.log(`MongoDB Connected: ${conn.connection.host}/${conn.connection.name}`);

      mongoose.connection.on('disconnected', () => console.warn('[MongoDB] disconnected'));
      mongoose.connection.on('reconnected', () => console.log('[MongoDB] reconnected'));
      mongoose.connection.on('error', (err) => console.error('[MongoDB] error:', err.message));
      return conn;
    } catch (error) {
      console.error(`[MongoDB] Connection attempt ${attempt}/${retries} failed: ${error.message}`);
      if (attempt === retries) {
        console.error('Không kết nối được MongoDB. Kiểm tra MONGODB_URI và MongoDB đã chạy chưa.');
        process.exit(1);
      }
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
};

module.exports = connectDB;
