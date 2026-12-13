// Runs a command inside the Firebase emulators (Auth + Firestore).
// Usage: node scripts/emulator.mjs "<command>"   (no command = just start them)
// Windows fix: the Firestore emulator (Java) fails with "Unable to establish loopback connection" when the
// user's temp folder path contains a space. Point Java's socket folder at a path without spaces.
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';

const env = { ...process.env };
if (process.platform === 'win32') {
  const dir = `${process.env.SystemDrive || 'C:'}/Users/Public/ta-java-tmp`;
  mkdirSync(dir, { recursive: true });
  env.JAVA_TOOL_OPTIONS = `${env.JAVA_TOOL_OPTIONS ?? ''} -Djdk.net.unixdomain.tmpdir=${dir}`.trim();
}
const cmd = process.argv[2];
const base = 'npx firebase ' + (cmd ? 'emulators:exec' : 'emulators:start') + ' --only auth,firestore --project demo-teacher-assistant';
const line = cmd ? `${base} "${cmd.replace(/"/g, '\\"')}"` : base;
const child = spawn(line, { stdio: 'inherit', env, shell: true });
child.on('exit', (code) => process.exit(code ?? 1));
