const socket = io();
const connectionStatus = document.querySelector('#connectionStatus');
const messageBox = document.querySelector('#message');
const messageBtn = document.querySelector('#messageBtn');
const roomJoinBtn = document.querySelector('#roomJoin');
const roomInput = document.querySelector('#rooms');

socket.on('connect', () => {
    connectionStatus.textContent = "Active";
    messageBox.disabled = false;
    messageBtn.disabled = false;
});

socket.on('disconnect', () => {
    connectionStatus.textContent = "Inactive";
    messageBox.disabled = true;
    messageBtn.disabled = true;
});

roomJoinBtn.addEventListener("click", (event) => {
    const roomToJoin = roomInput.value;
    socket.emit("joinRoom", roomToJoin);
});