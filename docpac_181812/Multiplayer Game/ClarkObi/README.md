
# Competitive Coin Flipping

## Game Objective
Two players compete to predict the outcome of a randomly
generated coin flip.

Players can guess Heads, Tails, or Middle.

Each correct guess earns one point.

The player with the most points after three rounds wins.

## Players
- Minimum players: 2
- Maximum players: 2
- Players are identified by Socket.IO socket IDs.
- Players automatically join when they click Play.
- Late joining is not allowed during an active match.

## Game Type
Turn-based, with simultaneous guess submission.

## Server State
The server stores:
- Connected players
- Player names and socket IDs
- Player scores
- Current round
- Submitted guesses
- Coin flip results
- Round history
- Current game phase
- Winner

## Client Input
Players can:
- Join a game
- Submit one guess per round
- Request a rematch

## Server Validation
The server rejects:
- Invalid guesses
- Guesses before the game starts
- Guesses from nonplayers
- Duplicate guesses
- Guesses after the game ends
- Rematch requests before game over

## Socket.IO Events

Client to Server:
- joinGame
- submitGuess
- resetGame

Server to Client:
- playerAssigned
- stateUpdate
- guessAccepted
- actionRejected

## Starting
The game starts automatically when two players join.

## Ending
The game ends after three completed rounds.
The server compares scores and identifies the winner.

## Disconnecting
If a player disconnects during an active match,
the remaining player automatically wins.

## Resetting
Both players must request a rematch.
The server resets the scores and round history
and begins a new match.

## Game Phases
waiting -> playing -> gameOver -> playing
