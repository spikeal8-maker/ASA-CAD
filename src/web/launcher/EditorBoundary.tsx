import React from 'react';
import { reportEditorBoundaryFailure } from '../../browser/LabDiagnostics';

export function Unavailable(props: { title: string; detail?: string; onHome(): void }) {
  return <main className="cad-startup"><h1>{props.title}</h1>{props.detail && <p>{props.detail}</p>}
    <button type="button" onClick={props.onHome}>На главную</button></main>;
}

export class EditorBoundary extends React.Component<React.PropsWithChildren<{ onHome(): void }>, { error: string | null }> {
  state = { error: null as string | null };
  static getDerivedStateFromError(error: unknown) {
    return { error: error instanceof Error && error.message || 'Ошибка отображения редактора' };
  }
  componentDidCatch(error: Error) { reportEditorBoundaryFailure(error); }
  render() { return this.state.error
    ? <Unavailable title="Проект не удалось открыть" detail={this.state.error} onHome={this.props.onHome} /> : this.props.children; }
}
