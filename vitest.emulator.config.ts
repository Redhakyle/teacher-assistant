import { defineConfig } from 'vitest/config';

// Tests that need the Firebase emulators (Auth on 9099, Firestore on 8080). Run with: npm run test:emulator
export default defineConfig({
  test: { environment: 'node', include: ['tests-emulator/**/*.test.ts'], fileParallelism: false, testTimeout: 30000, hookTimeout: 30000 }
});
