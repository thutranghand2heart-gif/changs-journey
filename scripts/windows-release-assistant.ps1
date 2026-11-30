param([Parameter(Mandatory = $true)][string]$Bundle)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
$repoSlug = 'thutranghand2heart-gif/changs-journey'
$remote = "https://github.com/$repoSlug.git"
$branch = 'develop/v1.4.0'
$title = 'Những bước chân của Chang'

function Confirm-Step([string]$Message) {
    [Windows.Forms.MessageBox]::Show($Message, $title, 'YesNo', 'Question') -eq 'Yes'
}
function Show-Result([string]$Message) {
    [Windows.Forms.MessageBox]::Show($Message, $title, 'OK', 'Information') | Out-Null
}
function Run([string]$Program, [string[]]$Command, [string]$Step) {
    Write-Host "`n$Step"
    & $Program @Command | Out-Host
    if ($LASTEXITCODE -ne 0) { throw "$Step thất bại (mã $LASTEXITCODE). Hãy giữ cửa sổ này để xem kết quả." }
}
function Git-Value([string[]]$Command) {
    $result = & git @Command
    if ($LASTEXITCODE -ne 0) { throw 'Git không đọc được thông tin cần thiết.' }
    $result
}

function Request-OriginalKey {
    $window = New-Object Windows.Forms.Form
    $window.Text = 'Nhập khóa gốc'
    $window.Width = 440
    $window.Height = 146
    $window.StartPosition = 'CenterScreen'
    $input = New-Object Windows.Forms.TextBox
    $input.UseSystemPasswordChar = $true
    $input.SetBounds(16, 15, 390, 27)
    $ok = New-Object Windows.Forms.Button
    $ok.Text = 'Xác minh'
    $ok.DialogResult = 'OK'
    $ok.SetBounds(310, 52, 96, 28)
    $window.Controls.Add($input)
    $window.Controls.Add($ok)
    $window.AcceptButton = $ok
    try {
        if ($window.ShowDialog() -ne 'OK' -or !$input.Text) { throw 'Đã hủy nhập khóa.' }
        $input.Text
    } finally {
        $input.Clear()
        $window.Dispose()
    }
}

$previousOutputEncoding = $OutputEncoding
$previousKey = $env:PRIVACY_GUARD_KEY
$previousVerifier = $env:PRIVACY_GUARD_KEY_VERIFIER
$originalManifest = $null
$manifestNeedsRestore = $false
$locationPushed = $false
$persistKey = $false
try {
    foreach ($program in @('git', 'node', 'npm.cmd', 'tar')) {
        if (!(Get-Command $program -ErrorAction SilentlyContinue)) { throw "Máy thiếu $program. Cài công cụ này rồi mở lại tệp." }
    }
    $nodeMajor = & node -p 'process.versions.node.split(".")[0]'
    if ([int]$nodeMajor -ne 22) { throw 'Cần Node.js 22 để chạy cùng cấu hình CI.' }

    $folder = New-Object Windows.Forms.FolderBrowserDialog
    $folder.Description = 'Chọn thư mục changs-journey đã clone trên máy bạn'
    $folder.ShowNewFolderButton = $false
    if ($folder.ShowDialog() -ne 'OK') { return }
    Push-Location $folder.SelectedPath
    $locationPushed = $true
    $folder.Dispose()
    if ((Git-Value @('remote', 'get-url', 'origin')) -notmatch '^https://github\.com/thutranghand2heart-gif/changs-journey(?:\.git)?/?$|^git@github\.com:thutranghand2heart-gif/changs-journey(?:\.git)?$') {
        throw 'Thư mục được chọn không có origin của changs-journey.'
    }
    if (Git-Value @('status', '--porcelain')) { throw 'Repository có thay đổi chưa lưu. Công cụ đã dừng để giữ nguyên các thay đổi này.' }

    $picker = New-Object Windows.Forms.OpenFileDialog
    $picker.Title = 'Chọn tệp hành trình riêng tư hoặc danh sách nguồn'
    $picker.Filter = 'Tệp hành trình hoặc danh sách JSON (*.json;*.changjourney)|*.json;*.changjourney'
    $picker.CheckFileExists = $true
    if ($picker.ShowDialog() -ne 'OK') {
        Show-Result 'Cần tệp JSON UTF-8 chứa một mảng đầy đủ các chuỗi nguồn cần bảo vệ, trên máy riêng và bên ngoài repository.'
        return
    }
    $source = $picker.FileName
    $picker.Dispose()
    $repo = (Git-Value @('rev-parse', '--show-toplevel'))
    if ($source.Replace('/', '\').StartsWith($repo.Replace('/', '\') + '\', [StringComparison]::OrdinalIgnoreCase)) {
        throw 'Chọn tệp nguồn bên ngoài repository.'
    }

    Set-Location -LiteralPath $repo
    Run 'git' @('fetch', $Bundle, $branch) 'Nạp mã nguồn đã kiểm tra'
    $bundleCommit = Git-Value @('rev-parse', 'FETCH_HEAD')
    & git show-ref --verify --quiet "refs/heads/$branch"
    if ($LASTEXITCODE -eq 0) {
        Run 'git' @('switch', $branch) 'Mở nhánh thử nghiệm'
        & git merge-base --is-ancestor $bundleCommit HEAD
        if ($LASTEXITCODE -ne 0) { Run 'git' @('merge', '--ff-only', $bundleCommit) 'Cập nhật nhánh thử nghiệm' }
    } else {
        Run 'git' @('switch', '-c', $branch, $bundleCommit) 'Tạo nhánh thử nghiệm cục bộ'
    }
    $extraPaths = @(Git-Value @('diff', '--name-only', "$bundleCommit..HEAD"))
    if ($extraPaths | Where-Object { $_ -ne 'privacy-fingerprints.json' }) {
        throw 'Nhánh cục bộ có commit khác bản đóng gói. Công cụ dừng để bảo toàn chúng.'
    }
    $sourceKind = & node scripts/prepare-fingerprint-source.mjs $source --kind
    if ($LASTEXITCODE -ne 0) { throw 'Chọn tệp hành trình gốc (.changjourney.json) đã dùng để nhập, hoặc danh sách JSON riêng tư. Công cụ chưa đọc được tệp đã chọn.' }
    Run 'npm.cmd' @('install', '--no-audit', '--no-fund') 'Cài dependencies'
    Run 'npm.cmd' @('run', 'typecheck') 'Kiểm tra TypeScript'
    Run 'npm.cmd' @('test') 'Chạy unit test'
    Run 'npm.cmd' @('run', 'build') 'Dựng bản thử nghiệm'

    $keyDir = Join-Path $env:LOCALAPPDATA 'ChangRelease'
    $keyPath = Join-Path $keyDir 'privacy-key.dpapi'
    $manifestPath = Join-Path $repo 'privacy-fingerprints.json'
    $env:PRIVACY_GUARD_KEY = $null
    $env:PRIVACY_GUARD_KEY_VERIFIER = $null
    if (Test-Path -LiteralPath $keyPath) {
        $saved = Get-Content -LiteralPath $keyPath -Raw | ConvertTo-SecureString
        $env:PRIVACY_GUARD_KEY = [Net.NetworkCredential]::new('', $saved).Password
        $saved.Dispose()
        $persistKey = $true
    } elseif (Confirm-Step 'Bạn còn khóa Privacy Guard gốc? Chọn Yes để nhập ở ô ẩn. Chọn No nếu khóa gốc đã mất.') {
        $env:PRIVACY_GUARD_KEY = Request-OriginalKey
    }

    $verifier = $null
    if ($env:PRIVACY_GUARD_KEY) {
        $verifier = & node scripts/verify-privacy-key.mjs $source 2>$null
        if ($LASTEXITCODE -ne 0) { $verifier = $null }
    }
    if (!$verifier) {
        if ($sourceKind -eq 'journey') {
            if ($env:PRIVACY_GUARD_KEY -and !$persistKey) {
                Show-Result 'Khóa gốc và tệp này chưa tái tạo đủ fingerprint cũ. Hãy thử lại với khóa đúng và bản hành trình gốc đầy đủ.'
                return
            }
            if (!(Confirm-Step 'Tạo danh sách ứng viên riêng tư từ tệp hành trình để bạn rà soát? Bước này chưa xoay khóa và chưa thay đổi Privacy Guard.')) { return }
            $save = New-Object Windows.Forms.SaveFileDialog
            $save.Title = 'Lưu danh sách ứng viên ngoài thư mục dự án'
            $save.Filter = 'Danh sách JSON (*.json)|*.json'
            $save.FileName = 'fingerprint-strings.json'
            $save.InitialDirectory = Split-Path -Parent $source
            if ($save.ShowDialog() -eq 'OK') {
                Run 'node' @('scripts/prepare-fingerprint-source.mjs', $source, $save.FileName) 'Tạo danh sách ứng viên riêng tư'
                Show-Result 'Đã lưu danh sách ứng viên. Mở tệp này trên máy riêng để đối chiếu toàn bộ nguồn, bổ sung các chuỗi cần bảo vệ còn thiếu hoặc bỏ mục chung. Chỉ mở lại công cụ và chọn danh sách sau khi đã rà soát.'
            }
            $save.Dispose()
            return
        }
        if (!($persistKey -or !$env:PRIVACY_GUARD_KEY)) {
            throw 'Khóa hoặc tệp đã chọn chưa khớp toàn bộ fingerprint gốc. Kiểm tra lại khóa và danh sách trên máy riêng.'
        }
        if (!(Confirm-Step 'Chỉ tiếp tục nếu khóa gốc không thể khôi phục và bạn đã đối chiếu tệp JSON với TOÀN BỘ danh sách nguồn chuẩn. Tạo bộ fingerprint mới?')) { return }
        if (!$env:PRIVACY_GUARD_KEY) {
            $env:PRIVACY_GUARD_KEY = & node -p "require('node:crypto').randomBytes(32).toString('hex')"
            if ($LASTEXITCODE -ne 0 -or $env:PRIVACY_GUARD_KEY -notmatch '^[0-9a-f]{64}$') { throw 'Không tạo được khóa an toàn.' }
        }
        $persistKey = $true
        $candidate = & node scripts/rotate-privacy-fingerprints.mjs $source
        if ($LASTEXITCODE -ne 0) {
            throw 'Cần tệp JSON UTF-8 chứa toàn bộ mảng chuỗi chuẩn từng được bảo vệ. Tệp đã chọn thiếu số chuỗi hoặc độ dài cần thiết, hoặc nằm trong repo.'
        }
        $originalManifest = [IO.File]::ReadAllBytes($manifestPath)
        $manifestNeedsRestore = $true
        [IO.File]::WriteAllText($manifestPath, (($candidate -join "`n") + "`n"), [Text.UTF8Encoding]::new($false))
        $verifier = & node scripts/verify-privacy-key.mjs $source
        if ($LASTEXITCODE -ne 0) { throw 'Không xác minh được fingerprint mới.' }
    }
    if ($verifier -notmatch '^[0-9a-f]{64}$') { throw 'Không xác minh được bộ fingerprint.' }

    $env:PRIVACY_GUARD_KEY_VERIFIER = $verifier
    Run 'node' @('scripts/check-repo.mjs', '--dist', 'dist', '--require-fingerprints') 'Quét Privacy Guard nghiêm ngặt'
    $releaseKey = ConvertTo-SecureString $env:PRIVACY_GUARD_KEY -AsPlainText -Force
    $env:PRIVACY_GUARD_KEY = $null
    $env:PRIVACY_GUARD_KEY_VERIFIER = $null

    Run 'npx.cmd' @('playwright', 'install', 'chromium', 'webkit') 'Cài trình duyệt kiểm thử'
    Run 'npm.cmd' @('run', 'e2e:release') 'Kiểm thử trình duyệt'
    Run 'npm.cmd' @('run', 'e2e:upgrades') 'Kiểm thử nâng cấp và quay lui'

    $secretAction = if ($persistKey) { 'lưu khóa mới và verifier' } else { 'lưu verifier, giữ nguyên khóa gốc đã có trên GitHub' }
    if (!(Confirm-Step "Privacy Guard FULL và kiểm thử cục bộ đã đạt. Cho phép ${secretAction} và push nhánh thử nghiệm để chạy CI? GitHub Pages chỉ được cập nhật sau khi bạn xác nhận backup.")) { return }
    if (!(Get-Command gh -ErrorAction SilentlyContinue)) {
        if (!(Get-Command winget -ErrorAction SilentlyContinue) -or !(Confirm-Step 'Cần GitHub CLI để cấp quyền qua trình duyệt. Cài bằng Windows Package Manager?')) { throw 'Cài GitHub CLI rồi mở lại công cụ.' }
        Run 'winget' @('install', '--id', 'GitHub.cli', '--exact', '--accept-package-agreements', '--accept-source-agreements') 'Cài GitHub CLI'
        $env:Path += ';' + [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User') + ';' + (Join-Path $env:ProgramFiles 'GitHub CLI')
    }
    & gh auth status --hostname github.com
    if ($LASTEXITCODE -ne 0) { Run 'gh' @('auth', 'login', '--hostname', 'github.com', '--web', '--git-protocol', 'https') 'Cấp quyền GitHub trong trình duyệt' }
    Run 'gh' @('auth', 'setup-git', '--hostname', 'github.com') 'Kết nối Git với tài khoản đã cấp quyền'

    if ($persistKey) {
        New-Item -ItemType Directory -Path $keyDir -Force | Out-Null
        $releaseKey | ConvertFrom-SecureString | Set-Content -LiteralPath $keyPath -Encoding ASCII
    }
    if ($manifestNeedsRestore) {
        Run 'git' @('add', '--', 'privacy-fingerprints.json') 'Chuẩn bị commit fingerprint'
        if ((Git-Value @('diff', '--cached', '--name-only')) -ne 'privacy-fingerprints.json') { throw 'Danh sách staged không đúng. Đã dừng trước khi commit.' }
        Run 'git' @('-c', 'user.name=Chang Release Assistant', '-c', 'user.email=chang-release@users.noreply.github.com', 'commit', '-m', 'Rotate private itinerary fingerprints') 'Lưu fingerprint'
        $manifestNeedsRestore = $false
    }
    if (Git-Value @('status', '--porcelain')) { throw 'Có thay đổi ngoài manifest. Đã dừng trước khi push.' }
    $OutputEncoding = [Text.UTF8Encoding]::new($false)
    Remove-Item Env:GH_DEBUG -ErrorAction SilentlyContinue
    if ($persistKey) {
        ([Net.NetworkCredential]::new('', $releaseKey).Password) | & gh secret set PRIVACY_GUARD_KEY --repo $repoSlug
        if ($LASTEXITCODE -ne 0) { throw 'GitHub từ chối lưu khóa. Kiểm tra quyền quản trị repository rồi mở lại công cụ.' }
    }
    $verifier | & gh secret set PRIVACY_GUARD_KEY_VERIFIER --repo $repoSlug
    if ($LASTEXITCODE -ne 0) { throw 'GitHub từ chối lưu verifier. Mở lại công cụ với cùng tệp và khóa.' }

    $sha = Git-Value @('rev-parse', 'HEAD')
    Run 'git' @('push', $remote, "HEAD:refs/heads/$branch") 'Push nhánh thử nghiệm'
    Write-Host "SHA: $sha"
    $runId = $null
    for ($attempt = 0; $attempt -lt 12 -and !$runId; $attempt++) {
        $runs = & gh run list --repo $repoSlug --workflow deploy.yml --branch $branch --commit $sha --event push --limit 1 --json databaseId --jq '.[0].databaseId' 2>$null
        if ($LASTEXITCODE -eq 0 -and $runs -match '^\d+$') { $runId = $runs }
        if (!$runId) { Start-Sleep -Seconds 5 }
    }
    if (!$runId) {
        Show-Result "Privacy Guard cục bộ: FULL. Nhánh thử nghiệm đã push. CI chưa xuất hiện. Gửi SHA này cho Codex: $sha"
        return
    }
    & gh run watch $runId --repo $repoSlug --exit-status
    $ciResult = if ($LASTEXITCODE -eq 0) { 'CI đã đạt.' } else { 'CI chưa đạt. Codex có thể kiểm tra nhật ký CI.' }
    Show-Result "Privacy Guard cục bộ: FULL. $ciResult Gửi SHA này cho Codex: $sha. GitHub Pages chưa được cập nhật."
} catch {
    Show-Result $_.Exception.Message
    throw 'Windows release assistant stopped. See the dialog for details.'
} finally {
    if ($manifestNeedsRestore) {
        & git restore --staged -- privacy-fingerprints.json 2>$null | Out-Null
        [IO.File]::WriteAllBytes($manifestPath, $originalManifest)
    }
    if ($releaseKey) { $releaseKey.Dispose() }
    $OutputEncoding = $previousOutputEncoding
    $env:PRIVACY_GUARD_KEY = $previousKey
    $env:PRIVACY_GUARD_KEY_VERIFIER = $previousVerifier
    if ($locationPushed) { Pop-Location }
}
