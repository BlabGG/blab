import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { getElectronPlatform, getIsElectron } from "@web/platform";
import type { ElectronUpdaterState, ElectronWindowState } from "@web/platform";
import { modalCard, modalOverlay, primaryButton, secondaryButton } from "@web/styles/shared";
import titlebarIconUrl from "./assets/titlebar-icon.png";

const defaultWindowState: ElectronWindowState = {
  isMaximized: false,
  isFocused: true,
};

const defaultUpdaterState: ElectronUpdaterState = {
  available: false,
  version: null,
  downloaded: false,
  downloading: false,
  checking: false,
  error: null,
};

function readElectronRuntime() {
  return {
    isElectron: getIsElectron(),
    platform: getElectronPlatform(),
  };
}

function useElectronRuntime() {
  const [runtime, setRuntime] = useState(readElectronRuntime);

  useEffect(() => {
    const syncRuntime = () => setRuntime(readElectronRuntime());
    const timeout = window.setTimeout(syncRuntime, 0);

    syncRuntime();
    return () => window.clearTimeout(timeout);
  }, []);

  return runtime;
}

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

function useUpdaterState(enabled: boolean) {
  const [updaterState, setUpdaterState] = useState(defaultUpdaterState);

  useEffect(() => {
    if (!enabled) return;

    let mounted = true;
    const updater = window.electronAPI?.updater;
    if (!updater) return;

    updater.getState()
      .then((state) => {
        if (mounted) setUpdaterState(state);
      })
      .catch(() => undefined);

    const cleanup = updater.onStateChange(setUpdaterState);

    return () => {
      mounted = false;
      cleanup();
    };
  }, [enabled]);

  return updaterState;
}

interface Props {
  children: ReactNode;
}

export default function DesktopTitleBar({ children }: Props) {
  const electronRuntime = useElectronRuntime();
  const title = useDocumentTitle();
  const updaterState = useUpdaterState(electronRuntime.isElectron);
  const usesCustomTitleBar = electronRuntime.isElectron && electronRuntime.platform !== "darwin";
  const [windowState, setWindowState] = useState(defaultWindowState);
  const [showUpdateModal, setShowUpdateModal] = useState(false);
  const [isInstallingUpdate, setIsInstallingUpdate] = useState(false);
  const [installError, setInstallError] = useState<string | null>(null);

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

  useEffect(() => {
    if (!updaterState.available) {
      setShowUpdateModal(false);
      setIsInstallingUpdate(false);
      setInstallError(null);
    }
  }, [updaterState.available]);

  if (!electronRuntime.isElectron) {
    return <>{children}</>;
  }

  const openUpdateModal = () => {
    setInstallError(null);
    setShowUpdateModal(true);
  };
  const updateAction = updaterState.available ? (
    <button
      type="button"
      className="desktop-update-action"
      onClick={openUpdateModal}
    >
      Update Available
    </button>
  ) : null;
  const updateModal = showUpdateModal ? (
    <UpdateConfirmationModal
      updaterState={updaterState}
      installError={installError}
      isInstalling={isInstallingUpdate}
      onCancel={() => {
        if (!isInstallingUpdate) setShowUpdateModal(false);
      }}
      onConfirm={async () => {
        const updater = window.electronAPI?.updater;
        if (!updater) {
          setInstallError("The updater is not available in this build.");
          return;
        }

        setIsInstallingUpdate(true);
        setInstallError(null);

        try {
          const result = await updater.installNow();
          if (!result.ok) {
            setInstallError(result.error);
            setIsInstallingUpdate(false);
          }
        } catch (error) {
          setInstallError(error instanceof Error ? error.message : String(error));
          setIsInstallingUpdate(false);
        }
      }}
    />
  ) : null;

  if (!usesCustomTitleBar) {
    return (
      <div className="desktop-shell">
        <div className="electron-drag-region" aria-hidden="true" />
        {updaterState.available && (
          <div className="desktop-update-strip">
            {updateAction}
          </div>
        )}
        <div className="desktop-shell__content">{children}</div>
        {updateModal}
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
        {updateAction}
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
      {updateModal}
    </div>
  );
}

interface UpdateConfirmationModalProps {
  updaterState: ElectronUpdaterState;
  installError: string | null;
  isInstalling: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

function UpdateConfirmationModal({
  updaterState,
  installError,
  isInstalling,
  onCancel,
  onConfirm,
}: UpdateConfirmationModalProps) {
  const versionText = updaterState.version
    ? `Blab ${updaterState.version} is available.`
    : "A new Blab update is available.";

  return (
    <div style={modalOverlay} onClick={onCancel}>
      <div
        style={{ ...modalCard, display: "flex", flexDirection: "column", gap: 14 }}
        onClick={(event) => event.stopPropagation()}
      >
        <h2 className="ui-modal-title">Update Blab?</h2>
        <p style={updateModalStyles.body}>
          {versionText} Blab will restart to finish the update.
        </p>
        {(installError || updaterState.error) && (
          <p style={updateModalStyles.error}>{installError ?? updaterState.error}</p>
        )}
        <div style={updateModalStyles.actions}>
          <button type="button" style={secondaryButton} disabled={isInstalling} onClick={onCancel}>
            Later
          </button>
          <button type="button" style={primaryButton} disabled={isInstalling} onClick={onConfirm}>
            {isInstalling || updaterState.downloading ? "Updating..." : "Update Now"}
          </button>
        </div>
      </div>
    </div>
  );
}

const updateModalStyles: Record<string, React.CSSProperties> = {
  body: {
    color: "var(--text-normal)",
    fontSize: "var(--font-size-md)",
    lineHeight: "var(--line-height-relaxed)",
  },
  error: {
    color: "var(--danger)",
    fontSize: "var(--font-size-sm)",
    lineHeight: "var(--line-height-base)",
  },
  actions: {
    display: "flex",
    justifyContent: "flex-end",
    gap: "var(--space-2)",
    marginTop: "var(--space-2)",
  },
};
