const express = require("express");
const { createServer } = require("http");
const { Server } = require("socket.io");
const session = require("express-session");
const bcrypt = require("bcrypt");
const path = require("path");
const db = require("./database");

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer);

const PORT = 3000;
const SALT_ROUNDS = 10;
const ROOMS = ["general", "games", "help"];
const MAX_MESSAGE_LENGTH = 300;

app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));
app.use("/public", express.static(path.join(__dirname, "public")));
app.use(express.urlencoded({ extended: false }));

const sessionMiddleware = session({
    secret: process.env.SESSION_SECRET || "change-this-classroom-secret",
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: "lax" }
});

app.use(sessionMiddleware);     
io.engine.use(sessionMiddleware); 

function requireLogin(req, res, next) {
    if (req.session.userId) return next();
    res.redirect("/login");
}

app.get("/", (req, res) => {
    res.render("index", { username: req.session.username || null });
});

app.get("/register", (req, res) => {
    res.render("register", { error: null, username: "" });
});

app.post("/register", async (req, res, next) => {
    const username = (req.body.username || "").trim();
    const password = req.body.password || "";

    if (!/^[A-Za-z0-9_]{3,30}$/.test(username)) {
        return res.status(400).render("register", {
            error: "Username must be 3-30 letters, numbers, or underscores.",
            username
        });
    }
    if (password.length < 6) {
        return res.status(400).render("register", {
            error: "Password must be at least 6 characters.",
            username
        });
    }

    try {
        const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
        db.prepare("INSERT INTO users (username, password_hash) VALUES (?, ?)").run(username, passwordHash);
        res.redirect("/login");
    } catch (err) {
        if (err.code === "SQLITE_CONSTRAINT_UNIQUE") {
            return res.status(400).render("register", { error: "That username is already taken.", username });
        }
        next(err);
    }
});

app.get("/login", (req, res) => {
    res.render("login", { error: null, username: "" });
});

app.post("/login", async (req, res, next) => {
    const username = (req.body.username || "").trim();
    const password = req.body.password || "";

    try {
        const user = db.prepare("SELECT id, username, password_hash FROM users WHERE username = ?").get(username);
        const passwordMatches = user && (await bcrypt.compare(password, user.password_hash));

        if (!passwordMatches) {
            return res.status(401).render("login", { error: "Invalid username or password.", username });
        }

        req.session.regenerate((err) => {
            if (err) return next(err);
            req.session.userId = user.id;
            req.session.username = user.username;
            res.redirect("/chat");
        });
    } catch (err) {
        next(err);
    }
});

app.post("/logout", (req, res) => {
    req.session.destroy(() => {
        res.clearCookie("connect.sid");
        res.redirect("/login");
    });
});

app.get("/chat", requireLogin, (req, res) => {
    res.render("chat", { username: req.session.username, rooms: ROOMS });
});

app.use((req, res) => {
    res.status(404).render("error", {
        title: "404: Page not found",
        message: "The page you are looking for does not exist."
    });
});

app.use((err, req, res, next) => {
    console.error(err);
    res.status(500).render("error", {
        title: "500: Server error",
        message: "Something went wrong. Please try again."
    });
});

const roomUsers = new Map(ROOMS.map((room) => [room, new Map()]));

function updateRoomUsers(roomName) {
    const usernames = [...new Set(roomUsers.get(roomName).values())]; // one name per account
    io.to(roomName).emit("roomUserList", { room: roomName, users: usernames });
}

io.use((socket, next) => {
    const sess = socket.request.session;
    if (sess && sess.userId && sess.username) {
        socket.userId = sess.userId;
        socket.username = sess.username;
        return next();
    }
    next(new Error("unauthorized"));
});

io.on("connection", (socket) => {
    console.log(`Connected: ${socket.username} (${socket.id})`);

    socket.on("joinRoom", (roomName, callback) => {
        if (typeof callback !== "function") return;

        if (!ROOMS.includes(roomName)) {
            return callback({ ok: false, error: "That room does not exist." });
        }
        if (socket.currentRoom === roomName) {
            return callback({ ok: true, room: roomName });
        }

        const previousRoom = socket.currentRoom;
        if (previousRoom) {
            socket.leave(previousRoom);
            roomUsers.get(previousRoom).delete(socket.id);
            updateRoomUsers(previousRoom);
        }

        socket.join(roomName);
        socket.currentRoom = roomName;
        roomUsers.get(roomName).set(socket.id, socket.username);

        callback({ ok: true, room: roomName });
        updateRoomUsers(roomName);
    });

    socket.on("chatMessage", (text) => {
        if (!socket.currentRoom) {
            return socket.emit("chatError", "Join a room before sending messages.");
        }
        if (typeof text !== "string") {
            return socket.emit("chatError", "Invalid message.");
        }

        const message = text.trim();
        if (message === "") {
            return socket.emit("chatError", "Message cannot be empty.");
        }
        if (message.length > MAX_MESSAGE_LENGTH) {
            return socket.emit("chatError", `Messages must be ${MAX_MESSAGE_LENGTH} characters or fewer.`);
        }

        io.to(socket.currentRoom).emit("newMessage", {
            username: socket.username,
            text: message,
            room: socket.currentRoom
        });
    });

    socket.on("disconnect", (reason) => {
        console.log(`Disconnected: ${socket.username} (${socket.id}) - ${reason}`);
        const room = socket.currentRoom;
        if (room) {
            roomUsers.get(room).delete(socket.id);
            updateRoomUsers(room);
        }
    });
});

httpServer.listen(PORT, () => {
    console.log(`Server running at http://localhost:${PORT}`);
});
