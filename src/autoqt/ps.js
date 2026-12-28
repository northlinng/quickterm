// AutoQT для PowerShell: локальная консоль Windows без интернета и нейросетей. Правила «фраза → командлет».
(function (g) {
  const AQ = (g.AQ = g.AQ || {});
  const q = (s) => "'" + String(s).replace(/['‘’‚‛]/g, '$&$&') + "'";
  const NAME = '["\'«]?([\\wа-яё.-]+)["\'»]?';
  const PATH = '["\'«]?([^"\'»]+?)["\'»]?';
  // [образец, команда, объяснение ru, en, риск, пример ru, en]
  const R = [];
  const rule = (rx, cmd, ru, en, ex, exEn, risk = 0) => R.push({ rx: new RegExp(rx, 'i'), cmd, ru, en, ex, exEn, risk });
  const KILL = '(?:убить|убей|грохнуть|грохни|заверши(?:ть)?|прибей|прибить|останови(?:ть)? процесс|kill|stop process)';
  rule(`^(?:кто|что) (?:занял|занимает|слушает|сидит на) порту? (\\d{1,5})$|^(?:what|who)(?: is)? (?:using|uses|on|listening on) port (\\d{1,5})$`,
    (p) => `Get-NetTCPConnection -LocalPort ${p} | Select-Object LocalAddress, State, @{n='Process';e={(Get-Process -Id $_.OwningProcess).ProcessName}}`, 'Показывает, какой процесс занял порт', 'Shows which process holds the port', 'кто занял порт 8080', 'what is using port 8080');
  rule(`^(?:покажи )?(?:открытые |слушающие )?порты$|^(?:show |list )?(?:open |listening )?ports$`,
    () => 'Get-NetTCPConnection -State Listen | Sort-Object LocalPort | Select-Object LocalAddress, LocalPort, OwningProcess', 'Список портов, которые слушают', 'Listening ports', 'открытые порты', 'open ports');
  rule(`^${KILL} (?:все )?(?:процесс[ыа]? |process(?:es)? )?${NAME}$`, (n) => `Stop-Process -Name ${q(n.replace(/\.exe$/i, ''))} -Force`, 'Принудительно завершает процесс по имени', 'Force-stops the process by name', 'убей chrome', 'kill chrome', 1);
  rule(`^(?:топ|самые прожорливые|что жрет|кто жрет) ?(?:процесс\\w*|процессы)? ?(?:по )?(?:памят\\S*|озу|оперативк\\S*)$|^top (?:processes by )?memory$|^what eats (?:my )?(?:memory|ram)$`,
    () => "Get-Process | Sort-Object WorkingSet64 -Descending | Select-Object -First 10 Name, Id, @{n='MB';e={[int]($_.WorkingSet64/1MB)}}", '10 процессов, занимающих больше всего памяти', 'Top 10 processes by memory', 'что жрет память', 'top memory');
  rule(`^(?:топ|что жрет|кто жрет|что грузит) ?(?:процессы)? ?(?:по )?(?:проц\\S*|cpu|цп\\S*)$|^top (?:processes by )?cpu$`,
    () => 'Get-Process | Sort-Object CPU -Descending | Select-Object -First 10 Name, Id, CPU', '10 процессов по процессорному времени', 'Top 10 processes by CPU time', 'что грузит процессор', 'top cpu');
  rule(`^(?:покажи )?(?:все )?процессы$|^(?:show |list )?(?:running )?processes$`, () => 'Get-Process | Sort-Object Name', 'Список процессов', 'Process list', 'покажи процессы', 'list processes');
  rule(`^(?:сколько )?(?:свободного )?(?:места|место)(?: на дисках?| на диске)?$|^(?:free )?disk space$`,
    () => "Get-PSDrive -PSProvider FileSystem | Select-Object Name, @{n='FreeGB';e={[math]::Round($_.Free/1GB,1)}}, @{n='UsedGB';e={[math]::Round($_.Used/1GB,1)}}", 'Свободное и занятое место по дискам', 'Free and used space per drive', 'сколько места на диске', 'disk space');
  rule(`^(?:найди |найти |find )?(?:большие|самые большие|large|largest|big) (?:файлы|files)(?: (?:в|in) ${PATH})?$`,
    (d) => `Get-ChildItem ${d ? q(d) : '.'} -Recurse -File -ErrorAction SilentlyContinue | Sort-Object Length -Descending | Select-Object -First 20 FullName, @{n='MB';e={[math]::Round($_.Length/1MB,1)}}`, '20 самых больших файлов', '20 largest files', 'большие файлы', 'largest files');
  rule(`^(?:найди|найти|find) (?:файл|file) ${PATH}$`, (n) => `Get-ChildItem . -Recurse -Filter ${q('*' + n + '*')} -ErrorAction SilentlyContinue | Select-Object FullName`, 'Ищет файл по имени в текущей папке и ниже', 'Searches by file name here and below', 'найди файл report', 'find file report');
  rule(`^(?:найди|найти|find) (?:текст|строку|text) ${PATH}$`, (n) => `Get-ChildItem . -Recurse -File | Select-String -SimpleMatch ${q(n)}`, 'Ищет текст внутри файлов', 'Searches text inside files', 'найди текст password', 'find text error');
  rule(`^(?:удали(?:ть)?|снести|delete|remove) (?:файл|папку|file|folder|directory) ${PATH}$`, (p) => `Remove-Item -LiteralPath ${q(p)} -Recurse -Confirm`, 'Удаляет, спрашивая подтверждение', 'Deletes, asking for confirmation', 'удали папку build', 'delete folder build', 2);
  rule(`^(?:создай|создать|create|make) (?:папку|folder|directory) ${PATH}$`, (p) => `New-Item -ItemType Directory -Path ${q(p)}`, 'Создаёт папку', 'Creates a folder', 'создай папку test', 'create folder test', 1);
  rule(`^(?:распакуй|распаковать|unzip|extract) ${PATH}$`, (p) => `Expand-Archive -LiteralPath ${q(p)} -DestinationPath .`, 'Распаковывает ZIP в текущую папку', 'Unzips into the current folder', 'распакуй a.zip', 'unzip a.zip', 1);
  rule(`^(?:заархивируй|запакуй|zip|compress) ${PATH}$`, (p) => `Compress-Archive -LiteralPath ${q(p)} -DestinationPath ${q(p.replace(/[\\/]+$/, '') + '.zip')}`, 'Упаковывает в ZIP', 'Packs into ZIP', 'запакуй logs', 'zip logs', 1);
  rule(`^(?:мой |какой )?(?:ip|айпи)(?: адрес)?$|^(?:my |show )?ip(?: address)?$`, () => 'Get-NetIPAddress -AddressFamily IPv4 | Select-Object InterfaceAlias, IPAddress', 'IP-адреса сетевых адаптеров', 'IP addresses per adapter', 'мой ip', 'my ip');
  rule(`^(?:пинг(?:ани|ануть|уй)?|проверь связь с|ping) ${NAME}$`, (h) => `Test-Connection ${q(h)} -Count 4`, 'Проверяет связь с узлом', 'Checks that the host answers', 'пинг ya.ru', 'ping example.com');
  rule(`^(?:проверь|открыт ли|check) порт (\\d{1,5}) (?:на|у) ${NAME}$|^(?:check |is )?port (\\d{1,5}) (?:open )?on ${NAME}$`, (p, h) => `Test-NetConnection ${q(h)} -Port ${p}`, 'Проверяет, открыт ли порт на узле', 'Checks whether the port is open', 'проверь порт 22 на server', 'check port 22 on server');
  rule(`^(?:сбрось|очисти|почисти|flush|clear) (?:кэш |кеш )?(?:dns|днс)(?: кэш| кеш| cache)?$`, () => 'Clear-DnsClientCache', 'Очищает кэш DNS', 'Clears the DNS cache', 'сбрось кэш dns', 'flush dns', 1);
  rule(`^(?:покажи )?(?:службы|сервисы)$|^(?:show |list )?services$`, () => 'Get-Service | Sort-Object Status, Name', 'Список служб', 'Service list', 'покажи службы', 'list services');
  rule(`^(?:перезапусти(?:ть)?|рестарт(?:ни|уй)?|restart) (?:службу |сервис |service )?${NAME}$`, (n) => `Restart-Service -Name ${q(n)}`, 'Перезапускает службу (нужны права администратора)', 'Restarts the service (needs admin)', 'перезапусти spooler', 'restart spooler', 1);
  rule(`^(?:останови(?:ть)?|stop) (?:службу|сервис|service) ${NAME}$`, (n) => `Stop-Service -Name ${q(n)}`, 'Останавливает службу', 'Stops the service', 'останови службу spooler', 'stop service spooler', 1);
  rule(`^(?:запусти(?:ть)?|start) (?:службу|сервис|service) ${NAME}$`, (n) => `Start-Service -Name ${q(n)}`, 'Запускает службу', 'Starts the service', 'запусти службу spooler', 'start service spooler', 1);
  rule(`^(?:установи(?:ть)?|поставь|install) ${NAME}$`, (n) => `winget install ${q(n)}`, 'Устанавливает программу через winget', 'Installs through winget', 'установи 7zip', 'install 7zip', 1);
  rule(`^(?:сколько работает (?:комп|компьютер|система)|аптайм|uptime)$`, () => '(Get-Date) - (Get-CimInstance Win32_OperatingSystem).LastBootUpTime', 'Сколько система работает без перезагрузки', 'Time since the last boot', 'аптайм', 'uptime');
  rule(`^(?:инфо о системе|информация о системе|версия (?:винды|windows)|system info|windows version)$`, () => 'Get-ComputerInfo -Property WindowsProductName, OsVersion, CsProcessors, CsTotalPhysicalMemory', 'Версия Windows и железо', 'Windows version and hardware', 'инфо о системе', 'system info');
  rule(`^(?:перезагрузи(?:ть)?|ребутни|reboot|restart)(?: комп(?:ьютер)?| computer| pc)?$`, () => 'Restart-Computer -Confirm', 'Перезагружает компьютер после подтверждения', 'Reboots after confirmation', 'перезагрузи компьютер', 'reboot', 2);
  rule(`^(?:выключи(?:ть)?(?: комп(?:ьютер)?)?|shutdown|shut down)$`, () => 'Stop-Computer -Confirm', 'Выключает компьютер после подтверждения', 'Shuts down after confirmation', 'выключи комп', 'shutdown', 2);

  AQ.psExamples = (lang) => R.map((r) => ({ cat: 'sys', text: lang === 'en' ? r.exEn : r.ex }));
  AQ.parsePS = (text, ctx = {}) => {
    const s = String(text).trim().replace(/ё/g, 'е').replace(/[?!.]+$/, '').replace(/\s+/g, ' ');
    const en = ctx.lang === 'en';
    for (const r of R) {
      const m = s.match(r.rx);
      if (m) return { ok: true, cmd: r.cmd(...m.slice(1).filter((x) => x !== undefined)), why: en ? r.en : r.ru, risk: r.risk, osKnown: true };
    }
    const words = s.toLowerCase().split(' ').filter((w) => w.length > 2).map((w) => w.slice(0, 5));
    const near = AQ.psExamples(ctx.lang).map((x) => ({ x, n: words.filter((w) => x.text.toLowerCase().includes(w)).length })).filter((a) => a.n).sort((a, b) => b.n - a.n).slice(0, 4);
    return near.length
      ? { ok: false, kind: 'suggest', msg: en ? 'Did you mean:' : 'Возможно, вы имели в виду:', suggestions: near.map((a) => a.x) }
      : { ok: false, kind: 'unknown', msg: en ? 'I do not know this one yet. Type "help" for examples.' : 'Такого пока не умею. Напишите «помощь», там примеры.' };
  };
})(globalThis);
