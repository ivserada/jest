module.exports = {
  testEnvironment: 'node',
  roots: ['<rootDir>/tests'],
  setupFiles: ['<rootDir>/src/setup.js'],
  testTimeout: 90000,
  maxWorkers: 1,
  detectOpenHandles: false,
  forceExit: false,
  verbose: true,
  collectCoverageFrom: ['src/**/*.js', '!src/setup.js'],
};
