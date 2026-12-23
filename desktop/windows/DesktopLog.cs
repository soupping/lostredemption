using System.IO;
using System.Text;

namespace LostRedemption.Windows;

internal static class DesktopLog
{
    private static readonly object Gate = new();

    internal static string LogFile => Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
        "LostRedemption", "logs", "desktop.log");

    internal static void Write(string message, Exception? error = null)
    {
        try
        {
            var line = $"{DateTimeOffset.UtcNow:O} [pid:{Environment.ProcessId}] {message}";
            if (error is not null) line += $"{Environment.NewLine}{error}";
            line += Environment.NewLine;
            lock (Gate)
            {
                Directory.CreateDirectory(Path.GetDirectoryName(LogFile)!);
                File.AppendAllText(LogFile, line, new UTF8Encoding(false));
            }
        }
        catch
        {
            // 诊断日志不能反过来阻断游戏启动或存档。
        }
    }
}
