import express from "express";
import sqlite3 from "sqlite3";
import { open } from "sqlite";

const app = express();
app.use(express.json());
const PORT = process.env.PORT || 3000;

let db;

// init DB
async function initDB() {
  db = await open({
    filename: "./counter.db",
    driver: sqlite3.Database,
  });

  // table create if not exists
  await db.exec(`
    CREATE TABLE IF NOT EXISTS visits (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date TEXT,
      count INTEGER
    )
  `);
}

// get today's reset date key (UTC date string)
function getTodayKey() {
  const nowUtc = new Date();
  return nowUtc.toISOString().split("T")[0]; // YYYY-MM-DD
}

// reset check + increment
async function getNextVisitNumber() {
  const today = getTodayKey();

  // 12:30 IST == 07:00 UTC → reset same day only after this time
  const resetTime = new Date(`${today}T07:00:00Z`);
  const now = new Date();

  // fetch today row
  let row = await db.get("SELECT * FROM visits WHERE date = ?", today);

  if (!row && now >= resetTime) {
    // if no row exists and reset time passed → insert fresh counter
    await db.run("INSERT INTO visits (date, count) VALUES (?, ?)", today, 0);
    row = await db.get("SELECT * FROM visits WHERE date = ?", today);
  }

  if (!row) {
    // reset time अभी तक नहीं आया, तो पिछली date का counter ही valid रहेगा
    // find latest row
    row = await db.get("SELECT * FROM visits ORDER BY id DESC LIMIT 1");
  }

  if (!row) {
    // बिल्कुल पहली बार
    await db.run("INSERT INTO visits (date, count) VALUES (?, ?)", today, 0);
    row = await db.get("SELECT * FROM visits WHERE date = ?", today);
  }

  // increment
  const newCount = row.count + 1;
  await db.run("UPDATE visits SET count = ? WHERE id = ?", newCount, row.id);

  return newCount;
}

// API endpoint
app.post("/next", async (req, res) => {
  try {
    const number = await getNextVisitNumber();
    res.json({ success: true, visitNumber: number });
  } catch (err) {
    console.error("Error:", err);
    res.status(500).json({ success: false, error: "Server error" });
  }
});

// status check
app.get("/status", async (req, res) => {
  const rows = await db.all("SELECT * FROM visits ORDER BY id DESC LIMIT 5");
  res.json({ visits: rows });
});

app.get("/", (req, res) => res.send("✅ Visit-Number Server with SQLite is running"));

(async () => {
  await initDB();
  app.listen(PORT, () => console.log(`🚀 Server running on port ${PORT}`));
})();
