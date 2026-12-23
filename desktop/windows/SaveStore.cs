using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using System.IO;

namespace LostRedemption.Windows;

internal sealed class SaveStore
{
    private const int MaxSaveBytes = 800 * 1024;
    private const long MaxStoreBytes = 64L * 1024 * 1024;
    private const int TokenLength = 32;
    private const int PasswordIterations = 210_000;
    private static readonly Regex NicknamePattern = new("^[\\u4e00-\\u9fa5A-Za-z0-9_]{1,12}$", RegexOptions.Compiled);
    private static readonly Regex RecoveryCodePattern = new("^[0-9A-F]{24}$", RegexOptions.Compiled);
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        WriteIndented = true,
    };

    private readonly object gate = new();
    private static readonly Mutex StoreMutex = new(false, @"Local\LostRedemption.SaveStore.v1");
    private readonly string storeFile;

    internal SaveStore(string dataDirectory)
    {
        Directory.CreateDirectory(dataDirectory);
        storeFile = Path.Combine(dataDirectory, "profiles.json");
    }

    internal object Execute(string method, JsonElement payload)
    {
        var hasMutex = false;
        try
        {
            try { hasMutex = StoreMutex.WaitOne(TimeSpan.FromSeconds(5)); }
            catch (AbandonedMutexException) { hasMutex = true; }
            if (!hasMutex) return new { ok = false, error = "本机存档正在被另一个游戏窗口使用，请稍后重试" };
            return method switch
            {
                "login" => Login(payload),
                "readSave" => ReadSave(payload),
                "writeSave" => WriteSave(payload),
                "setPassword" => SetPassword(payload),
                "resetAccount" => ResetAccount(payload),
                "logout" => Logout(payload),
                _ => new { ok = false, error = "未知的本机存档操作" },
            };
        }
        catch (Exception error)
        {
            DesktopLog.Write($"本机档案操作失败：{method}", error);
            throw;
        }
        finally
        {
            if (hasMutex) StoreMutex.ReleaseMutex();
        }
    }

    private object Login(JsonElement payload)
    {
        lock (gate)
        {
            var nickname = Text(payload, "nickname").Trim();
            if (!NicknamePattern.IsMatch(nickname))
                return new { ok = false, error = "昵称需为 1~12 位中文/字母/数字/下划线" };

            var data = Read();
            var isNew = !data.Profiles.TryGetValue(nickname, out var profile);
            if (profile is null)
            {
                var timestamp = Now();
                profile = new Profile { CreatedAt = timestamp, LastSeen = timestamp };
                data.Profiles[nickname] = profile;
            }

            if (!string.IsNullOrEmpty(profile.PasswordHash))
            {
                var password = Text(payload, "password");
                if (string.IsNullOrEmpty(password))
                    return new { ok = false, needPassword = true, error = "该昵称已设置密码，请输入密码" };
                if (!VerifyPassword(password, profile.PasswordSalt!, profile.PasswordHash))
                    return new { ok = false, needPassword = true, error = "密码错误" };
            }

            // 兼容旧本机档：只有成功输入密码的人会拿到首次补发的恢复码。
            string? recoveryCode = null;
            if (!string.IsNullOrEmpty(profile.PasswordHash) && string.IsNullOrEmpty(profile.RecoveryHash))
            {
                recoveryCode = NewRecoveryCode();
                profile.RecoveryHash = Convert.ToBase64String(HashRecoveryCode(recoveryCode));
            }
            profile.Token = Guid.NewGuid().ToString("N");
            profile.LastSeen = Now();
            Write(data);
            return ProfileResponse(nickname, profile, isNew, recoveryCode);
        }
    }

    private object ReadSave(JsonElement payload)
    {
        lock (gate)
        {
            var data = Read();
            var found = FindByToken(data, Text(payload, "token"));
            return found is null
                ? new { ok = false, error = "登录已失效，请重新输入昵称" }
                : ProfileResponse(found.Value.Nickname, found.Value.Profile, false);
        }
    }

    private object WriteSave(JsonElement payload)
    {
        lock (gate)
        {
            var data = Read();
            var found = FindByToken(data, Text(payload, "token"));
            if (found is null) return new { ok = false, error = "登录已失效，请重新输入昵称" };
            if (!payload.TryGetProperty("save", out var saveNode)) return new { ok = false, error = "存档格式错误" };

            if (saveNode.ValueKind == JsonValueKind.Null)
            {
                found.Value.Profile.Save = null;
                found.Value.Profile.SavedAt = null;
                Write(data);
                return new { ok = true, savedAt = (string?)null, cleared = true };
            }

            if (saveNode.ValueKind != JsonValueKind.String) return new { ok = false, error = "存档格式错误" };
            var save = saveNode.GetString() ?? string.Empty;
            if (save.Length == 0) return new { ok = false, error = "存档格式错误" };
            if (Encoding.UTF8.GetByteCount(save) > MaxSaveBytes) return new { ok = false, error = "存档过大" };

            var timestamp = Now();
            found.Value.Profile.Save = save;
            found.Value.Profile.SavedAt = timestamp;
            found.Value.Profile.LastSeen = timestamp;
            Write(data);
            return new { ok = true, savedAt = timestamp };
        }
    }

    private object SetPassword(JsonElement payload)
    {
        lock (gate)
        {
            var data = Read();
            var found = FindByToken(data, Text(payload, "token"));
            if (found is null) return new { ok = false, error = "登录已失效，请重新输入昵称" };
            var password = Text(payload, "password");
            if (password.Length is < 4 or > 16) return new { ok = false, error = "密码需 4~16 位" };

            var salt = RandomNumberGenerator.GetBytes(16);
            found.Value.Profile.PasswordSalt = Convert.ToBase64String(salt);
            found.Value.Profile.PasswordHash = Convert.ToBase64String(DerivePassword(password, salt));
            var recoveryCode = NewRecoveryCode();
            found.Value.Profile.RecoveryHash = Convert.ToBase64String(HashRecoveryCode(recoveryCode));
            Write(data);
            return new { ok = true, recoveryCode };
        }
    }

    private object ResetAccount(JsonElement payload)
    {
        lock (gate)
        {
            var nickname = Text(payload, "nickname").Trim();
            if (!NicknamePattern.IsMatch(nickname)) return new { ok = false, error = "昵称格式错误" };
            var data = Read();
            if (!data.Profiles.TryGetValue(nickname, out var profile)
                || !VerifyRecoveryCode(Text(payload, "recoveryCode"), profile.RecoveryHash))
                return new { ok = false, error = "恢复码无效。旧账号请先用密码登录一次以领取恢复码。" };
            profile.Save = null;
            profile.SavedAt = null;
            profile.PasswordHash = null;
            profile.PasswordSalt = null;
            profile.RecoveryHash = null;
            profile.Token = null;
            profile.LastSeen = Now();
            Write(data);
            return new { ok = true, message = "已重开该昵称的存档（密码已解除）" };
        }
    }

    private object Logout(JsonElement payload)
    {
        lock (gate)
        {
            var data = Read();
            var found = FindByToken(data, Text(payload, "token"));
            if (found is not null)
            {
                found.Value.Profile.Token = null;
                Write(data);
            }
            return new { ok = true };
        }
    }

    private StoreData Read()
    {
        if (!File.Exists(storeFile)) return new StoreData();
        try
        {
            return ReadFile(storeFile);
        }
        catch (JsonException error)
        {
            DesktopLog.Write("检测到损坏的本机档案，尝试从备份恢复", error);
            var backup = $"{storeFile}.bak";
            StoreData? recovered = null;
            if (File.Exists(backup))
            {
                try { recovered = ReadFile(backup); }
                catch (JsonException backupError) { DesktopLog.Write("本机档案备份也已损坏", backupError); }
            }
            var corrupt = $"{storeFile}.corrupt-{DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()}";
            try { File.Move(storeFile, corrupt, true); } catch (Exception moveError) { DesktopLog.Write("无法保留损坏的本机档案", moveError); }
            if (recovered is not null)
            {
                try { File.Copy($"{storeFile}.bak", storeFile, true); }
                catch (Exception restoreError) { DesktopLog.Write("无法将本机档案备份复原到主文件", restoreError); }
                return recovered;
            }
            return new StoreData();
        }
    }

    private static StoreData ReadFile(string path)
    {
        // 单个存档有 800 KB 上限；64 MB 仍能容纳数十个本机档案，同时避免损坏文件被整块读入内存。
        if (new FileInfo(path).Length > MaxStoreBytes)
            throw new InvalidDataException("本机档案超过支持的大小");
        return JsonSerializer.Deserialize<StoreData>(File.ReadAllText(path), JsonOptions) ?? new StoreData();
    }

    private void Write(StoreData data)
    {
        var temporary = $"{storeFile}.{Environment.ProcessId}.{DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()}.tmp";
        File.WriteAllText(temporary, JsonSerializer.Serialize(data, JsonOptions), new UTF8Encoding(false));
        var backup = $"{storeFile}.bak";
        try
        {
            if (File.Exists(storeFile)) File.Replace(temporary, storeFile, backup, true);
            else File.Move(temporary, storeFile);
        }
        catch
        {
            try { if (File.Exists(storeFile)) File.Copy(storeFile, backup, true); } catch { }
            File.Move(temporary, storeFile, true);
        }
    }

    private static object ProfileResponse(string nickname, Profile profile, bool isNew, string? recoveryCode = null) => new
    {
        ok = true,
        isNew,
        nickname,
        token = profile.Token,
        hasPass = !string.IsNullOrEmpty(profile.PasswordHash),
        save = profile.Save,
        savedAt = profile.SavedAt,
        ttlDays = (int?)null,
        recoveryCode,
    };

    private static (string Nickname, Profile Profile)? FindByToken(StoreData data, string token)
    {
        if (token.Length != TokenLength || !Guid.TryParseExact(token, "N", out _)) return null;
        foreach (var pair in data.Profiles)
            if (CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(pair.Value.Token ?? string.Empty), Encoding.UTF8.GetBytes(token)))
                return (pair.Key, pair.Value);
        return null;
    }

    private static string Text(JsonElement payload, string name) =>
        payload.ValueKind == JsonValueKind.Object && payload.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String
            ? value.GetString() ?? string.Empty
            : string.Empty;

    private static string Now() => DateTimeOffset.UtcNow.ToString("O");

    private static string NewRecoveryCode()
    {
        var raw = Convert.ToHexString(RandomNumberGenerator.GetBytes(12));
        return string.Join("-", raw[..8], raw[8..16], raw[16..24]);
    }

    private static string NormalizeRecoveryCode(string code) =>
        Regex.Replace(code ?? string.Empty, "[^A-Za-z0-9]", string.Empty).ToUpperInvariant();

    private static byte[] HashRecoveryCode(string code) =>
        SHA256.HashData(Encoding.UTF8.GetBytes($"LostRedemption.Recovery.v1\0{NormalizeRecoveryCode(code)}"));

    private static bool VerifyRecoveryCode(string code, string? storedHash)
    {
        try
        {
            var normalized = NormalizeRecoveryCode(code);
            if (!RecoveryCodePattern.IsMatch(normalized) || string.IsNullOrEmpty(storedHash)) return false;
            return CryptographicOperations.FixedTimeEquals(HashRecoveryCode(normalized), Convert.FromBase64String(storedHash));
        }
        catch { return false; }
    }

    private static byte[] DerivePassword(string password, byte[] salt) =>
        Rfc2898DeriveBytes.Pbkdf2(Encoding.UTF8.GetBytes(password), salt, PasswordIterations, HashAlgorithmName.SHA256, 32);

    private static bool VerifyPassword(string password, string saltText, string hashText)
    {
        try
        {
            var actual = DerivePassword(password, Convert.FromBase64String(saltText));
            return CryptographicOperations.FixedTimeEquals(actual, Convert.FromBase64String(hashText));
        }
        catch { return false; }
    }

    private sealed class StoreData
    {
        public int Version { get; set; } = 1;
        public Dictionary<string, Profile> Profiles { get; set; } = new(StringComparer.Ordinal);
    }

    private sealed class Profile
    {
        public string CreatedAt { get; set; } = Now();
        public string LastSeen { get; set; } = Now();
        public string? Token { get; set; }
        public string? Save { get; set; }
        public string? SavedAt { get; set; }
        public string? PasswordHash { get; set; }
        public string? PasswordSalt { get; set; }
        public string? RecoveryHash { get; set; }
    }
}
