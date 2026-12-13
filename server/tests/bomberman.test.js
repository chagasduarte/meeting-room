const { test } = require('node:test');
const assert = require('node:assert/strict');
const { BomberGame, cellAt, isPillar } = require('../dist/socket/bomberman.game');

test('bomb placement is limited to open cells and one active bomb per player', () => {
    const game = new BomberGame();
    assert.deepEqual(cellAt(416, 480), { col: 5, row: 5 });
    assert.equal(isPillar({ col: 4, row: 4 }), true);
    assert.equal(game.place('a', 352, 416), undefined);
    const bomb = game.place('a', 416, 480, 1000);
    assert.equal(bomb?.explodesAt, 3000);
    assert.equal(game.place('a', 480, 480), undefined);
    assert.equal(game.place('b', 416, 480), undefined);
    assert.equal(game.snapshot().bombs.length, 1);
});

test('explosion stops at pillars and destroys the first block in each direction', () => {
    const game = new BomberGame();
    const bomb = game.place('a', 608, 480, 1000);
    assert.ok(bomb);
    const flames = game.explode(bomb.id);
    assert.ok(flames.some(cell => cell.col === 9 && cell.row === 5));
    assert.equal(flames.some(cell => cell.col === 10 && cell.row === 5), false);
    assert.equal(game.snapshot().blocks.some(cell => cell.col === 9 && cell.row === 5), false);
    assert.equal(game.snapshot().bombs.length, 0);
    assert.deepEqual(game.explode(bomb.id), []);
});
