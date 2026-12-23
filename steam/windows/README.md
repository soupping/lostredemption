# Steam Windows x64 发行

本目录是 SteamPipe 配置模板，不含 Steamworks SDK、AppID、DepotID 或 WebView2 安装程序。

Windows 桌面版使用 .NET 自包含宿主，因此玩家不需要安装 .NET；但需要 Microsoft Edge WebView2 Evergreen Runtime。Steam Common Redistributables 不提供 WebView2，必须把 Microsoft 的 Evergreen Bootstrapper 作为本游戏的前置程序。

## 准备发行内容

1. 在仓库根目录执行 `npm run pack:win`。
2. 从 [Microsoft WebView2 下载页](https://developer.microsoft.com/en-us/microsoft-edge/webview2/)下载 **Evergreen Bootstrapper**，文件名应为 `MicrosoftEdgeWebView2Setup.exe`。不要把它提交到仓库。
3. 验证文件的 Windows 数字签名为 Microsoft Corporation，然后执行：

   ```powershell
   .\scripts\stage-steam-windows.ps1 -AppId YOUR_APP_ID -BootstrapperPath C:\Downloads\MicrosoftEdgeWebView2Setup.exe
   ```

4. 该脚本会创建 `steam/stage/windows-x64/`：其中包含发布目录内容、`redist/MicrosoftEdgeWebView2Setup.exe`、已写入真实 AppID 的 `installscript.vdf` 和 `SHA256SUMS.csv`。再次为新 build 暂存时，显式加 `-CleanStage`；它只会删除经路径校验的 `steam/stage/windows-x64/`，不会触碰 `release/`：

   ```powershell
   .\scripts\stage-steam-windows.ps1 -AppId YOUR_APP_ID -BootstrapperPath C:\Downloads\MicrosoftEdgeWebView2Setup.exe -CleanStage
   ```

`npm run pack:win` 先在 `release/.pack-windows-tmp/` 生成、检查并压缩新 build，之后才替换 `release/windows-x64/` 与同版本 ZIP。因此发布失败会保留上一份可用发行物；成功输出会打印 ZIP 的 SHA-256。

## 上传 SteamPipe

1. 从 Steamworks SDK 的 `tools/ContentBuilder/` 复制 `depot_build_*.vdf` 和 `app_build_*.vdf` 模板，填入实际 AppID、DepotID、暂存目录与构建输出目录。
2. 将 `installscript.vdf` 保持在 Windows x64 Depot 根目录，并在 Depot VDF 中保留 `"InstallScript" "installscript.vdf"`。
3. 使用拥有该 App 的上传权限的 Steamworks 账号执行 `steamcmd` 或 ContentBuilder。
4. 先上传到 beta 分支，再在干净的 Windows 10/11 x64 虚拟机测试安装、首次启动、断网启动、本机存档和 Steam 验证完整性。

Steam 会在上传时签名 InstallScript；不要尝试靠手工复制未签名的脚本来模拟 Steam 行为。脚本通过当前用户安装 Runtime，避免要求管理员权限。游戏本身仍保留 Runtime 缺失时的官方下载页回退。

这个流程仅面向 Windows x64。Linux/SteamOS 不执行 Windows InstallScript，因此不能将它宣称为 Steam Deck 原生支持。
