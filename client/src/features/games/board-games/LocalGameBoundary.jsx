import { Component } from "react";
import Button from "../../../components/ui/Button.jsx";

export default class LocalGameBoundary extends Component {
  state = { failed: false, attempt: 0 };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (this.state.failed) return <section className="panel board-game-recovery" role="alert">
      <h2>This game could not be displayed</h2>
      <p>Restart this local match to recover. Your other games are unaffected.</p>
      <Button onClick={() => this.setState(({ attempt }) => ({ failed: false, attempt: attempt + 1 }))}>Restart game</Button>
    </section>;
    return <div key={this.state.attempt}>{this.props.children}</div>;
  }
}
