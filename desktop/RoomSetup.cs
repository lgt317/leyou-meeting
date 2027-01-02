using System;
using System.IO;
using System.Linq;
using System.IO.Compression;
using System.Reflection;
using System.Diagnostics;
using System.Windows.Forms;
using System.Drawing;
using System.Threading.Tasks;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;

[assembly:AssemblyTitle("乐游会议室安装程序")]
[assembly:AssemblyProduct("乐游会议室")]
[assembly:AssemblyVersion("1.2.1.0")]

sealed class RoomSetup:Form {
    const string App="乐游会议室";
    static readonly string target=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Programs","LeyouMeetingPublic");
    static readonly string link=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory),App+" (Leyou Meeting).lnk");
    static readonly string main=Path.Combine(target,App+".exe");
    static readonly Regex Valid=new Regex(@"\A[\u4e00-\u9fffA-Za-z0-9]{1,8}\z");
    static void Extract(string folder,string nickname,Action<int> status){
        if(!Valid.IsMatch(nickname))throw new IOException("请填写 1 至 8 个汉字、字母或数字。");
        string root=Path.GetFullPath(folder)+Path.DirectorySeparatorChar;
        if(Directory.Exists(folder))throw new IOException("安装目录已存在，请检查。");
        Directory.CreateDirectory(folder);
        var utf=new UTF8Encoding(false,true);
        using(var data=Assembly.GetExecutingAssembly().GetManifestResourceStream("Room.package"))
        using(var zip=new ZipArchive(data,ZipArchiveMode.Read,false,Encoding.UTF8)){
            long sum=zip.Entries.Sum(e=>e.Length),done=0;
            int last=0;
            var buf=new byte[262144];
            foreach(var item in zip.Entries){
                string rel=item.FullName.Replace('\\','/');
                string path=Path.GetFullPath(Path.Combine(root,rel));
                if(!path.StartsWith(root,StringComparison.OrdinalIgnoreCase)||rel.Contains(":"))throw new IOException("文件路径异常。");
                Directory.CreateDirectory(Path.GetDirectoryName(path));
                using(var src=item.Open())
                using(var dest=new FileStream(path,FileMode.CreateNew,FileAccess.Write,FileShare.None)){
                    if(rel=="recovery.mjs"||rel.StartsWith("web/")){
                        using(var r=new StreamReader(src,utf)){
                            var txt=r.ReadToEnd().Replace("小乐",nickname);
                            byte[] body=utf.GetBytes(txt);
                            dest.Write(body,0,body.Length);done+=item.Length;
                        }
                    }else{
                        int got;
                        while((got=src.Read(buf,0,buf.Length))!=0){
                            dest.Write(buf,0,got);done+=got;
                            int pct=(int)(done*100/sum);
                            if(pct>last){status(pct);last=pct;}
                        }
                        if(dest.Length!=item.Length)throw new IOException("安装包不完整，请重新复制。");
                    }
                }
            }
        }
        foreach(string name in new[]{"乐游会议室.exe","server.mjs","bin/node.exe",
            "local-agy.mjs","project.mjs","web/index.html"})
            if(!File.Exists(Path.Combine(folder,name)))throw new IOException("所需文件缺失。");
    }
    static void Shortcut(string path,string exe){
        dynamic shell=Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell",true));
        dynamic l=shell.CreateShortcut(path);
        if(File.Exists(path)&&!string.Equals((string)l.TargetPath,exe,StringComparison.OrdinalIgnoreCase))
            throw new IOException("桌面已有其他同名快捷方式，请先将它改名。");
        l.TargetPath=exe;l.WorkingDirectory=Path.GetDirectoryName(exe);l.IconLocation=Path.Combine(Path.GetDirectoryName(exe),"desktop","leyou-v120.ico")+",0";l.Description=App;l.Save();
    }
    readonly Color green=Color.FromArgb(18,103,85),ink=Color.FromArgb(26,65,58),dim=Color.FromArgb(73,105,96);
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
    readonly float scale;
    bool busy=false;
    int P(int n){return (int)Math.Round(scale*n);}
    T Put<T>(T ctrl,int x,int y,int w,int h)where T:Control{
        ctrl.SetBounds(P(x),P(y),P(w),P(h));Controls.Add(ctrl);return ctrl;
    }
    static void InstallPrepared(string work,string destination,bool updating){
        if(!updating){Directory.Move(work,destination);return;}
        if((File.GetAttributes(destination)&FileAttributes.ReparsePoint)!=0||
            !File.Exists(Path.Combine(destination,"server.mjs"))||
            !File.Exists(Path.Combine(destination,"local-agy.mjs"))||
            !File.ReadAllText(Path.Combine(destination,"server.mjs")).Contains("leyou-meeting-v"))
            throw new IOException("无法确认旧版安装目录，已停止更新。");
        System.Threading.EventWaitHandle running;
        if(System.Threading.EventWaitHandle.TryOpenExisting(@"Local\LeyouMeetingPublicDesktop_17846_Show",out running)){
            running.Dispose();throw new IOException("请先从托盘大退乐游会议室，再点更新。");
        }
        if(System.Net.NetworkInformation.IPGlobalProperties.GetIPGlobalProperties().GetActiveTcpListeners().Any(p=>p.Port==17846))
            throw new IOException("旧版服务仍在运行，请先退出会议室。");
        string backup=destination+"-backup-"+Guid.NewGuid().ToString("N").Substring(0,10);
        Directory.Move(destination,backup);
        try{Directory.Move(work,destination);}
        catch{Directory.Move(backup,destination);throw;}
    }
    RoomSetup(){
        bool updating=File.Exists(main);
        Text="安装乐游会议室";Icon=BrandIcon(SystemInformation.IconSize.Width);
        AutoScaleMode=AutoScaleMode.None;Font=new Font("Microsoft YaHei UI",10);
        using(var g=Graphics.FromHwnd(IntPtr.Zero))scale=g.DpiX/96f;
        StartPosition=FormStartPosition.CenterScreen;FormBorderStyle=FormBorderStyle.FixedDialog;
        MinimizeBox=true;MaximizeBox=false;ClientSize=new Size(P(512),P(416));BackColor=Color.FromArgb(247,249,245);ForeColor=ink;
        using(var mark=BrandIcon(P(42)))
            Put(new PictureBox{Image=mark.ToBitmap(),SizeMode=PictureBoxSizeMode.CenterImage},27,24,42,42);
        Put(new Label{Text=App,Font=new Font(Font.FontFamily,18,FontStyle.Bold),TextAlign=ContentAlignment.MiddleLeft},80,22,383,47);
        Put(new Label{Text="主持人昵称",Font=new Font(Font,FontStyle.Bold)},27,94,112,28);
        var name=Put(new TextBox{Text="小乐",MaxLength=8,Font=new Font(Font.FontFamily,12)},144,89,205,35);
        Put(new Label{Text="最多 8 个字",ForeColor=dim},364,96,120,30);
        Put(new Label{Text="昵称会出现在成员列表、讨论和纪要中。记录保存在个人目录下的 Leyou Meetings 文件夹。",ForeColor=dim},27,140,456,51);
        Text="安装乐游会议室 · Leyou Meeting";
        Put(new Label{Text="请用本机的 Codex 和 Antigravity CLI 登录。图片和文本开箱可用。Office、PDF 解析和语音需要可选组件。",ForeColor=dim},27,204,458,55);
        const long space=200000000L;
        const string required="200 MB";
        var info=Put(new Label{Text="将创建桌面快捷方式，请预留 "+required+" 可用空间。",ForeColor=green},27,276,462,28);
        var bar=Put(new ProgressBar(),29,306,449,8);
        var stop=Put(new Button{Text="取消",DialogResult=DialogResult.Cancel,FlatStyle=FlatStyle.Flat},207,346,103,42);
        stop.FlatAppearance.BorderColor=Color.FromArgb(195,216,209);
        var install=Put(new Button{Text="安装并打开",FlatStyle=FlatStyle.Flat,BackColor=green,ForeColor=Color.White},324,346,155,42);
        if(updating){
            Text="更新乐游会议室 · 1.2.1";
            install.Text="更新并打开";
            info.Text="先从托盘大退。更新会保留旧版备份和会议记录。";
            string old=Path.Combine(target,"web","meeting.mjs");
            if(File.Exists(old)){
                var match=Regex.Match(File.ReadAllText(old),@"host:'([^']+)'");
                if(match.Success&&Valid.IsMatch(match.Groups[1].Value))name.Text=match.Groups[1].Value;
            }
        }
        install.FlatAppearance.BorderSize=0;AcceptButton=install;CancelButton=stop;
        FormClosing+=(s,e)=>{if(busy)e.Cancel=true;};
        install.Click+=async(s,e)=>{
            string n=name.Text.Trim();
            if(!Valid.IsMatch(n)||Regex.IsMatch(n,@"^(?:GPT|Gemini)$",RegexOptions.IgnoreCase)){
                MessageBox.Show(this,"请输入 1 至 8 个汉字、字母或数字，并与两位员工的名字区分。",App);return;
            }
            busy=true;stop.Enabled=install.Enabled=name.Enabled=false;
            try{
                {
                    if(!updating&&File.Exists(link))throw new IOException("桌面已有同名快捷方式，请先移开原快捷方式。");
                    if(!updating&&Directory.Exists(target))throw new IOException("目标文件夹已经存在。请先检查 "+target);
                    if(new DriveInfo(Path.GetPathRoot(target)).AvailableFreeSpace<space)throw new IOException("安装盘空间不足，请预留 "+required+"。");
                    string work=target+"-"+Guid.NewGuid().ToString("N").Substring(0,10);
                    info.Text="正在准备会议室…";
                    var progress=new Progress<int>(p=>{bar.Value=p;info.Text="正在安装本地组件   "+p+"%";});
                    try{
                        await Task.Run(()=>Extract(work,n,((IProgress<int>)progress).Report));
                        InstallPrepared(work,target,updating);
                    }catch{
                        if(Directory.Exists(work)&&(File.GetAttributes(work)&FileAttributes.ReparsePoint)==0&&Path.GetFullPath(work).StartsWith(target+"-",StringComparison.OrdinalIgnoreCase))
                            Directory.Delete(work,true);
                        throw;
                    }
                }
                Shortcut(link,main);
                Process.Start(new ProcessStartInfo(main){WorkingDirectory=target});
                busy=false;Close();
            }catch(Exception ex){
                busy=false;stop.Enabled=install.Enabled=name.Enabled=true;info.Text="安装未完成";
                MessageBox.Show(this,ex.Message,App,MessageBoxButtons.OK,MessageBoxIcon.Warning);
            }
        };
    }
    [DllImport("user32.dll")]static extern bool SetProcessDPIAware();
    [STAThread]static void Main(){
        SetProcessDPIAware();Application.EnableVisualStyles();Application.SetCompatibleTextRenderingDefault(false);
        try{
            Application.Run(new RoomSetup());
        }catch(Exception ex){MessageBox.Show(ex.Message,App,MessageBoxButtons.OK,MessageBoxIcon.Warning);}
    }
}
