using System.Diagnostics;
using System.IO;
using System.Text.Json;
using System.Windows;
using Microsoft.Web.WebView2.Core;

namespace LostRedemption.Windows;

public partial class MainWindow : Window
{
    private const string GameHost = "app.lostredemption.local";
    private const string BridgeChannel = "lost-redemption.save.v1";
    private const int MaxBridgeMessageChars = 2_500_000;
    private const string WebView2DownloadUrl = "https://developer.microsoft.com/en-us/microsoft-edge/webview2/";
    private static readonly JsonSerializerOptions MessageJson = new() { PropertyNamingPolicy = JsonNamingPolicy.CamelCase };
    private readonly SaveStore saveStore;
    // WebView2 消息可能并发抵达；按抵达顺序串行写档，避免旧自动存档覆盖关闭前的最终快照。
    private readonly SemaphoreSlim bridgeQueue = new(1, 1);
    private readonly bool smokeRun = Environment.GetCommandLineArgs().Contains("--desktop-smoke", StringComparer.OrdinalIgnoreCase);
    private bool initialized;
    private bool closeFlushStarted;
    private bool allowClose;
    private bool processFailureShown;

    public MainWindow()
    {
        InitializeComponent();
        var dataRoot = smokeRun
            ? Path.Combine(Path.GetTempPath(), "LostRedemptionSmoke")
            : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "LostRedemption");
        var dataDirectory = Path.Combine(dataRoot, "saves");
        saveStore = new SaveStore(dataDirectory);
        if (smokeRun)
        {
            ShowInTaskbar = false;
            WindowStyle = WindowStyle.None;
            Width = 1;
            Height = 1;
            Left = -10000;
            Top = -10000;
        }
    }

    private async void OnLoaded(object sender, RoutedEventArgs e)
    {
        if (initialized) return;
        initialized = true;
        try
        {
            DesktopLog.Write("启动 Windows 桌面版");
            var webDirectory = Path.Combine(AppContext.BaseDirectory, "web");
            if (!Directory.Exists(webDirectory)) throw new DirectoryNotFoundException($"游戏资源目录不存在：{webDirectory}");

            var browserDataRoot = smokeRun
                ? Path.Combine(Path.GetTempPath(), "LostRedemptionSmoke")
                : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "LostRedemption");
            var browserData = Path.Combine(browserDataRoot, "WebView2");
            var environment = await CoreWebView2Environment.CreateAsync(null, browserData);
            await GameView.EnsureCoreWebView2Async(environment);
            DesktopLog.Write($"WebView2 已初始化：{environment.BrowserVersionString}");

            var core = GameView.CoreWebView2;
            core.Settings.AreBrowserAcceleratorKeysEnabled = false;
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.Settings.AreDevToolsEnabled = false;
            core.Settings.IsStatusBarEnabled = false;
            core.WebMessageReceived += OnWebMessageReceived;
            core.NavigationStarting += OnNavigationStarting;
            core.NewWindowRequested += OnNewWindowRequested;
            core.ProcessFailed += OnProcessFailed;
            if (smokeRun) core.NavigationCompleted += OnSmokeNavigationCompleted;
            core.SetVirtualHostNameToFolderMapping(GameHost, webDirectory, CoreWebView2HostResourceAccessKind.DenyCors);
            await core.AddScriptToExecuteOnDocumentCreatedAsync(DesktopBridgeScript.Value);
            core.Navigate($"https://{GameHost}/index.html");
        }
        catch (WebView2RuntimeNotFoundException)
        {
            if (smokeRun) { FinishSmoke(false, "WebView2 Runtime 未安装"); return; }
            DesktopLog.Write("未找到 WebView2 Runtime");
            var openDownload = MessageBox.Show(
                "启动游戏需要 Microsoft Edge WebView2 Runtime。\n\nSteam 安装通常会自动处理此依赖；若仍缺失，可打开微软官方下载页安装后重新启动游戏。",
                "缺少 WebView2 Runtime",
                MessageBoxButton.YesNo,
                MessageBoxImage.Warning);
            if (openDownload == MessageBoxResult.Yes) OpenExternal(WebView2DownloadUrl);
            Close();
        }
        catch (Exception error)
        {
            if (smokeRun) { FinishSmoke(false, error.Message); return; }
            DesktopLog.Write("桌面版启动失败", error);
            MessageBox.Show($"Windows 版启动失败：\n{error.Message}", "失落救赎", MessageBoxButton.OK, MessageBoxImage.Error);
            Close();
        }
    }

    private async void OnWebMessageReceived(object? sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        string id = string.Empty;
        try
        {
            if (!IsGameUri(e.Source))
            {
                DesktopLog.Write($"已拒绝来自非游戏页的本机存档消息：{e.Source}");
                return;
            }
            var messageJson = e.WebMessageAsJson;
            if (messageJson.Length > MaxBridgeMessageChars)
            {
                DesktopLog.Write("已拒绝过大的本机存档桥消息");
                return;
            }
            using var document = JsonDocument.Parse(messageJson);
            var root = document.RootElement;
            if (!root.TryGetProperty("channel", out var channelNode)
                || channelNode.GetString() != BridgeChannel) return;
            id = root.TryGetProperty("id", out var idNode) ? idNode.GetString() ?? string.Empty : string.Empty;
            var method = root.TryGetProperty("method", out var methodNode) ? methodNode.GetString() ?? string.Empty : string.Empty;
            if (string.IsNullOrWhiteSpace(id) || id.Length > 96 || string.IsNullOrWhiteSpace(method) || method.Length > 32) return;
            var payload = root.TryGetProperty("payload", out var payloadNode) ? payloadNode.Clone() : default;
            await bridgeQueue.WaitAsync();
            try
            {
                // 密码派生和磁盘写入可能需要一小段时间；不要阻塞 WebView2 的 UI 线程。
                // 关闭开始后最终快照会覆盖所有旧请求，因此不再执行排队中的旧自动存档。
                if (closeFlushStarted) return;
                var result = await Task.Run(() => saveStore.Execute(method, payload));
                GameView.CoreWebView2.PostWebMessageAsJson(JsonSerializer.Serialize(new { channel = BridgeChannel, id, result }, MessageJson));
            }
            finally { bridgeQueue.Release(); }
        }
        catch (Exception error)
        {
            DesktopLog.Write("本机存档桥处理失败", error);
            try
            {
                GameView.CoreWebView2.PostWebMessageAsJson(JsonSerializer.Serialize(new
                {
                    channel = BridgeChannel,
                    id,
                    error = "本机存档暂时不可用，请稍后重试。",
                }, MessageJson));
            }
            catch { }
        }
    }

    private void OnNavigationStarting(object? sender, CoreWebView2NavigationStartingEventArgs e)
    {
        if (IsGameUri(e.Uri)) return;
        e.Cancel = true;
        OpenExternal(e.Uri);
    }

    private void OnNewWindowRequested(object? sender, CoreWebView2NewWindowRequestedEventArgs e)
    {
        e.Handled = true;
        OpenExternal(e.Uri);
    }

    private static void OpenExternal(string address)
    {
        if (!Uri.TryCreate(address, UriKind.Absolute, out var uri) || (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps)) return;
        try { Process.Start(new ProcessStartInfo(uri.AbsoluteUri) { UseShellExecute = true }); } catch { }
    }

    private static bool IsGameUri(string? address) =>
        Uri.TryCreate(address, UriKind.Absolute, out var uri)
        && uri.Scheme.Equals(Uri.UriSchemeHttps, StringComparison.OrdinalIgnoreCase)
        && uri.Host.Equals(GameHost, StringComparison.OrdinalIgnoreCase)
        && uri.IsDefaultPort;

    private void OnProcessFailed(object? sender, CoreWebView2ProcessFailedEventArgs e)
    {
        var detail = $"{e.ProcessFailedKind}; reason={e.Reason}; exit={e.ExitCode}";
        DesktopLog.Write($"WebView2 进程异常退出：{detail}");
        if (smokeRun) { FinishSmoke(false, $"WebView2 进程异常退出：{detail}"); return; }
        if (allowClose || processFailureShown) return;
        processFailureShown = true;
        MessageBox.Show(
            $"游戏画面进程意外停止（{detail}）。请重新启动游戏；若刚完成行动，请在启动后确认本机存档。\n\n诊断日志：{DesktopLog.LogFile}",
            "失落救赎",
            MessageBoxButton.OK,
            MessageBoxImage.Error);
        allowClose = true;
        Close();
    }

    private async void OnSmokeNavigationCompleted(object? sender, CoreWebView2NavigationCompletedEventArgs e)
    {
        if (!e.IsSuccess) { FinishSmoke(false, $"页面载入失败：{e.WebErrorStatus}"); return; }
        try
        {
            await GameView.ExecuteScriptAsync("""
              globalThis.__lrDesktopSmokeResult = null;
              void (async () => {
                try {
                  const bridge = globalThis.lostRedemptionDesktop;
                  if (!bridge || !bridge.isDesktop) throw new Error('桌面存档桥未注入');
                  const nickname = `D${Date.now().toString(36)}`;
                  const login = await bridge.login({ nickname });
                  if (!login.ok) throw new Error(login.error || '登录失败');
                  const password = await bridge.setPassword({ token: login.token, password: 'smoke-pass' });
                  if (!password.ok || !password.recoveryCode) throw new Error(password.error || '恢复码未生成');
                  const saves = await Promise.all([
                    bridge.writeSave({ token: login.token, save: '{"smoke":"first"}' }),
                    bridge.writeSave({ token: login.token, save: '{"smoke":"last"}' }),
                  ]);
                  const read = await bridge.readSave(login.token);
                  const reset = await bridge.resetAccount({ nickname, recoveryCode: password.recoveryCode });
                  globalThis.__lrDesktopSmokeResult = { saved: saves.every(v => v.ok), reset: reset.ok, value: read.save };
                } catch (error) {
                  globalThis.__lrDesktopSmokeResult = { error: String(error && error.message || error) };
                }
              })();
              """);
            var resultJson = "null";
            for (var attempt = 0; attempt < 100 && resultJson == "null"; attempt++)
            {
                await Task.Delay(50);
                resultJson = await GameView.ExecuteScriptAsync("globalThis.__lrDesktopSmokeResult");
            }
            using var result = JsonDocument.Parse(resultJson);
            var root = result.RootElement;
            var passed = root.TryGetProperty("saved", out var saved) && saved.GetBoolean()
                && root.TryGetProperty("reset", out var reset) && reset.GetBoolean()
                && root.TryGetProperty("value", out var value) && value.GetString() == "{\"smoke\":\"last\"}";
            FinishSmoke(passed, passed ? "页面 / WebView2 桥 / 本机存档通过" : $"本机存档往返结果不一致：{resultJson}");
        }
        catch (Exception error) { FinishSmoke(false, error.Message); }
    }

    private static string SmokeMarker => Path.Combine(Path.GetTempPath(), "lost-redemption-webview2-smoke.txt");

    private void FinishSmoke(bool passed, string detail)
    {
        try { File.WriteAllText(SmokeMarker, $"{(passed ? "PASS" : "FAIL")} {detail}"); } catch { }
        allowClose = true;
        Application.Current.Shutdown(passed ? 0 : 1);
    }

    private async void OnClosing(object? sender, System.ComponentModel.CancelEventArgs e)
    {
        if (allowClose || GameView.CoreWebView2 is null)
        {
            GameView.Dispose();
            return;
        }
        e.Cancel = true;
        if (closeFlushStarted) return;
        closeFlushStarted = true;
        try
        {
            if (!await bridgeQueue.WaitAsync(TimeSpan.FromSeconds(3)))
                throw new TimeoutException("等待本机存档队列超时");
            try
            {
                var snapshotJson = await GameView.ExecuteScriptAsync(
                    "globalThis.svDesktopSnapshot ? globalThis.svDesktopSnapshot() : null")
                    .WaitAsync(TimeSpan.FromSeconds(3));
                using var snapshot = JsonDocument.Parse(snapshotJson);
                if (snapshot.RootElement.ValueKind == JsonValueKind.Object)
                    await Task.Run(() => saveStore.Execute("writeSave", snapshot.RootElement.Clone()));
            }
            finally { bridgeQueue.Release(); }
        }
        catch (Exception error) { DesktopLog.Write("关闭前写入本机存档失败", error); }
        allowClose = true;
        Close();
    }
}
