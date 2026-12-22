
const socket = io();

let myPlayerId = null;
let currentState = null;

const lobby = document.getElementById("lobby");
const gameScreen = document.getElementById("game");

const joinButton = document.getElementById("joinButton");
const resetButton = document.getElementById("resetButton");

const status = document.getElementById("status");
const roundDisplay = document.getElementById("round");
const playersDisplay = document.getElementById("players");
const scoresDisplay = document.getElementById("scores");
const guessStatus = document.getElementById("guessStatus");
const resultDisplay = document.getElementById("result");
const finalResult = document.getElementById("finalResult");
const history = document.getElementById("history");

const guessButtons = document.querySelectorAll(".guess");

// Join the game
joinButton.addEventListener("click", () => {

    const name = document.getElementById("playerName").value.trim();

    socket.emit("joinGame", { name });

    joinButton.disabled = true;
    status.textContent = "Joining game...";

});

// Identify this browser's player
socket.on("playerAssigned", (id) => {

    myPlayerId = id;

    lobby.hidden = true;
    gameScreen.hidden = false;

});

// Receive official game state
socket.on("stateUpdate", (state) => {

    currentState = state;

    updateInterface();

});

// Submit a guess
guessButtons.forEach(button => {

    button.addEventListener("click", () => {

        if (!currentState || currentState.phase !== "playing") {
            return;
        }

        if (currentState.submittedPlayers.includes(myPlayerId)) {
            return;
        }

        const guess = button.dataset.guess;

        socket.emit("submitGuess", guess);

    });

});

// Server confirms guess received
socket.on("guessAccepted", () => {

    guessStatus.textContent = "Guess submitted! Waiting for your opponent...";

});

// Server rejects invalid actions
socket.on("actionRejected", (message) => {

    guessStatus.textContent = message;

});

// Request a rematch
resetButton.addEventListener("click", () => {

    socket.emit("resetGame");

    resetButton.disabled = true;
    finalResult.textContent = "Waiting for your opponent to agree...";

});

function updateInterface() {

    if (!currentState) return;

    const state = currentState;

    // Player information
    playersDisplay.textContent =
        state.players.map(player => player.name).join(" vs ");

    // Scores
    scoresDisplay.textContent = state.players.map(player =>
        `${player.name}: ${player.score} points`
    ).join(" | ");

    // Round information
    roundDisplay.textContent =
        `Round: ${Math.min(state.round, 3)} / 3`;

    // Waiting for opponent
    if (state.phase === "waiting") {

        status.textContent = "Waiting for another player...";

        guessStatus.textContent = "Waiting for opponent.";

        setGuessButtons(false);

        return;
    }

    // Game is active
    if (state.phase === "playing") {

        finalResult.textContent = "";

        resetButton.hidden = true;
        resetButton.disabled = false;

        const alreadyGuessed =
            state.submittedPlayers.includes(myPlayerId);

        setGuessButtons(!alreadyGuessed);

        if (alreadyGuessed) {
            guessStatus.textContent =
                "Guess submitted! Waiting for your opponent...";
        } else {
            guessStatus.textContent = "Choose your guess!";
        }

    }

    // Display the latest coin result
    if (state.lastResult) {

        const last = state.lastResult;

        resultDisplay.textContent =
            `Round ${last.round}: ${last.coin.toUpperCase()}!`;

    }

    // Display round history
    history.replaceChildren();

    state.results.forEach(round => {

        const line = document.createElement("p");

        line.textContent =
            `Round ${round.round}: ${round.coin.toUpperCase()}`;

        history.appendChild(line);

    });

    // Game over
    if (state.phase === "gameOver") {

        setGuessButtons(false);

        guessStatus.textContent = "Game finished!";

        resetButton.hidden = state.players.length !== 2;

        resetButton.disabled = false;

        if (state.winner === "tie") {

            finalResult.textContent = "It's a tie!";

        } else {

            const winner = state.players.find(
                player => player.id === state.winner
            );

            finalResult.textContent = winner
                ? `${winner.name} wins!`
                : "Your opponent disconnected. You win!";
        }

    }

}

function setGuessButtons(enabled) {

    guessButtons.forEach(button => {
        button.disabled = !enabled;
    });

}
