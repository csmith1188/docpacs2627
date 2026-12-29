const socket = io();

const roomSelect = document.getElementById("roomSelect");
const joinButton = document.getElementById("joinButton");
const roomTitle = document.getElementById("roomTitle");

const messages = document.getElementById("messages");
const userList = document.getElementById("userList");

const messageForm = document.getElementById("messageForm");
const messageInput = document.getElementById("messageInput");
const sendButton = document.getElementById("sendButton");

const connectionStatus = document.getElementById("connectionStatus");
const errorMessage = document.getElementById("errorMessage");

let joinedRoom = null;

// Connect to the server
socket.on("connect", () => {
    connectionStatus.textContent = "Connected!";
    sendButton.disabled = true;

    // Rejoin the selected room after reconnecting
    socket.emit("joinRoom", roomSelect.value);
});

socket.on("disconnect", () => {
    connectionStatus.textContent = "Disconnected. Reconnecting...";
    sendButton.disabled = true;
    joinedRoom = null;
});

// Join a room
joinButton.addEventListener("click", () => {
    joinedRoom = null;
    sendButton.disabled = true;

    socket.emit("joinRoom", roomSelect.value);
});

// Server confirms room entry
socket.on("roomJoined", (roomName) => {
    joinedRoom = roomName;

    roomTitle.textContent = "Room: " + roomName;

    messages.replaceChildren();
    userList.replaceChildren();

    errorMessage.textContent = "";

    sendButton.disabled = false;
});

// Receive a new message
socket.on("newMessage", (data) => {
    if (data.room !== joinedRoom) return;

    const messageItem = document.createElement("li");

    messageItem.textContent =
        data.username + ": " + data.message;

    messages.appendChild(messageItem);
});

// Receive the room user list
socket.on("roomUserList", (users) => {
    userList.replaceChildren();

    users.forEach((username) => {
        const userItem = document.createElement("li");

        userItem.textContent = username;

        userList.appendChild(userItem);
    });
});

// Display server errors
socket.on("chatError", (message) => {
    errorMessage.textContent = message;
});

// Send a message
messageForm.addEventListener("submit", (event) => {
    event.preventDefault();

    if (!joinedRoom || !socket.connected) {
        errorMessage.textContent = "Join a room before sending messages.";
        return;
    }

    const message = messageInput.value.trim();

    if (!message) return;

    socket.emit("chatMessage", message);

    messageInput.value = "";
});