const express = require("express");
const crypto = require("crypto");
const db = require("../lib/db");
const { authenticate } = require("../middleware/auth");

const router = express.Router();

// POST /v1/auth/login
router.post("/login", async (req, res) => {
  const { username, password } = req.body || {};

  if (!username || !password) {
    return res.status(401).json({ message: "invalid login" });
  }

  try {
    const [rows] = await db.query(
      "SELECT * FROM users WHERE username = ? AND password = ?",
      [username, password],
    );

    if (!rows.length) {
      return res.status(401).json({ message: "invalid login" });
    }

    const user = rows[0];

    // создаем SHA1 токен из username + timestamp
    const token = crypto
      .createHash("sha1")
      .update(username + Date.now())
      .digest("hex");

    // Удаляем старый токен, сохраняем новый
    await db.query("DELETE FROM tokens WHERE user_id = ?", [user.id]);
    await db.query("INSERT INTO tokens (user_id, token) VALUES (?, ?)", [
      user.id,
      token,
    ]);

    return res.status(200).json({ token, role: user.role });
  } catch (err) {
    console.error("Login error:", err);
    return res.status(500).json({ message: "Server error" });
  }
});

// GET /v1/auth/logout
router.get("/logout", authenticate, async (req, res) => {
  const token = (req.headers["authorization"] || "")
    .replace(/^Bearer\s+/i, "")
    .trim();

  try {
    await db.query("DELETE FROM tokens WHERE token = ?", [token]);
    return res.status(200).json({ message: "logout success" });
  } catch (err) {
    console.error("Logout error:", err);
    return res.status(500).json({ message: "Server error" });
  }
});

module.exports = router;
