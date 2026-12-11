import FeedbackFlyout from "./FeedbackFlyout";
import { useState } from "react";
import {
  Box,
  Check,
  ChevronRight,
  Copy,
  FileText,
  Monitor,
  Server,
  X,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "./components/ui/dialog";
import { Button } from "./components/ui/button";
import { api } from "./bridge";
import { text, useLocale } from "./i18n";
import {
  connectionErrorPresentation,
  type ConnectionFailure,
} from "./action-error";
import "./action-error.css";

export default function ActionErrorDialog({
  message,
  connection,
  sessionID,
  onClose,
  onCopy,
}: {
  message: string;
  connection?: ConnectionFailure;
  sessionID?: string;
  onClose: () => void;
  onCopy: () => void;
}) {
  useLocale();
  const [opening, setOpening] = useState(false),
    [logError, setLogError] = useState("");
  const info = connectionErrorPresentation(message, connection);
  const { cause, context, disconnectCode, preformatted } = info.technical;
  async function openLog() {
    if (!sessionID || opening) return;
    setOpening(true);
    setLogError("");
    try {
      await api.OpenSessionLog(sessionID);
    } catch (error) {
      setLogError(String(error));
    } finally {
      setOpening(false);
    }
  }
  const localLabel =
    info.local === "connected"
      ? "Connected"
      : info.local === "failed"
        ? "Connection failed"
        : "Not verified";
  const serverLabel =
    info.server === "failed" ? "Connection failed" : "Not verified";
  const target =
    info.target === "Target server" ? text(info.target) : info.target;
  return (
    <Dialog
      open={!!message}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        resizable={false}
        className={info.network ? "connection-error-dialog" : undefined}
        tone={info.network ? undefined : "error"}
      >
        <DialogHeader>
          <DialogTitle>{info.title}</DialogTitle>
          <DialogDescription>
            {info.network ? "Connection status" : "Error details"}
          </DialogDescription>
        </DialogHeader>
        <div className="error-body connection-error-body">
          {info.network && (
            <div
              className="connection-route"
              role="img"
              aria-label={`Minecraft to CraftBox: ${text(localLabel)}. CraftBox to ${target}: ${text(serverLabel)}.`}
            >
              <div className="connection-node" data-state={info.local}>
                <div className="connection-node-icon">
                  <Monitor size={25} />
                  {info.local === "connected" ? (
                    <Check className="connection-node-status" size={14} />
                  ) : info.local === "failed" ? (
                    <X className="connection-node-status" size={14} />
                  ) : null}
                </div>
                <strong>Minecraft</strong>
                <span>{localLabel}</span>
              </div>
              <div className="connection-link" data-state={info.local}>
                {info.local === "failed" && <X size={14} />}
              </div>
              <div className="connection-node" data-state="running">
                <div className="connection-node-icon">
                  <Box size={25} />
                </div>
                <strong>CraftBox</strong>
                <span>Running</span>
              </div>
              <div className="connection-link" data-state={info.server}>
                {info.server === "failed" && <X size={14} />}
              </div>
              <div className="connection-node" data-state={info.server}>
                <div className="connection-node-icon">
                  <Server size={25} />
                  {info.server === "failed" && (
                    <X className="connection-node-status" size={14} />
                  )}
                </div>
                <strong title={target} translate="no">
                  {target}
                </strong>
                <span>{serverLabel}</span>
              </div>
            </div>
          )}
          <p
            className="connection-error-summary"
            dir="auto"
            translate={info.sourceSummary ? "no" : undefined}
          >
            {info.summary}
          </p>
          {info.network && <p className="connection-error-hint">{info.hint}</p>}
          {info.summary !== message && (
            <details className="connection-error-technical">
              <summary>
                <ChevronRight size={14} /> Technical details
              </summary>
              <div className="error-diagnostic">
                {cause &&
                  cause !== info.summary &&
                  (preformatted ? (
                    <pre className="error-details" translate="no">
                      {cause}
                    </pre>
                  ) : (
                    <p
                      className="error-diagnostic-cause"
                      dir="auto"
                      translate="no"
                    >
                      {cause}
                    </p>
                  ))}
                {disconnectCode !== undefined && (
                  <dl className="error-diagnostic-fields">
                    <dt>Disconnect code</dt>
                    <dd>
                      <code>{disconnectCode}</code>
                    </dd>
                  </dl>
                )}
                {context.length > 0 && (
                  <section
                    aria-label="Error context"
                    className="error-diagnostic-context"
                  >
                    <h3>Error context</h3>
                    <ol>
                      {context.map(({ operations, route }, index) => (
                        <li key={index}>
                          <code
                            className="error-diagnostic-operation"
                            translate="no"
                          >
                            {operations.join(" → ")}
                          </code>
                          {route && (
                            <dl className="error-diagnostic-fields">
                              <dt>Source endpoint</dt>
                              <dd>
                                <code translate="no">{route.source}</code>
                              </dd>
                              <dt>Destination endpoint</dt>
                              <dd>
                                <code translate="no">{route.destination}</code>
                              </dd>
                            </dl>
                          )}
                        </li>
                      ))}
                    </ol>
                  </section>
                )}
                {(cause !== message || cause === info.summary) && (
                  <details className="error-diagnostic-original">
                    <summary>
                      <ChevronRight size={14} /> Original message
                    </summary>
                    <pre className="error-details" translate="no">
                      {message}
                    </pre>
                  </details>
                )}
              </div>
            </details>
          )}
          {logError && (
            <FeedbackFlyout title="The session log could not be opened.">
              <span translate="no">{logError}</span>
            </FeedbackFlyout>
          )}
        </div>
        <DialogFooter>
          <Button
            variant="outline"
            className="connection-open-log"
            disabled={!sessionID || opening}
            title={
              sessionID
                ? "Open the log for this application session"
                : "Session logging is unavailable"
            }
            onClick={() => void openLog()}
          >
            <FileText />
            {opening ? "Opening log…" : "Open session log"}
          </Button>
          <Button variant="outline" onClick={onCopy}>
            <Copy />
            Copy details
          </Button>
          <Button onClick={onClose}>Close</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
