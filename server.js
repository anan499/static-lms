require("dotenv").config();
const express = require("express");
const mysql = require("mysql2");
const bcrypt = require("bcryptjs");
const bodyParser = require("body-parser");
const cors = require("cors");
const nodemailer = require("nodemailer");
const fs = require("fs-extra");
const { v4: uuidv4 } = require("uuid");
const crypto = require("crypto");
const sqlite3 = require("sqlite3").verbose();
const app = express();
app.use(cors());
app.use(bodyParser.json());
app.use(express.static("public"));
app.use(express.json());



// =======================
// 📌 MySQL Connection
// =======================
const db = mysql.createConnection({
  host: "localhost",
  user: "root", // ✅ your MySQL username
  password: "Anan@12345", // ✅ your MySQL password
  database: "FrenchLMS",
});

db.connect((err) => {
  if (err) throw err;
  console.log("✅ MySQL Connected...");
});

const cron = require("node-cron");

// configure transporter (use your Gmail or SMTP server)
// configure transporter (use your Gmail or SMTP server)
const transporter = nodemailer.createTransport({
  service: "gmail",
  auth: {
    user: "ananbaunthiyal@gmail.com",
    pass: "pfze piwb cegc bpqp", // Gmail App Password
  },
});
function sendLoginEmail(user) {
  const html = `
    <h2>🔔 User Logged In</h2>
    <p><b>ID:</b> ${user.id}</p>
    <p><b>Email:</b> ${user.email}</p>
    <p><b>Login Time:</b> ${new Date().toLocaleString()}</p>
  `;
  transporter.sendMail(
    {
      from: '"Login Alert" <ananbaunthiyalgmail@gmail.com>',
      to: "scoppy7788@gmail.com, ananbaunthiyal@gmail.com",
      subject: "🚀 User Login Notification",
      html: html,
    },
    (error, info) => {
      if (error) {
        return console.error("❌ Error sending login email:", error);
      }
      console.log("✅ Login email sent:", info.response);
    }
  );
}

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

    // ✅ Send instant email to admin
    sendLoginEmail(user);

    // ✅ Send success response to frontend
    res.json({ message: "Signin successful", userId: user.id });
  });
});

// Forgot password route
app.post("/forgot-password", (req, res) => {
  const { email } = req.body;
  const token = crypto.randomBytes(20).toString("hex");
  const expireTime = Date.now() + 3600000; // 1 hour

  db.query(
    "UPDATE users SET reset_token = ?, reset_expires = ? WHERE email = ?",
    [token, expireTime, email],
    (err, result) => {
      if (err) return res.status(500).send("DB error");
      if (result.affectedRows === 0) {
        return res.status(400).send("No account with that email");
      }

      const resetLink = `http://localhost:3000/reset.html?token=${token}&email=${email}`;

      transporter.sendMail({
        from: '"Support" <yourgmail@gmail.com>',
        to: email,
        subject: "Password Reset",
        html: `
          <p>You requested a password reset.</p>
          <p><a href="${resetLink}">Click here to reset your password</a></p>
          <p>This link expires in 1 hour.</p>
        `,
      });

      res.send("Reset link sent to your email!");
    }
  );
});

// ✅ Reset password route (place this right after forgot-password)
app.post("/reset-password", (req, res) => {
  const { token, email, password } = req.body;

  db.query(
    "SELECT * FROM users WHERE email = ? AND reset_token = ? AND reset_expires > ?",
    [email, token, Date.now()],
    (err, results) => {
      if (err || results.length === 0) {
        return res.status(400).send("Invalid or expired token");
      }

      // hash the new password before saving
      bcrypt.hash(password, 10, (err, hashedPassword) => {
        if (err) return res.status(500).send("Error hashing password");

        db.query(
          "UPDATE users SET password = ?, reset_token = NULL, reset_expires = NULL WHERE email = ?",
          [hashedPassword, email],
          (err2) => {
            if (err2) {
              console.error(err2);
              return res.status(500).send("Error resetting password");
            }
            res.send("✅ Password reset successful!");
          }
        );
      });
    }
  );
});
// =======================
// 🔹 CONTACT ROUTE
// =======================
app.post("/contact", async (req, res) => {
  console.log("📩 Incoming data:", req.body);
  const { name, email, message } = req.body;

  try {
    // ✅ Save in DB
    const sql =
      "INSERT INTO ContactMessages (name, email, message) VALUES (?, ?, ?)";
    db.query(sql, [name, email, message], (err, result) => {
      if (err) {
        console.error("❌ DB error:", err);
        return res.status(500).json({ success: false, message: "DB error" });
      }
      console.log("📩 Contact saved with ID:", result.insertId);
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
    res
      .status(500)
      .json({ success: false, message: "Failed to send message." });
  }
});

// ✅ Admin login endpoint (NO bcrypt)
app.post("/adminlogin", (req, res) => {
  const { name, password } = req.body;

  const sql = "SELECT * FROM ADMIN WHERE name = ?";
  db.query(sql, [name], (err, results) => {
    if (err) {
      return res.status(500).json({ message: "Database error" });
    }

    if (results.length === 0) {
      return res.status(400).json({ message: "User not found" });
    }

    const user = results[0];
    console.log(user);

    // ❗️ Plain text password check (no bcrypt)
    if (user.PASSWORD !== password) {
      return res.status(400).json({ message: "Invalid credentials" });
    }

    // ✅ Success
    res.status(200).json({ message: "Signin successful", userId: user.id });
  });
});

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
try {
  orders = fs.readJsonSync(ORDERS_FILE);
} catch (e) {
  orders = [];
}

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
      nonRefundableAccepted: true, // ✅ record agreement
    };

    if (stripe) {
      let amountInPaise = Math.round(
        parseFloat(String(amount).replace(/[^0-9.]/g, "") || 0) * 100
      );

      const paymentIntent = await stripe.paymentIntents.create({
        amount: amountInPaise,
        currency: "inr",
        metadata: { orderId: id, course: title },
        receipt_email: email || undefined,
      });

      order.status = "payment_intent_created";
      order.stripePaymentIntentId = paymentIntent.id;
      await saveOrder(order);

      return res.json({
        id,
        paymentIntentId: paymentIntent.id,
        clientSecret: paymentIntent.client_secret,
      });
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
  res.send(
    `<h1>✅ Payment Success</h1><p>Session/ID: ${sess}</p><p>Check orders.json for saved record.</p>`
  );
});

// =======================
// 🚀 START SERVER
// =======================
const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log("🚀 Server running on http://localhost:" + PORT);
});
