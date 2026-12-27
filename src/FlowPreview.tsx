import { Check, TriangleAlert, Zap, Database, Mail, Split } from 'lucide-react'

// The miniature uses the same vocabulary and reading order as the audit report.
export function FlowPreview() {
  return (
    <div className="preview" aria-hidden="true">
      <div className="dot-field" />
      <svg className="wires" viewBox="0 0 510 262" fill="none">
        <g stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M56 131 H164" />
          <path d="M164 131 H228 Q245 131 245 114 V85 Q245 67 262 67 H328" />
          <path d="M164 131 H228 Q245 131 245 148 V178 Q245 196 262 196 H328" />
        </g>
        <g fill="currentColor">
          <path d="M121 126 l7 5 -7 5z M293 62 l7 5 -7 5z M293 191 l7 5 -7 5z" />
        </g>
        <circle cx="245" cy="131" r="4.3" stroke="var(--surface)" strokeWidth="2" fill="currentColor" />
        <g className="signals" fill="var(--brand)">
          <circle r="3">
            <animateMotion
              path="M67 131 H164 H228 Q245 131 245 114 V85 Q245 67 262 67 H328"
              dur="4s"
              repeatCount="indefinite"
            />
          </circle>
          <circle r="3">
            <animateMotion
              path="M67 131 H164 H228 Q245 131 245 148 V178 Q245 196 262 196 H328"
              dur="4s"
              begin="2s"
              repeatCount="indefinite"
            />
          </circle>
        </g>
      </svg>
      <div className="tile trigger">
        <Zap fill="currentColor" />
        <b>
          <Check />
        </b>
      </div>
      <div className="tile split">
        <Split />
        <b>
          <Check />
        </b>
      </div>
      <div className="tile task read">
        <span>
          <Database />
        </span>
        Lire les lignes
        <b>
          <TriangleAlert />
        </b>
      </div>
      <div className="flag">
        <TriangleAlert />
        Requête sans filtre
      </div>
      <div className="tile task mail">
        <span>
          <Mail />
        </span>
        Envoyer un e-mail
        <b>
          <Check />
        </b>
      </div>
    </div>
  )
}
