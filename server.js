const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const { Chess } = require("chess.js");
const crypto = require("crypto");
const path = require("path");

const app = express();
const server = http.createServer(app);
const io = new Server(server);
const PORT = process.env.PORT || 3000;
const games = new Map();

app.use(express.static(path.join(__dirname, "public")));
app.get("/health", (_req, res) => res.json({ ok: true, service: "Best Chess" }));

function makeCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code;
  do {
    code = Array.from(crypto.randomBytes(6), b => chars[b % chars.length]).join("");
  } while (games.has(code));
  return code;
}

function publicState(room) {
  return {
    code: room.code,
    fen: room.chess.fen(),
    pgn: room.chess.pgn(),
    turn: room.chess.turn(),
    history: room.chess.history(),
    status: room.chess.game_over()
      ? room.chess.in_checkmate()
        ? `Checkmate — ${room.chess.turn() === "w" ? "Black" : "White"} wins!`
        : "Game drawn"
      : `${room.chess.turn() === "w" ? "White" : "Black"} to move${room.chess.in_check() ? " · Check" : ""}`,
    players: {
      white: room.players.white ? "connected" : "waiting",
      black: room.players.black ? "connected" : "waiting"
    }
  };
}

function sendState(code) {
  const room = games.get(code);
  if (room) io.to(code).emit("state", publicState(room));
}

io.on("connection", socket => {
  socket.on("createRoom", (_payload, reply) => {
    const code = makeCode();
    const room = {
      code,
      chess: new Chess(),
      players: { white: socket.id, black: null },
      sockets: new Set([socket.id])
    };
    games.set(code, room);
    socket.join(code);
    socket.data.room = code;
    socket.data.color = "white";
    if (typeof reply === "function") reply({ ok: true, code, color: "white", state: publicState(room) });
    sendState(code);
  });

  socket.on("joinRoom", (payload, reply) => {
    const code = String(payload && payload.code || "").trim().toUpperCase();
    const room = games.get(code);
    if (!room) return typeof reply === "function" && reply({ ok: false, error: "Room not found. Check the code and try again." });
    if (room.players.white && room.players.black) return typeof reply === "function" && reply({ ok: false, error: "That room already has two players." });
    if (room.sockets.has(socket.id)) return typeof reply === "function" && reply({ ok: false, error: "You are already in this room." });

    room.players.black = socket.id;
    room.sockets.add(socket.id);
    socket.join(code);
    socket.data.room = code;
    socket.data.color = "black";
    if (typeof reply === "function") reply({ ok: true, code, color: "black", state: publicState(room) });
    sendState(code);
  });

  socket.on("move", (payload, reply) => {
    const code = socket.data.room;
    const room = code && games.get(code);
    if (!room) return typeof reply === "function" && reply({ ok: false, error: "Join a room first." });
    const expectedColor = room.chess.turn() === "w" ? "white" : "black";
    if (socket.data.color !== expectedColor) return typeof reply === "function" && reply({ ok: false, error: "It is not your turn." });
    try {
      const move = room.chess.move({
        from: String(payload.from || ""),
        to: String(payload.to || ""),
        promotion: payload.promotion || "q"
      });
      if (!move) return typeof reply === "function" && reply({ ok: false, error: "That move is not legal." });
      if (typeof reply === "function") reply({ ok: true });
      sendState(code);
    } catch (_err) {
      if (typeof reply === "function") reply({ ok: false, error: "Invalid move." });
    }
  });

  socket.on("restart", reply => {
    const code = socket.data.room;
    const room = code && games.get(code);
    if (!room) return typeof reply === "function" && reply({ ok: false, error: "Join a room first." });
    if (room.players.white !== socket.id) return typeof reply === "function" && reply({ ok: false, error: "Only the room creator can start a new game." });
    room.chess.reset();
    if (typeof reply === "function") reply({ ok: true });
    sendState(code);
  });

  socket.on("disconnect", () => {
    const code = socket.data.room;
    const room = code && games.get(code);
    if (!room) return;
    if (room.players.white === socket.id) room.players.white = null;
    if (room.players.black === socket.id) room.players.black = null;
    room.sockets.delete(socket.id);
    if (!room.players.white && !room.players.black) games.delete(code);
    else sendState(code);
  });
});

server.listen(PORT, () => console.log(`Best Chess running on port ${PORT}`));
