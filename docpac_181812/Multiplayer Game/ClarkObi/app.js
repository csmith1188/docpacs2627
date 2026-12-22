
const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
let readyPlayers = new Set();

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static("public"));

// Official game state (stored on the server)
let game = {
    phase: "waiting",
    players: [],
    round: 1,
    guesses: {},
    results: [],
    lastResult: null,
    winner: null
};

const MAX_PLAYERS = 2;
const TOTAL_ROUNDS = 3;

const validGuesses = ["heads", "tails", "middle"];

function resetGame() {
    game = {
        phase: "waiting",
        players: game.players.map(player => ({
            ...player,
            score: 0
        })),
        round: 1,
        guesses: {},
        results: [],
        lastResult: null,
        winner: null
    };
    readyPlayers.clear();
}

function sendState() {
    io.emit("stateUpdate", {
        phase: game.phase,
        players: game.players,
        round: game.round,
        results: game.results,
        lastResult: game.lastResult,
        winner: game.winner,
        submittedPlayers: Object.keys(game.guesses)
    });
}

function flipCoin() {
    const number = Math.floor(Math.random() * 100);

    if (number <= 48) return "heads";
    if (number <= 97) return "tails";
    return "middle";
}

function finishRound() {
    const result = flipCoin();

    const roundResult = {
        round: game.round,
        coin: result,
        guesses: {},
        points: {}
    };

    for (const player of game.players) {
        const guess = game.guesses[player.id];

        const correct = guess === result;

        roundResult.guesses[player.id] = {
            guess: guess,
            correct: correct
        };

        roundResult.points[player.id] = correct ? 1 : 0;

        if (correct) {
            player.score++;
        }
    }

    game.lastResult = roundResult;
    game.results.push(roundResult);
    game.guesses = {};

    if (game.round >= TOTAL_ROUNDS) {
        game.phase = "gameOver";

        const [player1, player2] = game.players;

        if (player1.score > player2.score) {
            game.winner = player1.id;
        } else if (player2.score > player1.score) {
            game.winner = player2.id;
        } else {
            game.winner = "tie";
        }
    } else {
        game.round++;
    }

    sendState();
}

io.on("connection", (socket) => {

    console.log("Player connected:", socket.id);

    socket.on("joinGame", (data) => {

        if (game.players.some(p => p.id === socket.id)) {
            socket.emit("playerAssigned", socket.id);
            return;
        }

        // Allow a replacement player after a match ends
        if (game.phase === "gameOver" && game.players.length < 2) {
            resetGame();
        }

        if (game.phase !== "waiting" || game.players.length >= MAX_PLAYERS) {
            socket.emit("actionRejected", "Game is full or unavailable.");
            return;
        }

        const name = typeof data?.name === "string"
            ? data.name.trim().slice(0, 16)
            : "";

        const player = {
            id: socket.id,
            name: name || `Player ${game.players.length + 1}`,
            score: 0
        };

        game.players.push(player);

        socket.emit("playerAssigned", socket.id);

        console.log(player.name, "joined");

        if (game.players.length === MAX_PLAYERS) {
            game.phase = "playing";
            console.log("Game started!");
        }

        sendState();
    });

    socket.on("submitGuess", (guess) => {

        // Check whether the game is accepting guesses
        if (game.phase !== "playing") {
            socket.emit("actionRejected", "The game is not accepting guesses.");
            return;
        }

        // Check player identity
        const player = game.players.find(p => p.id === socket.id);

        if (!player) {
            socket.emit("actionRejected", "You are not a player.");
            return;
        }

        // Validate guess
        if (typeof guess !== "string" || !validGuesses.includes(guess)) {
            socket.emit("actionRejected", "Invalid guess.");
            return;
        }

        // Prevent duplicate guesses
        if (game.guesses[socket.id]) {
            socket.emit("actionRejected", "You already guessed this round.");
            return;
        }

        game.guesses[socket.id] = guess;

        socket.emit("guessAccepted");

        sendState();

        // Both players must submit before the coin is flipped
        if (Object.keys(game.guesses).length === MAX_PLAYERS) {
            finishRound();
        }
        socket.on("resetGame", () => {

        if (game.phase !== "gameOver") return;

        if (!game.players.some(p => p.id === socket.id)) return;

        if (game.players.length !== 2) return;

        readyPlayers.add(socket.id);

        if (readyPlayers.size === 2) {

            resetGame();

            game.phase = "playing";

            sendState();

        }

        });
    });

    socket.on("disconnect", () => {

        const playerIndex = game.players.findIndex(
            p => p.id === socket.id
        );

        if (playerIndex === -1) return;

        const disconnectedPlayer = game.players[playerIndex];

        console.log(disconnectedPlayer.name, "disconnected");

        game.players.splice(playerIndex, 1);

        if (game.phase === "playing" && game.players.length === 1) {
            // Remaining player automatically wins
            game.phase = "gameOver";
            game.winner = game.players[0].id;
            game.guesses = {};
        } else if (game.players.length === 0) {
            resetGame();
        } else if (game.phase === "waiting") {
            game.guesses = {};
        }

        sendState();
    });
});

const PORT = process.env.PORT || 3000;

server.listen(PORT, () => {
    console.log(`Server running at http://localhost:${PORT}`);
});
