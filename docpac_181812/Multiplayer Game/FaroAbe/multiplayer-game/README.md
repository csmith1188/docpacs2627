Rock Paper Scissors

2 player rock paper scissors over socket.io. Turn based. First to 3 round wins.

Rules: rock beats scissors, scissors beats paper, paper beats rock. Same pick is a tie. Player 1 picks first on odd rounds, Player 2 on even rounds. Your pick is hidden from the other player until both are in.

Players: exactly 2. Anyone else who opens the page just watches. Players are tracked by socket id in seat 1 or 2.

Install: npm install
Start: npm start, then open http://localhost:3000 in two browsers

Controls: Join Game, Ready, Rock/Paper/Scissors, Play Again

Server state: phase, players, ready, scores, choices, round, turn, lastRound, winner, endReason, resetVotes. Picks are never sent to the browsers, only whether someone picked.

Phases: waiting -> ready -> playing -> over -> back to ready

Events (details in multiplayer-events.txt):
client to server: joinGame, playerReady, playerAction, resetGame
server to client: stateUpdate, playerAssigned, playerJoined, gameStarted, choiceAccepted, actionRejected, gameOver, gameReset, playerLeft

Game over: someone gets 3 wins, or a player leaves mid match and the other one wins.
Reset: both players hit Play Again, then Ready again.
Disconnect: during a match the other player wins. Before a match it goes back to waiting. The seat opens up either way so someone else can join. Refreshing counts as leaving.

Limitations: one game at a time, no names or saved scores, can't rejoin your old seat, restarting the server clears everything.
