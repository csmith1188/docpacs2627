// Imports
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const session = require('express-session');
const bcrypt = require("bcrypt");
const path = require('path');

// Server Setup
const app = express();
const server = http.createServer(app);
const io = new Server(server)

//Database Setup
const db = require('./database.js')

app.set('view engine', 'ejs');

// File serving middleware
app.use(express.static(path.join(__dirname, 'public')));

//Parsing middleware
app.use(express.urlencoded({ extended: false }));

// Created Session/Cookie middleware for Socket and Routes
const createSession =
    session({
        secret: 'change-me',
        resave: false,
        saveUninitialized: false,
        cookie: {
            httpOnly: true,
            secure: false,
            sameSite: 'lax',
            maxAge: 999999999999999
        }
    })

app.use(createSession);

io.engine.use(createSession);

// Error Render Middleware Setup
function renderError(res, status, message, backLink = '/', backText = 'Back to home') {
    res.status(status).render('error', { status, message, backLink, backText });
}

//Authentication Middleware
function isAuthenticated(req, res, next) {
    if (req.session.userId) return next();
    res.redirect('/login');
};

// Middleware to check if user is logged in
app.use((req, res, next) => {
    res.locals.currentUser = req.session.userId
        ? { id: req.session.userId, username: req.session.username }
        : null;
    next();
});

// Home Page route 
app.get('/', (req, res, next) => {
    // Tries to render the index page, if an error occurs it will be passed to the error handler
    try {
        res.render('index', {});
    } catch (err) {
        next(err);
    }
});

// Register Page route
app.get('/register', (req, res, next) => {
    try {
    res.render('register', { verbose: console.log, foundDupe: null });
    } catch (err) {
        next(err);
    };
});

// Register POST route
app.post('/register', async (req, res, next) => {
    try {
        // stores the trimmed username, password, and repeated passwords from the register form
        const username = (req.body.userSignup || '').trim();
        const password = req.body.passwordSignup || '';
        const repPassword = req.body.repasswordSignup || '';

        // Passwor/username error handling and validation
        let problem = null;
        if (!username) problem = 'Username is required.';
        else if (username.length < 3 || username.length > 30) problem = 'Username must be 3–30 characters.';
        else if (!password) problem = 'Password is required.';
        else if (password.length < 12) problem = 'Password must be at least 12 characters.';
        else if (password !== repPassword) problem = 'Passwords do not match.';

        // If there is a problem at all, the renderError function will run
        if (problem) return renderError(res, 400, problem, '/register', 'Back to register');

        // IF username already exists, return an error
        const existing = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
        if (existing) return renderError(res, 409, 'That username is already taken.', '/register', 'Back to register');

        // This hashes the password and inserts the new user into the database
        const passwordHash = await bcrypt.hash(password, 12);
        db.prepare('INSERT INTO users (username, password_hash) VALUES (?, ?)')
            .run(username, passwordHash);

        res.redirect('/login');
    } catch (err) {
        next(err);
    }
})

// Login Page route
app.get('/login', (req, res, next) => {
    try{
    res.render('login', { errMessage: null });
    } catch {
        next(err)
    }
})

// Login POST route
app.post('/login', async (req, res, next) => {
    // Invalid user error created
    const invalidError = 'Invalid username or password.';

    try {
        // stores trimmed user and password
        const username = (req.body.usernameLogin || '').trim();
        const password = req.body.passwordLogin || '';

        // If there's no username or password, an error is rendered
        if (!username || !password) {
            return res.status(401).render('login', { errMessage: invalidError });
        }

        // The query to pull a user is defined
        const findByUser = db.prepare('SELECT * FROM users WHERE username = ?').get(username);

        /*/ Whether or not the password matches is established. If a thing hans't been found for comparison, 
        it compares the hash of the inputted password with the stored hash of the user with the same entered user
        /*/
        const passwordMatches = findByUser
            ? await bcrypt.compare(password, findByUser.password_hash)
            : false;
        // If the password doesnt match, an error is rendered on the page 
        if (!passwordMatches) {
            return res.status(401).render('login', { errMessage: invalidError });
        };
        // Generates a new session ID with the logged in user's ID and username
        req.session.regenerate((err) => {
            if (err) return next(err);

            req.session.userId = findByUser.id;
            req.session.username = findByUser.username;

            req.session.save((err) => {
                if (err) return next(err);
                res.redirect('/');
            });
        });
    } catch (err) {
        next(err);
    };
});

// Logout post request, verifies if the user is authenticated before destroying the session
app.post('/logout', isAuthenticated, (req, res, next) => {
    req.session.destroy((err) => {
        if (err) return next(err);
        res.clearCookie('connect.sid');
        res.redirect('/');
    });
});

//Chat Route
app.get('/chat', isAuthenticated, (req, res, next) => {
    try {
        // Retrieves the user from the database using the session userId and uses it to display username
        const user = db.prepare('SELECT id, username, created_at FROM users WHERE id = ?')
            .get(req.session.userId);
        if (!user) return renderError(res, 404, 'User not found.');

        res.render('chat', { profileUser: user });
    } catch (err) {
        next(err);
    };
});

// Error handling
app.use((req, res) => {
    renderError(res, 404, 'Page not found.');
});

app.use((err, req, res, next) => {
    console.error(err);
    if (res.headersSent) return next(err);
    renderError(res, 500, 'Something went wrong. Please try again.');
});

// socket.io middleware, passes the session to the socket
io.use((socket, next) => {
    const session = socket.request.session;
    if (!session || !session.userId) {
        return next(new Error('unauthorized'));
    }
    socket.userId = session.userId;
    socket.username = session.username;
    next();
});

// defines room and room users
const rooms = ['General', 'Games', 'Help'];

// 
const roomUsers = new Map(rooms.map(room => [room, new Map()]));

// 
function updateRoomUsers(room) {
    const usernames = [...roomUsers.get(room).values()]
    io.to(room).emit('roomUserList', usernames);
}

// 
function leaveRoom(socket) {
    const previousRoom = socket.currentRoom;
    if (previousRoom) {
        socket.leave(previousRoom);
        roomUsers.get(previousRoom).delete(socket.id);
        socket.currentRoom = null;
        updateRoomUsers(previousRoom);
    }
}

// 
io.on('connection', (socket) => {
    console.log(`Connected: ${socket.username} (${socket.id})`);
    socket.currentRoom = null;

    socket.on('joinRoom', (room, ack) => {
        if (typeof ack !== 'function') {
            ack = () => { };
        };
        if (!rooms.includes(room)) {
            return ack({ ok: false, error: 'Invalid Room' });
        };
        if (room === socket.currentRoom) {
            return ack({ ok: true, room });
        };
        leaveRoom(socket);
        socket.join(room);
        socket.currentRoom = room;
        roomUsers.get(room).set(socket.id, socket.username);
        updateRoomUsers(room);
        ack({ ok: true, room });
    });

    //
    socket.on('chatMessage', (msg, ack) => {
        // 
        if (typeof ack !== 'function') {
            ack = () => { };
        };

        // 
        if (!socket.currentRoom) {
            return ack({
                ok: false,
                error: 'Please join a room before attempting to chat'
            });
        };

        // 
        if (typeof msg !== 'string' || !msg.trim()) {
            return ack({
                ok: false,
                error: 'Invalid Message!'
            });
        };

        // 
        const trimmedMsg = msg.trim();

        // 
        if (trimmedMsg.length > 500) {
            return ack({
                ok: false,
                error: 'Message cannot exceed 500 characters!'
            });
        };

        // 
        io.to(socket.currentRoom).emit('newMessage', {
            username: socket.username,
            text: trimmedMsg,
            room: socket.currentRoom
        });

        ack({ ok: true });

    });
    // 
    socket.on('connect_error', (err) => {
        statusEl.textContent = 'Could not connect: ' + err.message;
    });

    // 
    socket.on('disconnect', () => {
        leaveRoom(socket);
        console.log(`Disconnected: ${socket.username} (${socket.id})`);
    });

});

// Starts the server on the port using HTTP
server.listen(6767, () => {
    console.log(`Link: http://localhost:6767`);
})


/*/app.listen(6767, () => {
    console.log(`This jawn is running at port 6767`);
    console.log(`URL: http://localhost:6767`);
}); /*/