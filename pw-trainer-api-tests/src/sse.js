const http = require("http");
const https = require("https");
const { BASE_URL, REALTIME_TIMEOUT_MS } = require("./config");

function parseEventBlock(block) {
  const data = block
    .split(/\r?\n/)
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice(5).trimStart())
    .join("\n");
  if (!data) return null;
  const eventLine = block
    .split(/\r?\n/)
    .find((line) => line.startsWith("event:"));
  return {
    event: eventLine ? eventLine.slice(6).trim() : "message",
    data: JSON.parse(data),
    raw: block,
  };
}

function readSseEvents(path, options = {}) {
  const {
    query,
    timeoutMs = REALTIME_TIMEOUT_MS,
    maxEvents = 1,
    onOpen,
    predicate = () => true,
  } = options;
  const url = new URL(`${BASE_URL}${path}`);
  for (const [key, value] of Object.entries(query || {}))
    url.searchParams.set(key, value);

  return new Promise((resolve, reject) => {
    const transport = url.protocol === "https:" ? https : http;
    const events = [];
    let response;
    let buffer = "";
    let settled = false;
    let opened = false;

    const cleanup = () => {
      clearTimeout(timer);
      if (response && !response.destroyed) response.destroy();
      req.destroy();
    };
    const finish = (error) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (error) reject(error);
      else
        resolve({
          status: response.statusCode,
          headers: response.headers,
          events,
        });
    };
    const timer = setTimeout(() => {
      finish(new Error(`SSE timeout after ${timeoutMs} ms: ${url.pathname}`));
    }, timeoutMs);

    const req = transport.get(
      url,
      { headers: { Accept: "text/event-stream" } },
      (res) => {
        response = res;
        if (res.statusCode !== 200) {
          res.resume();
          finish(new Error(`SSE expected 200, received ${res.statusCode}`));
          return;
        }
        if (!/text\/event-stream/i.test(res.headers["content-type"] || "")) {
          res.resume();
          finish(
            new Error(
              `SSE invalid Content-Type: ${res.headers["content-type"]}`,
            ),
          );
          return;
        }
        if (onOpen) {
          opened = true;
          Promise.resolve(onOpen()).catch(finish);
        }
        res.setEncoding("utf8");
        res.on("data", (chunk) => {
          buffer += chunk;
          const blocks = buffer.split(/\r?\n\r?\n/);
          buffer = blocks.pop();
          for (const block of blocks) {
            try {
              const event = parseEventBlock(block);
              if (event && predicate(event)) events.push(event);
              if (events.length >= maxEvents) {
                finish();
                return;
              }
            } catch (error) {
              finish(error);
              return;
            }
          }
        });
        res.on("end", () => {
          if (!settled)
            finish(new Error("SSE ended before the expected event"));
        });
        res.on("error", (error) => {
          if (!settled) finish(error);
        });
      },
    );
    req.on("error", (error) => {
      if (!settled) finish(error);
    });
  });
}

module.exports = { readSseEvents, parseEventBlock };
