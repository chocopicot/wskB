const express = require("express");
const db = require("../lib/db");
const { authenticate } = require("../middleware/auth");

const router = express.Router();

function timeToMinutes(t) {
  const str = String(t);
  const parts = str.split(":").map(Number);
  return parts[0] * 60 + parts[1];
}

const PLACE_FIELDS = `id, name, type, longitude, latitude, x, y, open_time, close_time, description, image_path`;

async function findRoutes(fromId, toId, departureMinutes) {
  const [schedules] = await db.query(
    `SELECT * FROM schedules WHERE status = 'AVAILABLE' ORDER BY departure_time`,
  );

  const graph = {};
  for (const s of schedules) {
    if (!graph[s.from_place_id]) graph[s.from_place_id] = [];
    graph[s.from_place_id].push(s);
  }

  const results = [];
  const queue = [
    { currentPlace: parseInt(fromId), currentTime: departureMinutes, path: [] },
  ];

  let iterations = 0;
  const MAX_ITER = 20000;
  const MAX_HOPS = 6;

  while (queue.length > 0 && results.length < 5 && iterations < MAX_ITER) {
    iterations++;
    queue.sort((a, b) => a.currentTime - b.currentTime);
    const state = queue.shift();

    if (state.currentPlace === parseInt(toId) && state.path.length > 0) {
      results.push(state.path);
      continue;
    }

    if (state.path.length >= MAX_HOPS) continue;

    const visitedPlaces = new Set(state.path.map((s) => s.from_place_id));
    visitedPlaces.add(state.currentPlace);

    for (const s of graph[state.currentPlace] || []) {
      const depMins = timeToMinutes(s.departure_time);
      if (depMins >= state.currentTime && !visitedPlaces.has(s.to_place_id)) {
        queue.push({
          currentPlace: s.to_place_id,
          currentTime: timeToMinutes(s.arrival_time),
          path: [...state.path, s],
        });
      }
    }
  }

  return results;
}

// GET /v1/route/search/:from/:to/:departure_time?
router.get(
  "/search/:from/:to/:departure_time?",
  authenticate,
  async (req, res) => {
    const { from, to, departure_time } = req.params;

    let departureMinutes;
    if (departure_time) {
      departureMinutes = timeToMinutes(departure_time);
    } else {
      const now = new Date();
      departureMinutes = now.getHours() * 60 + now.getMinutes();
    }

    try {
      const routeSchedules = await findRoutes(from, to, departureMinutes);

      const [allPlaces] = await db.query(`SELECT ${PLACE_FIELDS} FROM places`);
      const placesMap = {};
      for (const p of allPlaces) placesMap[p.id] = p;

      const routeResults = await Promise.all(
        routeSchedules.map(async (schedList) => {
          const scheduleIds = schedList.map((s) => s.id);

          // history_count: сколько раз юзер выбирал именно этот набор schedule_ids
          let historyCount = 0;
          const [histRows] = await db.query(
            `SELECT rh.id FROM route_history rh
           WHERE rh.user_id = ? AND rh.from_place_id = ? AND rh.to_place_id = ?`,
            [req.user.id, from, to],
          );

          for (const rh of histRows) {
            const [rhSched] = await db.query(
              `SELECT schedule_id FROM route_history_schedules WHERE route_history_id = ? ORDER BY schedule_id`,
              [rh.id],
            );
            const rhIds = rhSched
              .map((r) => r.schedule_id)
              .sort()
              .join(",");
            const curIds = [...scheduleIds].sort().join(",");
            if (rhIds === curIds) historyCount++;
          }

          const schedules = schedList.map((s) => ({
            id: s.id,
            line: s.line,
            departure_time: s.departure_time,
            arrival_time: s.arrival_time,
            travel_time:
              timeToMinutes(s.arrival_time) - timeToMinutes(s.departure_time),
            from_place: placesMap[s.from_place_id] || null,
            to_place: placesMap[s.to_place_id] || null,
          }));

          return { history_count: historyCount, schedules };
        }),
      );

      routeResults.sort((a, b) => {
        const aArr = a.schedules.length
          ? timeToMinutes(a.schedules.at(-1).arrival_time)
          : 9999;
        const bArr = b.schedules.length
          ? timeToMinutes(b.schedules.at(-1).arrival_time)
          : 9999;
        return aArr - bArr;
      });

      return res.status(200).json(routeResults.slice(0, 5));
    } catch (err) {
      console.error("GET /route/search error:", err);
      return res.status(500).json({ message: "Server error" });
    }
  },
);

// POST /v1/route/selection
router.post("/selection", authenticate, async (req, res) => {
  const { from_place_id, to_place_id, schedule_ids } = req.body || {};

  if (
    !from_place_id ||
    !to_place_id ||
    !Array.isArray(schedule_ids) ||
    schedule_ids.length === 0
  ) {
    return res.status(422).json({ message: "Data cannot be processed" });
  }

  try {
    const [[fp]] = await db.query("SELECT id FROM places WHERE id = ?", [
      from_place_id,
    ]);
    const [[tp]] = await db.query("SELECT id FROM places WHERE id = ?", [
      to_place_id,
    ]);
    if (!fp || !tp) {
      return res.status(422).json({ message: "Data cannot be processed" });
    }

    const [result] = await db.query(
      `INSERT INTO route_history (user_id, from_place_id, to_place_id) VALUES (?, ?, ?)`,
      [req.user.id, from_place_id, to_place_id],
    );
    const routeHistoryId = result.insertId;

    const values = schedule_ids.map((sid) => [routeHistoryId, sid]);
    await db.query(
      `INSERT INTO route_history_schedules (route_history_id, schedule_id) VALUES ?`,
      [values],
    );

    return res.status(200).json({ message: "create success" });
  } catch (err) {
    console.error("POST /route/selection error:", err);
    return res.status(422).json({ message: "Data cannot be processed" });
  }
});

module.exports = router;
