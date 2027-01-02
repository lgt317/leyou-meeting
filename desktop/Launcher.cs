using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;

[assembly: AssemblyTitle("乐游会议室")]
[assembly: AssemblyProduct("乐游会议室")]
[assembly: AssemblyDescription("启动本机会议服务并打开乐游会议室")]

internal static class Launcher
{
    private const string Title = "乐游会议室 · Leyou Meeting";
    private const string TaskbarTitle = "leyou";
    private const string RoomMarker = "LeyouMeetingPublicDesktop_17846_Window";
    private const string Url = "http://127.0.0.1:17846/";
    private static readonly string Root = AppDomain.CurrentDomain.BaseDirectory;
    private static readonly string Programs = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
    private static readonly string Chrome = FindBrowser();
    static string FindBrowser(){
        string[] roots={Programs,Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86),Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData)};
        foreach(string rel in new[]{@"Google\Chrome\Application\chrome.exe",@"Microsoft\Edge\Application\msedge.exe"})
            foreach(string r in roots)if(File.Exists(Path.Combine(r,rel)))return Path.Combine(r,rel);
        return "";
    }
    static string Node {get{return Path.Combine(Root,@"bin\node.exe");}}
    static void SignIn(string id){
        using(Process.Start(new ProcessStartInfo(Node,"login.mjs "+id){WorkingDirectory=Root,UseShellExecute=false})){}
    }
    static void ChooseAgy(){
        using(var dialog=new OpenFileDialog{Title="选择可信的 Antigravity 命令行 agy.exe",Filter="Antigravity 命令行 (agy.exe)|agy.exe",CheckFileExists=true,Multiselect=false}){
            if(dialog.ShowDialog()!=DialogResult.OK)return;
            if(!String.Equals(Path.GetFileName(dialog.FileName),"agy.exe",StringComparison.OrdinalIgnoreCase)
               || !Regex.IsMatch(dialog.FileName,@"^[a-zA-Z]:\\"))
                throw new IOException("请选择本机的 agy.exe。Antigravity.exe 是桌面程序，不能代替命令行。");
            string dir=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"LeyouMeetingPublic");
            Directory.CreateDirectory(dir);
            File.WriteAllText(Path.Combine(dir,"agy-path.txt"),dialog.FileName,new System.Text.UTF8Encoding(false));
            MessageBox.Show("已记住本机位置。请保持文件在原处，选择「登录二号 Gemini」或回到会议室点「重新检测」。",Title);
        }
    }
    static void Records(){
        var root=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),"Leyou Meetings");
        Directory.CreateDirectory(root);
        Process.Start(new ProcessStartInfo(root){UseShellExecute=true});
    }
    private const string Instance = @"Local\LeyouMeetingPublicDesktop_17846_Show";

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern IntPtr FindWindow(string className, string title);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern IntPtr FindWindowEx(IntPtr parent, IntPtr after, string className, string title);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern bool SetProp(IntPtr window, string name, IntPtr value);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern IntPtr GetProp(IntPtr window, string name);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern IntPtr SendMessageTimeout(IntPtr window, uint message, IntPtr param,
        string text, uint flags, uint timeout, out IntPtr result);
    [DllImport("user32.dll")]
    private static extern bool IsIconic(IntPtr handle);
    [DllImport("user32.dll")]
    private static extern bool ShowWindowAsync(IntPtr handle, int command);
    [DllImport("user32.dll")]
    private static extern bool SetForegroundWindow(IntPtr handle);
    [DllImport("user32.dll")]
    private static extern uint GetWindowThreadProcessId(IntPtr handle, out int processId);
    [DllImport("user32.dll")]
    private static extern bool PostMessage(IntPtr handle, uint message, IntPtr wParam, IntPtr lParam);

    private static HttpWebRequest LocalRequest(string path)
    {
        var request = (HttpWebRequest)WebRequest.Create(Url + path);
        request.Proxy = null;
        request.AllowAutoRedirect = false;
        request.KeepAlive = false;
        request.Timeout = request.ReadWriteTimeout = 1500;
        return request;
    }

    // Only open the local URL after the service identifies itself as this project's version.
    private static bool Ready(string appId)
    {
        var request = LocalRequest("ping");
        try
        {
            using (var response = (HttpWebResponse)request.GetResponse())
            using (var reader = new StreamReader(response.GetResponseStream()))
            {
                var buffer = new char[256];
                string reply = new string(buffer, 0, reader.ReadBlock(buffer, 0, buffer.Length));
                if (response.StatusCode == HttpStatusCode.OK &&
                    Regex.Replace(reply, @"\s+", "") == "{\"app\":\"" + appId + "\"}") return true;
                throw new InvalidOperationException("端口 17846 正由其他程序或其他版本的会议室使用。请先关闭占用端口的程序。");
            }
        }
        catch (WebException error)
        {
            if (error.Response != null) error.Response.Close();
            if (error.Status == WebExceptionStatus.ConnectFailure ||
                error.Status == WebExceptionStatus.Timeout) return false;
            throw new InvalidOperationException("无法确认端口 17846 上的服务。请检查是否有其他程序占用了这个端口。");
        }
    }

    private static string ServiceId()
    {
        string entry = Path.Combine(Root, "server.mjs");
        if (!File.Exists(entry))
            throw new FileNotFoundException("找不到会议室文件。请将启动程序保留在工程目录中，桌面使用快捷方式。");
        var version = Regex.Match(File.ReadAllText(entry), @"\bconst\s+appId\s*=\s*['""](leyou-meeting-v\d+)['""]");
        if (!version.Success) throw new InvalidDataException("无法识别本机会议服务版本，请检查 server.mjs。");
        return version.Groups[1].Value;
    }

    internal static bool EnsureService(string appId)
    {
        if (Ready(appId)) return false;

        string node = Node;
        if (!File.Exists(node)) throw new FileNotFoundException("安装目录缺少 bin/node.exe，请重新安装。");
        using (var service = Process.Start(new ProcessStartInfo(node, "server.mjs --background") {
            WorkingDirectory = Root, UseShellExecute = false, CreateNoWindow = true
        }))
        {
            var timer = Stopwatch.StartNew();
            while (timer.ElapsedMilliseconds < 15000)
            {
                Thread.Sleep(150);
                if (Ready(appId)) return true;
                if (service.HasExited) break;
            }
        }
        throw new InvalidOperationException("本机会议服务未能启动。请检查安装目录并重新打开。");
    }

    // Use the existing authenticated shutdown route. Never kill a process by name or port.
    internal static void StopService(string appId)
    {
        if (!Ready(appId)) throw new InvalidOperationException("本机会议服务暂时没有响应。");
        string token;
        using (var response = LocalRequest("").GetResponse())
        using (var reader = new StreamReader(response.GetResponseStream()))
        {
            var head = new char[1024];
            var html = new string(head, 0, reader.ReadBlock(head, 0, head.Length));
            token = Regex.Match(html, @"<meta name=""leyou-meeting"" content=""([0-9a-f-]{36})"">").Groups[1].Value;
        }
        if (token.Length == 0) throw new InvalidOperationException("无法确认本机服务，请在会议室窗口中退出。");
        var stop = LocalRequest("stop");
        stop.Method = "POST";
        stop.Headers["Origin"] = Url.TrimEnd('/');
        stop.Headers["x-leyou-meeting"] = token;
        stop.ContentType = "application/json";
        stop.ContentLength = 2;
        using (var body = stop.GetRequestStream()) body.Write(new byte[] { 123, 125 }, 0, 2);
        try
        {
            using (var response = stop.GetResponse())
            using (var reader = new StreamReader(response.GetResponseStream()))
                if (reader.ReadLine() != "{\"stopped\":true}")
                    throw new InvalidOperationException("未确认服务已停止，请稍后重试。");
        }
        catch (WebException error)
        {
            using (var response = error.Response as HttpWebResponse)
                if (response != null && response.StatusCode == HttpStatusCode.Conflict)
                    throw new InvalidOperationException("还有发言或保存任务进行中，请等完成后再大退。");
            throw;
        }
    }

    private static IntPtr RoomWindow()
    {
        // A normal tab has the browser name in the title. Never close the whole browser.
        // Only accept a short caption on a window we identified before renaming.
        // The marker survives tray restarts and goes away with the Chrome window.
        IntPtr handle = IntPtr.Zero;
        while ((handle = FindWindowEx(IntPtr.Zero, handle, "Chrome_WidgetWin_1", TaskbarTitle)) != IntPtr.Zero)
            if (GetProp(handle, RoomMarker) != IntPtr.Zero) break;
        bool needsCaption = handle == IntPtr.Zero;
        if (needsCaption) handle = FindWindow("Chrome_WidgetWin_1", Title);
        if (handle == IntPtr.Zero) return handle;
        int pid;
        GetWindowThreadProcessId(handle, out pid);
        try
        {
            using (var process = Process.GetProcessById(pid))
                if (String.Equals(process.MainModule.FileName, Chrome, StringComparison.OrdinalIgnoreCase))
                {
                    if (needsCaption && SetProp(handle, RoomMarker, new IntPtr(1)))
                    {
                        const uint WM_SETTEXT = 0x000C, SMTO_ABORTIFHUNG = 2;
                        IntPtr result;
                        SendMessageTimeout(handle, WM_SETTEXT, IntPtr.Zero, TaskbarTitle, SMTO_ABORTIFHUNG, 200, out result);
                    }
                    return handle;
                }
        }
        catch (ArgumentException) { } // Closed during lookup.
        catch (InvalidOperationException) { }
        catch (System.ComponentModel.Win32Exception) { }
        return IntPtr.Zero;
    }

    private static void Activate(IntPtr handle)
    {
        if (IsIconic(handle)) ShowWindowAsync(handle, 9);
        SetForegroundWindow(handle);
    }

    [DllImport("user32.dll", CharSet=CharSet.Unicode)]
    static extern uint PrivateExtractIcons(string file,int index,int width,int height,out IntPtr handle,IntPtr id,uint count,uint flags);
    [DllImport("user32.dll")] static extern bool DestroyIcon(IntPtr icon);
    static Icon BrandIcon(int pixels){
        IntPtr h;
        if(PrivateExtractIcons(Application.ExecutablePath,0,pixels,pixels,out h,IntPtr.Zero,1,0)!=1 || h==IntPtr.Zero)
            return Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        try { using(var icon=Icon.FromHandle(h)) return (Icon)icon.Clone(); }
        finally { DestroyIcon(h); }
    }
    // Render the caption and taskbar separately at the monitor DPI.
    private sealed class TaskbarIcon : IDisposable
    {
        private const uint WM_GETICON = 0x007F, WM_SETICON = 0x0080;
        private const uint SMTO_ABORTIFHUNG = 2, IMAGE_ICON = 1, LR_LOADFROMFILE = 0x10;
        private readonly IntPtr kind;
        private readonly int logical;
        internal TaskbarIcon(bool small) { kind = new IntPtr(small ? 0 : 1); logical = small ? 16 : 24; }
        private readonly string file = Path.Combine(Root, "desktop", "leyou-v120.ico");
        private IntPtr current;
        private int pixels;

        [DllImport("user32.dll")]
        private static extern uint GetDpiForWindow(IntPtr window);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern IntPtr LoadImage(IntPtr module, string path, uint type, int x, int y, uint flags);
        [DllImport("user32.dll")]
        private static extern bool DestroyIcon(IntPtr icon);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern IntPtr SendMessageTimeout(IntPtr window, uint message, IntPtr kind,
            IntPtr value, uint flags, uint timeout, out IntPtr result);

        internal void Refresh(IntPtr window)
        {
            if (window == IntPtr.Zero) return;
            uint dpi = GetDpiForWindow(window);
            if (dpi == 0) return;
            int size = (int)((logical * dpi + 48) / 96);
            IntPtr shown;
            if (SendMessageTimeout(window, WM_GETICON, kind, IntPtr.Zero, SMTO_ABORTIFHUNG, 80, out shown) == IntPtr.Zero)
                return;
            if (size == pixels && shown == current) return;
            IntPtr next = size == pixels ? current :
                LoadImage(IntPtr.Zero, file, IMAGE_ICON, size, size, LR_LOADFROMFILE);
            if (next == IntPtr.Zero) PrivateExtractIcons(Application.ExecutablePath,0,size,size,out next,IntPtr.Zero,1,0);
            if (next == IntPtr.Zero) return;
            IntPtr replaced;
            if (SendMessageTimeout(window, WM_SETICON, kind, next, SMTO_ABORTIFHUNG, 80, out replaced) == IntPtr.Zero)
            {
                if (next != current) DestroyIcon(next);
                return;
            }
            // Only the handles we loaded belong to this process.
            if (current != IntPtr.Zero && current != next) DestroyIcon(current);
            current = next;
            pixels = size;
        }

        public void Dispose()
        {
            if (current != IntPtr.Zero) DestroyIcon(current);
            current = IntPtr.Zero;
            pixels = 0;
        }
    }

    private sealed class Tray : ApplicationContext
    {
        private readonly string appId;
        private readonly EventWaitHandle show;
        private readonly NotifyIcon icon = new NotifyIcon();
        private readonly Icon logo = BrandIcon(SystemInformation.SmallIconSize.Width);
        private readonly TaskbarIcon taskbar = new TaskbarIcon(false), caption = new TaskbarIcon(true);
        private void RefreshIcons(IntPtr handle) { taskbar.Refresh(handle); caption.Refresh(handle); }
        private readonly ContextMenuStrip menu = new ContextMenuStrip();
        private readonly System.Windows.Forms.Timer timer = new System.Windows.Forms.Timer { Interval = 250 };
        private readonly Stopwatch opening = new Stopwatch();
        private int ticks, misses;
        private bool probing, stopping, launching;

        internal Tray(string id, EventWaitHandle signal)
        {
            appId = id;
            show = signal;
            menu.Items.Add("打开乐游会议室", null, (s,e) => Open());
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add("登录一号 GPT",null,(s,e)=>{try{SignIn("codex");}catch(Exception ex){Warn(ex);}});
            menu.Items.Add("登录二号 Gemini",null,(s,e)=>{try{SignIn("agy");}catch(Exception ex){Warn(ex);}});
            menu.Items.Add("指定二号命令行…",null,(s,e)=>{try{ChooseAgy();}catch(Exception ex){Warn(ex);}});
            menu.Items.Add("打开会议记录目录",null,(s,e)=>{try{Records();}catch(Exception ex){Warn(ex);}});
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add("大退", null, (s,e) => Quit());
            icon.Text = Title;
            icon.Icon = logo;
            icon.ContextMenuStrip = menu;
            icon.MouseClick += (s,e) => { if (e.Button == MouseButtons.Left) Open(); };
            icon.Visible = true;
            timer.Tick += Tick;
            timer.Start();
        }

        internal async void Open(bool ready = false)
        {
            if (stopping || launching) return;
            launching = true;
            try
            {
                IntPtr handle = RoomWindow();
                if (handle != IntPtr.Zero) { opening.Reset(); Activate(handle); return; }
                if (!ready)
                {
                    // The window's own exit button can stop Node just before another launch.
                    await Task.Run(() => EnsureService(appId));
                    misses = 0;
                    handle = RoomWindow();
                    if (handle != IntPtr.Zero) { Activate(handle); return; }
                    if (opening.IsRunning && opening.ElapsedMilliseconds < 1800) return;
                }
                using (Process.Start(new ProcessStartInfo(Chrome, "--no-first-run --no-default-browser-check --user-data-dir=\""+Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"LeyouMeetingPublic","browser")+"\" --app="+Url) {
                    WorkingDirectory = Root, UseShellExecute = false
                })) { }
                opening.Restart();
            }
            catch (Exception error) { Warn(error); }
            finally { launching = false; }
        }

        private async void Tick(object sender, EventArgs e)
        {
            if (stopping) return;
            if (show.WaitOne(0)) Open();
            if (launching) return;
            if (opening.IsRunning) {
                IntPtr window = RoomWindow();
                if (window != IntPtr.Zero) RefreshIcons(window);
                if (opening.ElapsedMilliseconds >= 1800 || window != IntPtr.Zero) opening.Reset();
            }
            if (++ticks < 8 || probing) return;
            ticks = 0;
            probing = true;
            bool alive;
            try { alive = await Task.Run(() => Ready(appId)); }
            catch { alive = false; }
            finally { probing = false; }
            if (stopping || launching) return;
            if (alive) { misses = 0; RefreshIcons(RoomWindow()); }
            else if (++misses >= 2) ExitThread();
        }

        private async void Quit()
        {
            if (stopping || launching) return;
            stopping = true;
            try
            {
                IntPtr handle = RoomWindow();
                if (handle != IntPtr.Zero)
                {
                    Activate(handle);
                    // Ask Chrome to close normally, respecting the app's beforeunload protection.
                    if (!PostMessage(handle, 0x0010, IntPtr.Zero, IntPtr.Zero))
                        throw new InvalidOperationException("请先关闭会议室窗口，再从托盘大退。");
                    for (int i = 0; i < 40 && RoomWindow() != IntPtr.Zero; i++) await Task.Delay(100);
                    if (RoomWindow() != IntPtr.Zero)
                        throw new InvalidOperationException("会议室窗口仍在使用，已保留后台服务。");
                }
                await Task.Run(() => StopService(appId));
                ExitThread();
            }
            catch (Exception error) { stopping = false; Warn(error); }
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing)
            {
                timer.Dispose();
                icon.Visible = false;
                icon.Dispose();
                menu.Dispose();
                logo.Dispose();
                taskbar.Dispose();
                caption.Dispose();
            }
            base.Dispose(disposing);
        }
    }

    private static void Warn(Exception error)
    {
        MessageBox.Show(error.Message, Title, MessageBoxButtons.OK, MessageBoxIcon.Warning);
    }

    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    [STAThread]
    private static int Main(string[] args)
    {
        try
        {
            SetProcessDPIAware();
            bool first, attach = Array.IndexOf(args, "--tray-only") >= 0;
            using (var show = new EventWaitHandle(false, EventResetMode.AutoReset, Instance, out first))
            {
                if (!first)
                {
                    if (!attach)
                    {
                        IntPtr handle = RoomWindow();
                        if (handle == IntPtr.Zero) show.Set();
                        else Activate(handle);
                    }
                    return 0;
                }
                if (!File.Exists(Chrome)) throw new FileNotFoundException("请先安装 Google Chrome 或 Microsoft Edge。");
                string id = ServiceId();
                if (attach) { if (!Ready(id)) return 0; }
                else EnsureService(id);
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                using (var tray = new Tray(id, show))
                {
                    if (!attach) tray.Open(true);
                    Application.Run(tray);
                }
            }
            return 0;
        }
        catch (Exception error)
        {
            Warn(error);
            return 1;
        }
    }
}
