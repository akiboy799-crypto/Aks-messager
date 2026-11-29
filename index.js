const express = require("express");
const http = require("http");
const fs = require("fs");
const path = require("path");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server, { maxHttpBufferSize: 1e7 });

const DATA_FILE = path.join(__dirname, "messages.json");

function loadStore() {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
      if (parsed && typeof parsed === "object" && parsed.rooms) return parsed;
    }
  } catch (err) {
    console.error("Failed to read messages.json:", err.message);
  }
  return {
    rooms: {
      General: { pin: "Welcome to AKS Messager!", messages: [] },
      Friends: { pin: "Friends chat room", messages: [] },
      Secret: { pin: "Locked Secret Vault", messages: [] }
    }
  };
}

let store = loadStore();

function saveStore() {
  try {
    fs.writeFileSync(DATA_FILE, JSON.stringify(store, null, 2), "utf8");
  } catch (err) {
    console.error("Failed to write messages.json:", err.message);
  }
}

function ensureRoom(roomName) {
  const clean = (roomName || "General").trim() || "General";
  if (!store.rooms[clean]) {
    store.rooms[clean] = { pin: `Welcome to ${clean}!`, messages: [] };
    saveStore();
  }
  return clean;
}

app.use(express.static(path.join(__dirname, "public")));

let onlineUsers = 0;

io.on("connection", (socket) => {
  onlineUsers++;
  let currentRoom = "General";
  let currentUser = "Aki";
  socket.join(currentRoom);
  io.emit("online count", onlineUsers);

  socket.on("set user", (name) => {
    if (typeof name === "string" && name.trim()) currentUser = name.trim();
  });

  socket.on("join room", (room) => {
    socket.leave(currentRoom);
    currentRoom = ensureRoom(room);
    socket.join(currentRoom);
    socket.emit("chat history", {
      room: currentRoom,
      messages: store.rooms[currentRoom].messages,
      pin: store.rooms[currentRoom].pin
    });
  });

  socket.on("chat message", (payload) => {
    const room = ensureRoom(currentRoom);
    const msg = {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      room,
      user: (payload && payload.user && payload.user.trim()) || currentUser,
      text: (payload && payload.text) || "",
      image: (payload && payload.image) || "",
      audio: (payload && payload.audio) || "",
      replyTo: (payload && payload.replyTo) || null,
      time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      reactions: {}
    };
    store.rooms[room].messages.push(msg);
    if (store.rooms[room].messages.length > 300) {
      store.rooms[room].messages = store.rooms[room].messages.slice(-300);
    }
    saveStore();
    io.emit("chat message", msg);
  });

  socket.on("react message", ({ msgId, emoji }) => {
    const room = ensureRoom(currentRoom);
    const target = store.rooms[room].messages.find((m) => m.id === msgId);
    if (!target || !emoji) return;
    target.reactions = target.reactions || {};
    target.reactions[emoji] = (target.reactions[emoji] || 0) + 1;
    saveStore();
    io.to(room).emit("react message", { msgId, reactions: target.reactions });
  });

  socket.on("delete message", (msgId) => {
    const room = ensureRoom(currentRoom);
    const before = store.rooms[room].messages.length;
    store.rooms[room].messages = store.rooms[room].messages.filter((m) => m.id !== msgId);
    if (store.rooms[room].messages.length !== before) {
      saveStore();
      io.to(room).emit("delete message", msgId);
    }
  });

  socket.on("update pin", (pinText) => {
    const room = ensureRoom(currentRoom);
    store.rooms[room].pin = typeof pinText === "string" ? pinText : "";
    saveStore();
    io.to(room).emit("update pin", store.rooms[room].pin);
  });

  socket.on("typing", (user) => {
    socket.to(currentRoom).emit("typing", user || currentUser);
  });

  socket.on("stop typing", () => {
    socket.to(currentRoom).emit("stop typing");
  });

  socket.on("disconnect", () => {
    onlineUsers = Math.max(0, onlineUsers - 1);
    io.emit("online count", onlineUsers);
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`AKS Messager running on http://localhost:${PORT}`);
});
