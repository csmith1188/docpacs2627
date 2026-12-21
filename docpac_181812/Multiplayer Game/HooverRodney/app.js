const express = require('express');
const path = require('path');
const http = require('http');
const { Server } = require('socket.io');
const db = require('./database.js');

const app = express();
const PORT = 3000;
const server = http.createServer(app);
const io = new Server(server);

const GAME_LENGTH = 20;
const DIRECTIONS = ['up', 'right', 'down', 'left'];

const game = {
    phase: 'waiting',
    players: [],
    direction: 'up',
    timeLeft: GAME_LENGTH,
    winner: null,
    winnerPlayerNumber: null
};

let gameTimer = null;

app.use(express.static(path.join(__dirname, 'public')));
app.use(express.json());
app.set('view engine', 'ejs');

app.get('/', (req, res) => {
    res.render('index', {
        url: '/'
    });
});

app.get('/highscores', (req, res) => {
    res.render('highscores', {});
});

app.post('/api/scores', (req, res) => {
    const name = req.body.name ? req.body.name.trim() : '';
    const score = req.body.score;

    if (!name || name.length > 20 || typeof score !== 'number' || score <= 0 || !Number.isInteger(score)) {
        res.status(400).json({ error: '400 Bad Request' });
        return;
    }

    const sql = 'INSERT INTO scores (name, score) VALUES (?, ?)';
    db.run(sql, [name, score], function (err) {
        if (err) {
            console.log('Database error:', err.message);
            res.status(500).json({ error: '500 Internal Server Error' });
            return;
        }

        res.json({
            message: 'Score saved successfully',
            id: this.lastID
        });
    });
});

app.get('/api/scores', (req, res) => {
    const sql = 'SELECT * FROM scores ORDER BY score DESC, id ASC LIMIT 10';
    db.all(sql, [], (err, rows) => {
        if (err) {
            console.log('Database error:', err.message);
            res.status(500).json({ error: '500 Internal Server Error' });
            return;
        }

        res.json(rows);
    });
});

function randomDirection() {
    const index = Math.floor(Math.random() * DIRECTIONS.length);
    return DIRECTIONS[index];
}

function getPublicGame() {
    return {
        phase: game.phase,
        players: game.players.map((player, index) => ({
            playerNumber: index + 1,
            name: player.name,
            score: player.score
        })),
        direction: game.direction,
        timeLeft: game.timeLeft,
        winner: game.winner,
        winnerPlayerNumber: game.winnerPlayerNumber
    };
}

function sendGameState() {
    io.emit('gameState', getPublicGame());
}

function stopGameTimer() {
    if (gameTimer) {
        clearInterval(gameTimer);
        gameTimer = null;
    }
}

function startGame() {
    if (game.players.length !== 2) {
        return;
    }

    stopGameTimer();
    game.phase = 'playing';
    game.timeLeft = GAME_LENGTH;
    game.direction = randomDirection();
    game.winner = null;
    game.winnerPlayerNumber = null;

    game.players.forEach((player) => {
        player.score = 0;
        player.lastActionAt = 0;
    });

    sendGameState();

    let secondsPlayed = 0;
    gameTimer = setInterval(() => {
        if (game.phase !== 'playing') {
            stopGameTimer();
            return;
        }

        game.timeLeft -= 1;
        secondsPlayed += 1;

        if (game.timeLeft <= 0) {
            game.timeLeft = 0;
            game.phase = 'gameOver';

            if (game.players[0].score > game.players[1].score) {
                game.winner = game.players[0].name;
                game.winnerPlayerNumber = 1;
            } else if (game.players[1].score > game.players[0].score) {
                game.winner = game.players[1].name;
                game.winnerPlayerNumber = 2;
            } else {
                game.winner = 'It is a tie!';
            }

            saveGameScores();

            stopGameTimer();
            sendGameState();
            return;
        }

        if (secondsPlayed % 2 === 0) {
            game.direction = randomDirection();
        }

        sendGameState();
    }, 1000);
}

function rejectAction(socket, message) {
    socket.emit('actionRejected', { message: message });
}

function saveGameScores() {
    const sql = 'INSERT INTO scores (name, score) VALUES (?, ?)';

    game.players.forEach((player) => {
        if (player.score > 0) {
            db.run(sql, [player.name, player.score], (err) => {
                if (err) {
                    console.log('Database error:', err.message);
                    return;
                }

                console.log(`Saved score for ${player.name}: ${player.score}`);
            });
        }
    });
}

io.on('connection', (socket) => {
    socket.emit('gameState', getPublicGame());

    socket.on('joinGame', (data) => {
        if (!data || typeof data.name !== 'string') {
            socket.emit('joinRejected', { message: 'Enter a name to join.' });
            return;
        }

        const name = data.name.trim();
        if (!name || name.length > 20) {
            socket.emit('joinRejected', { message: 'Your name must be 1 to 20 characters.' });
            return;
        }

        const existingPlayer = game.players.find((player) => player.socketId === socket.id);
        if (existingPlayer) {
            socket.emit('playerAssigned', {
                playerNumber: game.players.indexOf(existingPlayer) + 1
            });
            sendGameState();
            return;
        }

        if (game.phase !== 'waiting' || game.players.length >= 2) {
            socket.emit('joinRejected', { message: 'The game already has two players.' });
            return;
        }

        game.players.push({
            socketId: socket.id,
            name: name,
            score: 0,
            lastActionAt: 0
        });

        socket.emit('playerAssigned', {
            playerNumber: game.players.length
        });
        sendGameState();

        if (game.players.length === 2) {
            startGame();
        }
    });

    socket.on('playerInput', (data) => {
        const player = game.players.find((item) => item.socketId === socket.id);

        if (!player) {
            rejectAction(socket, 'Join the game before playing.');
            return;
        }

        if (game.phase !== 'playing') {
            rejectAction(socket, 'The game is not in progress.');
            return;
        }

        if (!data || typeof data.direction !== 'string' || !DIRECTIONS.includes(data.direction)) {
            rejectAction(socket, 'That direction is not valid.');
            return;
        }

        // const now = Date.now();
        // if (now - player.lastActionAt < 150) {
        //     rejectAction(socket, 'Wait a moment before trying again.');
        //     return;
        // }
        player.lastActionAt = now;

        const correct = data.direction === game.direction;
        if (correct) {
            player.score += 1;
            sendGameState();
        }

        socket.emit('actionResult', { correct: correct });
    });

    socket.on('resetGame', () => {
        const isPlayer = game.players.some((player) => player.socketId === socket.id);

        if (!isPlayer || game.phase !== 'gameOver' || game.players.length !== 2) {
            rejectAction(socket, 'A new round can only start after the game ends.');
            return;
        }

        startGame();
        io.emit('gameReset', getPublicGame());
    });

    socket.on('disconnect', () => {
        const playerIndex = game.players.findIndex((player) => player.socketId === socket.id);
        if (playerIndex === -1) {
            return;
        }

        const leftPlayer = game.players[playerIndex];
        game.players.splice(playerIndex, 1);
        stopGameTimer();

        game.phase = 'waiting';
        game.timeLeft = GAME_LENGTH;
        game.direction = randomDirection();
        game.winner = null;
        game.winnerPlayerNumber = null;
        game.players.forEach((player) => {
            player.score = 0;
        });

        sendGameState();
        io.emit('playerLeft', { name: leftPlayer.name });
    });
});

server.listen(PORT, '0.0.0.0', () => {
    console.log(`Server active on port: ${PORT}`);
});
