// AutoQT: короткие пояснения к командам, чтобы показывать «что это значит» по частям.
(function (g) {
  const AQ = (g.AQ = g.AQ || {});
  const D = {
    ps: ['список процессов', 'lists processes'], pgrep: ['ищет процессы по имени', 'finds processes by name'], pkill: ['завершает процессы по имени (-9 — принудительно, -x — точное имя)', 'kills processes by name (-9 force, -x exact name)'],
    kill: ['посылает сигнал процессу по PID', 'signals a process by PID'], fuser: ['находит процесс, занявший порт или файл (-k — убить)', 'finds who holds a port or file (-k kills it)'],
    htop: ['интерактивный монитор', 'interactive monitor'], top: ['монитор процессов', 'process monitor'], head: ['первые строки', 'first lines'], tail: ['последние строки (-f — следить)', 'last lines (-f follows)'],
    systemctl: ['управление службами systemd', 'systemd service control'], journalctl: ['чтение журнала systemd', 'reads the systemd journal'],
    apt: ['менеджер пакетов Debian/Ubuntu', 'Debian/Ubuntu package manager'], dnf: ['менеджер пакетов Fedora/RHEL', 'Fedora/RHEL package manager'], pacman: ['менеджер пакетов Arch', 'Arch package manager'], apk: ['менеджер пакетов Alpine', 'Alpine package manager'], zypper: ['менеджер пакетов openSUSE', 'openSUSE package manager'],
    ls: ['список файлов (-l подробно, -a скрытые, -h читаемые размеры)', 'lists files (-l long, -a hidden, -h readable sizes)'], cd: ['сменить папку', 'change directory'], pwd: ['текущая папка', 'current directory'],
    mkdir: ['создаёт папку (-p — и родительские)', 'creates a folder (-p with parents)'], touch: ['создаёт пустой файл', 'creates an empty file'], rm: ['удаляет (-r папки, -f без вопросов)', 'deletes (-r folders, -f no prompts)'],
    cp: ['копирует (-r папки)', 'copies (-r folders)'], mv: ['перемещает или переименовывает', 'moves or renames'], cat: ['выводит файл', 'prints a file'], find: ['ищет файлы', 'finds files'], grep: ['ищет текст', 'searches for text'],
    du: ['размер папок', 'folder sizes'], df: ['свободное место на дисках', 'free disk space'], free: ['память', 'memory'], lscpu: ['сведения о процессоре', 'CPU details'], lsblk: ['диски и разделы', 'disks and partitions'],
    uname: ['информация о ядре и системе', 'kernel and system info'], uptime: ['время работы', 'time since boot'], hostname: ['имя машины', 'machine name'], whoami: ['текущий пользователь', 'current user'], date: ['дата и время', 'date and time'], timedatectl: ['время и часовой пояс', 'time and timezone'],
    sort: ['сортировка', 'sorts'], wc: ['считает строки (-l)', 'counts lines (-l)'], diff: ['различия между файлами', 'differences between files'],
    chmod: ['меняет права доступа', 'changes permissions'], chown: ['меняет владельца', 'changes the owner'], tar: ['архивы tar', 'tar archives'], unzip: ['распаковывает zip', 'unpacks zip'], gunzip: ['распаковывает gz', 'unpacks gz'],
    ss: ['сокеты и порты', 'sockets and ports'], ping: ['проверка связи (-c — сколько раз)', 'connectivity check (-c count)'], dig: ['запрос DNS', 'DNS query'], traceroute: ['маршрут пакетов', 'packet route'], curl: ['запрос по HTTP', 'HTTP request'], wget: ['скачивает файл', 'downloads a file'], ip: ['сетевые адреса', 'network addresses'],
    ufw: ['простой фаервол', 'simple firewall'], 'firewall-cmd': ['фаервол firewalld', 'firewalld'], iptables: ['правила фаервола', 'firewall rules'],
    docker: ['управление контейнерами', 'container control'], git: ['система контроля версий', 'version control'], nginx: ['веб-сервер (-t проверка конфига)', 'web server (-t checks the config)'], certbot: ['сертификаты Let’s Encrypt', 'Let’s Encrypt certificates'], crontab: ['задачи по расписанию', 'scheduled jobs'],
    adduser: ['создаёт пользователя', 'creates a user'], useradd: ['создаёт пользователя', 'creates a user'], userdel: ['удаляет пользователя', 'deletes a user'], usermod: ['меняет пользователя (-aG — добавить в группу)', 'modifies a user (-aG adds to a group)'], groupadd: ['создаёт группу', 'creates a group'], passwd: ['смена пароля', 'changes a password'],
    'ssh-keygen': ['создаёт SSH-ключи', 'generates SSH keys'], who: ['кто в системе', 'who is logged in'], w: ['кто в системе и что делает', 'who is on and what they do'], last: ['последние входы', 'recent logins'], lastb: ['неудачные входы', 'failed logins'],
    reboot: ['перезагрузка', 'reboot'], poweroff: ['выключение', 'power off'], history: ['история команд', 'command history'], printenv: ['переменные окружения', 'environment variables'], man: ['справка', 'manual'], which: ['путь к программе', 'program path'], clear: ['очистка экрана', 'clears the screen'], dmesg: ['сообщения ядра', 'kernel messages'], cut: ['вырезает столбцы', 'cuts columns'],
  };
  AQ.DOCS = Object.assign(AQ.DOCS || {}, D);
})(typeof window !== 'undefined' ? window : globalThis);
