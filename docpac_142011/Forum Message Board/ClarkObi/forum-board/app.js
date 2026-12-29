require('dotenv').config();

const path = require('path');
const express = require('express');
const session = require('express-session');
const bcrypt = require('bcrypt');
const db = require('./database');

const app = express();
const PORT = process.env.PORT || 3000;

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use(express.static(path.join(__dirname, 'public')));
app.use(express.urlencoded({ extended: false }));
app.use(session({
  secret: process.env.SESSION_SECRET || 'forum-board-development-secret',
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: 'lax'
  }
}));

app.use((req, res, next) => {
  res.locals.currentUser = req.session.userId
    ? { id: req.session.userId, username: req.session.username }
    : null;
  next();
});

function get(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (error, row) => error ? reject(error) : resolve(row));
  });
}

function all(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (error, rows) => error ? reject(error) : resolve(rows));
  });
}

function run(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function (error) {
      error ? reject(error) : resolve({ lastID: this.lastID, changes: this.changes });
    });
  });
}

function renderError(req, res, status, heading, message, link = '/', linkText = 'Back to the forum') {
  res.status(status).render('error', { title: heading, heading, message, link, linkText });
}

function isAuthenticated(req, res, next) {
  if (!req.session.userId) {
    return res.redirect('/login');
  }
  next();
}

function positiveInteger(value) {
  return /^\d+$/.test(value) && Number(value) > 0;
}

app.get('/', async (req, res) => {
  try {
    const threads = await all(`
      SELECT threads.id, threads.title, threads.body, threads.created_at,
             users.id AS user_id, users.username
      FROM threads
      JOIN users ON users.id = threads.user_id
      ORDER BY threads.created_at ASC, threads.id ASC
    `);
    res.render('index', { title: 'Forum Board', threads });
  } catch (error) {
    console.error('Failed to load threads:', error);
    renderError(req, res, 500, 'Unable to load the forum', 'The forum could not be loaded. Please try again.');
  }
});

app.get('/register', (req, res) => {
  res.render('register', { title: 'Register', error: null });
});

app.post('/register', async (req, res) => {
  const form = req.body || {};
  const username = typeof form.username === 'string' ? form.username.trim() : '';
  const password = typeof form.password === 'string' ? form.password : '';

  if (!username) return renderError(req, res, 400, 'Invalid registration', 'Username is required.');
  if (username.length < 3 || username.length > 30) {
    return renderError(req, res, 400, 'Invalid registration', 'Username must be between 3 and 30 characters.');
  }
  if (!password) return renderError(req, res, 400, 'Invalid registration', 'Password is required.');
  if (password.length < 8 || password.length > 128) {
    return renderError(req, res, 400, 'Invalid registration', 'Password must be between 8 and 128 characters.');
  }

  try {
    const existingUser = await get('SELECT id FROM users WHERE username = ?', [username]);
    if (existingUser) {
      return renderError(req, res, 400, 'Registration unavailable', 'That username is already in use.');
    }

    const passwordHash = await bcrypt.hash(password, 10);
    await run(
      'INSERT INTO users (username, password_hash) VALUES (?, ?)',
      [username, passwordHash]
    );
    res.redirect('/login');
  } catch (error) {
    if (error.code === 'SQLITE_CONSTRAINT') {
      return renderError(req, res, 400, 'Registration unavailable', 'That username is already in use.');
    }
    console.error('Registration failed:', error);
    renderError(req, res, 500, 'Registration failed', 'Your account could not be created. Please try again.');
  }
});

app.get('/login', (req, res) => {
  res.render('login', { title: 'Login', error: null });
});

app.post('/login', async (req, res) => {
  const form = req.body || {};
  const username = typeof form.username === 'string' ? form.username.trim() : '';
  const password = typeof form.password === 'string' ? form.password : '';

  try {
    const user = await get(
      'SELECT id, username, password_hash FROM users WHERE username = ?',
      [username]
    );
    const passwordMatches = user ? await bcrypt.compare(password, user.password_hash) : false;

    if (!user || !passwordMatches) {
      return renderError(req, res, 400, 'Login failed', 'Invalid username or password.', '/login', 'Try again');
    }

    req.session.regenerate((error) => {
      if (error) {
        console.error('Session regeneration failed:', error);
        return renderError(req, res, 500, 'Login failed', 'Your session could not be created. Please try again.');
      }
      req.session.userId = user.id;
      req.session.username = user.username;
      req.session.save((saveError) => {
        if (saveError) {
          console.error('Session save failed:', saveError);
          return renderError(req, res, 500, 'Login failed', 'Your session could not be saved. Please try again.');
        }
        res.redirect('/');
      });
    });
  } catch (error) {
    console.error('Login failed:', error);
    renderError(req, res, 500, 'Login failed', 'The login could not be processed. Please try again.');
  }
});

app.post('/logout', (req, res) => {
  req.session.destroy((error) => {
    if (error) {
      console.error('Logout failed:', error);
      return renderError(req, res, 500, 'Logout failed', 'The session could not be ended. Please try again.');
    }
    res.redirect('/');
  });
});

app.get('/threads/new', isAuthenticated, (req, res) => {
  res.render('newThread', { title: 'New Thread', error: null });
});

app.post('/threads', isAuthenticated, async (req, res) => {
  const form = req.body || {};
  const title = typeof form.title === 'string' ? form.title.trim() : '';
  const body = typeof form.body === 'string' ? form.body.trim() : '';

  if (!title) return renderError(req, res, 400, 'Invalid thread', 'Thread title is required.');
  if (title.length > 100) return renderError(req, res, 400, 'Invalid thread', 'Thread title must be 100 characters or fewer.');
  if (!body) return renderError(req, res, 400, 'Invalid thread', 'Opening post is required.');
  if (body.length > 5000) return renderError(req, res, 400, 'Invalid thread', 'Opening post must be 5000 characters or fewer.');

  try {
    const result = await run(
      'INSERT INTO threads (user_id, title, body) VALUES (?, ?, ?)',
      [req.session.userId, title, body]
    );
    res.redirect(`/threads/${result.lastID}`);
  } catch (error) {
    console.error('Thread creation failed:', error);
    renderError(req, res, 500, 'Unable to create thread', 'The thread could not be created. Please try again.');
  }
});

app.get('/threads/:id', async (req, res) => {
  if (!positiveInteger(req.params.id)) {
    return renderError(req, res, 404, 'Thread not found', 'The requested thread does not exist.');
  }

  try {
    const thread = await get(`
      SELECT threads.id, threads.title, threads.body, threads.created_at,
             users.id AS user_id, users.username
      FROM threads
      JOIN users ON users.id = threads.user_id
      WHERE threads.id = ?
    `, [req.params.id]);

    if (!thread) {
      return renderError(req, res, 404, 'Thread not found', 'The requested thread does not exist.');
    }

    const replies = await all(`
      SELECT replies.id, replies.body, replies.created_at,
             users.id AS user_id, users.username
      FROM replies
      JOIN users ON users.id = replies.user_id
      WHERE replies.thread_id = ?
      ORDER BY replies.created_at ASC, replies.id ASC
    `, [req.params.id]);

    res.render('thread', { title: thread.title, thread, replies });
  } catch (error) {
    console.error('Failed to load thread:', error);
    renderError(req, res, 500, 'Unable to load thread', 'The thread could not be loaded. Please try again.');
  }
});

app.post('/threads/:id/replies', isAuthenticated, async (req, res) => {
  if (!positiveInteger(req.params.id)) {
    return renderError(req, res, 404, 'Thread not found', 'The requested thread does not exist.');
  }

  const form = req.body || {};
  const body = typeof form.body === 'string' ? form.body.trim() : '';
  if (!body) return renderError(req, res, 400, 'Invalid reply', 'Reply text is required.');
  if (body.length > 3000) return renderError(req, res, 400, 'Invalid reply', 'Reply must be 3000 characters or fewer.');

  try {
    const thread = await get('SELECT id FROM threads WHERE id = ?', [req.params.id]);
    if (!thread) {
      return renderError(req, res, 404, 'Thread not found', 'The requested thread does not exist.');
    }

    await run(
      'INSERT INTO replies (thread_id, user_id, body) VALUES (?, ?, ?)',
      [req.params.id, req.session.userId, body]
    );
    res.redirect(`/threads/${req.params.id}`);
  } catch (error) {
    console.error('Reply creation failed:', error);
    renderError(req, res, 500, 'Unable to post reply', 'The reply could not be created. Please try again.');
  }
});

app.get('/users/:id', async (req, res) => {
  if (!positiveInteger(req.params.id)) {
    return renderError(req, res, 404, 'User not found', 'The requested user does not exist.');
  }

  try {
    const user = await get(
      'SELECT id, username, created_at FROM users WHERE id = ?',
      [req.params.id]
    );
    if (!user) {
      return renderError(req, res, 404, 'User not found', 'The requested user does not exist.');
    }

    const threads = await all(`
      SELECT id, title, body, created_at
      FROM threads
      WHERE user_id = ?
    `, [req.params.id]);

    const replies = await all(`
      SELECT id, thread_id, body, created_at
      FROM replies
      WHERE user_id = ?
    `, [req.params.id]);

    const posts = [
      ...threads.map((thread) => ({
        type: 'thread',
        text: thread.title + ': ' + thread.body,
        created_at: thread.created_at,
        thread_id: thread.id
      })),
      ...replies.map((reply) => ({
        type: 'reply',
        text: reply.body,
        created_at: reply.created_at,
        thread_id: reply.thread_id
      }))
    ].sort((a, b) => {
      const dateComparison = new Date(a.created_at) - new Date(b.created_at);
      return dateComparison || (a.type === 'thread' ? -1 : 1);
    });

    res.render('profile', { title: `${user.username}'s Profile`, user, posts });
  } catch (error) {
    console.error('Failed to load profile:', error);
    renderError(req, res, 500, 'Unable to load profile', 'The profile could not be loaded. Please try again.');
  }
});

app.use((req, res) => {
  renderError(req, res, 404, 'Page not found', 'The page you requested does not exist.');
});

app.listen(PORT, () => {
  console.log(`Forum board listening on http://localhost:${PORT}`);
});