// Produces one double-clickable launcher containing the reviewed script and Git bundle.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const output = process.argv[2];
if (!output) throw new Error('Specify the destination .cmd file.');
const scratch = mkdtempSync(join(tmpdir(), 'chang-launcher-'));
const marker = ':: CHANG EMBEDDED PAYLOAD';
try {
  const bundlePath = join(scratch, 'source.bundle');
  execFileSync('git', ['bundle', 'create', bundlePath, 'develop/v1.4.0', '^72a6212']);
  const bundle = readFileSync(bundlePath);
  const script = execFileSync('git', ['show', 'develop/v1.4.0:scripts/windows-release-assistant.ps1']);
  const hash = createHash('sha256').update(bundle).digest('hex');
  const bootstrap = [
    "$ErrorActionPreference='Stop'",
    "$raw=[IO.File]::ReadAllText($env:CHANG_LAUNCHER)",
    `$mark='\r\n${marker}\r\n'`,
    "$parts=$raw.Substring($raw.IndexOf($mark)+$mark.Length).Trim().Split('|')",
    '$bytes=[Convert]::FromBase64String($parts[1])',
    "$sum=[BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash($bytes)).Replace('-','').ToLowerInvariant()",
    `if($sum -ne '${hash}'){throw 'Embedded Git bundle failed its integrity check.'}`,
    "$payload=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($parts[0]))",
    "$file=Join-Path ([IO.Path]::GetTempPath()) (([Guid]::NewGuid().ToString())+'.bundle')",
    'try{[IO.File]::WriteAllBytes($file,$bytes);& ([ScriptBlock]::Create($payload)) -Bundle $file}finally{Remove-Item -LiteralPath $file -ErrorAction SilentlyContinue}',
  ].join(';').replaceAll('\r\n', "'+[char]13+[char]10+'");
  const chunk = bytes => bytes.toString('base64').match(/.{1,120}/g).join('\r\n');
  const launcher = [
    '@echo off', 'setlocal', 'set "CHANG_LAUNCHER=%~f0"',
    `powershell.exe -NoLogo -NoProfile -STA -Command "${bootstrap}"`,
    'set "CHANG_EXIT=%errorlevel%"',
    'if not "%CHANG_EXIT%"=="0" pause',
    'exit /b %CHANG_EXIT%', marker,
    chunk(script) + '|\r\n' + chunk(bundle),
  ].join('\r\n') + '\r\n';
  writeFileSync(output, launcher);
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
