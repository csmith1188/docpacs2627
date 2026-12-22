const socket = io();

const connectionEl = document.getElementById('connection-status');
const identityEl = document.getElementById('identity');
const playerCountEl = document.getElementById('player-count');
const spectatorCountEl = document.getElementById('spectator-count');
const statusEl = document.getElementById('status');
const messageEl = document.getElementById('message');
const joinButton = document.getElementById('join-button');
const readyButton = document.getElementById('ready-button');
const resetButton = document.getElementById('reset-button');
const roundEl = document.getElementById('round');
const myPickEl = document.getElementById('my-pick');
const lastRoundEl = document.getElementById('last-round');
const choiceButtons = document.querySelectorAll('.choice');

let mySeat = null;
let myPick = null;
let state = null;

function capitalize(word) {
    return word.charAt(0).toUpperCase() + word.slice(1);
}

function showMessage(text, isError) {
    messageEl.textContent = text;
    messageEl.classList.toggle('error', isError);
    messageEl.hidden = false;
}

function seatInfo(seat) {
    const notes = [];
    if (!state.players[seat]) notes.push('empty seat');
    if (seat === mySeat) notes.push('you');
    if (state.phase === 'ready' && state.players[seat]) notes.push(state.ready[seat] ? 'ready' : 'not ready');
    if (state.phase === 'playing' && state.picked[seat]) notes.push('picked');
    if (state.phase === 'over' && state.resetVotes[seat]) notes.push('wants a new match');
    return notes.length ? `(${notes.join(', ')})` : '';
}

function statusText() {
    const s = state;
    if (s.phase === 'waiting') {
        return `Waiting for players. ${s.playerCount} of 2 have joined.`;
    }
    if (s.phase === 'ready') {
        if (mySeat && !s.ready[mySeat]) return 'Both players are here. Press Ready to start.';
        return 'Both players are here. Waiting for both players to press Ready.';
    }
    if (s.phase === 'playing') {
        if (mySeat === s.turn) return `Round ${s.round}. Your turn to pick.`;
        if (mySeat) return `Round ${s.round}. Waiting for Player ${s.turn} to pick.`;
        return `Round ${s.round}. Player ${s.turn}'s turn to pick.`;
    }
    if (s.phase === 'over') {
        const how = s.endReason === 'forfeit' ? ' because the other player left' : '';
        let text = `Game over. Player ${s.winner} wins${how}.`;
        if (mySeat === s.winner) text += ' You won!';
        else if (mySeat) text += ' You lost.';
        if (mySeat) text += ' Press Play Again for a new match.';
        return text;
    }
    return '';
}

function render() {
    if (!state) return;

    identityEl.textContent = mySeat ? `Player ${mySeat}` : 'Not in the game (watching)';
    playerCountEl.textContent = state.playerCount;
    spectatorCountEl.textContent = state.spectators;
    statusEl.textContent = statusText();
    roundEl.textContent = state.round;

    [1, 2].forEach((seat) => {
        document.getElementById(`score-${seat}`).textContent = state.scores[seat];
        document.getElementById(`info-${seat}`).textContent = seatInfo(seat);
    });

    const openSeat = !state.players[1] || !state.players[2];
    joinButton.hidden = Boolean(mySeat);
    joinButton.disabled = !openSeat || !socket.connected;
    readyButton.hidden = !(mySeat && state.phase === 'ready');
    readyButton.disabled = Boolean(mySeat && state.ready[mySeat]);
    resetButton.hidden = !(mySeat && state.phase === 'over');
    resetButton.disabled = Boolean(mySeat && state.resetVotes[mySeat]);

    const canPick = mySeat && state.phase === 'playing' && state.turn === mySeat && !state.picked[mySeat];
    choiceButtons.forEach((button) => { button.disabled = !canPick; });

    if (state.phase !== 'playing' || !state.picked[mySeat]) myPick = null;
    myPickEl.textContent = myPick ? `You picked ${myPick}. It stays hidden until the round ends.` : '';

    const last = state.lastRound;
    if (last) {
        const result = last.winner ? `Player ${last.winner} won the round.` : 'The round was a tie.';
        lastRoundEl.textContent = `Round ${last.round}: Player 1 picked ${last.choices[1]}, Player 2 picked ${last.choices[2]}. ${result}`;
    } else {
        lastRoundEl.textContent = 'No rounds played yet.';
    }
}

socket.on('connect', () => {
    connectionEl.textContent = 'Connected';
    render();
});

socket.on('disconnect', () => {
    connectionEl.textContent = 'Disconnected';
    mySeat = null;
    myPick = null;
    choiceButtons.forEach((button) => { button.disabled = true; });
    joinButton.disabled = true;
    readyButton.hidden = true;
    resetButton.hidden = true;
});

socket.on('stateUpdate', (newState) => {
    state = newState;
    render();
});

socket.on('playerAssigned', (data) => {
    mySeat = data.seat;
    showMessage(`You joined as Player ${mySeat}.`, false);
    render();
});

socket.on('playerJoined', (data) => {
    if (data.seat !== mySeat) showMessage(`Player ${data.seat} joined.`, false);
});

socket.on('gameStarted', () => {
    showMessage('The match has started.', false);
});

socket.on('choiceAccepted', (data) => {
    myPick = capitalize(data.choice);
});

socket.on('actionRejected', (text) => {
    showMessage(String(text), true);
});

socket.on('gameOver', (data) => {
    showMessage(`Game over. Player ${data.winner} wins.`, false);
});

socket.on('gameReset', () => {
    showMessage('The game has been reset. Scores are back to 0.', false);
});

socket.on('playerLeft', (data) => {
    showMessage(`Player ${data.seat} left the game.`, false);
});

joinButton.addEventListener('click', () => socket.emit('joinGame'));
readyButton.addEventListener('click', () => socket.emit('playerReady'));
resetButton.addEventListener('click', () => socket.emit('resetGame'));
choiceButtons.forEach((button) => {
    button.addEventListener('click', () => {
        socket.emit('playerAction', { choice: button.dataset.choice });
    });
});
