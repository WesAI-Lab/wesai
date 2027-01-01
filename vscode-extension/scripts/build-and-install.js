const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const rootDir = path.resolve(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
const vsixFile = `${pkg.name}-${pkg.version}.vsix`;
const vsixPath = path.join(rootDir, vsixFile);

const PROMPT_REGEX = /(\[y\/n\]|\(y\/n\)|do you want to continue\?|make sure.*continue\?)/i;

function run(command, args, { autoYes = false } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: rootDir,
      shell: true,
      stdio: autoYes ? ['pipe', 'pipe', 'pipe'] : 'inherit',
    });

    if (autoYes) {
      let buffer = '';

      const handleChunk = (stream, chunk) => {
        const text = chunk.toString();
        stream.write(text);
        buffer = (buffer + text).slice(-500);

        if (PROMPT_REGEX.test(buffer)) {
          buffer = '';
          child.stdin.write('y\n');
        }
      };

      child.stdout.on('data', (chunk) => handleChunk(process.stdout, chunk));
      child.stderr.on('data', (chunk) => handleChunk(process.stderr, chunk));
    }

    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`"${command} ${args.join(' ')}" exited with code ${code}`));
      }
    });
  });
}

async function main() {
  console.log('\n[1/3] Compiling extension...');
  await run('npm', ['run', 'compile']);

  console.log(`\n[2/3] Packaging ${vsixFile}...`);
  await run(
    'npx',
    ['@vscode/vsce', 'package', '--allow-missing-repository', '--out', `"${vsixFile}"`],
    { autoYes: true }
  );

  if (!fs.existsSync(vsixPath)) {
    throw new Error(`Expected VSIX not found: ${vsixPath}`);
  }

  console.log(`\n[3/3] Installing ${vsixFile}...`);
  await run('code', ['--install-extension', `"${vsixFile}"`, '--force']);

  console.log(`\nDone! Installed ${vsixFile}. Run "Developer: Reload Window" in VS Code.`);
}

main().catch((err) => {
  console.error(`\nBuild/install failed: ${err.message}`);
  process.exit(1);
});
