
require("dotenv").config();

const http = require("http");
const express = require("express");
const session = require("express-session");
const bcrypt = require("bcrypt");
const { Server } = require("socket.io");
const db = require("./database");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = process.env.PORT || 3000;
const SECRET = process.env.SECRET;

if (!SECRET) {
    throw new Error("Missing SECRET in .env");
}

// Express setup
app.set("view engine", "ejs");

app.use(express.urlencoded({ extended: false }));
app.use(express.static("public"));

// Session setup
const sessionMiddleware = session({
    secret: SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
        httpOnly: true,
        sameSite: "lax",
        secure: false,
        maxAge: 1000 * 60 * 60 * 24
    }
});

app.use(sessionMiddleware);

// Share sessions with Socket.IO
io.engine.use(sessionMiddleware);

// Authentication middleware
function requireLogin(req, res, next) {
    if (!req.session.userId) {
        return res.redirect("/login");
    }

    next();
}

// Home page
app.get("/", (req, res) => {
    if (req.session.userId) {
        return res.redirect("/chat");
    }

    res.render("index");
});

// Registration page
app.get("/register", (req, res) => {
    res.render("register");
});

// Register account
app.post("/register", async (req, res) => {
    try {
        const username = req.body.username?.trim();
        const password = req.body.password;

        if (
            !username ||
            !password ||
            username.length < 3 ||
            username.length > 20 ||
            !/^[a-zA-Z0-9_]+$/.test(username) ||
            password.length < 8
        ) {
            return res.status(400).render("error", {
                message: "Use a 3-20 character username (letters, numbers, underscores) and a password of at least 8 characters."
            });
        }

        const passwordHash = await bcrypt.hash(password, 12);

        db.prepare(`
            INSERT INTO users (username, password_hash)
            VALUES (?, ?)
        `).run(username, passwordHash);

        res.redirect("/login");

    } catch (error) {
        if (error.code === "SQLITE_CONSTRAINT_UNIQUE") {
            return res.status(400).render("error", {
                message: "That username is already taken."
            });
        }

        console.error("Registration error:", error.message);

        res.status(500).render("error", {
            message: "Something went wrong during registration."
        });
    }
});

// Login page
app.get("/login", (req, res) => {
    res.render("login");
});

// Login account
app.post("/login", async (req, res) => {
    try {
        const username = req.body.username?.trim();
        const password = req.body.password;

        if (!username || !password) {
            return res.status(400).render("error", {
                message: "Enter your username and password."
            });
        }

        const user = db.prepare(`
            SELECT * FROM users WHERE username = ?
        `).get(username);

        if (!user) {
            return res.status(401).render("error", {
                message: "Incorrect username or password."
            });
        }

        const validPassword = await bcrypt.compare(
            password,
            user.password_hash
        );

        if (!validPassword) {
            return res.status(401).render("error", {
                message: "Incorrect username or password."
            });
        }

        // Prevent session fixation
        req.session.regenerate((error) => {
            if (error) {
                return res.status(500).render("error", {
                    message: "Could not create your session."
                });
            }

            req.session.userId = user.id;
            req.session.username = user.username;

            req.session.save((error) => {
                if (error) {
                    return res.status(500).render("error", {
                        message: "Could not save your session."
                    });
                }

                res.redirect("/chat");
            });
        });

    } catch (error) {
        console.error("Login error:", error.message);

        res.status(500).render("error", {
            message: "Something went wrong during login."
        });
    }
});

// Protected chat page
app.get("/chat", requireLogin, (req, res) => {
    res.render("chat", {
        username: req.session.username
    });
});

// Logout
app.post("/logout", requireLogin, (req, res) => {
    req.session.destroy((error) => {
        if (error) {
            return res.status(500).render("error", {
                message: "Could not log out."
            });
        }

        res.clearCookie("connect.sid");
        res.redirect("/login");
    });
});

// ======================================
// SOCKET.IO AUTHENTICATION
// ======================================

io.use((socket, next) => {
    const userSession = socket.request.session;

    if (!userSession || !userSession.userId || !userSession.username) {
        return next(new Error("Authentication required"));
    }

    socket.userId = userSession.userId;
    socket.username = userSession.username;

    next();
});

// Allowed rooms
const allowedRooms = ["general", "games", "help"];

// Track users in each room
const roomUsers = new Map();

for (const room of allowedRooms) {
    roomUsers.set(room, new Map());
}

// Update a room's online user list
function updateRoomUsers(roomName) {
    const users = roomUsers.get(roomName);

    if (!users) return;

    io.to(roomName).emit(
        "roomUserList",
        Array.from(users.values())
    );
}

// Socket connection
io.on("connection", (socket) => {

    console.log(
        socket.username + " connected: " + socket.id
    );

    // Join or switch rooms
    socket.on("joinRoom", async (roomName) => {

        if (
            typeof roomName !== "string" ||
            !allowedRooms.includes(roomName)
        ) {
            socket.emit("chatError", "Invalid room.");
            return;
        }

        const previousRoom = socket.currentRoom;

        // Leave previous room
        if (previousRoom && previousRoom !== roomName) {
            await socket.leave(previousRoom);

            roomUsers.get(previousRoom).delete(socket.id);

            updateRoomUsers(previousRoom);
        }

        // Join new room
        if (previousRoom !== roomName) {
            await socket.join(roomName);

            socket.currentRoom = roomName;

            roomUsers.get(roomName).set(
                socket.id,
                socket.username
            );

            updateRoomUsers(roomName);
        }

        socket.emit("roomJoined", roomName);
    });

    // Receive chat messages
    socket.on("chatMessage", (message) => {

        if (!socket.currentRoom) {
            socket.emit("chatError", "Join a room first.");
            return;
        }

        if (typeof message !== "string") {
            return;
        }

        message = message.trim();

        if (!message || message.length > 500) {
            socket.emit("chatError", "Message must be between 1 and 500 characters.");
            return;
        }

        const messageData = {
            username: socket.username,
            message: message,
            room: socket.currentRoom
        };

        // Send only to the current room
        io.to(socket.currentRoom).emit(
            "newMessage",
            messageData
        );
    });

    // Disconnect
    socket.on("disconnect", () => {

        const roomName = socket.currentRoom;

        if (roomName && roomUsers.has(roomName)) {

            roomUsers.get(roomName).delete(socket.id);

            updateRoomUsers(roomName);
        }

        console.log(
            socket.username + " disconnected: " + socket.id
        );
    });
});

// Start HTTP server
server.listen(PORT, () => {
    console.log(`Server running at http://localhost:${PORT}`);
});
