// AutoQT «Что сломалось?»: разбор вывода терминала по правилам, без сети и нейросетей.
// Берём выделенный кусок (или последние строки экрана), находим знакомую ошибку, объясняем причину и предлагаем команды.
// Команды только предлагаются: в терминал они попадают после клика, а Enter нажимает человек.
(function (g) {
  const AQ = (g.AQ = g.AQ || {});
  const L = (ru, en) => ({ ru, en });
  const ANSI = /\x1b\[[0-9;?]*[ -\/]*[@-~]|\x1b\][^\x07]*\x07/g;

  // Безопасно подставляем найденное в команду: простые токены как есть, остальное в одинарные кавычки
  const q = (s) => (/^[\w@%+=:,./~-]+$/.test(s) ? s : "'" + String(s).replace(/'/g, "'\\''") + "'");
  const pm = (os) => (/^(fedora|rhel|centos|rocky|almalinux|amzn)$/.test(os) ? 'dnf' : os === 'arch' ? 'pacman' : os === 'alpine' ? 'apk' : /^opensuse|^sles$/.test(os || '') ? 'zypper' : 'apt');
  const install = (os, pkg) => ({ apt: `sudo apt install ${pkg}`, dnf: `sudo dnf install ${pkg}`, pacman: `sudo pacman -S ${pkg}`, apk: `sudo apk add ${pkg}`, zypper: `sudo zypper install ${pkg}` })[pm(os)];
  const first = (m, ...i) => { for (const k of i) if (m[k]) return m[k]; return ''; };
  const fx = (ru, en, cmd, risk = 0) => ({ label: L(ru, en), cmd, risk });

  // Пакеты для частых команд (Debian/Ubuntu; для остальных имена в основном те же)
  const PKG = { ifconfig: 'net-tools', netstat: 'net-tools', route: 'net-tools', nslookup: 'dnsutils', dig: 'dnsutils', unzip: 'unzip', zip: 'zip', htop: 'htop', vim: 'vim', nano: 'nano',
    curl: 'curl', wget: 'wget', git: 'git', docker: 'docker.io', pip: 'python3-pip', pip3: 'python3-pip', node: 'nodejs', npm: 'npm', make: 'build-essential', gcc: 'build-essential',
    'g++': 'build-essential', ping: 'iputils-ping', lsof: 'lsof', tree: 'tree', jq: 'jq', rsync: 'rsync', tmux: 'tmux', screen: 'screen', ncdu: 'ncdu', traceroute: 'traceroute', nc: 'netcat-openbsd',
    telnet: 'telnet', python: 'python3', python3: 'python3', java: 'default-jre', ss: 'iproute2', ip: 'iproute2', sudo: 'sudo', ufw: 'ufw', nginx: 'nginx', free: 'procps', ps: 'procps',
    killall: 'psmisc', fuser: 'psmisc', mtr: 'mtr-tiny', iftop: 'iftop', fail2ban: 'fail2ban', certbot: 'certbot', openssl: 'openssl', crontab: 'cron', ssh: 'openssh-client', scp: 'openssh-client' };

  const RULES = [
    { id: 'port-in-use',
      rx: [/address already in use/i, /EADDRINUSE/, /port is already allocated/i, /bind\(\) to [^\s]+ failed \(98/i, /only one usage of each socket address/i, /port (\d+) is (?:already )?in use/i],
      port: /(?:EADDRINUSE|address already in use|in use)[^\n]*?:(\d{2,5})\b|:(\d{2,5})\b[^\n]*(?:in use|98:)|port[ :]+(\d{2,5})\b|0\.0\.0\.0:(\d{2,5})|\[::\]:(\d{2,5})|:::(\d{2,5})/i,
      title: L('Порт уже занят другой программой', 'The port is already used by another program'),
      why: (m, c) => c.port ? L(`Порт ${c.port} слушает другой процесс, поэтому новый не смог его занять.`, `Another process is listening on port ${c.port}, so the new one could not take it.`)
        : L('Нужный порт уже слушает другой процесс.', 'Another process is already listening on the port you need.'),
      fixes: (c) => c.port ? [fx('Кто занял порт', 'Who holds the port', `sudo ss -ltnp 'sport = :${c.port}'`),
        fx('Освободить порт (завершит процесс)', 'Free the port (kills the process)', `sudo fuser -k ${c.port}/tcp`, 1)]
        : [fx('Кто слушает порты', 'Who is listening', 'sudo ss -ltnp')],
      ex: ['nginx: [emerg] bind() to 0.0.0.0:80 failed (98: Address already in use)', 'Error: listen EADDRINUSE: address already in use :::3000', 'docker: Error response from daemon: Bind for 0.0.0.0:8080 failed: port is already allocated.'] },

    { id: 'ssh-publickey', rx: [/permission denied \(publickey/i],
      title: L('Сервер не принял ключ', 'The server did not accept the key'),
      why: () => L('Вход по ключу не прошёл: ключ не добавлен на сервер, не тот или у файлов неверные права.', 'Key login failed: the key is not on the server, is the wrong one, or file permissions are off.'),
      fixes: () => [fx('Права на .ssh (на сервере)', 'Fix .ssh permissions (on the server)', 'chmod 700 ~/.ssh && chmod 600 ~/.ssh/authorized_keys', 1),
        fx('Что пишет сервер про вход', 'What the server logs about the login', 'sudo tail -n 30 /var/log/auth.log'), fx('Какие ключи есть у агента', 'Keys loaded in the agent', 'ssh-add -l')],
      ex: ['git@github.com: Permission denied (publickey).', 'root@10.0.0.5: Permission denied (publickey,password).'] },

    { id: 'host-key', rx: [/remote host identification has changed/i, /host key verification failed/i],
      title: L('Изменился ключ сервера', 'The server host key has changed'),
      why: () => L('Отпечаток сервера не совпал с сохранённым. Так бывает после переустановки сервера, но и при подмене. Убедись, что всё в порядке, и только потом забывай старый ключ.', 'The server fingerprint does not match the saved one. It happens after a reinstall, but also when someone intercepts the connection. Make sure it is expected before forgetting the old key.'),
      fixes: (c, t) => { const m = /ssh-keygen -f "([^"]+)" -R "([^"]+)"/.exec(t); return m ? [fx('Забыть старый ключ', 'Forget the old key', `ssh-keygen -f ${q(m[1])} -R ${q(m[2])}`, 1)] : [fx('Забыть старый ключ (подставь адрес)', 'Forget the old key (put the address in)', 'ssh-keygen -R ', 1)]; },
      ex: ['@    WARNING: REMOTE HOST IDENTIFICATION HAS CHANGED!     @\nssh-keygen -f "/home/u/.ssh/known_hosts" -R "example.com"', 'Host key verification failed.'] },

    { id: 'not-sudoer', rx: [/is not in the sudoers file/i, /не находится в файле sudoers/i],
      title: L('У пользователя нет прав sudo', 'The user is not allowed to use sudo'),
      why: () => L('Этого пользователя нет в sudoers. Нужно войти под root или попросить админа выдать права.', 'This user is not in sudoers. Log in as root or ask an admin to grant access.'),
      fixes: () => [fx('Мои группы', 'My groups', 'groups'), fx('Стать root (нужен его пароль)', 'Become root (needs its password)', 'su -', 1)],
      ex: ['alice is not in the sudoers file.  This incident will be reported.'] },

    { id: 'cmd-not-found', rx: [/command not found/i, /: not found$/im, /не найден[аоы]? команд/i],
      name: [/command not found: (\S+)/i, /(?:sh|zsh): (?:\d+: )?([^\s:]+): (?:command )?not found/i, /sudo: ([^\s:]+): command not found/i, /([^\s:]+): command not found/i],
      title: L('Такой команды нет', 'Command not found'),
      why: (m, c) => L(c.name ? `Команды «${c.name}» нет в системе или её папки нет в PATH.` : 'Команды нет в системе или её папки нет в PATH.', c.name ? `“${c.name}” is not installed or its folder is not in PATH.` : 'The command is not installed or its folder is not in PATH.'),
      fixes: (c) => {
        if (!c.name) return [fx('Что есть в PATH', 'What is in PATH', 'echo $PATH')];
        const out = [];
        const pkg = PKG[c.name];
        out.push(fx(pkg ? `Установить пакет ${pkg}` : 'Установить пакет с таким именем (проверь имя)', pkg ? `Install package ${pkg}` : 'Install a package with that name (check the name)', install(c.os, pkg || c.name), 1));
        out.push(fx('Проверить, где она', 'Check where it is', `command -v ${q(c.name)} || which ${q(c.name)}`));
        return out;
      },
      ex: ['bash: htop: command not found', '-bash: ifconfig: command not found', 'zsh: command not found: docker', 'sudo: nginx: command not found'] },

    { id: 'no-space', rx: [/no space left on device/i, /disk quota exceeded/i, /not enough space/i, /нет свободного места/i],
      title: L('Закончилось место на диске', 'The disk is full'),
      why: () => L('Диск или его квота заполнены. Иногда места много, но закончились inodes: это видно в df -i.', 'The disk or its quota is full. Sometimes space is free but inodes ran out: df -i shows that.'),
      fixes: () => [fx('Свободное место', 'Free space', 'df -h'), fx('Свободные inodes', 'Free inodes', 'df -i'),
        fx('Самые тяжёлые папки', 'Biggest folders', 'sudo du -xh / --max-depth=1 2>/dev/null | sort -h | tail -n 12'),
        fx('Ужать журнал systemd до 200 МБ', 'Shrink the systemd journal to 200 MB', 'sudo journalctl --vacuum-size=200M', 1)],
      ex: ['write error: No space left on device', 'cp: error writing ‘/tmp/a’: No space left on device'] },

    { id: 'refused', rx: [/connection refused/i, /ECONNREFUSED/, /couldn't connect to server/i, /failed to connect to .* port \d+.*refused/i],
      addr: /(?:to|at|connect[^\n]*?)\s+\(?((?:\d{1,3}\.){3}\d{1,3}|localhost|\[::1\]|[\w.-]+\.[a-z]{2,}):?(\d{2,5})?/i, port: /(?:port|:)(\d{2,5})\b/,
      title: L('Соединение отклонено', 'Connection refused'),
      why: (m, c) => L(c.port ? `На порту ${c.port} никто не слушает или его закрыл фаервол.` : 'По этому адресу никто не слушает или порт закрыт фаерволом.', c.port ? `Nothing listens on port ${c.port}, or a firewall closed it.` : 'Nothing listens there, or a firewall closed the port.'),
      fixes: (c) => [fx('Что слушает порты', 'What is listening', 'sudo ss -ltnp'), ...(c.port ? [fx('Открыт ли порт в фаерволе', 'Is the port open in the firewall', 'sudo ufw status')] : []), fx('Какие службы упали', 'Which services failed', 'systemctl --failed --no-pager')],
      ex: ['curl: (7) Failed to connect to localhost port 8080: Connection refused', 'Error: connect ECONNREFUSED 127.0.0.1:5432', 'ssh: connect to host 10.0.0.5 port 22: Connection refused'] },

    { id: 'dns', rx: [/could not resolve host/i, /temporary failure in name resolution/i, /name or service not known/i, /ENOTFOUND/, /unknown host/i, /getaddrinfo.*(failed|eai)/i, /nodename nor servname/i],
      title: L('Не находится адрес сайта (DNS)', 'The name does not resolve (DNS)'),
      why: () => L('Имя не превращается в IP: нет интернета, не работает DNS на сервере или в адресе опечатка.', 'The name does not turn into an IP: no internet, broken DNS on the server, or a typo in the address.'),
      fixes: () => [fx('Есть ли сеть вообще', 'Is the network up at all', 'ping -c 2 1.1.1.1'), fx('Работает ли DNS', 'Does DNS work', 'ping -c 2 example.com'),
        fx('Какие DNS указаны', 'Which DNS servers are set', 'cat /etc/resolv.conf'), fx('Состояние DNS в systemd', 'DNS state in systemd', 'resolvectl status')],
      ex: ['curl: (6) Could not resolve host: example.com', 'ping: example.com: Temporary failure in name resolution', 'Error: getaddrinfo ENOTFOUND registry.npmjs.org'] },

    { id: 'timeout', rx: [/connection timed out/i, /ETIMEDOUT/, /no route to host/i, /network is unreachable/i, /operation timed out/i],
      title: L('Нет ответа от узла', 'The host does not answer'),
      why: () => L('Пакеты не доходят: узел выключен, закрыт фаерволом или нет маршрута.', 'Packets do not get through: the host is down, blocked by a firewall, or there is no route.'),
      fixes: () => [fx('Проверить сеть', 'Check the network', 'ping -c 3 1.1.1.1'), fx('Маршрут', 'Routes', 'ip route'), fx('Фаервол сервера', 'Server firewall', 'sudo ufw status')],
      ex: ['ssh: connect to host 10.0.0.9 port 22: Connection timed out', 'curl: (28) Connection timed out after 5001 milliseconds'] },

    { id: 'service-failed', rx: [/job for (\S+?)\.service failed/i, /(\S+?)\.service: (?:failed with result|main process exited)/i, /failed to start (.+?)\./i],
      unit: /job for ([\w@.-]+?)(?:\.service)? failed|([\w@.-]+?)\.service: (?:failed|main process)|failed to start ([\w@.\- ]+?)\./i,
      title: L('Служба не запустилась', 'The service failed to start'),
      why: (m, c) => L(c.unit ? `Служба ${c.unit} упала при запуске. Причина написана в её журнале.` : 'Служба упала при запуске. Причина написана в её журнале.', c.unit ? `Service ${c.unit} failed to start. The reason is in its journal.` : 'A service failed to start. The reason is in its journal.'),
      fixes: (c) => c.unit ? [fx('Журнал службы', 'Service log', `sudo journalctl -xeu ${q(c.unit)} --no-pager -n 50`), fx('Состояние службы', 'Service state', `sudo systemctl status ${q(c.unit)} --no-pager`),
        fx('Запустить ещё раз', 'Start again', `sudo systemctl restart ${q(c.unit)}`, 1)] : [fx('Упавшие службы', 'Failed services', 'systemctl --failed --no-pager')],
      ex: ['Job for nginx.service failed because the control process exited with error code.', 'redis-server.service: Failed with result \'exit-code\'.'] },

    { id: 'unit-missing', rx: [/unit (\S+?)(?:\.service)? (?:not found|could not be found)/i, /failed to (?:start|restart|enable) (\S+?)(?:\.service)?: unit .*not found/i],
      unit: /unit ([\w@.-]+?)(?:\.service)? (?:not found|could not be found)|failed to \w+ ([\w@.-]+?)(?:\.service)?: unit/i,
      title: L('Такой службы нет', 'No such service'),
      why: (m, c) => L(c.unit ? `Службы ${c.unit} в системе нет: не установлена или называется иначе.` : 'Такой службы нет: не установлена или называется иначе.', c.unit ? `There is no ${c.unit} service: not installed or named differently.` : 'No such service: not installed or named differently.'),
      fixes: (c) => c.unit ? [fx('Найти похожие службы', 'Find similar services', `systemctl list-unit-files | grep -i ${q(c.unit)}`), fx('Установить пакет', 'Install the package', install(c.os, c.unit), 1)] : [fx('Все службы', 'All services', 'systemctl list-unit-files --type=service')],
      ex: ['Failed to restart nginx.service: Unit nginx.service not found.', 'Unit redis.service could not be found.'] },

    { id: 'apt-lock', rx: [/could not get lock/i, /unable to acquire the dpkg frontend lock/i, /waiting for cache lock/i, /dpkg status database is locked/i, /dnf.*lock/i],
      title: L('Менеджер пакетов занят', 'The package manager is busy'),
      why: () => L('Другой процесс обновляет систему и держит блокировку. Чаще всего достаточно подождать пару минут.', 'Another process is updating the system and holds the lock. Usually waiting a couple of minutes is enough.'),
      fixes: () => [fx('Кто держит блокировку', 'Who holds the lock', "ps aux | grep -E 'apt|dpkg|unattended' | grep -v grep"), fx('Дожать прерванную установку', 'Finish an interrupted install', 'sudo dpkg --configure -a', 1)],
      ex: ['E: Could not get lock /var/lib/dpkg/lock-frontend. It is held by process 1234 (unattended-upgr)', 'Waiting for cache lock: Could not get lock /var/lib/dpkg/lock-frontend'] },

    { id: 'pkg-missing', rx: [/unable to locate package/i, /no match for argument/i, /target not found: /i, /package '?\S+'? is not available/i, /nothing provides/i, /has no installation candidate/i, /unable to find a match/i],
      name: /(?:locate package|argument:|not found:|match:|package '?)\s*([\w.+-]+)/i,
      title: L('Пакет не найден в репозиториях', 'The package is not in the repositories'),
      why: () => L('Список пакетов устарел, имя написано иначе или нужный репозиторий не подключён.', 'The package list is stale, the name differs, or the needed repository is not enabled.'),
      fixes: (c) => [fx('Обновить список пакетов', 'Refresh the package list', pm(c.os) === 'apt' ? 'sudo apt update' : pm(c.os) === 'dnf' ? 'sudo dnf makecache' : pm(c.os) === 'pacman' ? 'sudo pacman -Sy' : 'sudo apk update', 1),
        ...(c.name && pm(c.os) === 'apt' ? [fx('Поискать по имени', 'Search by name', `apt-cache search ${q(c.name)}`)] : [])],
      ex: ['E: Unable to locate package htopp', 'Error: Unable to find a match: foo', 'error: target not found: foo'] },

    { id: 'apt-broken', rx: [/unmet dependencies/i, /held broken packages/i, /dpkg: error processing package/i, /dpkg was interrupted/i],
      title: L('Пакеты в сломанном состоянии', 'Packages are in a broken state'),
      why: () => L('Установка прервалась или у пакетов не сходятся зависимости. Обычно лечится двумя командами подряд.', 'An install was interrupted or dependencies do not match. Usually two commands fix it.'),
      fixes: () => [fx('Достроить прерванное', 'Finish the interrupted job', 'sudo dpkg --configure -a', 1), fx('Починить зависимости', 'Repair dependencies', 'sudo apt --fix-broken install', 1)],
      ex: ['The following packages have unmet dependencies:', 'E: dpkg was interrupted, you must manually run \'sudo dpkg --configure -a\''] },

    { id: 'clock', rx: [/release file .* is not (?:yet )?valid/i, /certificate is not yet valid/i, /clock skew/i, /time.*(?:out of sync|is in the future)/i],
      title: L('Неверное время на сервере', 'The server clock is wrong'),
      why: () => L('Часы сервера сильно расходятся с реальными, из-за этого ломаются пакеты и сертификаты.', 'The server clock is far from real time, which breaks packages and certificates.'),
      fixes: () => [fx('Текущее время и синхронизация', 'Current time and sync state', 'timedatectl'), fx('Включить синхронизацию времени', 'Turn on time sync', 'sudo timedatectl set-ntp true', 1)],
      ex: ['E: Release file for http://deb.debian.org/ is not yet valid (invalid for another 3h)', 'Release file for x is not valid yet (invalid for another 1d)'] },

    { id: 'nginx-config', rx: [/nginx: \[emerg\]/i, /nginx: configuration file .* test failed/i, /unknown directive "/i, /\[emerg\] .* in \S+:\d+/i],
      loc: /in (\/\S+?):(\d+)/,
      title: L('Ошибка в конфиге nginx', 'nginx config error'),
      why: (m, c) => L(c.file ? `nginx не принял конфиг: строка ${c.line} в ${c.file}.` : 'nginx не принял конфиг: проверь строку, на которую он указывает.', c.file ? `nginx rejected the config: line ${c.line} in ${c.file}.` : 'nginx rejected the config: check the line it points to.'),
      fixes: (c) => [...(c.file ? [fx('Показать место ошибки', 'Show the spot', `sed -n '${Math.max(1, c.line - 3)},${c.line + 3}p' ${q(c.file)}`)] : []), fx('Проверить конфиг', 'Test the config', 'sudo nginx -t')],
      ex: ['nginx: [emerg] unknown directive "servr" in /etc/nginx/sites-enabled/app:4', 'nginx: configuration file /etc/nginx/nginx.conf test failed'] },

    { id: 'docker-daemon', rx: [/cannot connect to the docker daemon/i, /is the docker daemon running/i, /docker daemon is not running/i],
      title: L('Docker не запущен', 'Docker is not running'),
      why: () => L('Клиент не достучался до службы Docker: она остановлена или не установлена.', 'The client could not reach the Docker service: it is stopped or not installed.'),
      fixes: () => [fx('Запустить Docker', 'Start Docker', 'sudo systemctl start docker', 1), fx('Состояние Docker', 'Docker state', 'sudo systemctl status docker --no-pager')],
      ex: ['Cannot connect to the Docker daemon at unix:///var/run/docker.sock. Is the docker daemon running?'] },

    { id: 'docker-perm', rx: [/permission denied while trying to connect to the docker daemon/i, /got permission denied while trying to connect to the docker/i],
      title: L('Нет прав на Docker', 'No permission to use Docker'),
      why: () => L('Пользователь не в группе docker. После добавления нужно перелогиниться.', 'The user is not in the docker group. Log in again after adding it.'),
      fixes: () => [fx('Добавить себя в группу docker', 'Add yourself to the docker group', 'sudo usermod -aG docker $USER', 1), fx('Пока без перелогина: через sudo', 'Right now without re-login: via sudo', 'sudo docker ps')],
      ex: ['permission denied while trying to connect to the Docker daemon socket at unix:///var/run/docker.sock'] },

    { id: 'oom', rx: [/out of memory/i, /oom-killer|oom_kill/i, /cannot allocate memory/i, /killed process \d+/i, /^killed$/im, /JavaScript heap out of memory/i],
      title: L('Не хватило памяти', 'Out of memory'),
      why: () => L('Память кончилась, и система (или сама программа) убила процесс. Смотри, кто её ест, и подумай о swap.', 'Memory ran out and the system (or the program) killed a process. See what uses it and consider swap.'),
      fixes: () => [fx('Память и swap', 'Memory and swap', 'free -h'), fx('Кто ест память', 'Who uses memory', 'ps aux --sort=-%mem | head -n 8'),
        fx('Следы OOM в логах ядра', 'OOM traces in the kernel log', "sudo dmesg -T | grep -i -E 'killed process|out of memory' | tail -n 10")],
      ex: ['Out of memory: Killed process 4021 (node) total-vm:4096000kB', 'FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory', 'Killed'] },

    { id: 'too-many-files', rx: [/too many open files/i, /EMFILE/],
      title: L('Слишком много открытых файлов', 'Too many open files'),
      why: () => L('Процесс упёрся в лимит открытых файлов или сокетов.', 'The process hit the limit of open files or sockets.'),
      fixes: () => [fx('Текущий лимит', 'Current limit', 'ulimit -n'), fx('Поднять лимит в этой сессии', 'Raise the limit for this session', 'ulimit -n 65535', 1), fx('Сколько файлов открыто системой', 'Files open system-wide', 'cat /proc/sys/fs/file-nr')],
      ex: ['accept: too many open files', 'Error: EMFILE: too many open files, open \'/a\''] },

    { id: 'tls', rx: [/certificate (?:has expired|verify failed|is not trusted)/i, /ssl certificate problem/i, /CERTIFICATE_VERIFY_FAILED/, /x509: certificate/i, /unable to get local issuer certificate/i, /SEC_ERROR_EXPIRED/],
      title: L('Проблема с сертификатом', 'Certificate problem'),
      why: () => L('Сертификат просрочен, выдан не тем центром или на сервере неверное время.', 'The certificate expired, comes from an unknown authority, or the server clock is wrong.'),
      fixes: () => [fx('Проверить время', 'Check the time', 'date'), fx('Обновить корневые сертификаты', 'Refresh root certificates', 'sudo update-ca-certificates', 1),
        fx('Срок сертификата сайта (подставь адрес)', 'Site certificate dates (put the address in)', 'echo | openssl s_client -connect example.com:443 2>/dev/null | openssl x509 -noout -dates')],
      ex: ['curl: (60) SSL certificate problem: certificate has expired', 'ssl.SSLCertVerificationError: CERTIFICATE_VERIFY_FAILED'] },

    { id: 'read-only', rx: [/read-only file system/i],
      title: L('Файловая система только для чтения', 'Read-only file system'),
      why: () => L('Диск смонтирован только на чтение, часто после ошибок файловой системы.', 'The disk is mounted read-only, often after filesystem errors.'),
      fixes: () => [fx('Что смонтировано только на чтение', 'What is mounted read-only', "mount | grep -E '\\bro[,)]'"), fx('Ошибки диска в логе ядра', 'Disk errors in the kernel log', 'sudo dmesg -T | tail -n 25')],
      ex: ['touch: cannot touch \'x\': Read-only file system'] },

    { id: 'segfault', rx: [/segmentation fault/i, /core dumped/i],
      title: L('Программа упала (segfault)', 'The program crashed (segfault)'),
      why: () => L('Программа обратилась к чужой памяти и была остановлена. Это ошибка в ней или в библиотеке.', 'The program touched memory it should not and was stopped. This is a bug in it or in a library.'),
      fixes: () => [fx('Что записало ядро', 'What the kernel logged', 'sudo dmesg -T | tail -n 15')],
      ex: ['Segmentation fault (core dumped)'] },

    { id: 'crlf', rx: [/bad interpreter: .*\^M/i, /\r: command not found/i, /\^M/],
      title: L('В скрипте окончания строк Windows', 'The script has Windows line endings'),
      why: () => L('Файл сохранён с \\r\\n, и оболочка путает конец строки с частью команды.', 'The file was saved with \\r\\n and the shell treats the line end as part of the command.'),
      fixes: (c, t) => { const m = /(\S+): .*bad interpreter/.exec(t) || /(\S+): line \d+:/.exec(t); return [fx('Убрать \\r из файла (подставь имя)', 'Strip \\r from the file (put the name in)', `sed -i 's/\\r$//' ${m ? q(m[1]) : 'script.sh'}`, 1)]; },
      ex: ['-bash: ./run.sh: /bin/bash^M: bad interpreter: No such file or directory'] },

    { id: 'perm-denied', rx: [/permission denied/i, /operation not permitted/i, /отказано в доступе/i, /EACCES/],
      path: /(?:'|‘|"|`)([^'‘’"`]+)(?:'|’|"|`): (?:permission denied|operation not permitted)|(?:open|mkdir|unlink|chdir|rename|scandir|access) '([^']+)'|^(?:\S*sh: )?(\S+): permission denied/im,
      title: L('Нет прав на файл или действие', 'No permission for the file or action'),
      why: (m, c) => L(c.path ? `Нет прав на ${c.path}: другой владелец или права не разрешают.` : 'Не хватает прав: у файла другой владелец или права не разрешают действие.', c.path ? `No permission for ${c.path}: owned by someone else or its mode forbids it.` : 'Not enough rights: the file belongs to someone else or its mode forbids the action.'),
      fixes: (c) => c.path ? [fx('Чей файл и какие права', 'Owner and mode', `ls -ld ${q(c.path)}`), ...(/\.(sh|py|pl|rb)$|^\.\//.test(c.path) ? [fx('Сделать исполняемым', 'Make it executable', `chmod +x ${q(c.path)}`, 1)] : []),
        fx('Сделать меня владельцем', 'Make me the owner', `sudo chown -R "$USER": ${q(c.path)}`, 1)] : [fx('Повторить от root (допиши sudo в начало команды)', 'Repeat as root (put sudo in front)', 'sudo ')],
      ex: ["touch: cannot touch '/etc/x': Permission denied", 'bash: ./deploy.sh: Permission denied', "mkdir: cannot create directory '/var/www/a': Permission denied", 'Error: EACCES: permission denied, mkdir \'/usr/lib/node_modules\''] },

    { id: 'no-such-file', rx: [/no such file or directory/i, /ENOENT/, /нет такого файла или каталога/i],
      path: /(?:'|‘|"|`)([^'‘’"`]+)(?:'|’|"|`): no such file|(?:open|stat|lstat|scandir|access|chdir) '([^']+)'|cannot (?:access|open|stat|read|find) ([^\s:]+): no such file|([^\s:]+): no such file or directory|ENOENT[^\n]*'([^']+)'/i,
      title: L('Файла или папки нет', 'No such file or folder'),
      why: (m, c) => L(c.path ? `Пути ${c.path} нет: опечатка, не та папка или файл не создан.` : 'Такого пути нет: опечатка, не та папка или файл не создан.', c.path ? `${c.path} does not exist: a typo, the wrong folder, or it was never created.` : 'That path does not exist: a typo, the wrong folder, or it was never created.'),
      fixes: (c) => [fx('Где я сейчас', 'Where am I', 'pwd && ls -la'), ...(c.path ? [fx('Поискать файл по имени', 'Search for the file by name', `find / -name ${q(c.path.split('/').pop())} 2>/dev/null | head -n 10`)] : [])],
      ex: ["cat: nope.txt: No such file or directory", "Error: ENOENT: no such file or directory, open '/app/config.json'"] },

    { id: 'git-not-repo', rx: [/not a git repository/i],
      title: L('Это не папка с git-репозиторием', 'This is not a git repository'),
      why: () => L('Ты не в папке проекта или репозиторий ещё не создан.', 'You are outside the project folder or the repository does not exist yet.'),
      fixes: () => [fx('Где я', 'Where am I', 'pwd && ls -la'), fx('Создать репозиторий здесь', 'Create a repository here', 'git init', 1)],
      ex: ['fatal: not a git repository (or any of the parent directories): .git'] },
    { id: 'git-rejected', rx: [/failed to push some refs/i, /non-fast-forward/i, /updates were rejected/i],
      title: L('Git не принял push', 'Git rejected the push'),
      why: () => L('На сервере есть коммиты, которых нет у тебя. Сначала подтяни их, потом отправляй.', 'The remote has commits you do not have. Pull them first, then push.'),
      fixes: () => [fx('Подтянуть и переложить свои коммиты сверху', 'Pull and replay your commits on top', 'git pull --rebase', 1), fx('Что отличается', 'What differs', 'git status -sb')],
      ex: ['! [rejected]        main -> main (non-fast-forward)\nerror: failed to push some refs to \'git@github.com:a/b.git\''] },
    { id: 'git-dirty', rx: [/your local changes to the following files would be overwritten/i, /please commit your changes or stash them/i],
      title: L('Мешают несохранённые правки', 'Uncommitted changes are in the way'),
      why: () => L('Git не хочет затирать твои незакоммиченные изменения. Спрячь их или закоммить.', 'Git will not overwrite your uncommitted changes. Stash or commit them.'),
      fixes: () => [fx('Спрятать правки (вернёшь через git stash pop)', 'Stash changes (restore with git stash pop)', 'git stash', 1), fx('Что изменено', 'What changed', 'git status -s')],
      ex: ['error: Your local changes to the following files would be overwritten by merge:'] },
    { id: 'git-auth', rx: [/authentication failed/i, /could not read username/i, /invalid username or password/i, /support for password authentication was removed/i],
      title: L('Git не пустил: неверная авторизация', 'Git authentication failed'),
      why: () => L('Пароль для git больше не подходит: нужен токен доступа или ключ SSH.', 'Passwords no longer work for git: use an access token or an SSH key.'),
      fixes: () => [fx('Проверить вход по SSH (GitHub)', 'Test SSH login (GitHub)', 'ssh -T git@github.com'), fx('Какой адрес у репозитория', 'Which remote URL is used', 'git remote -v')],
      ex: ['remote: Support for password authentication was removed on August 13, 2021.\nfatal: Authentication failed for \'https://github.com/a/b.git/\''] },
    { id: 'git-conflict', rx: [/merge conflict/i, /automatic merge failed/i, /unmerged paths/i],
      title: L('Конфликт слияния в git', 'Git merge conflict'),
      why: () => L('Одни и те же строки изменены с двух сторон. Открой файлы с метками <<<<<<< и выбери нужное.', 'The same lines changed on both sides. Open the files with <<<<<<< markers and pick what you want.'),
      fixes: () => [fx('Какие файлы в конфликте', 'Which files conflict', 'git diff --name-only --diff-filter=U'), fx('Отменить слияние', 'Abort the merge', 'git merge --abort', 1)],
      ex: ['CONFLICT (content): Merge conflict in app.js\nAutomatic merge failed; fix conflicts and then commit the result.'] },

    { id: 'npm-eacces', rx: [/EACCES.*npm|npm.*EACCES|npm ERR! .*permission denied/i],
      title: L('npm не может писать в глобальную папку', 'npm cannot write to the global folder'),
      why: () => L('Глобальные пакеты ставятся в системную папку. Не запускай npm через sudo: лучше перенести их в домашнюю.', 'Global packages go to a system folder. Do not run npm with sudo: move them to your home instead.'),
      fixes: () => [fx('Глобальная папка в домашней директории', 'Use a global folder in your home', 'mkdir -p ~/.npm-global && npm config set prefix ~/.npm-global', 1), fx('Добавить её в PATH', 'Add it to PATH', "echo 'export PATH=~/.npm-global/bin:$PATH' >> ~/.profile", 1)],
      ex: ["npm ERR! Error: EACCES: permission denied, mkdir '/usr/lib/node_modules/foo'"] },
    { id: 'npm-resolve', rx: [/ERESOLVE/, /unable to resolve dependency tree/i],
      title: L('npm не может согласовать версии пакетов', 'npm cannot resolve package versions'),
      why: () => L('Два пакета требуют несовместимые версии третьего. Часто помогает флаг, который ослабляет проверку peer-зависимостей.', 'Two packages need incompatible versions of a third. A flag that relaxes peer-dependency checks often helps.'),
      fixes: () => [fx('Поставить с ослабленной проверкой', 'Install with relaxed checks', 'npm install --legacy-peer-deps', 1), fx('Дерево зависимостей', 'Dependency tree', 'npm ls')],
      ex: ['npm ERR! code ERESOLVE\nnpm ERR! ERESOLVE unable to resolve dependency tree'] },
    { id: 'node-module', rx: [/cannot find module '([^']+)'/i, /Error \[ERR_MODULE_NOT_FOUND\]/],
      name: /cannot find (?:module|package) '([^']+)'/i,
      title: L('Нет модуля Node.js', 'Node.js module is missing'),
      why: (m, c) => L(c.name ? `Модуль ${c.name} не установлен в этом проекте.` : 'Нужный модуль не установлен в этом проекте.', c.name ? `Module ${c.name} is not installed in this project.` : 'A required module is not installed in this project.'),
      fixes: (c) => [fx('Поставить зависимости проекта', 'Install project dependencies', 'npm install', 1), ...(c.name && !/^[./]/.test(c.name) ? [fx(`Поставить ${c.name}`, `Install ${c.name}`, `npm install ${q(c.name)}`, 1)] : [])],
      ex: ["Error: Cannot find module 'express'"] },
    { id: 'py-module', rx: [/No module named '?([\w.]+)'?/i],
      name: /No module named '?([\w.]+)'?/i,
      title: L('Нет модуля Python', 'Python module is missing'),
      why: (m, c) => L(c.name ? `Модуль ${c.name} не установлен для этого Python.` : 'Модуль не установлен для этого Python.', c.name ? `Module ${c.name} is not installed for this Python.` : 'The module is not installed for this Python.'),
      fixes: (c) => c.name ? [fx(`Поставить ${c.name.split('.')[0]}`, `Install ${c.name.split('.')[0]}`, `python3 -m pip install ${q(c.name.split('.')[0])}`, 1), fx('Какой Python запускается', 'Which Python runs', 'which python3 && python3 --version')] : [fx('Какой Python запускается', 'Which Python runs', 'which python3')],
      ex: ["ModuleNotFoundError: No module named 'requests'"] },
    { id: 'py-externally', rx: [/externally-managed-environment/i],
      title: L('Python запретил ставить пакеты глобально', 'Python refuses global package installs'),
      why: () => L('Система защищает свой Python. Ставь пакеты в виртуальное окружение.', 'The system protects its own Python. Install packages into a virtual environment.'),
      fixes: () => [fx('Создать окружение и включить его', 'Create and activate an environment', 'python3 -m venv .venv && . .venv/bin/activate', 1)],
      ex: ['error: externally-managed-environment'] },

    { id: 'db-down', rx: [/can't connect to local mysql server/i, /could not connect to server: .*\n?.*postgres/i, /connection to server .* failed/i, /ERROR 2002/i, /is the server running locally/i],
      title: L('База данных не отвечает', 'The database does not answer'),
      why: () => L('Служба базы не запущена или слушает на другом сокете или порту.', 'The database service is not running or listens on a different socket or port.'),
      fixes: () => [fx('Какие службы баз запущены', 'Which database services run', "systemctl list-units --type=service --state=running --no-pager | grep -i -E 'mysql|maria|postgres|mongo|redis'"), fx('Кто слушает порты', 'Who is listening', 'sudo ss -ltnp')],
      ex: ["ERROR 2002 (HY000): Can't connect to local MySQL server through socket '/var/run/mysqld/mysqld.sock' (2)", 'psql: error: connection to server on socket "/var/run/postgresql/.s.PGSQL.5432" failed: No such file or directory\n\tIs the server running locally and accepting connections?'] },
    { id: 'db-auth', rx: [/password authentication failed for user/i, /access denied for user/i, /role "[^"]+" does not exist/i],
      title: L('База не приняла логин или пароль', 'The database rejected the login'),
      why: () => L('Неверный пароль или такого пользователя нет в базе.', 'Wrong password or no such database user.'),
      fixes: () => [fx('Войти в PostgreSQL как администратор', 'Open PostgreSQL as admin', 'sudo -u postgres psql'), fx('Войти в MySQL как администратор', 'Open MySQL as admin', 'sudo mysql')],
      ex: ['FATAL:  password authentication failed for user "app"', "ERROR 1045 (28000): Access denied for user 'root'@'localhost'"] },

    { id: 'cert-challenge', rx: [/challenge failed for domain/i, /timeout during connect \(likely firewall problem\)/i, /unauthorized.*acme/i],
      title: L('Let’s Encrypt не смог проверить домен', 'Let’s Encrypt could not verify the domain'),
      why: () => L('Проверочные запросы идут на порт 80. Он закрыт, занят другой программой или домен смотрит не на этот сервер.', 'Validation requests go to port 80. It is closed, used by something else, or the domain points elsewhere.'),
      fixes: () => [fx('Кто слушает порт 80', 'Who listens on port 80', "sudo ss -ltnp 'sport = :80'"), fx('Фаервол', 'Firewall', 'sudo ufw status'), fx('Куда смотрит домен (подставь имя)', 'Where the domain points (put the name in)', 'dig +short example.com')],
      ex: ['Certbot failed to authenticate some domains (authenticator: nginx). Challenge failed for domain example.com', 'Timeout during connect (likely firewall problem)'] },

    { id: 'ufw-blocked', rx: [/\[UFW BLOCK\]/],
      title: L('Фаервол блокирует соединения', 'The firewall is blocking connections'),
      why: () => L('В журнале видны блокировки ufw. Если порт должен быть открыт, добавь правило.', 'ufw blocks show up in the log. If the port should be open, add a rule.'),
      fixes: () => [fx('Правила фаервола', 'Firewall rules', 'sudo ufw status numbered'), fx('Открыть порт (подставь номер)', 'Open a port (put the number in)', 'sudo ufw allow ', 1)],
      ex: ['kernel: [UFW BLOCK] IN=eth0 OUT= SRC=1.2.3.4 DST=5.6.7.8 PROTO=TCP DPT=22'] },
  ];

  const strip = (t) => String(t).replace(ANSI, '').replace(/\r(?!\n)/g, '\n').slice(-8000);

  // Достаёт значения из текста по описанию правила
  function entities(rule, text, ctx) {
    const c = { os: (ctx && ctx.os) || '' };
    const get = (rx) => { for (const r of [].concat(rx || [])) { const m = r.exec(text); const v = m && m.slice(1).find(Boolean); if (v) return v; } return ''; };
    if (rule.port) c.port = get(rule.port);
    if (rule.name) c.name = get(rule.name).replace(/^['"`]|['"`]$/g, '');
    if (rule.unit) c.unit = get(rule.unit).trim().replace(/\.service$/, '');
    if (rule.path) c.path = get(rule.path);
    if (rule.loc) { const m = rule.loc.exec(text); if (m) { c.file = m[1]; c.line = +m[2]; } }
    if (rule.addr && !c.port) { const m = rule.addr.exec(text); if (m && m[2]) c.port = m[2]; }
    return c;
  }

  // text: выделенный фрагмент терминала. Возвращает {ok:true, items:[{id,title,why,fixes:[{label,cmd,risk}]}]} или {ok:false, msg}
  function explainError(text, ctx = {}) {
    const lang = ctx.lang === 'en' ? 'en' : 'ru';
    const t = strip(text);
    if (!t.trim()) return { ok: false, msg: lang === 'ru' ? 'Выдели кусок с ошибкой в терминале и нажми «Что сломалось?».' : 'Select the error in the terminal and press “What broke?”.' };
    const items = [];
    for (const r of RULES) {
      if (!r.rx.some((x) => x.test(t))) continue;
      const c = entities(r, t, ctx);
      items.push({ id: r.id, title: r.title[lang], why: r.why(null, c)[lang], fixes: r.fixes(c, t).filter((f) => f.cmd).map((f) => ({ label: f.label[lang], cmd: f.cmd, risk: f.risk })) });
    }
    // «Нет прав» и «Нет файла» слишком общие: если нашлось что-то точнее, прячем их ниже
    items.sort((a, b) => (/^(perm-denied|no-such-file)$/.test(a.id) ? 1 : 0) - (/^(perm-denied|no-such-file)$/.test(b.id) ? 1 : 0));
    if (!items.length) {
      return { ok: false, msg: lang === 'ru' ? 'Не узнал эту ошибку. Попробуй выделить только строку с текстом ошибки, без подсказок командной строки.' : 'I do not recognize this error. Try selecting only the line with the error text, without the shell prompt.' };
    }
    return { ok: true, items: items.slice(0, 3) };
  }

  AQ.explainError = explainError;
  AQ.ERROR_RULES = RULES;
  if (typeof module !== 'undefined') module.exports = AQ;
})(typeof window !== 'undefined' ? window : globalThis);
