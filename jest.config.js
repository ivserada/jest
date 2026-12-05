/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: 'node',
  testMatch: ['**/tests/**/*.test.js'],
  // Все тесты ходят в живой API, поэтому увеличиваем таймаут.
  testTimeout: 30000,
};