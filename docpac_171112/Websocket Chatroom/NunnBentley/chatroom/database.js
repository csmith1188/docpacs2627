const fs = require("fs")
const path = require("path")
const Database = require("better-sqlite3")

const dataDir = path.join(__dirname, "data")
fs.mkdirSync(dataDir, { recursive: true })

let db
try {
    db = new Database(path.join(dataDir, "chat.db"))
} catch (err) {
    console.error("Could not open the database:", err.message)
    process.exit(1)
}

db.exec(`
    CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
`)

module.exports = db
