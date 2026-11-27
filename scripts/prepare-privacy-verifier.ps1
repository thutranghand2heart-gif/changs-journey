param(
    [Parameter(Mandatory = $true)]
    [string] $Source,
    [switch] $Rotate,
    [switch] $ConfirmCompleteSource,
    [switch] $SetGitHubSecrets
)

$ErrorActionPreference = 'Stop'
$repo = Split-Path $PSScriptRoot -Parent
$sourcePath = (Resolve-Path -LiteralPath $Source).Path
if ($sourcePath.StartsWith($repo + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) {
    throw 'Move the private fingerprint source outside this repository before running this script.'
}

if ($Rotate -and -not $ConfirmCompleteSource) {
    throw 'Check the canonical list for completeness before specifying -ConfirmCompleteSource.'
}
if ($SetGitHubSecrets) {
    & gh auth status --hostname github.com
    if ($LASTEXITCODE -ne 0) { throw 'Authenticate GitHub CLI before using -SetGitHubSecrets.' }
}
$prompt = if ($Rotate) { 'New 64-digit hexadecimal key saved in your password manager' } else { 'Original PRIVACY_GUARD_KEY' }
$secret = Read-Host $prompt -AsSecureString
$pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
$previous = $env:PRIVACY_GUARD_KEY
$previousVerifier = $env:PRIVACY_GUARD_KEY_VERIFIER
$manifestPath = Join-Path $repo 'privacy-fingerprints.json'
$original = [IO.File]::ReadAllBytes($manifestPath)
$manifestUpdated = $false
$verifiedLocally = $false
Push-Location $repo
try {
    $env:PRIVACY_GUARD_KEY = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
    if ($Rotate) {
        $candidate = & node scripts/rotate-privacy-fingerprints.mjs $sourcePath
        if ($LASTEXITCODE -ne 0) { throw 'Fingerprint rotation failed.' }
        $manifestUpdated = $true
        [IO.File]::WriteAllText($manifestPath, (($candidate -join "`n") + "`n"), [Text.UTF8Encoding]::new($false))
    }
    $verifier = & node scripts/verify-privacy-key.mjs $sourcePath
    if ($LASTEXITCODE -ne 0 -or $verifier -notmatch '^[a-f0-9]{64}$') {
        throw 'The original fingerprints could not be reproduced. No verifier was copied.'
    }
    $env:PRIVACY_GUARD_KEY_VERIFIER = $verifier
    & node scripts/check-repo.mjs --dist dist --require-fingerprints
    if ($LASTEXITCODE -ne 0) {
        throw 'The release check failed. No verifier was copied.'
    }
    $verifiedLocally = $true
    if ($SetGitHubSecrets) {
        $repository = 'thutranghand2heart-gif/changs-journey'
        $env:PRIVACY_GUARD_KEY | & gh secret set PRIVACY_GUARD_KEY --repo $repository
        if ($LASTEXITCODE -ne 0) { throw 'Could not set PRIVACY_GUARD_KEY.' }
        $verifier | & gh secret set PRIVACY_GUARD_KEY_VERIFIER --repo $repository
        if ($LASTEXITCODE -ne 0) { throw 'Could not set the verifier. Retry with the same key and source.' }
        Write-Host 'Both repository secrets were set.'
    } else {
        Set-Clipboard -Value $verifier
        Write-Host 'Verifier copied. Paste only into PRIVACY_GUARD_KEY_VERIFIER, then clear the clipboard.'
    }
    if ($Rotate) { Write-Host 'Review and stage only privacy-fingerprints.json from this rotation.' }
} finally {
    if ($manifestUpdated -and -not $verifiedLocally) {
        [IO.File]::WriteAllBytes($manifestPath, $original)
    }
    $env:PRIVACY_GUARD_KEY = $previous
    $env:PRIVACY_GUARD_KEY_VERIFIER = $previousVerifier
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
    $secret.Dispose()
    Pop-Location
}
