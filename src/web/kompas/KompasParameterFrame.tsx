import React from 'react';
import { KIcon } from './KompasIcon';
import { kompasShell } from './kompasShellStore';
import { CommandHelp, PanelOptions, usePanelOptions } from './KompasPanelOptions';
import './kompas-parameter-controls.css';

export function KompasParameterHead() {
  const [open, setOpen] = React.useState(false);
  return (
    <div className="k-panel-head k-parameter-head">
      <span>Параметры</span>
      <button type="button" aria-label="Настройки панели" title="Настройки панели" aria-haspopup="dialog"
        onClick={() => setOpen(true)}><KIcon name="gear" size={14} /></button>
      {open && <PanelOptions close={() => setOpen(false)} />}
    </div>
  );
}

export function KompasParameterFrame(props: React.PropsWithChildren<{
  title: string; icon: string; className?: string; cancelLabel?: string; data?: Record<string, string>;
  confirmRef?: React.Ref<HTMLButtonElement>;
  canCommit: boolean; commitLabel?: string; onCommit(): void; onCancel(): void; message: string; error?: boolean;
}>) {
  const options = usePanelOptions();
  const [help, setHelp] = React.useState(false);
  // A dismissal applies to the current step only. Validation errors always surface.
  const [dismissed, setDismissed] = React.useState(false);
  React.useEffect(() => setDismissed(false), [props.title, props.message, props.error, options.hints]);
  const visible = props.error || (options.hints && !dismissed);
  const toggle = visible ? 'Скрыть сообщение' : 'Показать сообщение';
  return (
    <div className={'k-params-panel k-pp '+(props.className??'')} data-large-fields={options.large} data-command-title={props.title} {...props.data}>
      <KompasParameterHead />
      <div className="k-pp-cmd">
        <strong>{props.title}</strong>
        <button type="button" aria-label="Справка" title={'Справка · '+props.title} aria-haspopup="dialog"
          onClick={() => setHelp(true)}><KIcon name="helpq" size={16} /></button>
        <button type="button" aria-label="Показать дерево" title="Показать дерево"
          onClick={() => kompasShell.requestPanel('tree')}><KIcon name="tree" size={16} /></button>
      </div>
      <div className="k-pp-tabs">
        <span className="k-tab" aria-hidden="true"><KIcon name={props.icon} size={17} /></span>
        {!visible && options.hints && <button type="button" aria-label={toggle} title={toggle} onClick={() => setDismissed(false)}>
          <KIcon name="bubble" size={16} />
        </button>}
        <span className="k-spacer" />
        <button type="button" className="k-pp-ok" ref={props.confirmRef} data-param-commit="" disabled={!props.canCommit} data-tip={`${props.commitLabel ?? 'Создать объект'} (Enter)`} aria-label={props.commitLabel ?? 'Создать объект'} onClick={props.onCommit}><KIcon name="check" size={20} /></button>
        <button type="button" className="k-pp-cancel" data-param-cancel="" data-tip="Прервать команду (Esc)" aria-label={props.cancelLabel??'Прервать команду'} onClick={props.onCancel}><KIcon name="cross" size={18} /></button>
      </div>
      <div className="k-pp-body">{props.children}</div>
      {visible && <div className="k-pp-msg" role={props.error ? 'alert' : 'status'}>
        <KIcon name="bubble" size={16} /><span>{props.message}</span>
        {!props.error && <button type="button" aria-label={toggle} title={toggle} onClick={() => setDismissed(true)}><KIcon name="cross" size={11} /></button>}
      </div>}
      {help && <CommandHelp title={props.title} icon={props.icon} close={() => setHelp(false)} />}
    </div>
  );
}
