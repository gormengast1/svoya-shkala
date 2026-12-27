import { Component, type ReactNode } from 'react';
import { report } from '../report.ts';

// Если экран упал, человек видит, что делать, а не пустоту.
export class Crash extends Component<{ children: ReactNode }, { broken: boolean }> {
  state = { broken: false };

  static getDerivedStateFromError() {
    return { broken: true };
  }

  componentDidCatch(error: unknown) {
    report(error, true);
  }

  render() {
    if (!this.state.broken) return this.props.children;
    return (
      <div className="app">
        <main className="screen">
          <h1>Кинокубрик</h1>
          <div className="box" role="alert">
            <h2>Экран не открылся</h2>
            <p>Записи на месте. Сведения о сбое уже отправлены</p>
            <button className="btn" onClick={() => location.reload()}>Открыть заново</button>
          </div>
        </main>
      </div>
    );
  }
}
