require('dotenv').config();
let express = require('express');
const app = express();
const session = require('express-session');
const bcrypt = require('bcrypt');
const db = require('./database.js');
const port = process.env.PORT;
const secret = process.env.SECRET;
const http = require('http');
const { type } = require('os');
const server = http.createServer(app);
const io = require('socket.io')(server);

//Defining Middleware
const sessionMiddleware = session({ //Session Middleware
    secret: secret,
    resave: false,
    saveUninitialized: false,
    cookie: {
        httpOnly: true,
        sameSite: true,
        maxAge: 6000000
    }
});

//Setting Stuff
app.set('view engine', 'ejs');

//Middleware
app.use(express.static('public')); //Static-File Middleware
app.use(express.urlencoded({ extended: false })); //URL-Encoding Middleware
app.use(sessionMiddleware);


io.use((socket, next) => {
    sessionMiddleware(socket.request, {}, next);
});

io.use((socket, next) => {
    const socketSession = socket.request.session;
    if (socketSession?.userId) {
        socket.username = socketSession.username;
        socket.userId = socketSession.userId;
        next();
    } else {
        next(new Error("No user ID"));
    }
});

const rooms = new Map();
const generalRoom = new Map();
const gamesRoom = new Map();
const helpRoom = new Map();

rooms.set("general", generalRoom);
rooms.set("games", gamesRoom);
rooms.set("help", helpRoom);

function updateRoomUsers(u) {
    const roomToEdit = rooms.get(u);
    const roomValues = roomToEdit.values();
    const arrayedList = Array.from(roomValues);
    io.to(u).emit("roomUserList", arrayedList);
    console.log(`List: ${arrayedList}`);
}

io.on("connection", socket => {
    console.log(`Socket Username: ${socket.username}; Socket User ID: ${socket.userId}; Socket ID: ${socket.id}`);
    socket.on("joinRoom", roomToJoin => {
        if (roomToJoin === "general" || roomToJoin === "games" || roomToJoin === "help") {
            const previousRoom = socket.currentRoom;
            if (previousRoom === roomToJoin) {
                return; //prevents all of the join code from running and causing a refresh if the room didn't change
            }
            if (previousRoom) {
                //Leaves the current room
                socket.leave(previousRoom);
                const roomToDelete = rooms.get(previousRoom);
                roomToDelete.delete(socket.id);
                console.log(`User (${socket.username}) left room: ${previousRoom}`);
                updateRoomUsers(previousRoom);
            }
            //Joins the room
            socket.join(roomToJoin);
            socket.currentRoom = roomToJoin;
            //Add socket to map
            const roomToEdit = rooms.get(roomToJoin);
            roomToEdit.set(socket.id, socket.username);
            updateRoomUsers(roomToJoin);
            socket.emit("roomJoined", roomToJoin);
            console.log(`User (${socket.username}) joined room: ${socket.currentRoom}`);
            console.log(socket.rooms);
        } else {
            socket.emit("roomError", "The room you attempted to join does not exist!");
        }
    });
    socket.on("disconnect", (reason) => {
        if (socket.currentRoom) {
            const roomToDelete = rooms.get(socket.currentRoom);
            roomToDelete.delete(socket.id);
            updateRoomUsers(socket.currentRoom);
        }
        console.log(`User (${socket.username}) with socket ID of ${socket.id} has disconnected from room: ${socket.currentRoom}. Reason: ${reason}`);
    });
    socket.on("chatMessage", chatMessage => {
        if (socket.currentRoom) {
            if (typeof chatMessage == "string") {
                const trimmedMessage = chatMessage.trim();
                if (trimmedMessage !== "" && trimmedMessage.length < 1000) {
                    const message = {
                        username: socket.username,
                        text: trimmedMessage,
                        roomName: socket.currentRoom
                    }
                    io.to(socket.currentRoom).emit("newMessage", message);
                } else {
                    socket.emit("roomError", "The message you tried to send didn't match the length requirements!");
                }
            } else { //if the type of the chat message isn't a string
                socket.emit("roomError", "The message you tried to send was invalid (it wasn't a string)!");
            }
        } else { //if the user is currently not in a room
            socket.emit("roomError", "Unable to send message; you're not currently in a room!");
        }
    });
});

app.use((req, res, next) => {
    if (req.session.userId) {
        res.locals.currentUser = {
            id: req.session.userId,
            username: req.session.username
        };
    } else {
        res.locals.currentUser = null;
    }
    next();
});

app.get('/', (req, res) => {
    // db.all(
    //     `SELECT 
    //         threads.id,
    //         threads.title,
    //         threads.created_at,
    //         users.id AS user_id,
    //         users.username
    //     FROM threads
    //     JOIN users ON threads.user_id = users.id
    //     ORDER BY threads.created_at ASC, threads.id ASC`,
    //     [],
    //     (err, threads) => {
    //         if (err) {
    //             return res.render('error', {
    //                 code: 500,
    //                 error: "Internal Server Error",
    //                 message: "The server failed to GET /threads/",
    //                 link: "/login",
    //                 linkText: "Return to login"
    //             });
    //         }
    //         else {
    //             res.render('index', {
    //                 threads: threads
    //             });
    //         }
    //     }
    // );
    res.render('index', {

    });
});

app.get('/register', (req, res) => {
    res.render('register', {
        error: null
    });
});

app.post('/register', async (req, res) => {
    const username = req.body.username?.trim();
    const password = req.body.password;
    if (username.length <= 3 || username.length >= 20) {
        res.render('register', {
            error: "The submitted username doesn't meet the length requirements! Make sure you create a username between 3-20 characters!"
        });
    } else if (password.length < 8 || password.length >= 64) {
        res.render('register', {
            error: "The submitted username doesn't meet the length requirements! Make sure you create a password between 8-64 characters!"
        });
    } else {
        const saltRounds = 10;
        const password_hash = await bcrypt.hash(password, saltRounds);
        db.get('SELECT * FROM users WHERE username = ?', [username], (err, existingUser) => {
            if (err) {
                return res.render('register', {
                    error: "Database error"
                });
            }
            if (existingUser) {
                return res.render('register', {
                    error: "Username already taken!"
                });
            }
            // Insert new user
            db.run('INSERT INTO users (username, password_hash) VALUES (?, ?)',
                [username, password_hash], (err) => {
                    if (err) {
                        return res.render('register', {
                            error: "Error creating account"
                        });
                    }
                    res.redirect('/login');
                }
            );
        });
    }
});

app.get('/login', (req, res) => {
    res.render('login', {
        error: null
    })
});

app.post('/login', async (req, res) => {
    const username = req.body.username?.trim();
    const password = req.body.password;
    db.get('SELECT * FROM users WHERE username = ?', [username], (err, existingUser) => {
        if (err) {
            return res.render('error', {
                code: 500,
                error: "Internal Server Error",
                message: "Logout failed!",
                link: "/login",
                linkText: "Return to login page"
            });
        } else if (!existingUser) {
            return res.render('error', {
                code: 401,
                error: "Unauthorized",
                message: "Incorrect username or password!",
                link: "/login",
                linkText: "Return to login"
            });
        } else {
            bcrypt.compare(password, existingUser.password_HASH, (err, isMatch) => {
                if (err) {
                    console.error("Bcrypt error:", err);
                    return res.render('login', {
                        error: "An error occurred. Please try again later."
                    })
                } else if (isMatch === true) {
                    req.session.regenerate((err) => {
                        if (err) {
                            console.log("Session error");
                            return res.render('login', {
                                error: "Login failed. Please try again."
                            })
                        }
                        req.session.userId = existingUser.id;
                        req.session.username = existingUser.username;
                        res.redirect('/');
                    })
                } else if (isMatch === false) {
                    return res.render('login', {
                        error: "Incorrect username or password"
                    });
                }
            });
        }
    })
});

app.post('/logout', (req, res) => {
    req.session.destroy((err) => {
        if (err) {
            return res.render('error', {
                code: 500,
                error: "Internal Server Error",
                message: "Logout failed. Please try again.",
                link: "/login",
                linkText: "Return to login"
            });
        }
        res.redirect('/');
    });
});

function isAuthenticated(req, res, next) {
    if (!req.session.userId || !req.session.username) {
        return res.redirect('/login');
    } else {
        next();
    }
}

app.get('/chat', isAuthenticated, (req, res) => {
    res.render('chat', {
        username: res.locals.currentUser
    })
})

// app.get('/users/:id', (req, res) => {
//     const userId = req.params.id;

//     db.get('SELECT users.id, users.username, users.created_at FROM users WHERE users.id = ?',
//         [userId],
//         (err, user) => {
//             if (err) {
//                 return res.render('error', {
//                     code: 500,
//                     error: "Internal Server Error",
//                     message: "Failed to retrieve user. Please try again.",
//                     link: "/",
//                     linkText: "Return to homepage"
//                 });
//             } else if (!user) {
//                 return res.render('error', {
//                     code: 404,
//                     error: "Not Found",
//                     message: "The user you tried to search for did not exist!",
//                     link: "/",
//                     linkText: "Return to homepage"
//                 });
//             } else {
//                 db.all('SELECT threads.id, threads.title, threads.created_at, users.id AS user_id, users.username FROM threads JOIN users ON threads.user_id = users.id WHERE threads.user_id = ? ORDER BY threads.created_at ASC, threads.id ASC',
//                     [userId],
//                     (err, threads) => {
//                         if (err) {
//                             return res.render('error', {
//                                 code: 500,
//                                 error: "Internal Server Error",
//                                 message: "Failed to retrieve user threads information. Please try again.",
//                                 link: "/",
//                                 linkText: "Return to homepage"
//                             });
//                         } else {
//                             db.all('SELECT replies.id, replies.body, replies.created_at, threads.id AS thread_id, threads.title AS thread_title FROM replies JOIN threads ON replies.thread_id = threads.id WHERE replies.user_id = ? ORDER BY replies.created_at ASC, replies.id ASC',
//                                 [userId],
//                                 (err, replies) => {
//                                     if (err) {
//                                         return res.render('error', {
//                                             code: 500,
//                                             error: "Internal Server Error",
//                                             message: "Failed to retrieve user replies information. Please try again.",
//                                             link: "/",
//                                             linkText: "Return to homepage"
//                                         });
//                                     } else {
//                                         threads.forEach(t => t.type = 'thread');
//                                         replies.forEach(r => r.type = 'reply');
//                                         const allPosts = [...threads, ...replies];

//                                         allPosts.sort((a, b) => {
//                                             return new Date(a.created_at) - new Date(b.created_at);
//                                         });

//                                         res.render('profile', {
//                                             user: user,
//                                             posts: allPosts
//                                         });
//                                     }
//                                 }
//                             );
//                         }
//                     }
//                 )
//             }
//         }
//     )
// });

server.listen(port, () => {
    console.log(`Server active on port: ${port}`);
})