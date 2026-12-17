const path = require('path');
const sqlite3 = require('sqlite3')

const db = new sqlite3.Database(path.join(__dirname, 'data', 'chat.db'), (err) => {
    if(err) {
        console.error("Error opening database: ", err.message);
    }
});

//Create users table
db.run(`
    CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY key AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    password_HASH TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
    )
`, (err) => {
    if (err) console.error('Error creating users table:', err.message);
});

module.exports = db;