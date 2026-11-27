param(
    [Parameter(Mandatory = $true)]
    [string] $Source
)

$ErrorActionPreference = 'Stop'
$repo = Split-Path $PSScriptRoot -Parent
$sourcePath = (Resolve-Path -LiteralPath $Source).Path
if ($sourcePath.StartsWith($repo + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) {
    throw 'Move the private fingerprint source outside this repository before running this script.'
}

$secret = Read-Host 'Original PRIVACY_GUARD_KEY' -AsSecureString
$pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
$previous = $env:PRIVACY_GUARD_KEY
$previousVerifier = $env:PRIVACY_GUARD_KEY_VERIFIER
Push-Location $repo
try {
    $env:PRIVACY_GUARD_KEY = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
    $verifier = & node scripts/verify-privacy-key.mjs $sourcePath
    if ($LASTEXITCODE -ne 0 -or $verifier -notmatch '^[a-f0-9]{64}$') {
        throw 'The original fingerprints could not be reproduced. No verifier was copied.'
    }
    $env:PRIVACY_GUARD_KEY_VERIFIER = $verifier
    & node scripts/check-repo.mjs --dist dist --require-fingerprints
    if ($LASTEXITCODE -ne 0) {
        throw 'The release check failed. No verifier was copied.'
    }
    Set-Clipboard -Value $verifier
    Write-Host 'Verifier copied. Paste only into the GitHub Actions secret PRIVACY_GUARD_KEY_VERIFIER, then clear the clipboard.'
} finally {
    $env:PRIVACY_GUARD_KEY = $previous
    $env:PRIVACY_GUARD_KEY_VERIFIER = $previousVerifier
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
    $secret.Dispose()
    Pop-Location
}
