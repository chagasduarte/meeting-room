const { test } = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { randomUUID } = require("node:crypto");

// Connect to the running npm start process without a Socket.IO client dependency.
class SocketClient {
    constructor(url) {
        this.bus = new EventEmitter();
        this.events = [];
        this.ws = new WebSocket(url);
        this.ws.addEventListener("error", () => this.bus.emit("failure", new Error("WebSocket connection failed")));
        this.ws.addEventListener("close", () => this.bus.emit("closed"));
        this.ws.addEventListener("message", ({ data }) => {
            try {
                const packet = String(data);
                if (packet.startsWith("0")) this.ws.send("40");
                else if (packet.startsWith("2")) this.ws.send(`3${packet.slice(1)}`);
                else if (packet.startsWith("40")) {
                    this.socketId = JSON.parse(packet.slice(2)).sid;
                    this.bus.emit("connected");
                } else if (packet.startsWith("42")) {
                    const [event, payload] = JSON.parse(packet.slice(2));
                    this.events.push({ event, payload });
                    this.bus.emit(event, payload);
                }
            } catch (error) { this.bus.emit("failure", error); }
        });
    }
    wait(event) {
        return new Promise((resolve, reject) => {
            const finish = (error, payload) => {
                clearTimeout(timer);
                this.bus.off(event, success);
                this.bus.off("failure", failure);
                error ? reject(error) : resolve(payload);
            };
            const success = (payload) => finish(null, payload);
            const failure = (error) => finish(error);
            const timer = setTimeout(() => finish(new Error(`Timed out waiting for ${event}`)), 3000);
            this.bus.once(event, success);
            this.bus.once("failure", failure);
        });
    }
    send(event, payload) { this.ws.send(`42${JSON.stringify([event, payload])}`); }
    request(event, payload, response) {
        const pending = this.wait(response);
        this.send(event, payload);
        return pending;
    }
    snapshot() { return this.request("playerReady", undefined, "currentPlayers"); }
    received(event) { return this.events.filter((entry) => entry.event === event).map((entry) => entry.payload); }
    async close() {
        if (this.ws.readyState === WebSocket.CLOSED) return;
        const pending = this.wait("closed");
        this.ws.close();
        await pending;
    }
}

test("real Socket.IO presence, movement and reconnect", { timeout: 20000 }, async (t) => {
    assert.equal(typeof WebSocket, "function", "This integration test requires native Node WebSocket");
    const url = new URL("/socket.io/", process.env.TEST_SOCKET_URL || "http://localhost:3000");
    url.protocol = url.protocol === "https:" || url.protocol === "wss:" ? "wss:" : "ws:";
    url.search = "EIO=4&transport=websocket";
    const clients = [];
    t.after(async () => {
        await Promise.allSettled(clients.map(async (client) => {
            if (client.ws.readyState === WebSocket.OPEN) client.send("playerLeave");
            await client.close();
        }));
    });
    async function connect() {
        const client = new SocketClient(url);
        clients.push(client);
        await client.wait("connected");
        return client;
    }
    async function join(client, data) {
        const initialSnapshot = client.wait("currentPlayers");
        const [confirmation] = await Promise.all([
            client.request("playerJoinRequest", data, "confirmJoin"), initialSnapshot
        ]);
        return confirmation;
    }
    const room = `integration-${randomUUID()}`;
    const profile = (name, selectedRoom = room) => ({ room: selectedRoom, name, heroKey: "hero", folder: "heroes" });
    const [a, b, c] = await Promise.all([connect(), connect(), connect()]);
    let aSession, bSession, cSession, originalB;

    await t.test("confirmJoin provides a stable playerId and a private resume token", async () => {
        aSession = await join(a, profile("A"));
        assert.equal(typeof aSession.playerId, "string");
        assert.ok(aSession.playerId.length > 0);
        assert.equal(aSession.id, aSession.playerId);
        assert.notEqual(aSession.playerId, a.socketId);
        assert.equal(typeof aSession.resumeToken, "string");
        assert.ok(aSession.resumeToken.length > 0);
    });
    await t.test("A and B share presence with stable IDs", async () => {
        bSession = await join(b, profile("B"));
        const players = await b.snapshot();
        assert.deepEqual(Object.keys(players).sort(), [aSession.playerId, bSession.playerId].sort());
        assert.equal(players[aSession.playerId].playerId, aSession.playerId);
        assert.equal(players[bSession.playerId].playerId, bSession.playerId);
        assert.equal(JSON.stringify(players).includes("resumeToken"), false);
        originalB = players[bSession.playerId];
    });
    await t.test("C in another room receives isolated presence", async () => {
        cSession = await join(c, profile("C", `${room}-other`));
        assert.deepEqual(Object.keys(await c.snapshot()), [cSession.playerId]);
        assert.equal((await b.snapshot())[cSession.playerId], undefined);
        assert.equal(c.received("newPlayer").length, 0);
    });

    async function move(extra, x) {
        const movement = { x, y: x + 100, anim: "walk", flipX: true };
        const before = b.received("playerMoved").length;
        a.send("playerMovement", { ...movement, ...extra });
        // Snapshots form barriers after the movement on all three connections.
        await a.snapshot();
        await Promise.all([b.snapshot(), c.snapshot()]);
        assert.equal(b.received("playerMoved").length, before + 1);
        assert.equal(a.received("playerMoved").length, 0);
        assert.equal(c.received("playerMoved").length, 0);
        assert.deepEqual(b.received("playerMoved").at(-1), {
            ...movement, id: aSession.playerId, playerId: aSession.playerId
        });
    }
    await t.test("movement reaches only B with the stable playerId and movement fields", () => move({}, 101));
    await t.test("forged legacy id cannot impersonate B", () => move({ id: bSession.playerId }, 102));
    await t.test("forged playerId cannot impersonate B", () => move({ playerId: bSession.playerId }, 103));
    await t.test("authoritative snapshot changes only A and keeps B unchanged", async () => {
        const players = await b.snapshot();
        assert.equal(players[aSession.playerId].x, 103);
        assert.equal(players[aSession.playerId].y, 203);
        assert.deepEqual(players[bSession.playerId], originalB);
    });
    await t.test("disconnect removes A from active presence using its stable ID", async () => {
        const departure = b.wait("playerDisconnected");
        await a.close();
        assert.equal(await departure, aSession.playerId);
        assert.deepEqual(Object.keys(await b.snapshot()), [bSession.playerId]);
    });
    await t.test("reconnect on a new socket preserves playerId and state without duplication", async () => {
        const resumed = await connect();
        assert.notEqual(resumed.socketId, a.socketId);
        const announcements = b.received("newPlayer").length;
        const confirmation = await join(resumed, {
            ...profile("A"), playerId: aSession.playerId, resumeToken: aSession.resumeToken
        });
        assert.equal(confirmation.playerId, aSession.playerId);
        const players = await resumed.snapshot();
        assert.deepEqual(Object.keys(players).sort(), [aSession.playerId, bSession.playerId].sort());
        assert.equal(players[aSession.playerId].x, 103);
        assert.deepEqual(players[bSession.playerId], originalB);
        await b.snapshot();
        assert.equal(b.received("newPlayer").length, announcements);
    });
});
