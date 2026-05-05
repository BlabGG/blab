import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { electronPlatform, isElectron } from "@web/platform";
import type { ElectronWindowState } from "@web/platform";
import titlebarIconUrl from "./assets/titlebar-icon.png";

const defaultWindowState: ElectronWindowState = {
  isMaximized: false,
  isFocused: true,
};

function useDocumentTitle() {
  const [title, setTitle] = useState(() => document.title || "Blab");

  useEffect(() => {
    const titleElement = document.querySelector("title");
    if (!titleElement) return;

    const observer = new MutationObserver(() => {
      setTitle(document.title || "Blab");
    });

    observer.observe(titleElement, { childList: true });
    return () => observer.disconnect();
  }, []);

  return title;
}

interface Props {
  children: ReactNode;
}

export default function DesktopTitleBar({ children }: Props) {
  const title = useDocumentTitle();
  const usesCustomTitleBar = isElectron && electronPlatform !== "darwin";
  const [windowState, setWindowState] = useState(defaultWindowState);

  useEffect(() => {
    if (!usesCustomTitleBar) return;

    let mounted = true;
    const controls = window.electronAPI?.windowControls;
    if (!controls) return;

    controls.getState()
      .then((state) => {
        if (mounted) setWindowState(state);
      })
      .catch(() => undefined);

    const cleanup = controls.onStateChange(setWindowState);

    return () => {
      mounted = false;
      cleanup();
    };
  }, [usesCustomTitleBar]);

  const roomTitle = useMemo(() => {
    if (title.endsWith(" - Blab")) {
      return title.slice(0, -" - Blab".length);
    }

    return title === "Blab" ? "" : title;
  }, [title]);

  if (!isElectron) {
    return <>{children}</>;
  }

  if (!usesCustomTitleBar) {
    return (
      <div className="desktop-shell">
        <div className="electron-drag-region" aria-hidden="true" />
        <div className="desktop-shell__content">{children}</div>
      </div>
    );
  }

  const controls = window.electronAPI?.windowControls;
  const shellClassName = [
    "desktop-shell",
    "desktop-shell--custom-titlebar",
    windowState.isMaximized ? "is-maximized" : "",
    windowState.isFocused ? "" : "is-blurred",
  ].filter(Boolean).join(" ");
  const maximizeIconClassName = [
    "desktop-titlebar__icon",
    windowState.isMaximized ? "desktop-titlebar__icon--restore" : "desktop-titlebar__icon--maximize",
  ].join(" ");

  return (
    <div className={shellClassName}>
      <header className="desktop-titlebar" aria-label="Window controls">
        <div className="desktop-titlebar__brand" aria-hidden="true">
          <img src={titlebarIconUrl} alt="" className="desktop-titlebar__mark" />
          <span className="desktop-titlebar__app-name">Blab</span>
          {roomTitle && (
            <>
              <span className="desktop-titlebar__divider" />
              <span className="desktop-titlebar__room">{roomTitle}</span>
            </>
          )}
        </div>
        <div className="desktop-titlebar__drag-space" />
        <div className="desktop-titlebar__controls">
          <button
            type="button"
            className="desktop-titlebar__control"
            aria-label="Minimize window"
            title="Minimize"
            onClick={() => controls?.minimize()}
          >
            <span className="desktop-titlebar__icon desktop-titlebar__icon--minimize" />
          </button>
          <button
            type="button"
            className="desktop-titlebar__control"
            aria-label={windowState.isMaximized ? "Restore window" : "Maximize window"}
            title={windowState.isMaximized ? "Restore" : "Maximize"}
            onClick={() => controls?.toggleMaximize()}
          >
            <span className={maximizeIconClassName} />
          </button>
          <button
            type="button"
            className="desktop-titlebar__control desktop-titlebar__control--close"
            aria-label="Close window"
            title="Close"
            onClick={() => controls?.close()}
          >
            <span className="desktop-titlebar__icon desktop-titlebar__icon--close" />
          </button>
        </div>
      </header>
      <div className="desktop-shell__content">{children}</div>
    </div>
  );
}
