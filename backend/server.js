const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
require("dotenv").config();
const { startPolling } = require("./services/telegramJobs");

const app = express();

/* ================= MIDDLEWARE ================= */
app.use(cors());
app.use(express.json());

/* ================= ROUTES ================= */
app.use("/api/users", require("./routes/userRoutes"));
app.use("/api/products", require("./routes/productRoutes"));
app.use("/api/orders", require("./routes/orderRoutes"));
app.use("/api/addresses", require("./routes/addressRoutes"));
app.use("/api/reviews", require("./routes/reviewRoutes"));
app.use("/api/admin/analytics", require("./routes/adminAnalyticsRoutes")); // ✅ FIXED
app.use("/api/jobs", require("./routes/jobRoutes"));
if (process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET) {
  app.use("/api/payments", require("./routes/paymentRoutes"));
} else {
  console.warn("Razorpay credentials are not set; payment routes will be unavailable.");
}

/* ================= TEST ================= */
app.get("/test", (req, res) => {
  res.json({ message: "API working ✅" });
});

/* ================= DATABASE ================= */
if (process.env.MONGO_URI) {
  mongoose
    .connect(process.env.MONGO_URI)
    .then(() => console.log("✅ MongoDB connected"))
    .catch(err => console.error("❌ Mongo error:", err.message));
} else {
  console.warn("MONGO_URI is not set; database-backed routes will be unavailable.");
}

/* ================= SERVER ================= */
function startServer(port = process.env.PORT || 5000, host) {
  const server = app.listen(port, host, () => {
    const address = server.address();
    console.log(`🚀 Server running on port ${typeof address === "object" ? address.port : port}`);
    startPolling();
  });
  return server;
}

if (require.main === module) {
  startServer();
}

module.exports = { startServer };






