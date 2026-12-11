const socket = io();

const statusEl = document.getElementById("status");
const errorEl = document.getElementById("error");
const roomForm = document.getElementById("room-form");
const roomSelect = document.getElementById("room-select");
const currentRoomEl = document.getElementById("current-room");
const messagesList = document.getElementById("messages");
const messageForm = document.getElementById("message-form");
const messageInput = document.getElementById("message-input");
const sendButton = document.getElementById("send-button");
const userList = document.getElementById("user-list");

let currentRoom = null;

function showError(text) {
    errorEl.textContent = text;
}

function updateMessageControls() {
    const canSend = socket.connected && currentRoom !== null;
    messageInput.disabled = !canSend;
    sendButton.disabled = !canSend;
}

function resetRoom() {
    currentRoom = null;
    currentRoomEl.textContent = "None";
    userList.replaceChildren();
    updateMessageControls();
}

socket.on("connect", () => {
    statusEl.textContent = "Connected";
    showError("");
    resetRoom();
});

socket.on("disconnect", () => {
    statusEl.textContent = "Disconnected - trying to reconnect...";
    updateMessageControls();
});

socket.on("connect_error", (err) => {
    statusEl.textContent = "Not connected";
    if (err.message === "unauthorized") {
        showError("Your session is not valid. Please log in again.");
    }
});

roomForm.addEventListener("submit", (event) => {
    event.preventDefault();

    if (!socket.connected) {
        showError("You are not connected.");
        return;
    }

    socket.emit("joinRoom", roomSelect.value, (response) => {
        if (!response.ok) {
            showError(response.error)
            return;
        }

        if (response.room !== currentRoom) {
            messagesList.replaceChildren()
        }
        currentRoom = response.room;
        currentRoomEl.textContent = currentRoom
        showError("")
        updateMessageControls()
    })
})

messageForm.addEventListener("submit", (event) => {
    event.preventDefault();

    const text = messageInput.value.trim();
    if (!socket.connected || currentRoom === null || text === "") return;

    socket.emit("chatMessage", text);
    messageInput.value = "";
    messageInput.focus();
})

socket.on("newMessage", (message) => {
    if (message.room !== currentRoom) return;

    const item = document.createElement("li");
    const nameEl = document.createElement("strong");
    const textEl = document.createElement("span");

    nameEl.textContent = `${message.username}: `;
    textEl.textContent = message.text;

    item.append(nameEl, textEl);
    messagesList.append(item);
    messagesList.scrollTop = messagesList.scrollHeight;
});

socket.on("roomUserList", (data) => {
    if (data.room !== currentRoom) return;

    userList.replaceChildren();
    data.users.forEach((name) => {
        const li = document.createElement("li");
        li.textContent = name;
        userList.append(li);
    });
});

socket.on("chatError", (text) => {
    showError(text);
});
