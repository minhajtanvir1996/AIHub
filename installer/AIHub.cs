// AI Hub for Windows: shows the dashboard in its own window and looks after the small server behind it.
// Compiled with the C# compiler that is part of Windows (see build.ps1).
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: System.Reflection.AssemblyTitle("AI Hub")]
[assembly: System.Reflection.AssemblyProduct("AI Hub")]
[assembly: System.Reflection.AssemblyCompany("Minhajul Abadin, Raven Communication")]

static class Program
{
    public const string AppId = "RavenCommunication.AIHub";
    const string Running = "Local\\AIHub.Running", Show = "Local\\AIHub.Show", Quit = "Local\\AIHub.Quit";

    public static bool InBrowser; // AIHub.exe --in-browser: the usual browser in place of our own window
    public static int TestPort; // only for test/windows, and only from the command line
    [DllImport("shell32.dll", CharSet = CharSet.Unicode)] static extern int SetCurrentProcessExplicitAppUserModelID(string id);

    [STAThread]
    static int Main(string[] args)
    {
        bool quit = Array.IndexOf(args, "--quit") >= 0;
        InBrowser = Array.IndexOf(args, "--in-browser") >= 0;
        foreach (var a in args) if (a.StartsWith("--test-port=")) int.TryParse(a.Substring(12), out TestPort);
        // nobody opens a side door into our window through a setting of the computer
        Environment.SetEnvironmentVariable("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS", null);
        // a newer PowerShell leaves its own list here, and then the one of Windows can't find its parts
        Environment.SetEnvironmentVariable("PSModulePath", null);
        bool first;
        using (var one = new Mutex(true, Running, out first))
        using (var show = new EventWaitHandle(false, EventResetMode.AutoReset, Show))
        using (var end = new EventWaitHandle(false, EventResetMode.AutoReset, Quit))
        {
            if (quit)
            {
                // the installer and the uninstaller ask this way, after they asked the boss
                if (first) return 0;
                end.Set();
                try { return one.WaitOne(25000) ? 0 : 1; } catch (AbandonedMutexException) { return 0; }
            }
            if (!first) { show.Set(); return 0; }
            SetCurrentProcessExplicitAppUserModelID(AppId);
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            using (var w = new Hub())
            {
                ThreadPool.RegisterWaitForSingleObject(show, delegate { w.Later(w.ComeForward); }, null, -1, false);
                ThreadPool.RegisterWaitForSingleObject(end, delegate { w.Later(w.EndAll); }, null, -1, false);
                Application.Run(w);
            }
            one.ReleaseMutex();
            return 0;
        }
    }
}

/// <summary>Everything started inside ends together with AI Hub, even if AI Hub itself is killed.</summary>
sealed class Cage : IDisposable
{
    [StructLayout(LayoutKind.Sequential)] struct Basic { public long A, B; public uint Flags; public UIntPtr Min, Max; public uint Active; public UIntPtr Affinity; public uint Priority, Scheduling; }
    [StructLayout(LayoutKind.Sequential)] struct Io { public ulong A, B, C, D, E, F; }
    [StructLayout(LayoutKind.Sequential)] struct Extended { public Basic Limits; public Io Counters; public UIntPtr A, B, C, D; }
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern IntPtr CreateJobObject(IntPtr security, string name);
    [DllImport("kernel32.dll", SetLastError = true)] static extern bool SetInformationJobObject(IntPtr job, int kind, ref Extended info, int size);
    [DllImport("kernel32.dll", SetLastError = true)] static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
    IntPtr job;
    public Cage()
    {
        job = CreateJobObject(IntPtr.Zero, null);
        var info = new Extended();
        info.Limits.Flags = 0x2000; // kill on close
        if (job == IntPtr.Zero || !SetInformationJobObject(job, 9, ref info, Marshal.SizeOf(info))) throw new Win32Exception();
    }
    public void Add(Process p) { if (!AssignProcessToJobObject(job, p.Handle)) throw new Win32Exception(); }
    public void Dispose() { if (job != IntPtr.Zero) { CloseHandle(job); job = IntPtr.Zero; } }
}

sealed class Hub : Form
{
    static readonly string Here = AppDomain.CurrentDomain.BaseDirectory;
    static readonly string Data = Environment.GetEnvironmentVariable("AIHUB_DATA") ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "AIHub");
    readonly JavaScriptSerializer json = new JavaScriptSerializer();
    readonly NotifyIcon tray = new NotifyIcon();
    readonly Label note = new Label();
    readonly Panel aside = new Panel();
    readonly object logLock = new object();
    readonly Queue<string> lastLines = new Queue<string>();
    WebView2 web;
    Process server;
    Cage cage;
    string origin = "", waitingUrl;
    bool ending, webReady, webFailed, bangla = true;
    int running, waiting;

    public Hub()
    {
        Text = "AI Hub";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        Font = new Font("Nirmala UI", 11f);
        BackColor = Color.FromArgb(0xec, 0xee, 0xea);
        MinimumSize = new Size(420, 480);
        StartPosition = FormStartPosition.CenterScreen;
        var area = Screen.PrimaryScreen.WorkingArea;
        Size = new Size(Math.Min(1360, area.Width - 40), Math.Min(880, area.Height - 40));
        RememberedSize();
        note.Dock = DockStyle.Fill;
        note.TextAlign = ContentAlignment.MiddleCenter;
        note.Text = L("AI Hub খুলছে…", "Opening AI Hub…");
        Controls.Add(note);

        tray.Icon = Icon;
        tray.Text = "AI Hub";
        tray.Visible = true;
        tray.DoubleClick += delegate { ComeForward(); };
        tray.BalloonTipClicked += delegate { ComeForward(); };
        TrayMenu();
        Load += delegate { try { StartServer(); } catch (Exception e) { Fail(e.Message); } };
    }

    string L(string bn, string en) { return bangla ? bn : en; }
    public void Later(Action a) { try { if (IsHandleCreated && !IsDisposed) BeginInvoke(a); } catch (InvalidOperationException) { } }
    void TrayMenu()
    {
        var m = new ContextMenuStrip();
        m.Items.Add(L("AI Hub খুলুন", "Open AI Hub"), null, delegate { ComeForward(); });
        m.Items.Add(L("কাজ থামিয়ে বন্ধ করুন", "Stop work and quit"), null, delegate { AskEnd(); });
        tray.ContextMenuStrip = m;
    }

    // ---- the server ----
    void StartServer()
    {
        Directory.CreateDirectory(Data);
        var node = Path.Combine(Here, "runtime", "node.exe");
        var i = new ProcessStartInfo(node, "--disable-warning=ExperimentalWarning \"" + Path.Combine(Here, "app", "server", "index.js") + "\"");
        i.WorkingDirectory = Data;
        i.UseShellExecute = false;
        i.CreateNoWindow = true;
        i.RedirectStandardInput = i.RedirectStandardOutput = i.RedirectStandardError = true;
        i.StandardOutputEncoding = i.StandardErrorEncoding = new UTF8Encoding(false);
        i.EnvironmentVariables["AIHUB_APP"] = "1";
        cage = new Cage();
        server = new Process { StartInfo = i, EnableRaisingEvents = true };
        server.OutputDataReceived += delegate(object s, DataReceivedEventArgs e) { if (e.Data != null) Line(e.Data); };
        server.ErrorDataReceived += delegate(object s, DataReceivedEventArgs e) { if (e.Data != null) Log(e.Data); };
        server.Exited += delegate { Later(ServerEnded); };
        server.Start();
        cage.Add(server);
        server.BeginOutputReadLine();
        server.BeginErrorReadLine();
    }
    void Tell(string word) { try { server.StandardInput.Write("\n" + word + "\n"); server.StandardInput.Flush(); } catch (Exception) { /* it has ended */ } }

    void Line(string s)
    {
        if (!s.StartsWith("@aihub ")) { Log(s); return; }
        Dictionary<string, object> m;
        try { m = json.Deserialize<Dictionary<string, object>>(s.Substring(7)); } catch (Exception) { return; }
        Later(delegate
        {
            var what = Str(m, "do");
            if (what == "show") ShowPage(Str(m, "url"));
            else if (what == "browse") Browse(Str(m, "url"));
            else if (what == "window") OpenWindow(Str(m, "line"));
            else if (what == "start") StartOutside(Str(m, "id"), Str(m, "file"), Str(m, "line"), Str(m, "path"));
            else if (what == "end") EndOutside(Str(m, "id"));
            else if (what == "state") State(m);
        });
    }
    static string Str(Dictionary<string, object> m, string k) { object v; return m.TryGetValue(k, out v) && v != null ? v.ToString() : ""; }
    static int Int(Dictionary<string, object> m, string k) { int n; return int.TryParse(Str(m, k), out n) ? n : 0; }

    void State(Dictionary<string, object> m)
    {
        int r = Int(m, "running"), w = Int(m, "waiting");
        if (!Visible && w > waiting) tray.ShowBalloonTip(8000, "AI Hub", L("একটা কাজ আপনার অপেক্ষায় আছে।", "Something is waiting for you."), ToolTipIcon.Info);
        else if (!Visible && r == 0 && running > 0 && w == 0) tray.ShowBalloonTip(8000, "AI Hub", L("চলতি কাজ শেষ হয়েছে।", "The running work has ended."), ToolTipIcon.Info);
        running = r;
        waiting = w;
        bool bn = Str(m, "lang") != "en";
        if (bn != bangla) { bangla = bn; TrayMenu(); }
        tray.Text = r > 0 ? L("AI Hub, কাজ চলছে", "AI Hub, working") : "AI Hub";
    }

    /// <summary>Windows for a maker's own installer or sign-in. They are not inside the cage, so they can finish when AI Hub is closed.</summary>
    void OpenWindow(string line)
    {
        int cut = line.IndexOf(' ');
        var name = cut > 0 ? line.Substring(0, cut) : line;
        var system = Environment.GetFolderPath(Environment.SpecialFolder.System);
        var file = name == "cmd.exe" ? Path.Combine(system, "cmd.exe") : name == "powershell.exe" ? Path.Combine(system, "WindowsPowerShell", "v1.0", "powershell.exe") : null;
        if (file == null) return;
        try { Process.Start(new ProcessStartInfo(file, line.Substring(cut + 1)) { UseShellExecute = true, WorkingDirectory = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile) }); }
        catch (Exception e) { Log(e.Message); }
    }

    /// <summary>A maker's own sign-in without a window. It opens the boss's browser, and a browser must not end together with AI Hub, so this too runs outside the cage.</summary>
    readonly Dictionary<string, Process> outside = new Dictionary<string, Process>();
    void StartOutside(string id, string file, string line, string path)
    {
        try
        {
            var i = new ProcessStartInfo(file, line) { UseShellExecute = false, CreateNoWindow = true, RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true, WorkingDirectory = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile) };
            i.StandardOutputEncoding = i.StandardErrorEncoding = new UTF8Encoding(false);
            if (path != "") i.EnvironmentVariables["PATH"] = path;
            var p = new Process { StartInfo = i, EnableRaisingEvents = true };
            DataReceivedEventHandler heard = delegate(object s, DataReceivedEventArgs e) { if (!string.IsNullOrEmpty(e.Data)) Later(delegate { Tell("out " + id + " " + Convert.ToBase64String(Encoding.UTF8.GetBytes(e.Data))); }); };
            p.OutputDataReceived += heard;
            p.ErrorDataReceived += heard;
            // the browser may hold on to the lines of the tool, so only the end of the tool itself counts
            p.Exited += delegate { int code = p.ExitCode; Thread.Sleep(300); Later(delegate { outside.Remove(id); Tell("over " + id + " " + code); }); };
            outside[id] = p;
            p.Start();
            p.BeginOutputReadLine();
            p.BeginErrorReadLine();
        }
        catch (Exception e) { outside.Remove(id); Tell("out " + id + " " + Convert.ToBase64String(Encoding.UTF8.GetBytes(e.Message))); Tell("over " + id + " -1"); }
    }
    /// <summary>Ends the sign-in tool and its own helpers. The browser it opened is nobody's child any more.</summary>
    void EndOutside(string id)
    {
        Process p;
        if (!outside.TryGetValue(id, out p)) return;
        try { if (!p.HasExited) Process.Start(new ProcessStartInfo(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.System), "taskkill.exe"), "/pid " + p.Id + " /T /F") { UseShellExecute = false, CreateNoWindow = true }); }
        catch (Exception e) { Log(e.Message); }
    }
    void Browse(string url)
    {
        Uri u;
        if (Uri.TryCreate(url, UriKind.Absolute, out u) && (u.Scheme == "http" || u.Scheme == "https"))
            try { Process.Start(new ProcessStartInfo(u.AbsoluteUri) { UseShellExecute = true }); } catch (Exception e) { Log(e.Message); }
    }

    void ServerEnded()
    {
        int code = server.ExitCode;
        if (ending || code == 0) { Finish(); return; }
        if (code == 3)
        {
            MessageBox.Show(this, L("AI Hub আরেকটা জানালায় আগে থেকে চলছে, বা অন্য কোনো প্রোগ্রাম তার জায়গা (4321) ব্যবহার করছে।\n\nstart.bat-এর কালো জানালা খোলা থাকলে সেটা বন্ধ করে AI Hub আবার খুলুন।", "AI Hub is already running in another window, or another program uses its place (4321).\n\nIf the black window of start.bat is open, close it and open AI Hub again."), "AI Hub", MessageBoxButtons.OK, MessageBoxIcon.Information);
            Finish();
            return;
        }
        Fail(L("AI Hub নিজে থেকে বন্ধ হয়ে গেছে।", "AI Hub stopped by itself."));
    }
    void Fail(string what)
    {
        string tail;
        lock (logLock) tail = string.Join("\n", lastLines.ToArray());
        ComeBack();
        var r = MessageBox.Show(this, what + "\n\n" + tail + "\n\n" + L("আবার চালু করব?", "Start it again?"), "AI Hub", MessageBoxButtons.YesNo, MessageBoxIcon.Warning);
        if (r == DialogResult.Yes)
        {
            try { if (cage != null) cage.Dispose(); StartServer(); return; } catch (Exception e) { MessageBox.Show(this, e.Message, "AI Hub"); }
        }
        Finish();
    }

    // ---- the page ----
    async void ShowPage(string url)
    {
        if (!url.StartsWith("http://127.0.0.1:")) return;
        origin = new Uri(url).GetLeftPart(UriPartial.Authority);
        waitingUrl = url;
        if (webFailed) { Browse(url); return; }
        if (web == null)
        {
            web = new WebView2 { Dock = DockStyle.Fill, Visible = false, DefaultBackgroundColor = BackColor };
            Controls.Add(web);
            try { await Prepare(); webReady = true; }
            catch (Exception e)
            {
                // no WebView2 on this PC: the usual browser shows the dashboard, and this window stays as the switch
                Log("No window of our own: " + e.Message);
                webFailed = true;
                Controls.Remove(web);
                InBrowser();
                Browse(waitingUrl);
                return;
            }
        }
        if (webReady) web.CoreWebView2.Navigate(waitingUrl);
    }
    async Task Prepare()
    {
        if (Program.InBrowser) throw new NotSupportedException("asked for the browser");
        var env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(Data, "window"), new CoreWebView2EnvironmentOptions(Program.TestPort > 0 ? "--remote-debugging-port=" + Program.TestPort : null) { Language = bangla ? "bn" : "en-US" });
        var o = env.CreateCoreWebView2ControllerOptions();
        o.IsInPrivateModeEnabled = true; // the key to the dashboard is never written to the disk
        await web.EnsureCoreWebView2Async(env, o);
        var c = web.CoreWebView2;
        c.Settings.AreDevToolsEnabled = false;
        c.Settings.IsStatusBarEnabled = false;
        c.Settings.IsPasswordAutosaveEnabled = false;
        c.Settings.IsGeneralAutofillEnabled = false;
        c.NewWindowRequested += delegate(object s, CoreWebView2NewWindowRequestedEventArgs e) { e.Handled = true; Browse(e.Uri); };
        c.NavigationStarting += delegate(object s, CoreWebView2NavigationStartingEventArgs e) { if (!e.Uri.StartsWith(origin + "/") && !e.Uri.StartsWith("about:")) { e.Cancel = true; Browse(e.Uri); } };
        c.NavigationCompleted += delegate { web.Visible = true; note.Visible = false; web.Focus(); };
        c.ProcessFailed += delegate(object s, CoreWebView2ProcessFailedEventArgs e) { Log("Window: " + e.ProcessFailedKind); if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited) Later(c.Reload); };
    }
    void InBrowser()
    {
        note.Dock = DockStyle.Fill;
        note.Text = L("AI Hub আপনার ব্রাউজারে খুলেছে।\nকাজের সময় এই জানালাটা খোলা রাখুন।", "AI Hub has opened in your browser.\nKeep this window open while you work.");
        aside.Dock = DockStyle.Bottom;
        aside.Height = 70;
        var b = new Button { Text = L("ব্রাউজারে আবার খুলুন", "Open in the browser again"), AutoSize = true, Left = 20, Top = 14, Height = 40 };
        b.Click += delegate { Tell("show"); };
        aside.Controls.Add(b);
        Controls.Add(aside);
        Size = new Size(520, 480);
    }

    // ---- opening and closing ----
    void ComeBack()
    {
        Show();
        if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
        Activate();
    }
    public void ComeForward() { if (ending) return; ComeBack(); if (webFailed) Tell("show"); }

    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        KeepSize();
        if (!ending && e.CloseReason != CloseReason.WindowsShutDown && e.CloseReason != CloseReason.ApplicationExitCall)
        {
            e.Cancel = true;
            if (running == 0) { EndAll(); return; }
            var r = Ask(L("কাজ চলছে। জানালা বন্ধ করলে কী হবে?", "Work is going on. What should happen?"), L("কাজ চলুক, জানালা লুকাও", "Keep working, hide the window"), L("কাজ থামিয়ে বন্ধ করো", "Stop the work and quit"), L("থাক", "Cancel"));
            if (r == 1)
            {
                Hide();
                tray.ShowBalloonTip(6000, "AI Hub", L("কাজ চলছে। ঘড়ির পাশের আইকন থেকে আবার খুলতে পারবেন।", "Still working. Open it again from the icon near the clock."), ToolTipIcon.Info);
            }
            else if (r == 2) EndAll();
            return;
        }
        if (!ending) { ending = true; Tell("quit"); } // Windows is shutting down
        base.OnFormClosing(e);
    }
    void AskEnd()
    {
        if (running == 0 || Ask(L("কাজ চলছে। থামিয়ে বন্ধ করব? পরে বাকিটা চালানো যাবে।", "Work is going on. Stop it and quit? You can go on with it later."), null, L("কাজ থামিয়ে বন্ধ করো", "Stop the work and quit"), L("থাক", "Cancel")) == 2) EndAll();
    }
    int Ask(string text, string one, string two, string three)
    {
        using (var f = new Form { Text = "AI Hub", Font = Font, Icon = Icon, FormBorderStyle = FormBorderStyle.FixedDialog, MaximizeBox = false, MinimizeBox = false, StartPosition = Visible ? FormStartPosition.CenterParent : FormStartPosition.CenterScreen, AutoSize = true, AutoSizeMode = AutoSizeMode.GrowAndShrink, TopMost = !Visible })
        {
            var box = new FlowLayoutPanel { FlowDirection = FlowDirection.TopDown, AutoSize = true, AutoSizeMode = AutoSizeMode.GrowAndShrink, WrapContents = false, Padding = new Padding(20, 18, 20, 14) };
            box.Controls.Add(new Label { Text = text, AutoSize = true, MaximumSize = new Size(440, 0), Margin = new Padding(3, 3, 3, 16) });
            int answer = 0;
            var all = new[] { one, two, three };
            for (int i = 0; i < 3; i++)
            {
                if (all[i] == null) continue;
                int n = i == 2 ? 0 : i + 1;
                var b = new Button { Text = all[i], Width = 440, Height = 44, Margin = new Padding(3, 3, 3, 6) };
                b.Click += delegate { answer = n; f.Close(); };
                box.Controls.Add(b);
                if (i == 2) f.CancelButton = b;
            }
            f.Controls.Add(box);
            f.ShowDialog(Visible ? this : null);
            return answer;
        }
    }

    /// <summary>First a word to the server, so it can end its work in order. Whatever is still there after ten seconds is ended by Windows.</summary>
    public async void EndAll()
    {
        if (ending) return;
        ending = true;
        if (web != null) web.Visible = false;
        note.Visible = true;
        note.BringToFront();
        note.Text = L("কাজ থামিয়ে AI Hub বন্ধ হচ্ছে…", "Stopping the work and closing AI Hub…");
        Tell("quit");
        for (int i = 0; i < 100 && server != null && !server.HasExited; i++) await Task.Delay(100);
        Finish();
    }
    void Finish()
    {
        ending = true;
        tray.Visible = false;
        foreach (var id in new List<string>(outside.Keys)) EndOutside(id);
        if (cage != null) cage.Dispose();
        Close();
        Application.Exit();
    }
    protected override void Dispose(bool all)
    {
        if (all) { tray.Dispose(); if (cage != null) cage.Dispose(); }
        base.Dispose(all);
    }

    // ---- small things that are remembered ----
    string SizeFile { get { return Path.Combine(Data, "window.txt"); } }
    void KeepSize()
    {
        if (webFailed) return;
        var r = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
        try { File.WriteAllText(SizeFile, r.X + " " + r.Y + " " + r.Width + " " + r.Height + " " + (WindowState == FormWindowState.Maximized ? 1 : 0)); } catch (Exception) { }
    }
    void RememberedSize()
    {
        try
        {
            var n = Array.ConvertAll(File.ReadAllText(SizeFile).Split(' '), int.Parse);
            var r = new Rectangle(n[0], n[1], n[2], n[3]);
            foreach (var s in Screen.AllScreens)
                if (r.Width >= 420 && r.Height >= 480 && s.WorkingArea.Contains(new Point(r.X + 60, r.Y + 10))) { StartPosition = FormStartPosition.Manual; Bounds = r; }
            if (n[4] == 1) WindowState = FormWindowState.Maximized;
        }
        catch (Exception) { /* first start */ }
    }
    void Log(string s)
    {
        if (s.Trim().Length == 0 || s.Contains("key=")) return;
        lock (logLock)
        {
            lastLines.Enqueue(s);
            while (lastLines.Count > 6) lastLines.Dequeue();
            try
            {
                var f = Path.Combine(Data, "aihub.log");
                if (File.Exists(f) && new FileInfo(f).Length > 1000000) File.Delete(f);
                File.AppendAllText(f, DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss ") + s + Environment.NewLine, Encoding.UTF8);
            }
            catch (Exception) { }
        }
    }
}
