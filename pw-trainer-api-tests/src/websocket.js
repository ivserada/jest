const WebSocket = require("ws");
const { BASE_URL, REALTIME_TIMEOUT_MS } = require("./config");

function chatExchange({
  text,
  author = "Jest API Test",
  timeoutMs = REALTIME_TIMEOUT_MS,
}) {
  const url = `${BASE_URL.replace(/^http/, "ws")}/ws/chat`;
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url);
    let history;
    let result;
    let sent = false;
    let settled = false;

    const finish = (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (socket.readyState === WebSocket.OPEN) socket.close();
      else if (socket.readyState === WebSocket.CONNECTING) socket.terminate();
      if (error) reject(error);
      else resolve(result);
    };
    const timer = setTimeout(() => {
      if (socket.readyState !== WebSocket.CLOSED) socket.terminate();
      finish(new Error(`WebSocket timeout after ${timeoutMs} ms`));
    }, timeoutMs);

    socket.on("message", (bytes) => {
      let payload;
      try {
        payload = JSON.parse(bytes.toString());
      } catch (error) {
        socket.terminate();
        finish(error);
        return;
      }
      if (payload.type === "history") {
        history = payload.messages;
        if (!sent) {
          sent = true;
          socket.send(JSON.stringify({ type: "message", text, author }));
        }
      }
      if (payload.type === "message" && payload.message?.text === text) {
        result = { history, message: payload.message };
        socket.close();
      }
    });
    socket.on("close", () => {
      if (result) finish();
      else if (!settled) finish(new Error("WebSocket closed before echo"));
    });
    socket.on("error", (error) => finish(error));
  });
}

module.exports = { chatExchange };
