const Database = require('better-sqlite3');
const path = require('path');

const dbPath = path.join(__dirname, '.', 'data', 'chat.db')

const db = new Database(dbPath);

db.pragma('foreign_keys = ON');

db.exec(`CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY,
    username TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`);

module.exports = db;