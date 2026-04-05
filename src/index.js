const express = require("express");
const path = require("path");

const authRouter = require("./routes/auth");
const placeRouter = require("./routes/place");
const scheduleRouter = require("./routes/schedule");
const routeRouter = require("./routes/route");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use("/images", express.static(path.join(__dirname, "../public/images")));

// Маршруты
app.use("/v1/auth", authRouter);
app.use("/v1/place", placeRouter);
app.use("/v1/schedule", scheduleRouter);
app.use("/v1/route", routeRouter);

app.use((req, res) => {
  res.status(404).json({ message: "Not found" });
});

app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ message: "Internal server error" });
});

app.listen(PORT, () => {
  console.log(`✅ Nomad Tour API running on http://localhost:${PORT}`);
});
