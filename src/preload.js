const { contextBridge, ipcRenderer: ipc, webUtils } = require('electron');
const api = {};
const invoke = {
  hosts: 'hosts:list', saveHost: 'hosts:save', removeHost: 'hosts:remove',
  keys: 'keys:list', generateKey: 'keys:generate', importKey: 'keys:import', removeKey: 'keys:remove',
  snippets: 'snip:list', saveSnippets: 'snip:save',
  rules: 'rules:list', saveRule: 'rules:save', removeRule: 'rules:remove',
  startTunnel: 'tunnel:start', stopTunnel: 'tunnel:stop',
  syncSend: 'sync:send', syncReceive: 'sync:receive',
  known: 'known:list', forget: 'known:remove', clipRead: 'clip:read', clipWrite: 'clip:write',
  openUrl: 'app:open-url', checkUpdate: 'app:update', sysInfo: 'app:info', localShells: 'local:shells', openLocal: 'local:open',
  winMin: 'win:min', winMax: 'win:max', winClose: 'win:close', winState: 'win:state',
  version: 'app:version', installUpdate: 'update:install', restartUpdate: 'update:restart', autoUpdate: 'update:auto',
  open: 'ssh:open', ping: 'ssh:ping',
  exportConfig: 'cfg:export', scanSource: 'cfg:scan', openConfig: 'cfg:open', dropFiles: 'drop:files', openConfigPath: 'cfg:open-path', addHosts: 'cfg:add',
  readFile: 'fs:read', writeFile: 'fs:write', upload: 'fs:upload', metricsSet: 'metrics:set', changelog: 'app:changelog',
  aiConfig: 'ai:config', aiSave: 'ai:save', aiModels: 'ai:models', aiAsk: 'ai:ask',
  list: 'fs:list', mkdir: 'fs:mkdir', rename: 'fs:rename', remove: 'fs:remove', copy: 'fs:copy',
};
for (const [name, ch] of Object.entries(invoke)) api[name] = (...a) => ipc.invoke(ch, ...a);
api.input = (s, d) => ipc.send('ssh:input', s, d);
api.resize = (s, z) => ipc.send('ssh:resize', s, z);
api.close = (s) => ipc.send('ssh:close', s);
api.onData = (f) => ipc.on('ssh:data', (_, s, d) => f(s, d));
api.onClosed = (f) => ipc.on('ssh:closed', (_, s) => f(s));
api.onHosts = (f) => ipc.on('hosts:changed', () => f());
api.onTunnel = (f) => ipc.on('tunnel:state', (_, id, on) => f(id, on));
api.onMaximized = (f) => ipc.on('win:maximized', (_, v) => f(v));
api.onDialog = (f) => ipc.on('ui:dialog', (_, id, o) => f(id, o));
api.dialogAnswer = (id, n) => ipc.send('ui:dialog:answer', id, n);
api.onUpdate = (f) => ipc.on('update:event', (_, k, v) => f(k, v));
api.prefetch = (...a) => ipc.send('fs:prefetch', ...a);
api.dragOut = (...a) => ipc.send('fs:dragout', ...a);
api.onDragState = (f) => ipc.on('fs:dragstate', (_, n, st, m) => f(n, st, m));
api.onMetrics = (f) => ipc.on('metrics:data', (_, sid, m) => f(sid, m));
api.pathsOf = (files) => Array.from(files).map((f) => webUtils.getPathForFile(f)).filter(Boolean);
api.aiStop = (s) => ipc.send('ai:stop', s);
api.aiAnswer = (s, id, yes) => ipc.send('ai:answer', s, id, yes);
api.aiReset = (s) => ipc.send('ai:reset', s);
api.onAi = (f) => ipc.on('ai:event', (_, s, ev) => f(s, ev));
api.platform = process.platform;
contextBridge.exposeInMainWorld('quickterm', api);
