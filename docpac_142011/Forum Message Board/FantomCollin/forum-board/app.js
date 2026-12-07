const express = require('express');
const app = express();
const session = require('express-session');
const bcrypt = require("bcrypt");


const db = require('./database.js')

app.set('view engine', 'ejs');

app.use(express.static('public'));

app.use(express.urlencoded({ extended: false }));

app.use(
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
);

function renderError(res, status, message, backLink = '/', backText = 'Back to home') {
    res.status(status).render('error', { status, message, backLink, backText });
}

function isAuthenticated(req, res, next) {
    if (req.session.userId) return next();
    res.redirect('/login');
};

app.use((req, res, next) => {
    res.locals.currentUser = req.session.userId
        ? { id: req.session.userId, username: req.session.username }
        : null;
    next();
})

app.get('/', (req, res, next) => {
    try {
        const threads = db.prepare(`
            SELECT threads.id, threads.title, threads.created_at,
            users.id AS user_id, users.username
            FROM threads
            JOIN users ON threads.user_id = users.id
            ORDER BY threads.created_at ASC, threads.id ASC
        `).all();

        res.render('index', { threads });
    } catch (err) {
        next(err);
    }
});

app.get('/register', (req, res) => {
    res.render('register', { verbose: console.log })
})

app.post('/register', async (req, res, next) => {
    try {
        const username = (req.body.userSignup || '').trim();
        const password = req.body.passwordSignup || '';
        const repPassword = req.body.repasswordSignup || '';

        let problem = null;
        if (!username) problem = 'Username is required.';
        else if (username.length < 3 || username.length > 30) problem = 'Username must be 3–30 characters.';
        else if (!password) problem = 'Password is required.';
        else if (password.length < 12) problem = 'Password must be at least 12 characters.';
        else if (password !== repPassword) problem = 'Passwords do not match.';

        if (problem) return renderError(res, 400, problem, '/register', 'Back to register');

        const existing = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
        if (existing) return renderError(res, 409, 'That username is already taken.', '/register', 'Back to register');
        

        const passwordHash = await bcrypt.hash(password, 12);
        db.prepare('INSERT INTO users (username, password_hash) VALUES (?, ?)')
            .run(username, passwordHash);

        res.redirect('/login');
    } catch (err) {
        next(err);
    }})

app.get('/login', (req, res) => {
    res.render('login', { errMessage: null });
})

app.post('/login', async (req, res, next) => {
    const invalidError = 'Invalid username or password.';

    try {
        const username = (req.body.usernameLogin || '').trim();
        const password = req.body.passwordLogin || '';

        if (!username || !password) {
            return res.status(401).render('login', { errMessage: invalidError });
        }

        const findByUser = db.prepare('SELECT * FROM users WHERE username = ?').get(username);

        const passwordMatches = findByUser
            ? await bcrypt.compare(password, findByUser.password_hash)
            : false;
        if (!passwordMatches) {
            return res.status(401).render('login', { errMessage: invalidError });
        };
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



app.post('/logout', isAuthenticated, (req, res, next) => {
    req.session.destroy((err) => {
        if (err) return next(err);
        res.clearCookie('connect.sid');
        res.redirect('/');
    });
});

const LIMITS = { title: 150, body: 5000, reply: 5000 };

app.get('/threads/new', isAuthenticated, (req, res) => {
    res.render('newThread')
});

app.post('/threads', isAuthenticated, (req, res, next) => {
    try {
        const title = (req.body.title || '').trim();
        const body = (req.body.body || '').trim();

        if (!title || title.length > LIMITS.title)
            return renderError(res, 400, `Title is required (max ${LIMITS.title} characters).`, '/threads/new', 'Back');
        if (!body || body.length > LIMITS.body)
            return renderError(res, 400, `Post is required (max ${LIMITS.body} characters).`, '/threads/new', 'Back');

        const result = db.prepare('INSERT INTO threads (user_id, title, body) VALUES (?, ?, ?)')
            .run(req.session.userId, title, body);

        res.redirect(`/threads/${result.lastInsertRowid}`);
    } catch (err) {
        next(err);
    }
});

app.get('/threads/:id', (req, res, next) => {
    try {
        const thread = db.prepare(`
            SELECT threads.id, threads.title, threads.body, threads.created_at,
                   users.id AS user_id, users.username
            FROM threads
            JOIN users ON threads.user_id = users.id
            WHERE threads.id = ?
        `).get(req.params.id);

        if (!thread) return renderError(res, 404, 'Thread not found.');
        const replies = db.prepare(`
            SELECT replies.id, replies.body, replies.created_at,
                   users.id AS user_id, users.username
            FROM replies
            JOIN users ON replies.user_id = users.id
            WHERE replies.thread_id = ?
            ORDER BY replies.created_at ASC, replies.id ASC
        `).all(thread.id);

        res.render('thread', { thread, replies });
    } catch (err) {
        next(err);
    }
});

app.post('/threads/:id/replies', isAuthenticated, (req, res, next) => {
    try {
        const threadId = req.params.id;
        const backLink = `/threads/${threadId}`;

        const thread = db.prepare('SELECT id FROM threads WHERE id = ?').get(threadId);
        if (!thread) return renderError(res, 404, 'Thread not found.');

        const body = (req.body.body || '').trim();
        if (!body || body.length > LIMITS.reply)
            return renderError(res, 400, `Reply is required (max ${LIMITS.reply} characters).`, backLink, 'Back to thread');

        db.prepare('INSERT INTO replies (thread_id, user_id, body) VALUES (?, ?, ?)')
            .run(thread.id, req.session.userId, body);

        res.redirect(backLink);
    } catch (err) {
        next(err);
    }
});

app.get('/users/:id', (req, res, next) => {
    try {
        const user = db.prepare('SELECT id, username, created_at FROM users WHERE id = ?')
            .get(req.params.id);
        if (!user) return renderError(res, 404, 'User not found.');

        const threads = db.prepare(
            'SELECT id, body, created_at FROM threads WHERE user_id = ?'
        ).all(user.id);

        const replies = db.prepare(
            'SELECT id, thread_id, body, created_at FROM replies WHERE user_id = ?'
        ).all(user.id);

        const posts = [
            ...threads.map(t => ({ type: 'thread', id: t.id, threadId: t.id, text: t.body, created_at: t.created_at })),
            ...replies.map(r => ({ type: 'reply', id: r.id, threadId: r.thread_id, text: r.body, created_at: r.created_at }))
        ];

        posts.sort((a, b) =>
            a.created_at.localeCompare(b.created_at) ||
            a.type.localeCompare(b.type) ||
            a.id - b.id
        );

        res.render('profile', { profileUser: user, posts });
    } catch (err) {
        next(err);
    }
});

app.use((req, res) => {
    renderError(res, 404, 'Page not found.');
});

app.use((err, req, res, next) => {
    console.error(err);
    if (res.headersSent) return next(err);
    renderError(res, 500, 'Something went wrong. Please try again.');
});

app.listen(6767, () => {
    console.log(`This jawn is running at port 6767`);
    console.log(`URL: http://localhost:6767`);
});