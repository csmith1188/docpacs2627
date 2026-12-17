const socket = io();
const connectionStatus = document.querySelector("#connectionStatus");
const messageBox = document.querySelector("#message");
const messageBtn = document.querySelector("#messageBtn");
const roomInput = document.querySelector("#rooms");
const roomDisplay = document.querySelector("#currentRoom");
const errorMessage = document.querySelector("#error");
const roomForm = document.querySelector("#roomForm");
const messageForm = document.querySelector('#messageForm');
const messageList = document.querySelector('#messageList');
const userList = document.querySelector('#userList');

let currentRoom;

function updateUI() {
    if (socket.connected === false) {
        connectionStatus.textContent = "Inactive";
        roomDisplay.textContent = "No Room Active";
    } else {
        connectionStatus.textContent = "Active";
    }
    messageBox.disabled = true;
    messageBtn.disabled = true;
}

socket.on("connect", () => {
    updateUI();
});

socket.on("disconnect", () => {
    currentRoom = undefined;
    messageList.replaceChildren();
    updateUI();
});

socket.on("roomJoined", roomToJoin => {
    roomDisplay.textContent = roomToJoin;
    errorMessage.textContent = "";
    currentRoom = roomToJoin;
    messageList.replaceChildren();
    messageBox.disabled = false;
    messageBtn.disabled = false;
});

socket.on("roomError", errMessage => {
    errorMessage.textContent = errMessage;
});

socket.on("newMessage", message => {
    const messageContainer = document.createElement("li");
    const username = document.createElement("span");
    const messageText = document.createElement("span");
    username.textContent = message.username + ": ";
    messageText.textContent = message.text;
    messageContainer.append(username);
    messageContainer.append(messageText);
    messageList.append(messageContainer);
});

socket.on("roomUserList", users => {
    userList.replaceChildren();
    users.forEach(user => {
        const userListItem = document.createElement("li");
        userListItem.textContent = user;
        userList.append(userListItem);
    });
});

roomForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const roomToJoin = roomInput.value;
    socket.emit("joinRoom", roomToJoin);
});

messageForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const message = messageBox.value?.trim();
    if (socket.connected === true && currentRoom && message !== "") {
        socket.emit("chatMessage", message);
        messageForm.reset();
    }
});