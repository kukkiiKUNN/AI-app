import { PEOPLE } from './office.js'
import { kindOf } from './kinds.js'

const PHASES = [
  ['ask', '依頼'],
  ['build', '実装'],
  ['review', 'レビュー'],
  ['fix', '修正'],
  ['finish', '完了'],
]

const ACTIVE_PHASE = {
  ask: '依頼を送信中',
  build: '実装中',
  review: 'レビュー・画面チェック中',
  fix: '指摘を修正中',
  'fix-approval': '修正しますか？',
  single: '個別依頼に対応中',
  stopping: '停止処理中',
}

const END = {
  finish: ['success', '依頼完了', 'レビュー・画面チェックまで完了'],
  'single-finish': ['success', '個別完了', '個別依頼に対応済み'],
  half: ['warning', '要確認', '片方のレビューが失敗したよ'],
  limit: ['warning', '要確認', '修正の上限に達したよ'],
  'fix-declined': ['halted', '停止', '修正せずに停止したよ'],
  stop: ['halted', '停止', '作業を停止したよ'],
  error: ['failed', '失敗', '詳細の作業ログを確認してね'],
  interrupted: ['halted', '中断', '前回の作業は途中で終わったよ'],
}

function label(node, text) {
  if (node.textContent !== text) node.textContent = text
}

export function makeProjectProgress(entry) {
  const progress = document.createElement('section')
  progress.className = 'project-progress'
  progress.setAttribute('aria-label', 'プロジェクトの進捗')
  progress.innerHTML = `
    <div class="project-progress-top">
      <span class="project-run-state" aria-live="polite"></span>
      <p class="project-run-phase"></p>
      <span class="project-round" hidden></span>
    </div>
    <ol class="project-phases" aria-label="チームの工程">
      ${PHASES.map(([key, name]) => `<li data-phase="${key}">${name}</li>`).join('')}
    </ol>
    <ul class="project-workers" aria-label="作業中のエージェント" hidden>
      ${Object.keys(PEOPLE).map((who) => `<li class="project-worker" data-agent="${who}" hidden><strong></strong><span></span></li>`).join('')}
    </ul>`
  progress.querySelector('.project-progress-top').prepend(entry.querySelector('.project-state'))
  entry.insertBefore(progress, entry.querySelector('.project-actions') || entry.querySelector('.project-open'))
  return progress
}

// 種類ごとの呼び方（調査中・執筆中など）
function phaseText(project, step) {
  const k = kindOf(project)
  if (project.kind && project.kind !== 'dev' && k.steps[step]) return k.steps[step] + '中'
  return ACTIVE_PHASE[step]
}

export function renderProjectProgress(entry, project, roles, active) {
  const { step, agent, complete, phase, round, people } = project
  const name = PEOPLE[agent]?.name
  const k = kindOf(project)
  const [state, text, description] = Object.hasOwn(END, step) ? END[step] :
    active && step === 'fix-approval' ? ['warning', '回答待ち', ACTIVE_PHASE[step]] :
    active ? ['running', step === 'stopping' ? '停止中' : '進行中', phaseText(project, step) || '実行を準備中'] :
      step ? END.interrupted : ['idle', '未実行', '']

  entry.dataset.step = step
  entry.dataset.runState = state
  entry.dataset.complete = String(Boolean(complete))
  entry.classList.toggle('active-project', active && state === 'running')
  label(entry.querySelector('.project-state'), complete ? '完成' : '未完成')
  label(entry.querySelector('.project-run-state'), text)
  const details = entry.querySelector('.project-run-phase')
  label(details, name && description ? name + ' · ' + description : description)
  details.hidden = !description
  const roundBadge = entry.querySelector('.project-round')
  roundBadge.hidden = !round || Boolean(agent)
  label(roundBadge, round ? '修正 ' + round + '回目' : '')

  const rail = entry.querySelector('.project-phases')
  rail.hidden = Boolean(agent)
  for (const item of rail.children) if (k.steps[item.dataset.phase]) label(item, k.steps[item.dataset.phase])
  const current = step === 'half' || step === 'limit' ? 'review' :
    PHASES.some(([key]) => key === step) ? step : phase
  const index = PHASES.findIndex(([key]) => key === current)
  for (const [position, item] of [...rail.children].entries()) {
    let marker = position < index ? 'done' : 'upcoming'
    if (position === index) marker = state === 'running' && step !== 'stopping' ? 'current' :
      state === 'success' ? 'done' : 'paused'
    if (item.dataset.phase === 'fix' && !round && marker === 'done') marker = 'skipped'
    item.dataset.phaseState = marker
    item.title = item.textContent + ' · ' + {
      done: '完了', upcoming: '未到達', current: '進行中', paused: '停止または確認が必要', skipped: '修正なし',
    }[marker]
    if (marker === 'current') item.setAttribute('aria-current', 'step')
    else item.removeAttribute('aria-current')
  }

  const workers = entry.querySelector('.project-workers')
  let hasWorker = false
  for (const item of workers.children) {
    const who = item.dataset.agent
    const person = people[who]
    item.hidden = state !== 'running' || person?.state !== 'work'
    if (item.hidden) continue
    hasWorker = true
    const role = agent ? '' : who === roles.build ? (step === 'fix' ? k.steps.fix : k.jobs.build) :
      roles.review?.includes(who) ? k.jobs.review : roles.visual?.includes(who) ? k.jobs.visual : ''
    label(item.firstElementChild, PEOPLE[who].name + (role ? ' · ' + role : ''))
    label(item.lastElementChild, person.doing || '作業中')
  }
  workers.hidden = !hasWorker
}
