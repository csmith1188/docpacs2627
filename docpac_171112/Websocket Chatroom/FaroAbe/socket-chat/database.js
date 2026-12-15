const fs = require('fs');
const path = require('path');
const sqlite3 = require('sqlite3');

const dataDir = path.join(__dirname, 'data');
const dbPath = path.join(dataDir, 'chat.db');

fs.mkdirSync(dataDir, { recursive: true });

const db = new sqlite3.Database(dbPath, (err) => {
    if (err) {
        console.error('Could not open the database:', err.message);
        process.exit(1);
    }
    console.log('Connected to SQLite database.');
});

db.serialize();

db.run(
    `CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`,
    (err) => {
        if (err) {
            console.error('Could not create the users table:', err.message);
        }
    }
);

db.run(
    `CREATE TABLE IF NOT EXISTS sessions (
        sid TEXT PRIMARY KEY,
        sess TEXT NOT NULL,
        expires INTEGER NOT NULL
    )`,
    (err) => {
        if (err) {
            console.error('Could not create the sessions table:', err.message);
            return;
        }
        db.run('DELETE FROM sessions WHERE expires < ?', [Date.now()]);
    }
);

module.exports = db;
