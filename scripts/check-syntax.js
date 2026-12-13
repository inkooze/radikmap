const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const ROOT_FILES = ['server.js', 'bot.js', 'sw.js'];
const SCAN_DIRS = ['js', 'src', 'scripts'];
const SKIP_DIRS = new Set(['node_modules', '.git', 'vendor']);

function collectJsFiles(dirPath, out) {
  if (!fs.existsSync(dirPath)) return;
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      collectJsFiles(full, out);
    } else if (entry.isFile() && entry.name.endsWith('.js')) {
      out.push(full);
    }
  }
}

const files = [];
for (const rel of ROOT_FILES) {
  const full = path.join(ROOT, rel);
  if (fs.existsSync(full)) files.push(full);
}
for (const dir of SCAN_DIRS) {
  collectJsFiles(path.join(ROOT, dir), files);
}

files.sort();
let checkedCount = 0;

for (const filePath of files) {
  try {
    execFileSync(process.execPath, ['--check', filePath], { stdio: 'pipe' });
    checkedCount++;
  } catch (err) {
    const stderr = err && err.stderr ? String(err.stderr).trim() : String(err && err.message || err);
    if (
      stderr.includes('Cannot use import statement outside a module') ||
      stderr.includes("Unexpected token 'export'")
    ) {
      try {
        execFileSync(
          process.execPath,
          ['--input-type=module', '--check'],
          { input: fs.readFileSync(filePath), stdio: 'pipe' }
        );
        checkedCount++;
        continue;
      } catch (esmErr) {
        const rel = path.relative(ROOT, filePath);
        const esmStderr = esmErr && esmErr.stderr ? String(esmErr.stderr).trim() : String(esmErr && esmErr.message || esmErr);
        console.error(`Syntax ERROR in ${rel}:\n${esmStderr}`);
        process.exit(1);
      }
    }
    const rel = path.relative(ROOT, filePath);
    console.error(`Syntax ERROR in ${rel}:\n${stderr}`);
    process.exit(1);
  }
}

console.log(`Syntax OK: ${checkedCount} JS files checked`);
