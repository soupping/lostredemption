using System.Windows;
using System.Windows.Threading;

namespace LostRedemption.Windows;

public partial class App : Application
{
    public App()
    {
        DispatcherUnhandledException += OnDispatcherUnhandledException;
        AppDomain.CurrentDomain.UnhandledException += OnUnhandledException;
        TaskScheduler.UnobservedTaskException += OnUnobservedTaskException;
    }

    private static void OnDispatcherUnhandledException(object sender, DispatcherUnhandledExceptionEventArgs e)
    {
        DesktopLog.Write("WPF 未处理异常", e.Exception);
    }

    private static void OnUnhandledException(object? sender, UnhandledExceptionEventArgs e)
    {
        DesktopLog.Write("CLR 未处理异常", e.ExceptionObject as Exception);
    }

    private static void OnUnobservedTaskException(object? sender, UnobservedTaskExceptionEventArgs e)
    {
        DesktopLog.Write("未观察到的任务异常", e.Exception);
        e.SetObserved();
    }
}
