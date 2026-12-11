const socket = io();
const connectionStatus = document.querySelector("#connectionStatus");
const messageBox = document.querySelector("#message");
const messageBtn = document.querySelector("#messageBtn");
const roomInput = document.querySelector("#rooms");
const roomDisplay = document.querySelector("#currentRoom");
const errorMessage = document.querySelector("#error");
const roomForm = document.querySelector("#roomForm");

socket.on("connect", () => {
    connectionStatus.textContent = "Active";
    messageBox.disabled = false;
    messageBtn.disabled = false;
});

socket.on("disconnect", () => {
    connectionStatus.textContent = "Inactive";
    messageBox.disabled = true;
    messageBtn.disabled = true;
});

socket.on("roomJoined", roomToJoin => {
    roomDisplay.textContent = roomToJoin;
    errorMessage.textContent = "";
});

socket.on("roomError", errMessage => {
    errorMessage.textContent = errMessage;
});

roomForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const roomToJoin = roomInput.value;
    socket.emit("joinRoom", roomToJoin);
});