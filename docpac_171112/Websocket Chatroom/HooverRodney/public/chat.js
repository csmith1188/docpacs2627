const socket = io();
const connectionStatus = document.querySelector('#connectionStatus');
const messageBox = document.querySelector('#message');
const messageBtn = document.querySelector('#messageBtn');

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