import { Check, Database, PanelsTopLeft, Workflow } from 'lucide-react'

export function PlatformPreview() {
  return (
    <div className="preview" aria-hidden="true">
      <div className="dot-field" />
      <svg className="wires" viewBox="0 0 510 262" fill="none">
        <defs>
          <linearGradient id="connector" x1="0" x2="0" y1="0" y2="1">
            <stop stopColor="#3886ef" />
            <stop offset=".5" stopColor="#9461e6" />
            <stop offset="1" stopColor="#15ad90" />
          </linearGradient>
        </defs>
        <path
          stroke="url(#connector)"
          strokeWidth="2.5"
          d="M340 62H275Q254 62 254 83V179Q254 200 275 200H340"
        />
        <path d="M195 131H254" stroke="#9968eb" strokeWidth="2.5" />
        <circle cx="254" cy="131" r="6" fill="#9461e6" stroke="var(--surface)" strokeWidth="3" />
      </svg>
      <div className="mini app-mini">
        <div>
          <PanelsTopLeft />
          Power Apps
        </div>
        <strong>Suivi des demandes</strong>
        <div className="mini-row">
          <i />
          <span />
          <Check />
        </div>
        <div className="mini-row">
          <i />
          <span />
          <Check />
        </div>
        <div className="mini-row">
          <i />
          <span />
          <Check />
        </div>
      </div>
      <div className="mini flow-mini">
        <div>
          <Workflow />
          Power Automate
        </div>
        <div className="mini-steps">
          <i />
          <span />
          <i />
          <span />
          <i>
            <Check />
          </i>
        </div>
      </div>
      <div className="mini data-mini">
        <div>
          <Database />
          Données
        </div>
        <strong>SharePoint · Dataverse</strong>
        <div className="mini-table">
          {Array.from({ length: 12 }, (_, i) => (
            <i key={i} />
          ))}
        </div>
      </div>
    </div>
  )
}
