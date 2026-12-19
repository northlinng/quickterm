"""Снимает скриншоты для README и обложку репозитория на демо-данных (без Electron: окно подменено заглушкой).

Запуск из корня: python3 tools/make-screenshots.py
Нужны: pip install playwright pillow, Chrome (путь в CHROME) и npm install (иконки xterm).
Результат: docs/img/hosts.png, terminal.png, connect.png, about.png, social.png (1280x640, для Settings > Social preview).
"""
import os
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "docs/img")
CHROME = os.environ.get("CHROME", "/usr/bin/google-chrome")
HOSTS = """[
 {id:'1',name:'prod-web',host:'51.250.100.200',user:'deploy',group:'Prod',os:'ubuntu',tags:'nginx'},
 {id:'2',name:'db-master',host:'10.0.0.12',user:'postgres',group:'Prod',os:'debian',tags:'postgres'},
 {id:'3',name:'nas',host:'nas.local',user:'root',group:'Home',os:'alpine',port:2222},
 {id:'4',name:'mac-mini',host:'192.168.1.20',user:'me',group:'Home',os:'macos'},
 {id:'5',name:'build-win',host:'10.0.0.30',user:'admin',group:'Home',os:'windows'},
 {id:'6',name:'arch-box',host:'arch.lan',user:'north',group:'Home',os:'arch'}]"""
STUB = """window.quickterm=new Proxy({platform:'win32',version:async()=>'0.3.4'},{get:(t,k)=>{if(k in t)return t[k];if(typeof k!=='string')return;
 if(k==='hosts')return async()=>%s;
 if(['keys','snippets','rules'].includes(k))return async()=>[];
 if(k==='open')return()=>new Promise(()=>{});
 if(k.startsWith('on'))return()=>{};return async()=>({});}});""" % HOSTS
PROMPT = ("\\x1b[48;5;141m\\x1b[30m ~ \\x1b[0m\\x1b[38;5;141m\\ue0b0\\x1b[0m \\x1b[38;5;39m\\uf015 \\uf07b \\ue0a0 main\\x1b[0m \\x1b[32m\\uf00c\\x1b[0m")
TERM = ("t.write('\\x1b[2J\\x1b[H');t.write('" + PROMPT + " \\x1b[32mls -la\\x1b[0m\\r\\n"
        "total 48\\r\\n\\x1b[34mdrwxr-xr-x\\x1b[0m  src\\r\\n\\x1b[34mdrwxr-xr-x\\x1b[0m  docs\\r\\n\\x1b[32m-rwxr-xr-x\\x1b[0m  deploy.sh\\r\\n-rw-r--r--  package.json\\r\\n\\r\\n"
        "\\x1b[38;5;240m" + "\\u00b7" * 70 + "\\x1b[0m\\x1b[48;5;117m\\x1b[30m 47s \\ue0b3 deploy@prod-web \\ue0b2\\x1b[0m\\r\\n"
        "\\x1b[38;5;141m\\u256d\\u2500\\x1b[0m\\r\\n\\x1b[38;5;141m\\u2570\\u2500\\u276f\\x1b[0m ');")
URL = "file://" + os.path.join(ROOT, "src/index.html")


def main():
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=CHROME, args=["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
        pg = b.new_page(viewport={"width": 1200, "height": 720}, device_scale_factor=2)
        pg.add_init_script(STUB)
        pg.goto(URL); pg.wait_for_timeout(1500)
        pg.hover(".card >> nth=3"); pg.wait_for_timeout(700)
        pg.screenshot(path=f"{OUT}/hosts.png")
        pg.mouse.move(900, 600)
        pg.evaluate("void openSession(state.hosts[0])"); pg.wait_for_timeout(420)
        pg.screenshot(path=f"{OUT}/connect.png")
        # терминал снимаем отдельно с масштабом 1: WebGL на программном GL в headless не рисует при масштабе 2
        tp = b.new_page(viewport={"width": 1500, "height": 860})
        tp.add_init_script(STUB)
        tp.goto(URL); tp.wait_for_timeout(1500)
        tp.evaluate("void openSession(state.hosts[0])"); tp.wait_for_timeout(500)
        tp.evaluate("document.querySelector('.veil')?.remove()")
        tp.evaluate("(()=>{const t=tabs.get(active).term;" + TERM + "})()"); tp.evaluate("status('Подключено')"); tp.wait_for_timeout(1200)
        tp.screenshot(path=f"{OUT}/terminal.png", clip={"x": 0, "y": 0, "width": 1500, "height": 340})
        pg.evaluate("showView('vault')"); pg.wait_for_timeout(300)
        pg.click("nav [data-page=settings]"); pg.wait_for_timeout(500)
        pg.click("text=О программе"); pg.wait_for_timeout(700)
        pg.screenshot(path=f"{OUT}/about.png")
        # обложка репозитория
        sp = b.new_page(viewport={"width": 1280, "height": 640})
        shot = "file://" + OUT + "/hosts.png"
        logo = "file://" + os.path.join(ROOT, "src/logo-dark.png")
        html = f"""<body style="margin:0;width:1280px;height:640px;overflow:hidden;font-family:Manrope,Segoe UI,sans-serif;color:#e6eefb;
          background:radial-gradient(900px 500px at 15% 10%,#24305a 0,transparent 60%),radial-gradient(700px 500px at 95% 100%,#3b2a6b 0,transparent 60%),#0b1020">
          <img src="{logo}" style="position:absolute;left:70px;top:78px;height:74px">
          <div style="position:absolute;left:72px;top:200px;width:520px;font-size:46px;font-weight:800;line-height:1.12;letter-spacing:-.02em">SSH и SFTP клиент<br>без подписок</div>
          <div style="position:absolute;left:72px;top:360px;width:500px;font-size:22px;line-height:1.5;color:#9fb0cf">Открытый исходный код. Бесплатно навсегда. Синхронизация по фразе, без аккаунтов и серверов.</div>
          <div style="position:absolute;left:72px;top:520px;font-size:18px;color:#9ebefc;font-weight:700">Windows 10+ &nbsp;·&nbsp; MIT &nbsp;·&nbsp; github.com/northlinng/quickterm</div>
          <img src="{shot}" style="position:absolute;left:640px;top:96px;width:760px;border-radius:16px;box-shadow:0 30px 80px #000a;border:1px solid #ffffff22;transform:perspective(1600px) rotateY(-9deg) rotateX(2deg)">
          </body>"""
        tmp = os.path.join(OUT, "_social.html")
        open(tmp, "w").write(html)
        sp.goto("file://" + tmp)
        sp.wait_for_timeout(1200)
        sp.screenshot(path=f"{OUT}/social.png")
        os.remove(tmp)
        b.close()


main()
