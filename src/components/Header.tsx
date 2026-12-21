import { Cpu, GraduationCap, Network, ShieldCheck, UserRound, Wifi, WifiOff } from 'lucide-react';
import type { Role } from '../types/steptrace';
import { Button } from './ui/button';

const destinations = [
  { role: 'student', href: '/', label: 'Student', Icon: UserRound },
  { role: 'teacher', href: '/teacher', label: 'Teacher', Icon: GraduationCap },
  { role: 'admin', href: '/teacher?view=admin', label: 'Admin', Icon: ShieldCheck },
] as const;

export function Header({ role, online, onNavigate, onModels }: {
  role: Role; online: boolean; onNavigate: (href: string) => void; onModels: () => void;
}) {
  return <header className="topbar">
    <div className="topbar-inner">
      <a className="brand" href="/" onClick={event => {
        if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) { event.preventDefault(); onNavigate('/'); }
      }}>
        <span className="brand-mark"><Network size={20} strokeWidth={2.1} /></span>
        StepTrace<span className="brand-dot">.</span>
      </a>
      <nav className="primary-nav" aria-label="Workspaces">
        {destinations.map(({ role: target, href, label, Icon }) => <a key={target} href={href}
          aria-current={role === target ? 'page' : undefined}
          onClick={event => {
            if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) { event.preventDefault(); onNavigate(href); }
          }}>
          <Icon size={16} /> {label}
        </a>)}
      </nav>
      <div className="topbar-tools">
        <span className={`network ${online ? 'is-online' : ''}`}>{online ? <Wifi size={15} /> : <WifiOff size={15} />}<span>{online ? 'Online' : 'Offline'}</span></span>
        <Button className="model-toggle" onClick={onModels}><Cpu size={16} /><span>Models</span></Button>
      </div>
    </div>
  </header>;
}
