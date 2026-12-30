import { currentCadClientRoute } from '../../browser/routes';
import { labReturnPath } from '../../browser/asaLabLaunch';

export function homeLabel() {
  if (currentCadClientRoute().kind !== 'editor') return 'ASA CAD — на главную';
  const destination = labReturnPath(window.location.search);
  if (destination === '/#/classrooms?tab=projects') return 'Вернуться к проектам классов ASA Lab';
  if (destination.startsWith('/#/classrooms/')) return 'Вернуться в класс ASA Lab';
  return destination === '/#/projects' ? 'Проекты ASA Lab' : 'На главную ASA Lab';
}

// ASA Lab, apps/web/public/asa-lab-mark.svg. Name, emblem and brand styling
// are reserved by ASA Lab and excluded from the software license.
export function LabMark({className}:{className?: string}) {
  return <svg className={className} width="24" height="24" viewBox="0 0 48 48" aria-hidden="true">
  <rect x="2" y="2" width="44" height="44" rx="12" fill="#0B3558"/>
  <path d="M18 10h12M21 10v8.2L12.7 34.7A3.8 3.8 0 0 0 16.1 40h15.8a3.8 3.8 0 0 0 3.4-5.3L27 18.2V10" fill="none" stroke="#FFFFFF" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"/>
  <path d="M16.3 31.2h15.4l2.2 4.6c.5 1.1-.3 2.4-1.5 2.4H15.6c-1.2 0-2-1.3-1.5-2.4l2.2-4.6Z" fill="#0AA4C8"/>
  <path d="M19.1 27.2h9.8" stroke="#8EE4F2" strokeWidth="2" strokeLinecap="round"/>
  <circle cx="24" cy="8.5" r="2.7" fill="#F2A51A" stroke="#0B3558" strokeWidth="1.3"/>
  <circle cx="13.1" cy="35.1" r="2.5" fill="#F2A51A" stroke="#0B3558" strokeWidth="1.3"/>
  <circle cx="34.9" cy="35.1" r="2.5" fill="#F2A51A" stroke="#0B3558" strokeWidth="1.3"/>
</svg>;
}

export function LabBrand() {
  return <><LabMark/><span className="lab-name">ASA Lab</span></>;
}
