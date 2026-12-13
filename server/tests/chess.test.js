const { test } = require('node:test');
const assert = require('node:assert/strict');
const { ChessGame } = require('../dist/socket/chess.game');

test('chess assigns sides and only accepts legal moves from the player whose turn it is', () => {
    const game = new ChessGame();
    game.enter('alice');
    game.enter('bob');
    assert.equal(game.snapshot().whiteId, 'alice');
    assert.equal(game.snapshot().blackId, 'bob');
    assert.equal(game.move('bob', { row: 6, col: 4 }, { row: 4, col: 4 }), false);
    assert.equal(game.move('alice', { row: 6, col: 4 }, { row: 3, col: 4 }), false);
    assert.equal(game.move('alice', { row: 6, col: 4 }, { row: 4, col: 4 }), true);
    assert.equal(game.snapshot().board[4][4].type, 'P');
    assert.equal(game.snapshot().currentTurn, 'black');
    assert.equal(game.move('bob', { row: 1, col: 4 }, { row: 3, col: 4 }), true);
    assert.equal(game.snapshot().moveCount, 2);
});
