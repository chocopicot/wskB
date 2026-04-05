const express = require("express");
const db = require("../lib/db");
const { authenticate, adminOnly } = require("../middleware/auth");

const router = express.Router();

function timeToMinutes(t) {
  const [h, m] = String(t).split(":").map(Number);
  return h * 60 + m;
}

function isInRange(t) {
  const mins = timeToMinutes(t);
  return mins >= 8 * 60 + 30 && mins <= 18 * 60; // 08:30 – 18:00
}

// GET /v1/schedule — все расписания (admin only)
router.get("/", authenticate, adminOnly, async (req, res) => {
  try {
    const [rows] = await db.query(
      `SELECT
         s.id, s.line,
         fp.name AS from_place,
         tp.name AS to_place,
         s.departure_time, s.arrival_time,
         s.distance, s.speed, s.status
       FROM schedules s
       JOIN places fp ON fp.id = s.from_place_id
       JOIN places tp ON tp.id = s.to_place_id
       ORDER BY s.line, s.departure_time`,
    );
    return res.status(200).json(rows);
  } catch (err) {
    console.error("GET /schedule error:", err);
    return res.status(500).json({ message: "Server error" });
  }
});

// POST /v1/schedule — создать расписание (admin only)
router.post("/", authenticate, adminOnly, async (req, res) => {
  const {
    line,
    from_place_id,
    to_place_id,
    departure_time,
    arrival_time,
    distance,
    speed,
  } = req.body || {};

  if (
    !line ||
    !from_place_id ||
    !to_place_id ||
    !departure_time ||
    !arrival_time ||
    !distance ||
    !speed
  ) {
    return res.status(422).json({ message: "Data cannot be processed" });
  }

  if (!isInRange(departure_time) || !isInRange(arrival_time)) {
    return res.status(422).json({ message: "Data cannot be processed" });
  }

  if (timeToMinutes(arrival_time) <= timeToMinutes(departure_time)) {
    return res.status(422).json({ message: "Data cannot be processed" });
  }

  try {
    const [[fromPlace]] = await db.query("SELECT id FROM places WHERE id = ?", [
      from_place_id,
    ]);
    const [[toPlace]] = await db.query("SELECT id FROM places WHERE id = ?", [
      to_place_id,
    ]);

    if (!fromPlace || !toPlace) {
      return res.status(422).json({ message: "Data cannot be processed" });
    }

    await db.query(
      `INSERT INTO schedules (line, from_place_id, to_place_id, departure_time, arrival_time, distance, speed, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'AVAILABLE')`,
      [
        line,
        from_place_id,
        to_place_id,
        departure_time,
        arrival_time,
        distance,
        speed,
      ],
    );

    return res.status(200).json({ message: "create success" });
  } catch (err) {
    console.error("POST /schedule error:", err);
    return res.status(422).json({ message: "Data cannot be processed" });
  }
});

// PUT/PATCH /v1/schedule/:id — обновить расписание (admin only)
router.put("/:id", authenticate, adminOnly, handleUpdate);
router.patch("/:id", authenticate, adminOnly, handleUpdate);

async function handleUpdate(req, res) {
  const { id } = req.params;

  try {
    const [[existing]] = await db.query(
      "SELECT * FROM schedules WHERE id = ?",
      [id],
    );
    if (!existing) {
      return res.status(400).json({ message: "Data cannot be updated" });
    }

    const line = req.body.line ?? existing.line;
    const from_place_id = req.body.from_place_id ?? existing.from_place_id;
    const to_place_id = req.body.to_place_id ?? existing.to_place_id;
    const departure_time = req.body.departure_time ?? existing.departure_time;
    const arrival_time = req.body.arrival_time ?? existing.arrival_time;
    const distance = req.body.distance ?? existing.distance;
    const speed = req.body.speed ?? existing.speed;

    if (req.body.departure_time || req.body.arrival_time) {
      if (!isInRange(departure_time) || !isInRange(arrival_time)) {
        return res.status(400).json({ message: "Data cannot be updated" });
      }
      if (timeToMinutes(arrival_time) <= timeToMinutes(departure_time)) {
        return res.status(400).json({ message: "Data cannot be updated" });
      }
    }

    await db.query(
      `UPDATE schedules
       SET line=?, from_place_id=?, to_place_id=?,
           departure_time=?, arrival_time=?, distance=?, speed=?
       WHERE id=?`,
      [
        line,
        from_place_id,
        to_place_id,
        departure_time,
        arrival_time,
        distance,
        speed,
        id,
      ],
    );

    return res.status(200).json({ message: "update success" });
  } catch (err) {
    console.error("PUT /schedule/:id error:", err);
    return res.status(400).json({ message: "Data cannot be updated" });
  }
}

// DELETE /v1/schedule/:id — удалить расписание (admin only)
router.delete("/:id", authenticate, adminOnly, async (req, res) => {
  const { id } = req.params;

  try {
    const [[existing]] = await db.query(
      "SELECT id FROM schedules WHERE id = ?",
      [id],
    );
    if (!existing) {
      return res.status(400).json({ message: "Data cannot be deleted" });
    }

    await db.query("DELETE FROM schedules WHERE id = ?", [id]);
    return res.status(200).json({ message: "delete success" });
  } catch (err) {
    console.error("DELETE /schedule/:id error:", err);
    return res.status(400).json({ message: "Data cannot be deleted" });
  }
});

module.exports = router;
