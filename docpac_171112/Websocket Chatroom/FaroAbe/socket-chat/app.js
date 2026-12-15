const http = require('http');
const path = require('path');
const express = require('express');
const session = require('express-session');
const bcrypt = require('bcrypt');
const { Server } = require('socket.io');
const db = require('./database');

const PORT = process.env.PORT || 3000;
const SALT_ROUNDS = 10;
const ROOMS = ['general', 'games', 'help'];
const MAX_MESSAGE_LENGTH = 500;
const USERNAME_PATTERN = /^[A-Za-z0-9_]{3,20}$/;
const MIN_PASSWORD_LENGTH = 6;

const app = express();

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

app.use('/public', express.static(path.join(__dirname, 'public')));

app.use(express.urlencoded({ extended: false }));

const SESSION_MAX_AGE = 1000 * 60 * 60 * 2;

class SQLiteSessionStore extends session.Store {
    get(sid, callback) {
        db.get('SELECT sess, expires FROM sessions WHERE sid = ?', [sid], (err, row) => {
            if (err) return callback(err);
            if (!row || row.expires < Date.now()) return callback(null, null);
            try {
                callback(null, JSON.parse(row.sess));
            } catch (parseErr) {
                callback(null, null);
            }
        });
    }

    set(sid, sess, callback) {
        const expires = sess.cookie && sess.cookie.expires
            ? new Date(sess.cookie.expires).getTime()
            : Date.now() + SESSION_MAX_AGE;
        db.run(
            'INSERT OR REPLACE INTO sessions (sid, sess, expires) VALUES (?, ?, ?)',
            [sid, JSON.stringify(sess), expires],
            (err) => callback && callback(err || null)
        );
    }

    destroy(sid, callback) {
        db.run('DELETE FROM sessions WHERE sid = ?', [sid], (err) => callback && callback(err || null));
    }

    touch(sid, sess, callback) {
        this.set(sid, sess, callback);
    }
}

const sessionMiddleware = session({
    store: new SQLiteSessionStore(),
    secret: process.env.SESSION_SECRET || 'change-this-socket-chat-secret',
    resave: false,
    saveUninitialized: false,
    cookie: {
        httpOnly: true,
        sameSite: 'lax',
        maxAge: SESSION_MAX_AGE
    }
});
app.use(sessionMiddleware);

app.use((req, res, next) => {
    res.locals.currentUser = req.session.username || null;
    next();
});

function requireLogin(req, res, next) {
    if (req.session.userId && req.session.username) {
        return next();
    }
    res.redirect('/login');
}

app.get('/', (req, res) => {
    res.render('index', { title: 'Socket Chat' });
});

app.get('/register', (req, res) => {
    if (req.session.userId) return res.redirect('/chat');
    res.render('register', { title: 'Register', error: null, username: '' });
});

app.post('/register', async (req, res) => {
    const username = typeof req.body.username === 'string' ? req.body.username.trim() : '';
    const password = typeof req.body.password === 'string' ? req.body.password : '';

    const showError = (error) =>
        res.status(400).render('register', { title: 'Register', error, username });

    if (!USERNAME_PATTERN.test(username)) {
        return showError('Username must be 3-20 characters: letters, numbers, or underscores.');
    }
    if (password.length < MIN_PASSWORD_LENGTH) {
        return showError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
    }

    try {
        const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
        db.run(
            'INSERT INTO users (username, password_hash) VALUES (?, ?)',
            [username, passwordHash],
            function (err) {
                if (err) {
                    if (err.code === 'SQLITE_CONSTRAINT') {
                        return showError('That username is already taken.');
                    }
                    console.error('Registration database error:', err.message);
                    return res.status(500).render('error', {
                        title: 'Error',
                        message: 'Could not create the account. Please try again.'
                    });
                }
                res.redirect('/login?registered=1');
            }
        );
    } catch (err) {
        console.error('Password hashing error:', err.message);
        res.status(500).render('error', { title: 'Error', message: 'Could not create the account.' });
    }
});

app.get('/login', (req, res) => {
    if (req.session.userId) return res.redirect('/chat');
    const notice = req.query.registered ? 'Account created. Please log in.' : null;
    res.render('login', { title: 'Login', error: null, notice, username: '' });
});

app.post('/login', (req, res) => {
    const username = typeof req.body.username === 'string' ? req.body.username.trim() : '';
    const password = typeof req.body.password === 'string' ? req.body.password : '';

    const showError = () =>
        res.status(401).render('login', {
            title: 'Login',
            error: 'Invalid username or password.',
            notice: null,
            username
        });

    if (!username || !password) return showError();

    db.get(
        'SELECT id, username, password_hash FROM users WHERE username = ?',
        [username],
        async (err, user) => {
            if (err) {
                console.error('Login database error:', err.message);
                return res.status(500).render('error', { title: 'Error', message: 'Could not log in.' });
            }
            if (!user) return showError();

            try {
                const matches = await bcrypt.compare(password, user.password_hash);
                if (!matches) return showError();

                req.session.regenerate((regenErr) => {
                    if (regenErr) {
                        console.error('Session error:', regenErr.message);
                        return res.status(500).render('error', { title: 'Error', message: 'Could not log in.' });
                    }
                    req.session.userId = user.id;
                    req.session.username = user.username;
                    req.session.save(() => res.redirect('/chat'));
                });
            } catch (compareErr) {
                console.error('Password compare error:', compareErr.message);
                res.status(500).render('error', { title: 'Error', message: 'Could not log in.' });
            }
        }
    );
});

app.post('/logout', (req, res) => {
    req.session.destroy(() => {
        res.clearCookie('connect.sid');
        res.redirect('/login');
    });
});

app.get('/chat', requireLogin, (req, res) => {
    res.render('chat', {
        title: 'Chat',
        username: req.session.username,
        rooms: ROOMS
    });
});

app.use((req, res) => {
    res.status(404).render('error', { title: 'Not Found', message: 'That page does not exist.' });
});

const server = http.createServer(app);
const io = new Server(server);

io.engine.use(sessionMiddleware);

io.use((socket, next) => {
    const sess = socket.request.session;
    if (sess && sess.userId && sess.username) {
        socket.userId = sess.userId;
        socket.username = sess.username;
        socket.currentRoom = null;
        return next();
    }
    next(new Error('unauthorized'));
});

const roomUsers = new Map(ROOMS.map((room) => [room, new Map()]));

function isValidRoom(room) {
    return typeof room === 'string' && ROOMS.includes(room);
}

function updateRoomUsers(roomName) {
    const members = roomUsers.get(roomName);
    if (!members) return;
    const usernames = Array.from(members.values()).map(String);
    io.to(roomName).emit('roomUserList', { room: roomName, users: usernames });
}

function leaveCurrentRoom(socket) {
    const previousRoom = socket.currentRoom;
    if (!previousRoom) return null;

    socket.leave(previousRoom);
    roomUsers.get(previousRoom).delete(socket.id);
    socket.currentRoom = null;
    updateRoomUsers(previousRoom);
    return previousRoom;
}

io.on('connection', (socket) => {
    console.log(`Socket connected: ${socket.id} (${socket.username})`);

    socket.on('joinRoom', (roomName) => {
        if (!isValidRoom(roomName)) {
            socket.emit('roomError', 'That room does not exist.');
            return;
        }

        if (socket.currentRoom === roomName) {
            socket.emit('roomJoined', { room: roomName });
            return;
        }

        const previousRoom = leaveCurrentRoom(socket);

        socket.join(roomName);
        socket.currentRoom = roomName;
        roomUsers.get(roomName).set(socket.id, socket.username);

        socket.emit('roomJoined', { room: roomName, previousRoom });
        updateRoomUsers(roomName);

        console.log(`${socket.username} (${socket.id}) joined ${roomName}` +
            (previousRoom ? ` from ${previousRoom}` : ''));
    });

    socket.on('chatMessage', (text) => {
        if (!socket.currentRoom) {
            socket.emit('chatError', 'Join a room before sending messages.');
            return;
        }
        if (typeof text !== 'string') {
            socket.emit('chatError', 'Message must be text.');
            return;
        }

        const message = text.trim();
        if (message.length === 0) {
            socket.emit('chatError', 'Message cannot be empty.');
            return;
        }
        if (message.length > MAX_MESSAGE_LENGTH) {
            socket.emit('chatError', `Message cannot be longer than ${MAX_MESSAGE_LENGTH} characters.`);
            return;
        }

        const safeMessage = {
            username: socket.username,
            text: message,
            room: socket.currentRoom
        };

        io.to(socket.currentRoom).emit('newMessage', safeMessage);
    });

    socket.on('disconnect', (reason) => {
        const room = socket.currentRoom;
        if (room) {
            roomUsers.get(room).delete(socket.id);
            socket.currentRoom = null;
            updateRoomUsers(room);
        }
        console.log(`Socket disconnected: ${socket.id} (${socket.username}) - ${reason}`);
    });
});

server.listen(PORT, () => {
    console.log(`Socket chat running at http://localhost:${PORT}`);
});
