import { Component, type ReactNode } from "react";

interface Props {
  title: string;
  hint: string;
  action: string;
  /** Forget what the page was showing, which may be what stopped it. */
  onReopen: () => void;
  children: ReactNode;
}

/** Without it, an error in one page leaves the whole window blank until the app is restarted. */
export default class ErrorBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.error("A page stopped working:", error);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" className="text-center py-16 space-y-3">
        <p className="text-lg font-medium text-gray-900 dark:text-white">{this.props.title}</p>
        <p className="text-sm text-gray-500 dark:text-gray-400">{this.props.hint}</p>
        <button
          onClick={() => {
            this.props.onReopen();
            this.setState({ failed: false });
          }}
          className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-sm font-medium transition-colors"
        >
          {this.props.action}
        </button>
      </div>
    );
  }
}
