namespace LostRedemption.Windows;

internal static class DesktopBridgeScript
{
    internal const string Value = """
      (() => {
        if (!globalThis.chrome || !chrome.webview) return;
        const channel = 'lost-redemption.save.v1';
        const timeoutMs = 10000;
        let sequence = 0;
        const pending = new Map();

        chrome.webview.addEventListener('message', (event) => {
          const message = event.data || {};
          if (message.channel !== channel) return;
          const slot = pending.get(message.id);
          if (!slot) return;
          pending.delete(message.id);
          clearTimeout(slot.timeout);
          if (message.error) slot.reject(new Error(message.error));
          else slot.resolve(message.result);
        });

        const invoke = (method, payload) => new Promise((resolve, reject) => {
          const id = `${Date.now()}-${++sequence}`;
          const timeout = setTimeout(() => {
            const slot = pending.get(id);
            if (!slot) return;
            pending.delete(id);
            slot.reject(new Error('本机存档响应超时，请稍后重试。'));
          }, timeoutMs);
          pending.set(id, { resolve, reject, timeout });
          chrome.webview.postMessage({ channel, id, method, payload: payload || {} });
        });

        Object.defineProperty(globalThis, 'lostRedemptionDesktop', {
          configurable: false,
          enumerable: false,
          writable: false,
          value: Object.freeze({
            isDesktop: true,
            login: (payload) => invoke('login', payload),
            readSave: (token) => invoke('readSave', { token }),
            writeSave: (payload) => invoke('writeSave', payload),
            setPassword: (payload) => invoke('setPassword', payload),
            resetAccount: (payload) => invoke('resetAccount', payload),
            logout: (payload) => invoke('logout', payload),
          }),
        });
      })();
      """;
}
