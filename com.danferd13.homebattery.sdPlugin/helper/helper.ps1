<#
  helper.ps1 - does what the plugin can't do by itself on Windows.

    protect     encrypts stdin for this Windows user (Windows data protection, DPAPI)
    unprotect   decrypts it again
    window      shows Tesla's own sign-in page, and answers with the address it ends on

  Prints one line: "OK <answer>" or "FAIL <why>".
#>
param([Parameter(Mandatory)][ValidateSet('protect', 'unprotect', 'window')][string]$Do, [string]$Profile, [int]$Parent)

$ErrorActionPreference = 'Stop'
$text = [Console]::In.ReadToEnd().Trim()

if ($Do -ne 'window') {
    try {
        Add-Type -AssemblyName System.Security
        $bytes = [Convert]::FromBase64String($text)
        $user = [Security.Cryptography.DataProtectionScope]::CurrentUser
        if ($Do -eq 'protect') { $result = [Security.Cryptography.ProtectedData]::Protect($bytes, $null, $user) }
        else { $result = [Security.Cryptography.ProtectedData]::Unprotect($bytes, $null, $user) }
        [Console]::Out.WriteLine('OK ' + [Convert]::ToBase64String($result))
    } catch { [Console]::Out.WriteLine('FAIL crypto') }
    exit
}

$script:answer = 'FAIL closed'
try {
    Add-Type -AssemblyName System.Windows.Forms, System.Drawing
    Add-Type -Path (Join-Path $PSScriptRoot 'Microsoft.Web.WebView2.Core.dll')
    Add-Type -Path (Join-Path $PSScriptRoot 'Microsoft.Web.WebView2.WinForms.dll')
    $cpu = switch ($env:PROCESSOR_ARCHITECTURE) { 'ARM64' { 'win-arm64' } 'x86' { 'win-x86' } default { 'win-x64' } }
    [Microsoft.Web.WebView2.Core.CoreWebView2Environment]::SetLoaderDllFolderPath((Join-Path $PSScriptRoot $cpu))
    try { [void][Microsoft.Web.WebView2.Core.CoreWebView2Environment]::GetAvailableBrowserVersionString() }
    catch { [Console]::Out.WriteLine('FAIL webview2'); exit }

    [Windows.Forms.Application]::EnableVisualStyles()
    $form = New-Object Windows.Forms.Form
    $form.Text = 'Sign in to Tesla'
    $form.ClientSize = New-Object Drawing.Size(520, 760)
    $form.StartPosition = 'CenterScreen'
    $form.ShowIcon = $false

    # The site's name is always visible, so you can check who gets your password.
    $site = New-Object Windows.Forms.Label
    $site.Dock = 'Top'
    $site.Height = 30
    $site.TextAlign = 'MiddleCenter'
    $site.Text = 'Opening Tesla ...'

    $web = New-Object Microsoft.Web.WebView2.WinForms.WebView2
    $web.Dock = 'Fill'
    $settings = New-Object Microsoft.Web.WebView2.WinForms.CoreWebView2CreationProperties
    $settings.UserDataFolder = $Profile
    $settings.IsInPrivateModeEnabled = $true
    $web.CreationProperties = $settings
    $form.Controls.Add($web)
    $form.Controls.Add($site)

    $finish = {
        param($address)
        if ($address -like 'tesla://auth/callback*') { $script:answer = "OK $address"; $form.Close(); return $true }
        return $false
    }
    $web.add_NavigationStarting({ param($s, $e) if (& $finish $e.Uri) { $e.Cancel = $true } })
    $web.add_SourceChanged({ if ($web.Source) { $site.Text = $web.Source.Scheme + '://' + $web.Source.Host } })
    $web.add_CoreWebView2InitializationCompleted({
        param($s, $e)
        if (-not $e.IsSuccess) { $script:answer = 'FAIL window'; $form.Close(); return }
        $web.CoreWebView2.add_LaunchingExternalUriScheme({ param($s, $e) $e.Cancel = $true; [void](& $finish $e.Uri) })
    })
    # The plugin starts this script hidden, so no console flashes up, and Windows then hides the
    # first window it shows too. Showing it a second time works.
    $script:shown = $false
    $form.add_Shown({
        if ($script:shown) { return }
        $script:shown = $true
        $form.Hide()
        $form.Show()
        $form.TopMost = $true   # in front of the Stream Deck app ...
        $form.TopMost = $false  # ... but not stuck there
        $form.Activate()
    })
    # Don't stay behind when the plugin is stopped or updated.
    $timer = New-Object Windows.Forms.Timer
    $timer.Interval = 2000
    $timer.add_Tick({ if ($Parent -and -not (Get-Process -Id $Parent -ErrorAction SilentlyContinue)) { $form.Close() } })
    $timer.Start()
    $web.Source = New-Object Uri($text)
    [Windows.Forms.Application]::Run($form)
    $web.Dispose()
} catch { $script:answer = 'FAIL window' }
[Console]::Out.WriteLine($script:answer)
