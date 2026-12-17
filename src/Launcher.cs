using System;
using System.Diagnostics;
using System.IO;
using System.Windows.Forms;

static class Launcher {
    [STAThread]
    static void Main() {
        var root = AppDomain.CurrentDomain.BaseDirectory;
        var engine = Path.Combine(root, "engine");
        var runtime = Path.Combine(engine, "EU4MissionForgeRuntime.exe");
        try {
            if (!File.Exists(Path.Combine(engine, "resources", "app", "index.html")))
                throw new IOException("请先将整个压缩包解压到可写目录，保留 engine 文件夹。");
            var data = Path.Combine(root, "desktop-data");
            Directory.CreateDirectory(data);
            var start = new ProcessStartInfo(runtime) { UseShellExecute = false, WorkingDirectory = engine };
            start.EnvironmentVariables["EU4_FORGE_PORTABLE_ROOT"] = root;
            start.EnvironmentVariables["EU4_FORGE_PROFILE"] = Path.Combine(data, "profile");
            start.EnvironmentVariables["EU4_FORGE_STARTUP_LOG"] = Path.Combine(data, "startup.log");
            Process.Start(start);
        } catch (Exception e) {
            MessageBox.Show(e.Message, "FSL EU4任务树编辑器", MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
    }
}
