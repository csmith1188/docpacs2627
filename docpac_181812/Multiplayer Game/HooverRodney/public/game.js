const socket = io();

const directions = ['up', 'right', 'down', 'left'];
const directionColors = ['#38bdf8', '#fbbf24', '#4ade80', '#a78bfa'];

const joinForm = document.getElementById('joinForm');
const nameInput = document.getElementById('nameInput');
const joinButton = document.getElementById('joinButton');
const connectionStatus = document.getElementById('connectionStatus');
const playerOne = document.getElementById('playerOne');
const playerTwo = document.getElementById('playerTwo');
const timerBox = document.getElementById('timerBox');
const directionBox = document.getElementById('directionBox');
const controllerStatus = document.getElementById('controllerStatus');
const message = document.getElementById('message');
const resetButton = document.getElementById('resetButton');

let gameState = null;
let playerName = '';
let playerNumber = null;
let controllerIndex = null;
let aWasPressedLastFrame = false;

function updatePlayerScore(element, player, number) {
    if (!player) {
        element.textContent = `Player ${number}: Waiting to join`;
        return;
    }

    element.textContent = `Player ${number} — ${player.name}: ${player.score}`;
}

function updateGame(state) {
    gameState = state;
    const firstPlayer = state.players.find((player) => player.playerNumber === 1);
    const secondPlayer = state.players.find((player) => player.playerNumber === 2);

    updatePlayerScore(playerOne, firstPlayer, 1);
    updatePlayerScore(playerTwo, secondPlayer, 2);
    timerBox.textContent = `Time: ${state.timeLeft}`;

    const directionIndex = directions.indexOf(state.direction);
    if (state.phase === 'playing' && directionIndex !== -1) {
        directionBox.textContent = state.direction.toUpperCase();
        directionBox.style.color = directionColors[directionIndex];
        directionBox.style.borderColor = directionColors[directionIndex];
    } else if (state.phase === 'waiting') {
        directionBox.textContent = 'WAITING';
        directionBox.style.color = '#8998ae';
        directionBox.style.borderColor = '#263750';
    } else {
        directionBox.textContent = 'TIME';
    }

    timerBox.style.color = state.timeLeft <= 5 && state.phase === 'playing'
        ? '#f87171'
        : '#fbbf24';

    resetButton.hidden = state.phase !== 'gameOver' || playerNumber === null;

    if (state.phase === 'waiting') {
        if (playerNumber !== null) {
            message.textContent = 'Waiting for another player to join.';
        } else {
            message.textContent = 'Enter your name and join the game.';
        }
    } else if (state.phase === 'playing') {
        message.textContent = `Match the direction shown! You are Player ${playerNumber || '—'}.`;
    } else if (state.phase === 'gameOver') {
        if (state.winnerPlayerNumber === playerNumber) {
            message.textContent = 'You win! Select Play Again to start another round.';
        } else if (state.winnerPlayerNumber) {
            message.textContent = `${state.winner} wins! Select Play Again to start another round.`;
        } else {
            message.textContent = 'It is a tie! Select Play Again to start another round.';
        }
    }
}

function sendPlayerInput(direction) {
    if (!gameState || gameState.phase !== 'playing') {
        return;
    }

    socket.emit('playerInput', { direction: direction });
}

joinForm.addEventListener('submit', (event) => {
    event.preventDefault();

    const enteredName = nameInput.value.trim();
    if (!enteredName) {
        message.textContent = 'Enter your name before joining.';
        return;
    }

    playerName = enteredName;
    joinButton.disabled = true;
    nameInput.disabled = true;
    socket.emit('joinGame', { name: playerName });
});

resetButton.addEventListener('click', () => {
    socket.emit('resetGame');
});

socket.on('connect', () => {
    connectionStatus.textContent = 'Connected to the game server';
    connectionStatus.style.color = '#4ade80';

    if (playerName && playerNumber === null) {
        joinButton.disabled = true;
        nameInput.disabled = true;
        socket.emit('joinGame', { name: playerName });
    } else if (playerNumber === null) {
        joinButton.disabled = false;
        nameInput.disabled = false;
    }
});

socket.on('disconnect', () => {
    connectionStatus.textContent = 'Disconnected from the game server';
    connectionStatus.style.color = '#f87171';
    playerNumber = null;
    gameState = null;
    joinButton.disabled = false;
    nameInput.disabled = false;
    resetButton.hidden = true;
    message.textContent = 'Connection lost. Reconnecting...';
});

socket.on('playerAssigned', (data) => {
    playerNumber = data.playerNumber;
    joinButton.disabled = true;
    nameInput.disabled = true;
});

socket.on('joinRejected', (data) => {
    playerNumber = null;
    joinButton.disabled = false;
    nameInput.disabled = false;
    message.textContent = data.message;
});

socket.on('gameState', updateGame);

socket.on('gameReset', (state) => {
    updateGame(state);
    message.textContent = 'New round started!';
});

socket.on('playerLeft', (data) => {
    message.textContent = `${data.name} left. Waiting for another player.`;
});

socket.on('actionRejected', (data) => {
    message.textContent = data.message;
});

socket.on('actionResult', (data) => {
    message.textContent = data.correct ? 'Correct direction!' : 'Not quite—try the direction shown.';
});

window.addEventListener('keydown', (event) => {
    if (event.repeat || event.target === nameInput || !gameState || gameState.phase !== 'playing') {
        return;
    }

    const keyDirections = {
        ArrowUp: 'up',
        KeyW: 'up',
        ArrowRight: 'right',
        KeyD: 'right',
        ArrowDown: 'down',
        KeyS: 'down',
        ArrowLeft: 'left',
        KeyA: 'left'
    };

    const direction = keyDirections[event.code];
    if (direction) {
        event.preventDefault();
        sendPlayerInput(direction);
    }
});

function getControllerDirection(horizontal, vertical) {
    if (Math.abs(horizontal) > Math.abs(vertical)) {
        if (horizontal > 0.5) return 'right';
        if (horizontal < -0.5) return 'left';
    } else {
        if (vertical > 0.5) return 'down';
        if (vertical < -0.5) return 'up';
    }

    return null;
}

function pollGamepad() {
    if (controllerIndex !== null && navigator.getGamepads) {
        const gamepad = navigator.getGamepads()[controllerIndex];

        if (gamepad) {
            const aIsPressed = gamepad.buttons[0].pressed;
            if (aIsPressed && !aWasPressedLastFrame && gameState && gameState.phase === 'playing') {
                const direction = getControllerDirection(gamepad.axes[0], gamepad.axes[1]);
                if (direction) {
                    sendPlayerInput(direction);
                }
            }
            aWasPressedLastFrame = aIsPressed;
        }
    }

    requestAnimationFrame(pollGamepad);
}

window.addEventListener('gamepadconnected', (event) => {
    controllerIndex = event.gamepad.index;
    aWasPressedLastFrame = false;
    controllerStatus.textContent = 'Controller connected. Press A and tilt the stick.';
    controllerStatus.style.color = '#4ade80';
});

window.addEventListener('gamepaddisconnected', (event) => {
    if (event.gamepad.index !== controllerIndex) {
        return;
    }

    controllerIndex = null;
    aWasPressedLastFrame = false;
    controllerStatus.textContent = 'Controller disconnected. Use the arrow keys or WASD.';
    controllerStatus.style.color = '#f87171';
});

window.addEventListener('load', () => {
    requestAnimationFrame(pollGamepad);
});
