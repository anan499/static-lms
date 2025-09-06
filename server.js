// =======================
// 📌 Import dependencies
// =======================
require("dotenv").config();
const express = require("express");
const mysql = require("mysql2");
const bcrypt = require("bcryptjs");
const bodyParser = require("body-parser");
const cors = require("cors");
const nodemailer = require("nodemailer");
const fs = require("fs-extra");
const { v4: uuidv4 } = require("uuid");

const app = express();
app.use(cors());
app.use(bodyParser.json());
app.use(express.static("public")); // serve frontend files (payment.html, etc.)

// =======================
// 📌 MySQL Connection
// =======================
const db = mysql.createConnection({
  host: "localhost",
  user: "root",             // ✅ your MySQL username
  password: "Anan@12345",   // ✅ your MySQL password
  database: "FrenchLMS"
});

db.connect(err => {
  if (err) throw err;
  console.log("✅ MySQL Connected...");
});

// =======================
// 🔹 AUTH ROUTES
// =======================

// Signup API
app.post("/signup", async (req, res) => {
  const { email, password } = req.body;
  const hashedPassword = await bcrypt.hash(password, 10);

  const sql = "INSERT INTO Users (email, password) VALUES (?, ?)";
  db.query(sql, [email, hashedPassword], (err, result) => {
    if (err) {
      if (err.code === "ER_DUP_ENTRY") {
        return res.status(400).json({ message: "Email already exists" });
      }
      return res.status(500).json({ message: "DB error" });
    }
    res.json({ message: "Signup successful" });
  });
});

// Signin API
app.post("/signin", (req, res) => {
  const { email, password } = req.body;
  const sql = "SELECT * FROM Users WHERE email = ?";

  db.query(sql, [email], async (err, results) => {
    if (err) return res.status(500).json({ message: "DB error" });
    if (results.length === 0) {
      return res.status(400).json({ message: "User not found" });
    }

    const user = results[0];
    const isMatch = await bcrypt.compare(password, user.password);

    if (!isMatch) {
      return res.status(400).json({ message: "Invalid credentials" });
    }

    res.json({ message: "Signin successful", userId: user.id });
  });
});

// =======================
// 🔹 CONTACT ROUTE
// =======================
app.post("/contact", async (req, res) => {
  console.log("📩 Incoming data:", req.body);
  const { name, email, message } = req.body;

  try {
    // ✅ Save in DB
    const sql = "INSERT INTO ContactMessages (name, email, message) VALUES (?, ?, ?)";
    db.query(sql, [name, email, message], (err, result) => {
      if (err) {
        console.error("❌ DB error:", err);
        return res.status(500).json({ success: false, message: "DB error" });
      }
      console.log("📩 Contact saved with ID:", result.insertId);
    });

    // ✅ Email setup
    const transporter = nodemailer.createTransport({
      service: "gmail",
      auth: {
        user: "ananbaunthiyal@gmail.com",   // your Gmail
        pass: "pfze piwb cegc bpqp",        // Gmail App Password
      },
    });

    // Mail to Admin
    const adminMail = {
      from: email,
      to: "ananbaunthiyal@gmail.com",
      subject: `📩 New message from ${name}`,
      text: message,
    };

    // Auto-reply
    const autoReply = {
      from: "ananbaunthiyal@gmail.com",
      to: email,
      subject: "✅ Thanks for contacting French LMS",
      text: `Hello ${name},\n\nThank you for reaching out to French LMS. 
We have received your message and will get back to you soon!\n\nBest regards,\nFrench LMS Team`,
    };

    await transporter.sendMail(adminMail);
    await transporter.sendMail(autoReply);

    res.json({ success: true, message: "✅ Message saved and emails sent!" });
  } catch (error) {
    console.error("❌ Error sending email:", error);
    res.status(500).json({ success: false, message: "Failed to send message." });
  }
});

// =======================
// 🔹 PAYMENT GATEWAY
// =======================

// Stripe setup
const STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY || "";
let stripe = null;
if (STRIPE_SECRET_KEY) {
  stripe = require("stripe")(STRIPE_SECRET_KEY);
}

// Save orders in file
const ORDERS_FILE = "./orders.json";
fs.ensureFileSync(ORDERS_FILE);
let orders = [];
try { orders = fs.readJsonSync(ORDERS_FILE); } catch (e) { orders = []; }

async function saveOrder(order) {
  orders.push(order);
  await fs.writeJson(ORDERS_FILE, orders, { spaces: 2 });
}

// Create payment endpoint
app.post("/create-payment", async (req, res) => {
  try {
    const { title, amount, email } = req.body;
     console.log("📥 Incoming payment request:", req.body);
    if (!title || !amount) {
      console.log("❌ Missing title or amount");
    
      return res.status(400).json({ message: "title and amount required" });
    }
    const id = uuidv4();
    const order = {
      id,
      title,
      amount,
      currency: "INR",
      email: email || null,
      createdAt: new Date().toISOString(),
      status: "pending",
      nonRefundableAccepted: true // ✅ record agreement
    };

    if (stripe) {
      let amountInPaise = Math.round(parseFloat(String(amount).replace(/[^0-9.]/g, "") || 0) * 100);

      const paymentIntent = await stripe.paymentIntents.create({
        amount: amountInPaise,
        currency: "inr",
        metadata: { orderId: id, course: title },
        receipt_email: email || undefined
      });

      order.status = "payment_intent_created";
      order.stripePaymentIntentId = paymentIntent.id;
      await saveOrder(order);

      return res.json({ id, paymentIntentId: paymentIntent.id, clientSecret: paymentIntent.client_secret });
    } else {
      // Mock flow if no Stripe key
      order.status = "paid_mock";
      order.transactionId = "MOCK-" + id;
      await saveOrder(order);
      return res.json({ id: order.id, paymentId: order.transactionId });
    }
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: err.message || "server error" });
  }
});

// Success route
app.get("/payment-success", (req, res) => {
  const sess = req.query.session || "";
  res.send(`<h1>✅ Payment Success</h1><p>Session/ID: ${sess}</p><p>Check orders.json for saved record.</p>`);
});

// =======================
// 🚀 START SERVER
// =======================
const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log("🚀 Server running on http://localhost:" + PORT);
});
