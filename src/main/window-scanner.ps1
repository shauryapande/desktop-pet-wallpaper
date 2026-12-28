param(
  [int]$ExcludePid = 0,
  [switch]$Server
)

[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Add-Type -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

public class WinScanner {
  public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

  [DllImport("user32.dll")]
  public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);

  [DllImport("user32.dll")]
  public static extern bool IsWindowVisible(IntPtr hWnd);

  [DllImport("user32.dll")]
  public static extern bool IsIconic(IntPtr hWnd);

  [DllImport("user32.dll")]
  public static extern bool IsZoomed(IntPtr hWnd);

  [DllImport("user32.dll")]
  public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);

  [DllImport("user32.dll")]
  public static extern int GetWindowTextLength(IntPtr hWnd);

  [DllImport("user32.dll")]
  public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

  [DllImport("user32.dll")]
  public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);

  [DllImport("user32.dll")]
  public static extern IntPtr GetForegroundWindow();

  [DllImport("user32.dll")]
  public static extern int GetSystemMetrics(int nIndex);

  [DllImport("user32.dll")]
  public static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);

  [DllImport("dwmapi.dll")]
  public static extern int DwmGetWindowAttribute(IntPtr hwnd, int dwAttribute, out RECT pvAttribute, int cbAttribute);

  [DllImport("dwmapi.dll")]
  public static extern int DwmGetWindowAttribute(IntPtr hwnd, int dwAttribute, out int pvAttribute, int cbAttribute);

  [DllImport("user32.dll")]
  public static extern int GetWindowLong(IntPtr hWnd, int nIndex);

  [DllImport("user32.dll")]
  public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);

  [StructLayout(LayoutKind.Sequential)]
  public struct RECT {
    public int Left;
    public int Top;
    public int Right;
    public int Bottom;
  }

  public class WinInfo {
    public long hwnd;
    public string title;
    public int left;
    public int top;
    public int right;
    public int bottom;
  }

  public static void SendToBottom(long hwndVal) {
    IntPtr HWND_BOTTOM = new IntPtr(1);
    const uint SWP_NOSIZE = 0x0001;
    const uint SWP_NOMOVE = 0x0002;
    const uint SWP_NOACTIVATE = 0x0010;
    SetWindowPos(new IntPtr(hwndVal), HWND_BOTTOM, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
  }

  public static bool IsForegroundFullscreen(int excludePid) {
    IntPtr fg = GetForegroundWindow();
    if (fg == IntPtr.Zero) return false;
    uint pid = 0;
    GetWindowThreadProcessId(fg, out pid);
    if (excludePid > 0 && pid == (uint)excludePid) return false;

    var clsSb = new StringBuilder(128);
    GetClassName(fg, clsSb, clsSb.Capacity);
    string cls = clsSb.ToString();
    if (cls == "Progman" || cls == "WorkerW" || cls == "Shell_TrayWnd") return false;

    int sw = GetSystemMetrics(0);
    int sh = GetSystemMetrics(1);
    RECT r;
    if (!GetWindowRect(fg, out r)) return false;
    return (r.Left <= 0 && r.Top <= 0 && r.Right >= sw && r.Bottom >= sh && !IsZoomed(fg));
  }

  public static List<WinInfo> GetTopLevelWindows(int excludePid) {
    var list = new List<WinInfo>();
    const int DWMWA_EXTENDED_FRAME_BOUNDS = 9;
    const int DWMWA_CLOAKED = 14;
    const int GWL_EXSTYLE = -20;
    const int WS_EX_TOOLWINDOW = 0x00000080;

    EnumWindows((hWnd, lParam) => {
      if (!IsWindowVisible(hWnd) || IsIconic(hWnd) || IsZoomed(hWnd)) return true;

      int exStyle = GetWindowLong(hWnd, GWL_EXSTYLE);
      if ((exStyle & WS_EX_TOOLWINDOW) != 0) return true;

      uint pid = 0;
      GetWindowThreadProcessId(hWnd, out pid);
      if (excludePid > 0 && pid == (uint)excludePid) return true;

      int cloaked = 0;
      if (DwmGetWindowAttribute(hWnd, DWMWA_CLOAKED, out cloaked, sizeof(int)) == 0 && cloaked != 0) {
        return true;
      }

      int len = GetWindowTextLength(hWnd);
      if (len <= 0) return true;
      var sb = new StringBuilder(len + 1);
      GetWindowText(hWnd, sb, sb.Capacity);
      string title = sb.ToString();
      if (string.IsNullOrWhiteSpace(title)) return true;
      if (title == "Program Manager" || title == "Settings" || title == "Windows Input Experience") return true;

      RECT r;
      if (DwmGetWindowAttribute(hWnd, DWMWA_EXTENDED_FRAME_BOUNDS, out r, Marshal.SizeOf(typeof(RECT))) != 0) {
        if (!GetWindowRect(hWnd, out r)) return true;
      }

      int width = r.Right - r.Left;
      int height = r.Bottom - r.Top;
      if (width < 140 || height < 90) return true;

      list.Add(new WinInfo {
        hwnd = hWnd.ToInt64(),
        title = title,
        left = r.Left,
        top = r.Top,
        right = r.Right,
        bottom = r.Bottom
      });
      return true;
    }, IntPtr.Zero);

    return list;
  }
}
"@

function Emit-Windows {
  $wins = [WinScanner]::GetTopLevelWindows($ExcludePid)
  $fs = [WinScanner]::IsForegroundFullscreen($ExcludePid)
  $payload = @{
    fullscreen = $fs
    windows = if ($null -eq $wins -or $wins.Count -eq 0) { @() } else { @($wins) }
  }
  ConvertTo-Json -InputObject $payload -Compress -Depth 4
}

if ($Server) {
  while ($null -ne ($line = [Console]::In.ReadLine())) {
    if ($line -eq "QUIT") { break }
    if ($line.StartsWith("BOTTOM ")) {
      $hwndStr = $line.Substring(7).Trim()
      [long]$hwndNum = 0
      if ([long]::TryParse($hwndStr, [ref]$hwndNum) -and $hwndNum -ne 0) {
        [WinScanner]::SendToBottom($hwndNum)
      }
      continue
    }
    Emit-Windows
  }
} else {
  Emit-Windows
}
