# -*- coding: utf-8 -*-
"""DeepSeek Harness 静默启动器（无控制台窗口）

双击/快捷方式启动：
  1. 检测 http://127.0.0.1:3080 是否已在运行
  2. 未运行则静默启动 `pnpm dsh web`（CREATE_NO_WINDOW，不弹 cmd 黑框）
  3. 轮询等待就绪（最多 40 秒）
  4. 用默认浏览器打开带 token 的页面

启动器的自身错误写入 launcher.log；`pnpm dsh web` 的**完整**输出
（含插件激活失败的堆栈）追加写入 .dsh-home/dsh-web.log，不弹任何窗口。

为什么必须落盘：以前用 PIPE 读一行拿 URL 就 break，Python 退出后管道关闭，
之后所有启动错误随进程一起消失，现场只剩浏览器端一句「缺少 __ModuleLoader__
引导外观」——那句话与真因隔着三层，排障只能靠猜。而且 PIPE 满了子进程还会
阻塞写。改直写文件后，子进程也不依赖启动器存活。
"""
import os
import re
import shutil
import time
import subprocess
import traceback
import winreg

DSH_DIR = os.path.dirname(os.path.abspath(__file__))
URL = "http://127.0.0.1:3080"
NPM_BIN = os.path.expandvars(r"%APPDATA%\npm")
NODE_DIR = os.path.dirname(shutil.which("node") or "")
LOG = os.path.join(DSH_DIR, "launcher.log")
# launch token 落盘位置：服务已跑时拿不到新 token，从这里复用（token 在服务重启前一直有效）。
TOKEN_FILE = os.path.join(DSH_DIR, ".dsh-home", "dsh_web_token.txt")
# `pnpm dsh web` 的全部 stdout/stderr 追加到这里（见文件头「为什么必须落盘」）。
WEB_LOG = os.path.join(DSH_DIR, ".dsh-home", "dsh-web.log")

# Windows ACL 沙箱要求平台临时目录（os.tmpdir()）位于会话工作区之外：
# 会话工作区通常包含用户目录和仓库，而默认 TMP/TEMP
# 在其内部（AppData\Local\Temp），会触发 "Windows ACL temp root must be outside the
# workspace" 使所有 pwsh 调用失败。这里把 harness 进程的 TMP/TEMP 指到工作区外的
# 专用目录（仅影响 harness 及其子进程）：默认放在仓库所在盘的 Cache\dsh-temp，
# 可用 DSH_TEMP 覆盖，且不在任何工作区内。
DRIVE_ROOT = os.path.splitdrive(DSH_DIR)[0] + os.sep
DSH_TEMP = os.environ.get("DSH_TEMP", "").strip() or os.path.join(DRIVE_ROOT, "Cache", "dsh-temp")

CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
EDGE = r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"

CREATE_NO_WINDOW = 0x08000000


def log(msg):
    try:
        with open(LOG, "a", encoding="utf-8") as f:
            f.write(msg + "\n")
    except Exception:
        pass


def server_up():
    # 旧语义：HTTP 200 即就绪。新版本（0.1.2-alpha.1+）裸 URL 返回 401（浏览器
    # 鉴权），但 401 也说明 web 服务已监听，同样视为就绪。
    # urlopen 对 4xx 会抛 HTTPError 被 except 吞掉 → 误判「未启动」→ 重复起实例
    # 撞 EADDRINUSE。改为复用 TCP 端口探测（不依赖 HTTP 状态码）。
    return server_port_open()


def server_port_open():
    # 只测 TCP 端口可达（不依赖 HTTP 状态码；401 也算可达）。
    try:
        import socket
        s = socket.create_connection(("127.0.0.1", 3080), timeout=2)
        s.close()
        return True
    except Exception:
        return False


def save_token(url):
    try:
        with open(TOKEN_FILE, "w", encoding="utf-8") as f:
            f.write(url)
    except Exception:
        pass


def load_token():
    try:
        with open(TOKEN_FILE, "r", encoding="utf-8") as f:
            return f.read().strip() or None
    except Exception:
        return None


def latest_url_from_log():
    """从 dsh-web.log 取最近一次 "dsh web: <url>"。

    服务可能是别的入口起的（DeepSeek-Harness.bat / 手动 pnpm dsh web），
    那条路径不写 TOKEN_FILE，落盘缓存会指向已经失效的旧实例。
    """
    try:
        with open(WEB_LOG, "rb") as f:
            f.seek(0, os.SEEK_END)
            size = f.tell()
            f.seek(max(0, size - 65536))
            text = f.read().decode("utf-8", "replace")
    except Exception:
        return None
    matches = re.findall(r"dsh web:\s+(http://\S+)", text)
    return matches[-1].strip() if matches else None


def token_alive(url):
    """带 token 的 URL 是否真能用：跟一次重定向后是否 200。

    裸 URL 和过期 token 都是 401；有效 token 走 303 → 下发 cookie → 200。
    只测 401/403 不够——重定向不跟就等于没验证。
    """
    if not url:
        return False
    try:
        import http.cookiejar
        import urllib.request

        jar = http.cookiejar.CookieJar()
        opener = urllib.request.build_opener(
            urllib.request.HTTPCookieProcessor(jar))
        with opener.open(url, timeout=5) as resp:
            return resp.status == 200
    except Exception:
        return False


def read_from(path, offset):
    """读取 path 中 offset 之后的新内容，返回 (文本, 新偏移)。

    文件可能被并发追加（子进程仍在写），用二进制定位避免按行读取时把
    半个 UTF-8 字符切坏；解码失败按替换字符处理，排障时宁可乱码不能丢行。
    """
    try:
        with open(path, "rb") as f:
            f.seek(offset)
            data = f.read()
            return data.decode("utf-8", "replace"), f.tell()
    except FileNotFoundError:
        return "", offset


def failure_tail(limit=4000):
    """取最近一次启动输出的末尾，写进 launcher.log 供事后排障。

    从最后一个 "===== <时间> launch =====" 标记切起，避免把上一次启动的
    残留尾巴混进这次的报错里。
    """
    try:
        size = os.path.getsize(WEB_LOG)
        with open(WEB_LOG, "rb") as f:
            f.seek(max(0, size - 20000))
            text = f.read().decode("utf-8", "replace")
    except Exception:
        return "(无法读取 %s)" % WEB_LOG
    marker = text.rfind("===== ")
    if marker != -1:
        text = text[marker:]
    return text[-limit:]


def user_env(name):
    """从注册表 HKCU\\Environment 读持久用户环境变量。
    兜底：Explorer/父进程环境是旧的（key 设置前启动），os.environ 里看不到。
    """
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, "Environment") as k:
            val, _ = winreg.QueryValueEx(k, name)
            return val
    except Exception:
        return None


def main():
    try:
        auth_url = None
        if not server_up():
            env = os.environ.copy()
            paths = [path for path in (NPM_BIN, NODE_DIR) if path]
            cur = env.get("PATH", "")
            if cur:
                paths.append(cur)
            env["PATH"] = os.pathsep.join(paths)

            # 把 TMP/TEMP 指到工作区外的专用目录，避免 Windows ACL 沙箱
            # "temp root inside workspace" 拒绝（详见文件头注释）。
            try:
                os.makedirs(DSH_TEMP, exist_ok=True)
                env["TMP"] = DSH_TEMP
                env["TEMP"] = DSH_TEMP
                env["DSH_TEMP"] = DSH_TEMP
            except Exception:
                log("warning: could not prepare DSH_TEMP=%s" % DSH_TEMP)

            # 兜底注入 DSH_HOME：优先环境变量/用户注册表，否则指到仓库的 .dsh-home，
            # 使工作区/会话/设置全部归到 harness 目录统一管理。
            if not env.get("DSH_HOME"):
                k = user_env("DSH_HOME")
                env["DSH_HOME"] = k if k else os.path.join(DSH_DIR, ".dsh-home")

            # 兜底注入 API key：父进程环境可能过期，从注册表读
            if not env.get("DEEPSEEK_API_KEY"):
                k = user_env("DEEPSEEK_API_KEY")
                if k:
                    env["DEEPSEEK_API_KEY"] = k

            # 启动 dsh web，输出直写 WEB_LOG（不再用 PIPE，理由见文件头）。
            # 就绪时它会打印 "dsh web: http://127.0.0.1:3080/?token=<launchToken>"
            # —— 浏览器必须用带 token 的 URL 打开（服务端签发的 cookie 才有效），
            # 裸 URL 会 401。
            try:
                os.makedirs(os.path.dirname(WEB_LOG), exist_ok=True)
                web_out = open(WEB_LOG, "a", encoding="utf-8", errors="replace")
            except Exception:
                log("warning: 无法打开 %s，改用 DEVNULL（启动错误将不可见）" % WEB_LOG)
                web_out = subprocess.DEVNULL
            if web_out is subprocess.DEVNULL:
                start_offset = 0
            else:
                web_out.write("\n===== %s launch =====\n" % time.strftime("%Y-%m-%d %H:%M:%S"))
                web_out.flush()
                start_offset = web_out.tell()

            web_proc = subprocess.Popen(
                "pnpm dsh web --no-open",
                cwd=DSH_DIR,
                env=env,
                shell=True,
                creationflags=CREATE_NO_WINDOW,
                stdout=web_out,
                stderr=subprocess.STDOUT,
                close_fds=True,
            )
            # 父进程这份句柄可以立刻关：子进程持有自己的副本，输出不会中断。
            if web_out is not subprocess.DEVNULL:
                web_out.close()

            # 每次启动后在后台异步清理 pnpm store 孤儿包（不阻塞启动；
            # prune 只删无引用内容，不影响现有依赖，详见 pnpm-store-prune.ps1）。
            try:
                prune_script = os.path.join(os.path.dirname(DSH_DIR), "pnpm-store-prune.ps1")
                if os.path.exists(prune_script):
                    subprocess.Popen(
                        ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", prune_script],
                        creationflags=CREATE_NO_WINDOW,
                        stdout=subprocess.DEVNULL,
                        stderr=subprocess.DEVNULL,
                        close_fds=True,
                    )
            except Exception:
                log("warning: could not launch pnpm store prune")

            # 从落盘日志里解析认证 URL，同时盯住子进程是否提前退出。
            deadline = time.time() + 45
            while time.time() < deadline:
                chunk, start_offset = read_from(WEB_LOG, start_offset)
                if chunk:
                    m = re.search(r"dsh web:\s+(\S+)", chunk)
                    if m:
                        auth_url = m.group(1).strip()
                        log("dsh web URL: %s" % auth_url)
                        save_token(auth_url)
                        break
                if web_proc.poll() is not None:
                    break
                time.sleep(0.25)

            # 失败不再静默：把子进程的真实报错搬进 launcher.log。
            if web_proc.poll() is not None and not server_port_open():
                log("dsh web 启动失败（exit=%s），输出末尾：\n%s"
                    % (web_proc.returncode, failure_tail()))
            elif auth_url is None:
                log("warning: 没解析到 token URL，输出末尾：\n%s" % failure_tail())

            if auth_url is not None or web_proc.poll() is None:
                for _ in range(40):
                    if server_port_open():
                        break
                    time.sleep(1)
                else:
                    log("warning: 等待 40 秒后 3080 仍不可达，输出末尾：\n%s"
                        % failure_tail())
        else:
            # 服务已在跑：先验证落盘缓存。它可能属于上一个实例（服务被别人
            # 重启过，缓存就指向已失效的 token，浏览器直接 401 不报原因），
            # 失效时改用日志里最新那次 "dsh web:" 打印的 URL。
            cached = load_token()
            if cached and token_alive(cached):
                auth_url = cached
            else:
                fresh = latest_url_from_log()
                if fresh and token_alive(fresh):
                    auth_url = fresh
                    save_token(fresh)
                    log("cached token 失效，改用 dsh-web.log 最新 URL: %s" % fresh)
                else:
                    auth_url = cached
                    log("warning: 缓存与日志里的 token 都失效，按原样打开 %s" % cached)

        open_url = auth_url if auth_url else URL
        # 用默认浏览器打开（普通标签页，可继续开其它网页），而非 --app 独立窗口。
        os.startfile(open_url)
    except Exception:
        log(traceback.format_exc())


if __name__ == "__main__":
    main()
