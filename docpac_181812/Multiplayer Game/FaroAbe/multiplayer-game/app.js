const http = require('http');
const path = require('path');
const express = require('express');
const { Server } = require('socket.io');

const PORT = process.env.PORT || 3000;
const CHOICES = ['rock', 'paper', 'scissors'];
const WINS_NEEDED = 3;
const BEATS = { rock: 'scissors', paper: 'rock', scissors: 'paper' };

const app = express();
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use('/public', express.static(path.join(__dirname, 'public')));

app.get('/', (req, res) => {
    res.render('game', { winsNeeded: WINS_NEEDED });
});

app.use((req, res) => {
    res.status(404).send('Not found');
});

const server = http.createServer(app);
const io = new Server(server);

const game = {
    phase: 'waiting',
    players: { 1: null, 2: null },
    ready: { 1: false, 2: false },
    scores: { 1: 0, 2: 0 },
    choices: { 1: null, 2: null },
    round: 1,
    turn: null,
    lastRound: null,
    winner: null,
    endReason: null,
    resetVotes: { 1: false, 2: false }
};

function otherSeat(seat) {
    return seat === 1 ? 2 : 1;
}

function firstPicker(round) {
    return round % 2 === 1 ? 1 : 2;
}

function seatOf(socketId) {
    if (game.players[1] === socketId) return 1;
    if (game.players[2] === socketId) return 2;
    return null;
}

function playerCount() {
    return (game.players[1] ? 1 : 0) + (game.players[2] ? 1 : 0);
}

function clearMatch() {
    game.ready = { 1: false, 2: false };
    game.scores = { 1: 0, 2: 0 };
    game.choices = { 1: null, 2: null };
    game.round = 1;
    game.turn = null;
    game.lastRound = null;
    game.winner = null;
    game.endReason = null;
    game.resetVotes = { 1: false, 2: false };
    game.phase = playerCount() === 2 ? 'ready' : 'waiting';
}

function publicState() {
    return {
        phase: game.phase,
        players: { 1: Boolean(game.players[1]), 2: Boolean(game.players[2]) },
        playerCount: playerCount(),
        ready: { ...game.ready },
        scores: { ...game.scores },
        picked: { 1: game.choices[1] !== null, 2: game.choices[2] !== null },
        round: game.round,
        turn: game.turn,
        lastRound: game.lastRound,
        winner: game.winner,
        endReason: game.endReason,
        resetVotes: { ...game.resetVotes },
        winsNeeded: WINS_NEEDED,
        spectators: Math.max(0, io.of('/').sockets.size - playerCount())
    };
}

function broadcastState() {
    io.emit('stateUpdate', publicState());
}

function reject(socket, message) {
    socket.emit('actionRejected', message);
}

function startMatch() {
    game.phase = 'playing';
    game.round = 1;
    game.turn = firstPicker(1);
    io.emit('gameStarted', { turn: game.turn });
    broadcastState();
}

function finishRound() {
    const c1 = game.choices[1];
    const c2 = game.choices[2];
    let roundWinner = null;
    if (BEATS[c1] === c2) roundWinner = 1;
    else if (BEATS[c2] === c1) roundWinner = 2;

    if (roundWinner) game.scores[roundWinner] += 1;
    game.lastRound = { round: game.round, choices: { 1: c1, 2: c2 }, winner: roundWinner };
    game.choices = { 1: null, 2: null };

    if (roundWinner && game.scores[roundWinner] >= WINS_NEEDED) {
        game.phase = 'over';
        game.turn = null;
        game.winner = roundWinner;
        game.endReason = 'score';
        io.emit('gameOver', { winner: game.winner, reason: game.endReason });
        return;
    }

    game.round += 1;
    game.turn = firstPicker(game.round);
}

function handleJoin(socket) {
    if (seatOf(socket.id)) {
        reject(socket, 'You are already in the game.');
        return;
    }
    let seat = null;
    if (!game.players[1]) seat = 1;
    else if (!game.players[2]) seat = 2;
    if (!seat) {
        reject(socket, 'The game is full. You are watching.');
        return;
    }

    game.players[seat] = socket.id;
    socket.emit('playerAssigned', { seat });
    io.emit('playerJoined', { seat });
    if (game.phase === 'waiting' && playerCount() === 2) game.phase = 'ready';
    broadcastState();
}

function handleReady(socket) {
    const seat = seatOf(socket.id);
    if (!seat) return reject(socket, 'Only players can ready up.');
    if (game.phase !== 'ready') return reject(socket, 'The game is not waiting for ready players.');
    if (game.ready[seat]) return reject(socket, 'You are already ready.');

    game.ready[seat] = true;
    if (game.ready[1] && game.ready[2]) {
        startMatch();
        return;
    }
    broadcastState();
}

function handleAction(socket, data) {
    const seat = seatOf(socket.id);
    if (!seat) return reject(socket, 'You are not a player in this game.');
    if (game.phase === 'over') return reject(socket, 'The game is over. Start a new match first.');
    if (game.phase !== 'playing') return reject(socket, 'The game has not started yet.');
    if (!data || typeof data !== 'object' || typeof data.choice !== 'string') {
        return reject(socket, 'Send a choice of rock, paper, or scissors.');
    }
    if (!CHOICES.includes(data.choice)) return reject(socket, 'That is not a valid choice.');
    if (game.choices[seat] !== null) return reject(socket, 'You already picked this round.');
    if (game.turn !== seat) return reject(socket, `It is Player ${game.turn}'s turn.`);

    game.choices[seat] = data.choice;
    socket.emit('choiceAccepted', { choice: data.choice, round: game.round });

    if (game.choices[otherSeat(seat)] === null) {
        game.turn = otherSeat(seat);
    } else {
        finishRound();
    }
    broadcastState();
}

function handleReset(socket) {
    const seat = seatOf(socket.id);
    if (!seat) return reject(socket, 'Only players can reset the game.');
    if (game.phase !== 'over') return reject(socket, 'The game can only be reset after it ends.');
    if (game.resetVotes[seat]) return reject(socket, 'You already asked for a new match.');

    game.resetVotes[seat] = true;
    const stillNeeded = [1, 2].filter((s) => game.players[s] && !game.resetVotes[s]);
    if (stillNeeded.length === 0) {
        clearMatch();
        io.emit('gameReset', { phase: game.phase });
    }
    broadcastState();
}

function handleDisconnect(socket) {
    const seat = seatOf(socket.id);
    if (!seat) {
        broadcastState();
        return;
    }

    game.players[seat] = null;
    io.emit('playerLeft', { seat, phase: game.phase });

    if (game.phase === 'playing') {
        const remaining = otherSeat(seat);
        game.phase = 'over';
        game.turn = null;
        game.choices = { 1: null, 2: null };
        game.winner = remaining;
        game.endReason = 'forfeit';
        game.resetVotes = { 1: false, 2: false };
        io.emit('gameOver', { winner: game.winner, reason: game.endReason });
    } else if (game.phase === 'over') {
        game.resetVotes[seat] = false;
        if (playerCount() === 0) clearMatch();
    } else {
        clearMatch();
    }
    broadcastState();
}

function safe(handler) {
    return (...args) => {
        try {
            handler(...args);
        } catch (err) {
            console.error('Event error:', err.message);
        }
    };
}

io.on('connection', (socket) => {
    console.log(`Connected: ${socket.id}`);
    broadcastState();

    socket.on('joinGame', safe(() => handleJoin(socket)));
    socket.on('playerReady', safe(() => handleReady(socket)));
    socket.on('playerAction', safe((data) => handleAction(socket, data)));
    socket.on('resetGame', safe(() => handleReset(socket)));
    socket.on('disconnect', safe(() => {
        console.log(`Disconnected: ${socket.id}`);
        handleDisconnect(socket);
    }));
});

server.listen(PORT, () => {
    console.log(`Rock paper scissors running at http://localhost:${PORT}`);
});
