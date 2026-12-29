
const Database = require("better-sqlite3");
const fs = require("fs");
const path = require("path");

// Make sure the data folder exists
const dataFolder = path.join(__dirname, "data");

if (!fs.existsSync(dataFolder)) {
    fs.mkdirSync(dataFolder);
}

// Connect to the database
const db = new Database(
    path.join(dataFolder, "chat.db")
);

// Create users table
db.exec(`
    CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
    )
`);

console.log("Database connected!");

module.exports = db;
