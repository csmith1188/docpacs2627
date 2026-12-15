const socket = io();

const statusEl = document.getElementById('connection-status');
const roomForm = document.getElementById('room-form');
const roomSelect = document.getElementById('room-select');
const roomButton = document.getElementById('room-button');
const currentRoomEl = document.getElementById('current-room');
const userList = document.getElementById('user-list');
const messageList = document.getElementById('message-list');
const messageForm = document.getElementById('message-form');
const messageInput = document.getElementById('message-input');
const sendButton = document.getElementById('send-button');
const errorEl = document.getElementById('chat-error');

const MAX_MESSAGE_LENGTH = 500;

let currentRoom = null;

function setStatus(text, online) {
    statusEl.textContent = text;
    statusEl.classList.toggle('online', online);
    statusEl.classList.toggle('offline', !online);
}

function showError(text) {
    errorEl.textContent = text;
    errorEl.hidden = false;
}

function clearError() {
    errorEl.textContent = '';
    errorEl.hidden = true;
}

function clearChildren(element) {
    while (element.firstChild) {
        element.removeChild(element.firstChild);
    }
}

function updateMessageControls() {
    const canSend = socket.connected && currentRoom !== null;
    messageInput.disabled = !canSend;
    sendButton.disabled = !canSend;
    roomButton.disabled = !socket.connected;
    messageInput.placeholder = canSend ? `Message #${currentRoom}` : 'Join a room to chat';
}

function resetRoomState() {
    currentRoom = null;
    currentRoomEl.textContent = 'No room joined';
    clearChildren(userList);
    updateMessageControls();
}

socket.on('connect', () => {
    setStatus('Connected', true);
    clearError();
    resetRoomState();
    roomButton.textContent = 'Join Room';
});

socket.on('disconnect', () => {
    setStatus('Disconnected - live connection lost', false);
    resetRoomState();
});

socket.on('connect_error', (err) => {
    if (err && err.message === 'unauthorized') {
        setStatus('Not logged in', false);
        showError('Your session is not valid. Sending you to the login page...');
        socket.disconnect();
        setTimeout(() => { window.location.href = '/login'; }, 2000);
    } else {
        setStatus('Reconnecting...', false);
    }
    updateMessageControls();
});

roomForm.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!socket.connected) {
        showError('Not connected. Wait for the connection to return.');
        return;
    }
    socket.emit('joinRoom', roomSelect.value);
});

socket.on('roomJoined', (data) => {
    clearError();
    if (data.room !== currentRoom) {
        currentRoom = data.room;
        currentRoomEl.textContent = currentRoom;
        clearChildren(messageList);
    }
    roomSelect.value = currentRoom;
    roomButton.textContent = 'Switch Room';
    updateMessageControls();
    messageInput.focus();
});

socket.on('roomError', (text) => {
    showError(String(text));
    if (currentRoom) roomSelect.value = currentRoom;
});

socket.on('roomUserList', (data) => {
    if (!data || data.room !== currentRoom || !Array.isArray(data.users)) return;

    clearChildren(userList);
    data.users.forEach((name) => {
        const item = document.createElement('li');
        item.textContent = name;
        userList.appendChild(item);
    });
});

messageForm.addEventListener('submit', (event) => {
    event.preventDefault();

    const text = messageInput.value.trim();

    if (!socket.connected) {
        showError('Not connected. Your message was not sent.');
        return;
    }
    if (!currentRoom) {
        showError('Join a room before sending messages.');
        return;
    }
    if (text.length === 0) {
        return;
    }
    if (text.length > MAX_MESSAGE_LENGTH) {
        showError(`Messages can be at most ${MAX_MESSAGE_LENGTH} characters.`);
        return;
    }

    clearError();
    socket.emit('chatMessage', text);
    messageInput.value = '';
});

socket.on('newMessage', (message) => {
    if (!message || message.room !== currentRoom) return;

    const item = document.createElement('li');
    item.className = 'message';

    const nameEl = document.createElement('span');
    nameEl.className = 'message-user';
    nameEl.textContent = `${message.username}: `;

    const textEl = document.createElement('span');
    textEl.className = 'message-text';
    textEl.textContent = message.text;

    item.appendChild(nameEl);
    item.appendChild(textEl);
    messageList.appendChild(item);
    messageList.scrollTop = messageList.scrollHeight;
});

socket.on('chatError', (text) => {
    showError(String(text));
});

resetRoomState();
