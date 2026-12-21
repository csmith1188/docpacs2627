# Super Cool Button Masher

## Objective

Two players race to score the most points by matching the direction shown on the screen.

## Rules

- Two players are needed for a match. Extra visitors can see the public game state, but cannot join or send player actions while both spots are occupied.
- Enter a name of 1 to 20 characters and select **Join Game**.
- The server starts a 20-second round as soon as the second player joins.
- Every two seconds, the server chooses a direction for both players.
- Press the matching arrow key or WASD key to try to score. With a controller, tilt the left stick in a direction and press A.
- The server awards one point for a correct direction. Incorrect directions do not score.
- The player with the most points when the timer ends wins. A tied score is a draw.

## Installation and startup

1. Install Node.js.
2. In this folder, run `npm install`.
3. Run `npm start`.
4. Open `http://localhost:3000` in two separate browser sessions.

## Controls

- Keyboard: Arrow keys or W, A, S, D.
- Controller: tilt the left stick and press A.
- After a match, either player can select **Play Again** to start a new round.

## Server state and events

The server stores the match phase, each connected player's name and score, the current direction, the remaining time, and the winner in memory. The browser sends player inputs; it does not send an official score or winner. The server checks inputs and sends the shared game state to both players.

Socket.IO events and their data are described in [multiplayer-events.txt](./multiplayer-events.txt).

## Game phases and recovery

`waiting` → the second player joins → `playing` → timer reaches zero → `game over` → a player selects Play Again → a new `playing` round.

If a player disconnects, the server cancels the round, clears the scores, and leaves the remaining player waiting. A new player can take the open spot, and the server starts another match.

## Known limitations

- Only one two-player match can run at a time.
- Player names and match scores are temporary; restarting the server clears the match.
- There are no accounts, matchmaking, or rejoining a match after a refresh.
- Multiplayer match scores are not added to the existing high-score database.
