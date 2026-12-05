const superagent = require('superagent');

const BASE_URL = process.env.BASE_URL || 'https://api.restful-api.dev';

/**
 * Выполняет HTTP-запрос и нормализует ответ в { status, body },
 * не бросая исключение на 4xx/5xx — это удобно для проверки негативных сценариев.
 */
function call(method, path, body) {
  let req = superagent[method](`${BASE_URL}${path}`);
  if (body !== undefined) {
    req = req.set('Content-Type', 'application/json').send(body);
  }
  return req.then(
    (res) => ({ status: res.status, body: res.body }),
    (err) => {
      if (err.response) {
        return { status: err.response.status, body: err.response.body };
      }
      throw err; // сетевая ошибка — пусть падает явно
    }
  );
}

module.exports = {
  BASE_URL,
  call,
  listObjects: (query) => call('get', query ? `/objects?${query}` : '/objects'),
  getObject: (id) => call('get', `/objects/${encodeURIComponent(id)}`),
  createObject: (data) => call('post', '/objects', data),
  replaceObject: (id, data) => call('put', `/objects/${encodeURIComponent(id)}`, data),
  updateObject: (id, data) => call('patch', `/objects/${encodeURIComponent(id)}`, data),
  deleteObject: (id) => call('delete', `/objects/${encodeURIComponent(id)}`),
};