module.exports = {
  setupFiles: ["<rootDir>/jest.setup.js"],
  testTimeout: 60000,
  preset: "jest-expo/android",
  moduleNameMapper: { "^@/(.*)$": "<rootDir>/src/$1" },
  testPathIgnorePatterns: ["/node_modules/", "/dist/", "/android/", "/ios/", "/e2e/"],
};
