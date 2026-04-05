const db = require("../lib/db");

//Извлекает пользователя из Bearer-токена.
//Добавляет req.user = { id, username, role }
async function authenticate(req, res, next) {
  const authHeader = req.headers["authorization"] || "";
  const token = authHeader.replace(/^Bearer\s+/i, "").trim();

  if (!token) {
    return res.status(401).json({ message: "Unauthorized user" });
  }

  try {
    const [rows] = await db.query(
      `SELECT u.id, u.username, u.role
       FROM tokens t
       JOIN users u ON u.id = t.user_id
       WHERE t.token = ?`,
      [token],
    );

    if (!rows.length) {
      return res.status(401).json({ message: "Unauthorized user" });
    }

    req.user = rows[0];
    next();
  } catch (err) {
    console.error("Auth middleware error:", err);
    return res.status(500).json({ message: "Server error" });
  }
}

//Только для админов
function adminOnly(req, res, next) {
  if (!req.user || req.user.role !== "ADMIN") {
    return res.status(401).json({ message: "Unauthorized user" });
  }
  next();
}

module.exports = { authenticate, adminOnly };
