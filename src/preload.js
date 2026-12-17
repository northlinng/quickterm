const { contextBridge, ipcRenderer: ipc } = require('electron');
const inv = (ch) => (...a) => ipc.invoke(ch, ...a);
contextBridge.exposeInMainWorld('qt', {
  hosts: inv('hosts:list'), saveHost: inv('hosts:save'), removeHost: inv('hosts:remove'),
  snippets: inv('snip:list'), saveSnippets: inv('snip:save'),
  known: inv('known:list'), forget: inv('known:remove'),
  pickKey: inv('key:pick'), open: inv('ssh:open'),
  input: (s, d) => ipc.send('ssh:input', s, d),
  resize: (s, z) => ipc.send('ssh:resize', s, z),
  close: (s) => ipc.send('ssh:close', s),
  onData: (f) => ipc.on('ssh:data', (_, s, d) => f(s, d)),
  onClosed: (f) => ipc.on('ssh:closed', (_, s) => f(s)),
  local: inv('fs:local'), remote: inv('fs:remote'), copy: inv('fs:copy'),
});
