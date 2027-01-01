const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const rootDir = path.resolve(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
const vsixFile = `${pkg.name}-${pkg.version}.vsix`;
const vsixPath = path.join(rootDir, vsixFile);
const isWindows = process.platform === 'win32';

const ANSI_ESCAPE_REGEX = /\x1B\[[0-9;]*[A-Za-z]/g;
const PROMPT_REGEX = /(\[y\/n\]|\(y\/n\)|do you want to continue\?|make sure.*continue\?)/i;

function quoteWindowsArg(arg) {
  const str = String(arg);
  if (/[\r\n]/.test(str)) {
    throw new Error('Refusing to pass newline characters to Windows shell command.');
  }
  if (!str) return '""';
  if (!/[\s"&|<>^()]/.test(str)) {
    return str;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

function buildSpawnSpec(command, args) {
  if (!isWindows) {
    return { bin: command, args, options: { shell: false } };
  }
  const winBin = command.endsWith('.cmd') || command.endsWith('.exe') ? command : `${command}.cmd`;
  const cmdLine = [winBin, ...args].map(quoteWindowsArg).join(' ');
  return {
    bin: process.env.ComSpec || 'cmd.exe',
    args: ['/d', '/s', '/c', `"${cmdLine}"`],
    options: { shell: false, windowsVerbatimArguments: true },
  };
}

function run(command, args, { autoYes = false, silent = false } = {}) {
  return new Promise((resolve, reject) => {
    const spec = buildSpawnSpec(command, args);
    const stdio = autoYes
      ? ['pipe', 'pipe', 'pipe']
      : silent
        ? 'ignore'
        : 'inherit';

    const child = spawn(spec.bin, spec.args, {
      cwd: rootDir,
      stdio,
      ...spec.options,
    });

    let cleanupStdin = null;

    if (autoYes) {
      let buffer = '';

      const handleChunk = (stream, chunk) => {
        const text = chunk.toString();
        if (!silent) stream.write(text);
        const cleanText = text.replace(ANSI_ESCAPE_REGEX, '');
        buffer = (buffer + cleanText).slice(-800);

        if (PROMPT_REGEX.test(buffer) && child.stdin && !child.stdin.destroyed && child.stdin.writable) {
          buffer = '';
          child.stdin.write('y\n');
        }
      };

      child.stdout?.on('data', (chunk) => handleChunk(process.stdout, chunk));
      child.stderr?.on('data', (chunk) => handleChunk(process.stderr, chunk));

      // Forward interactive input so unexpected prompts never hang the build
      if (process.stdin.isTTY && child.stdin) {
        const onData = (chunk) => {
          if (child.stdin && !child.stdin.destroyed && child.stdin.writable) {
            child.stdin.write(chunk);
          }
        };
        process.stdin.on('data', onData);
        cleanupStdin = () => {
          process.stdin.off('data', onData);
          process.stdin.pause();
        };
      }
    }

    const finalize = (fn) => {
      if (cleanupStdin) {
        cleanupStdin();
        cleanupStdin = null;
      }
      fn();
    };

    child.on('error', (err) => finalize(() => reject(err)));
    child.on('close', (code) => {
      finalize(() => {
        if (code === 0) {
          resolve();
        } else {
          reject(new Error(`"${command} ${args.join(' ')}" exited with code ${code}`));
        }
      });
    });
  });
}

async function isCodeCliAvailable() {
  try {
    await run('code', ['--version'], { silent: true });
    return true;
  } catch {
    return false;
  }
}

function removeFileIfExists(filePath) {
  try {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch (err) {
    console.warn(`Warning: could not remove ${path.basename(filePath)}: ${err.message}`);
  }
}

function cleanupStaleVsixFiles(keepFileName) {
  const prefix = `${pkg.name}-`;
  let entries = [];
  try {
    entries = fs.readdirSync(rootDir);
  } catch {
    return;
  }
  for (const entry of entries) {
    if (entry.startsWith(prefix) && entry.endsWith('.vsix') && entry !== keepFileName) {
      removeFileIfExists(path.join(rootDir, entry));
    }
  }
}

async function main() {
  console.log('\n[1/4] Installing dependencies...');
  await run('npm', ['install']);

  console.log('\n[2/4] Compiling extension...');
  await run('npm', ['run', 'compile']);

  console.log(`\n[3/4] Packaging ${vsixFile}...`);
  removeFileIfExists(vsixPath);
  await run(
    'npx',
    ['--yes', '@vscode/vsce', 'package', '--allow-missing-repository', '--out', vsixFile],
    { autoYes: true }
  );

  if (!fs.existsSync(vsixPath)) {
    throw new Error(`Expected VSIX not found: ${vsixPath}`);
  }
  cleanupStaleVsixFiles(vsixFile);

  console.log(`\n[4/4] Installing ${vsixFile}...`);
  const hasCodeCli = await isCodeCliAvailable();
  if (!hasCodeCli) {
    console.log(
      `\nBuilt ${vsixPath}, but the "code" CLI was not found on PATH.\n` +
        'Install manually via VS Code Command Palette: "Extensions: Install from VSIX..." ' +
        `and pick ${vsixFile}, or add the "code" command to PATH first.`
    );
    return;
  }

  await run('code', ['--install-extension', vsixFile, '--force']);
  console.log(`\nDone! Installed ${vsixFile}. Run "Developer: Reload Window" in VS Code.`);
}

main().catch((err) => {
  console.error(`\nBuild/install failed: ${err.message}`);
  process.exit(1);
});
