const superagent = require("superagent");
const { BASE_URL, REQUEST_TIMEOUT_MS } = require("./config");

function binaryParser(res, callback) {
  const chunks = [];
  res.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
  res.on("end", () => callback(null, Buffer.concat(chunks)));
}

function request(method, path, options = {}) {
  const {
    body,
    query,
    headers,
    token,
    agent,
    responseType,
    timeout = REQUEST_TIMEOUT_MS,
  } = options;
  const transport = agent || superagent;
  let req = transport[method](`${BASE_URL}${path}`)
    .ok(() => true)
    .timeout({ response: timeout, deadline: timeout + 15000 });

  if (query) req = req.query(query);
  if (headers) req = req.set(headers);
  if (token) req = req.set("Authorization", `Bearer ${token}`);
  if (responseType === "buffer") req = req.buffer(true).parse(binaryParser);
  if (body !== undefined) req = req.send(body);
  return req;
}

function upload({
  buffer,
  filename,
  contentType,
  agent,
  field = "file",
  includeFile = true,
}) {
  let req = (agent || superagent)
    .post(`${BASE_URL}/api/files/upload`)
    .ok(() => true)
    .timeout({
      response: REQUEST_TIMEOUT_MS,
      deadline: REQUEST_TIMEOUT_MS + 15000,
    });
  if (includeFile) req = req.attach(field, buffer, { filename, contentType });
  return req;
}

function getSetCookies(response) {
  const value = response.headers["set-cookie"];
  return Array.isArray(value) ? value : value ? [value] : [];
}

function getCookie(response, name) {
  const cookie = getSetCookies(response).find((value) =>
    value.startsWith(`${name}=`),
  );
  return cookie ? cookie.split(";")[0] : null;
}

module.exports = {
  request,
  upload,
  getSetCookies,
  getCookie,
};
