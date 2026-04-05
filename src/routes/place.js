const express = require("express");
const path = require("path");
const fs = require("fs");
const db = require("../lib/db");
const { authenticate, adminOnly } = require("../middleware/auth");
const upload = require("../middleware/upload");
const { latLngToXY } = require("../lib/poi");

const router = express.Router();

// GET /v1/place — все места, отсортированы по частоте поиска текущего юзера
router.get("/", authenticate, async (req, res) => {
  try {
    const [places] = await db.query(
      `SELECT
         p.id, p.name, p.type, p.latitude, p.longitude,
         p.x, p.y, p.image_path, p.description,
         p.open_time, p.close_time
       FROM places p
       LEFT JOIN search_history sh
         ON sh.place_id = p.id AND sh.user_id = ?
       ORDER BY COALESCE(sh.count, 0) DESC, p.id ASC`,
      [req.user.id],
    );
    return res.status(200).json(places);
  } catch (err) {
    console.error("GET /place error:", err);
    return res.status(500).json({ message: "Server error" });
  }
});

// GET /v1/place/:id — одно место + увеличиваем счётчик поиска
router.get("/:id", authenticate, async (req, res) => {
  const { id } = req.params;
  try {
    const [[place]] = await db.query(
      `SELECT
         p.*,
         COALESCE(sh.count, 0) AS num_searches
       FROM places p
       LEFT JOIN search_history sh
         ON sh.place_id = p.id AND sh.user_id = ?
       WHERE p.id = ?`,
      [req.user.id, id],
    );

    if (!place) {
      return res.status(404).json({ message: "Place not found" });
    }

    await db.query(
      `INSERT INTO search_history (user_id, place_id, count)
       VALUES (?, ?, 1)
       ON DUPLICATE KEY UPDATE count = count + 1`,
      [req.user.id, id],
    );

    return res.status(200).json({
      name: place.name,
      type: place.type,
      x: place.x,
      y: place.y,
      image_path: place.image_path,
      open_time: place.open_time,
      close_time: place.close_time,
      description: place.description,
      num_searches: place.num_searches,
    });
  } catch (err) {
    console.error("GET /place/:id error:", err);
    return res.status(500).json({ message: "Server error" });
  }
});

// POST /v1/place — создать место (admin only)
router.post(
  "/",
  authenticate,
  adminOnly,
  upload.single("image"),
  async (req, res) => {
    const {
      name,
      type,
      latitude,
      longitude,
      open_time,
      close_time,
      description,
    } = req.body;

    if (
      !name ||
      !type ||
      !latitude ||
      !longitude ||
      !open_time ||
      !close_time
    ) {
      if (req.file) fs.unlink(req.file.path, () => {});
      return res.status(422).json({ message: "Data cannot be processed" });
    }

    try {
      const { x, y } = latLngToXY(latitude, longitude);
      const image_path = req.file ? req.file.filename : null;

      await db.query(
        `INSERT INTO places (name, type, latitude, longitude, x, y, image_path, open_time, close_time, description)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          name,
          type,
          parseFloat(latitude),
          parseFloat(longitude),
          x,
          y,
          image_path,
          open_time,
          close_time,
          description || "",
        ],
      );

      return res.status(200).json({ message: "create success" });
    } catch (err) {
      console.error("POST /place error:", err);
      if (req.file) fs.unlink(req.file.path, () => {});
      return res.status(422).json({ message: "Data cannot be processed" });
    }
  },
);

// PUT/PATCH /v1/place/:id — обновить место (admin only)
const updatePlace = [authenticate, adminOnly, upload.single("image")];

router.put("/:id", ...updatePlace, handleUpdate);
router.patch("/:id", ...updatePlace, handleUpdate);

async function handleUpdate(req, res) {
  const { id } = req.params;

  try {
    const [[existing]] = await db.query("SELECT * FROM places WHERE id = ?", [
      id,
    ]);
    if (!existing) {
      if (req.file) fs.unlink(req.file.path, () => {});
      return res.status(400).json({ message: "Data cannot be updated" });
    }

    const name = req.body.name || existing.name;
    const type = req.body.type || existing.type;
    const latitude = req.body.latitude
      ? parseFloat(req.body.latitude)
      : existing.latitude;
    const longitude = req.body.longitude
      ? parseFloat(req.body.longitude)
      : existing.longitude;
    const open_time = req.body.open_time || existing.open_time;
    const close_time = req.body.close_time || existing.close_time;
    const description =
      req.body.description !== undefined
        ? req.body.description
        : existing.description;

    const { x, y } = latLngToXY(latitude, longitude);

    let image_path = existing.image_path;
    if (req.file) {
      if (existing.image_path) {
        const oldImg = path.join(
          __dirname,
          "../../public/images",
          existing.image_path,
        );
        fs.unlink(oldImg, () => {});
      }
      image_path = req.file.filename;
    }

    await db.query(
      `UPDATE places
       SET name=?, type=?, latitude=?, longitude=?, x=?, y=?,
           image_path=?, open_time=?, close_time=?, description=?
       WHERE id=?`,
      [
        name,
        type,
        latitude,
        longitude,
        x,
        y,
        image_path,
        open_time,
        close_time,
        description,
        id,
      ],
    );

    return res.status(200).json({ message: "update success" });
  } catch (err) {
    console.error("PUT /place/:id error:", err);
    if (req.file) fs.unlink(req.file.path, () => {});
    return res.status(400).json({ message: "Data cannot be updated" });
  }
}

// DELETE /v1/place/:id — удалить место (admin only)
router.delete("/:id", authenticate, adminOnly, async (req, res) => {
  const { id } = req.params;

  try {
    const [[existing]] = await db.query("SELECT * FROM places WHERE id = ?", [
      id,
    ]);
    if (!existing) {
      return res.status(400).json({ message: "Data cannot be deleted" });
    }

    if (existing.image_path) {
      const imgPath = path.join(
        __dirname,
        "../../public/images",
        existing.image_path,
      );
      fs.unlink(imgPath, () => {});
    }

    await db.query("DELETE FROM places WHERE id = ?", [id]);

    return res.status(200).json({ message: "delete success" });
  } catch (err) {
    console.error("DELETE /place/:id error:", err);
    return res.status(400).json({ message: "Data cannot be deleted" });
  }
});

module.exports = router;
