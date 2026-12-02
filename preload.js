const { contextBridge, ipcRenderer } = require('electron')

// Mac か Windows か（見た目を少し変える：Windows は左上の信号ボタンの場所がいらない）
window.addEventListener('DOMContentLoaded', () => document.documentElement.classList.add('os-' + process.platform))

const ask = (name) => (...args) => ipcRenderer.invoke(name, ...args)

contextBridge.exposeInMainWorld('api', {
  onMessage: (fn) => ipcRenderer.on('ai', (e, msg) => fn(msg)),

  // ふつうのAIチャット
  talkSend: ask('talk-send'),
  talkStop: ask('talk-stop'),
  onTalk: (fn) => ipcRenderer.on('talk', (e, msg) => fn(msg)),

  // 画面がちゃんと開けたら main に知らせる（開けなかったときの直し方のため）
  ready: ask('renderer-ready'),

  // 文章のプレビューと書き出し
  readDoc: ask('doc-read'),
  loadLog: ask('log-load'),
  saveLog: ask('log-save'),
  exportDoc: ask('doc-export'),

  // 製品コード
  licenseStatus: ask('license-status'),
  licenseQuick: ask('license-quick'),
  licenseActivate: ask('license-activate'),
  licenseRelease: ask('license-release'),
  licenseLogin: ask('license-login'),
  licenseCopy: ask('license-copy'),
  adminLogin: ask('admin-login'),
  adminLogout: ask('admin-logout'),
  admin: ask('admin'),

  // 開発
  pickFolder: ask('pick-folder'),
  getProjects: ask('get-projects'),
  saveProjects: ask('save-projects'),
  createProject: ask('create-project'),
  deleteProject: ask('delete-project'),
  projectMadeByApp: ask('project-made-by-app'),
  projectsHome: ask('projects-home'),
  start: ask('start'),
  stop: ask('stop'),

  // 設定とアカウント
  getSettings: ask('get-settings'),
  saveSettings: ask('save-settings'),
  checkAccount: ask('check-account'),
  testAccount: ask('test-account'),
  openTerminal: ask('open-terminal'),
  whereNode: ask('where-node'),
  getUsage: ask('get-usage'),
  answerApproval: ask('answer-approval'),
  allowSafeGemini: ask('allow-safe-gemini'),
  setBadge: ask('set-badge'),
  showWindow: ask('show-window'),
  findSite: ask('find-site'),
  openSite: ask('open-site'),
  setProjectKind: ask('set-project-kind'),
  renameProject: ask('rename-project'),
  showFolder: ask('show-folder'),
  agentIcons: ask('agent-icons'),
  getModelOptions: ask('get-model-options'),
  getProjectSettings: ask('get-project-settings'),
  saveProjectSettings: ask('save-project-settings'),

  // アップデート
  version: ask('version'),
  checkUpdate: ask('check-update'),
  doUpdate: ask('do-update'),
  restart: ask('restart'),
  openUrl: ask('open-url'),
})
