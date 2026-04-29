"use client";

import React from "react";

type Props = {
  children: React.ReactNode;
  fallback?: React.ReactNode;
};

type State = {
  hasError: boolean;
};

export default class ErrorBoundary extends React.Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: unknown): void {
    console.error(error);
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback ?? <div className="p-6 text-sm text-slate-300">Something went wrong.</div>;
    }

    return this.props.children;
  }
}
