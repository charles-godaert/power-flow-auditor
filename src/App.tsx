import { useState, useRef, useEffect } from 'react'
import {
  ArrowUpRight,
  ArrowRight,
  BookOpen,
  CircleHelp,
  FileUp,
  FolderOpen,
  LockKeyhole,
  Moon,
  Sun,
  Play,
  ShieldCheck,
  X,
  AlertCircle,
  LoaderCircle,
  ChevronRight,
} from 'lucide-react'
import { axes, categories, repo } from './catalog'
import { rules } from './core/engine'
import { dataRules } from './core/dataRules'
import { appRules } from './core/appRules'
import ExportMenu from './Exports'
import { maxSourceBytes } from './core/llm'
import type { Snapshot } from './core/compare'
import { auditTask } from './auditTask'
import { Help, type Panel } from './Help'
import { PlatformPreview } from './PlatformPreview'
import Report from './Report'

function GithubMark() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" width="19" height="19" aria-hidden="true">
      <path d="M12 .7a11.6 11.6 0 0 0-3.66 22.61c.58.11.79-.25.79-.56v-2.16c-3.23.7-3.91-1.37-3.91-1.37-.53-1.34-1.29-1.7-1.29-1.7-1.06-.72.08-.71.08-.71 1.16.08 1.78 1.2 1.78 1.2 1.04 1.78 2.71 1.27 3.38.97.1-.75.41-1.26.74-1.55-2.58-.29-5.29-1.29-5.29-5.73 0-1.27.45-2.3 1.2-3.11-.12-.29-.52-1.47.11-3.07 0 0 .98-.31 3.2 1.18a11 11 0 0 1 5.83 0c2.22-1.49 3.19-1.18 3.19-1.18.64 1.6.24 2.78.12 3.07.74.81 1.19 1.84 1.19 3.11 0 4.45-2.71 5.43-5.3 5.72.42.36.79 1.07.79 2.15v3.18c0 .31.21.67.8.56A11.6 11.6 0 0 0 12 .7Z" />
    </svg>
  )
}

const themeKey = 'power-platform-auditor:theme'
const legacyThemeKey = 'pfa-theme'

function preference() {
  try {
    return (localStorage.getItem(themeKey) ?? localStorage.getItem(legacyThemeKey)) === 'dark'
  } catch {
    return false
  }
}
export default function App() {
  const [dark, toggle] = useState(preference)
  const [panel, show] = useState<Panel | null>(null)
  const [data, setData] = useState<(Snapshot & { file: File | null }) | null>(null)
  const [exportOnly, setExportOnly] = useState<File | null>(null)
  const [message, setMessage] = useState('')
  const [dragging, setDragging] = useState(false)
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const active = useRef<(() => void) | null>(null)
  const drop = useRef<HTMLDivElement>(null)
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    try {
      localStorage.setItem(themeKey, dark ? 'dark' : 'light')
      localStorage.removeItem(legacyThemeKey)
    } catch {
      /* private browsing */
    }
  }, [dark])
  useEffect(
    () => () => {
      active.current?.()
    },
    [],
  )
  function stop() {
    active.current?.()
    active.current = null
    setBusy(false)
  }
  function reset() {
    stop()
    setData(null)
    setMessage('')
    setExportOnly(null)
    setDragging(false)
    window.scrollTo(0, 0)
  }
  function start(file: File | null) {
    if (busy) return
    setMessage('')
    setExportOnly(null)
    setDragging(false)
    setBusy(true)
    function fail(error: string, invalidJson = false) {
      stop()
      setMessage(error)
      if (
        !invalidJson &&
        file &&
        file.size <= maxSourceBytes &&
        /\.(zip|msapp|json|pa\.yaml)$/i.test(file.name)
      )
        setExportOnly(file)
    }
    active.current = auditTask(
      file,
      (snapshot) => {
        stop()
        setData({ ...snapshot, file })
        window.scrollTo(0, 0)
      },
      fail,
    )
  }
  function select(files: FileList | null) {
    setDragging(false)
    if (!files?.length) return
    setExportOnly(null)
    if (files.length > 1) return setMessage('Sélectionnez un seul fichier à la fois.')
    start(files[0])
  }
  const theme = dark ? 'Activer le thème clair' : 'Activer le thème sombre'
  return (
    <div className="shell" onDragOver={(e) => e.preventDefault()} onDrop={(e) => e.preventDefault()}>
      <header className="header">
        <div className="header-inner">
          <button className="brand" onClick={reset} title="Accueil">
            <img src="./platform.svg" alt="" />
            Power Platform Auditor
          </button>
          <nav aria-label="Ressources">
            <button className="nav-item" onClick={() => show('guide')} aria-label="Guide d’utilisation">
              <BookOpen />
              <span>Guide</span>
            </button>
            <a
              className="nav-item"
              href={repo}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="GitHub (nouvel onglet)"
            >
              <GithubMark />
              <span>GitHub</span>
              <ArrowUpRight className="out" />
            </a>
            <i />
            <button
              className="icon-btn theme"
              title={theme}
              aria-label={theme}
              onClick={() => toggle(!dark)}
            >
              {dark ? <Sun /> : <Moon />}
            </button>
          </nav>
        </div>
      </header>
      {data ? (
        <Report currentVersion={data} file={data.file} reset={reset} rules={show} />
      ) : (
        <main className="home wrap">
          <section className="hero">
            <div className="intro">
              <button className="privacy" onClick={() => show('privacy')}>
                <ShieldCheck size={16} />
                Analyse 100 % locale
              </button>
              <h1>
                Auditez vos solutions
                <br />
                <span>Power Platform</span>
              </h1>
              <p>
                Vérifiez vos applications Power Apps et vos flux Power Automate. Explorez les listes
                SharePoint et les tables Dataverse associées.
              </p>
            </div>
            <PlatformPreview />
          </section>
          <section className="upload-surface" aria-label="Import de la solution">
            <div
              ref={drop}
              className={'drop-zone' + (dragging ? ' active' : '')}
              onDragOver={(e) => {
                e.preventDefault()
                if (!busy) setDragging(true)
              }}
              onDragLeave={(e) => {
                if (!drop.current?.contains(e.relatedTarget as Node | null)) setDragging(false)
              }}
              onDrop={(e) => {
                e.preventDefault()
                select(e.dataTransfer.files)
              }}
              onClick={(e) => {
                if (!busy && !(e.target as HTMLElement).closest('button,input')) input.current?.click()
              }}
            >
              <input
                type="file"
                ref={input}
                hidden
                accept=".zip,.json,.msapp,.pa.yaml"
                aria-label="Fichier à auditer"
                onChange={(e) => {
                  select(e.target.files)
                  e.target.value = ''
                }}
              />
              {busy ? (
                <div className="working" role="status">
                  <LoaderCircle className="spin" />
                  <h2>Analyse locale en cours…</h2>
                  <button className="button secondary" onClick={stop}>
                    Annuler
                  </button>
                </div>
              ) : (
                <>
                  <div className="upload-icon">
                    <FileUp />
                  </div>
                  <h2>
                    {dragging
                      ? 'Relâchez le fichier pour lancer l’audit'
                      : 'Glissez-déposez votre fichier ici'}
                  </h2>
                  <p className="formats">
                    Solution .zip <span>·</span> Application .msapp ou .pa.yaml <span>·</span> Flux .json
                  </p>
                  <div className="buttons">
                    <button className="button primary" onClick={() => input.current?.click()}>
                      <FolderOpen />
                      Parcourir les fichiers
                    </button>
                    <button className="button secondary" onClick={() => start(null)}>
                      <Play className="play" />
                      Essayer la démo
                    </button>
                  </div>
                </>
              )}
            </div>
            {message && (
              <>
                <div className="error" role="alert">
                  <AlertCircle />
                  {message}
                  <button
                    className="icon-btn"
                    onClick={() => {
                      setMessage('')
                      setExportOnly(null)
                    }}
                    aria-label="Fermer"
                  >
                    <X />
                  </button>
                </div>
                {exportOnly && (
                  <div className="export-only">
                    <span>Sources en TXT sans audit. Les secrets éventuels restent visibles.</span>
                    <ExportMenu file={exportOnly} />
                  </div>
                )}
              </>
            )}
          </section>
          <section className="features">
            <div className="section-title">
              <h2>Axes d’analyse</h2>
              <button className="link" onClick={() => show('rules')}>
                Voir les{' '}
                {Object.keys(rules).length +
                  Object.keys(appRules).length +
                  Object.keys(dataRules).length}{' '}
                règles <ArrowRight />
              </button>
            </div>
            <div className="axes">
              {axes.map((key) => {
                const { icon: Icon, label, summary } = categories[key]
                return (
                  <button key={key} className={'axis ' + key} onClick={() => show(key)}>
                    <div className="axis-top">
                      <span className="axis-icon">
                        <Icon />
                      </span>
                      <strong>{label}</strong>
                      <ChevronRight />
                    </div>
                    <p>{summary}</p>
                  </button>
                )
              })}
            </div>
          </section>
        </main>
      )}
      <footer className="wrap">
        <button onClick={() => show('privacy')}>
          <LockKeyhole />
          Vos fichiers restent sur votre appareil
        </button>
        <div>
          <button onClick={() => show('guide')}>
            <CircleHelp />
            Aide
          </button>
          <a href={repo + '/blob/main/LICENSE'} target="_blank" rel="noopener noreferrer">
            Licence MIT
          </a>
        </div>
      </footer>
      {panel && <Help panel={panel} close={() => show(null)} />}
    </div>
  )
}
