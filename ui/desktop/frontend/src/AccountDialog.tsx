import { useEffect, useState } from "react";
import {
  ArrowUpRight,
  Check,
  Copy,
  LoaderCircle,
  LogIn,
  LogOut,
  Plus,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import AccountIdentity from "./AccountIdentity";
import { text, useLocale } from "./i18n";
import type { AccountIdentityState } from "./use-account-profile";
import { api } from "./bridge";
import { profileNameError } from "./input-rules";

export default function AccountDialog({
  open,
  onOpenChange,
  loggedIn,
  account,
  identity,
  running,
  authenticating,
  authCode,
  authURI,
  authNotice,
  action,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  loggedIn: boolean;
  account: string;
  identity: AccountIdentityState;
  running: boolean;
  authenticating: boolean;
  authCode: string;
  authURI: string;
  authNotice?: string;
  action: (operation: () => Promise<unknown>) => Promise<unknown>;
}) {
  useLocale();
  const [profiles, setProfiles] = useState<string[]>([]);
  const [profileStatus, setProfileStatus] = useState<
    "loading" | "ready" | "error"
  >("loading");
  const [profileRevision, setProfileRevision] = useState(0);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const [busy, setBusy] = useState(false);
  const locked = running || authenticating || busy;
  useEffect(() => {
    setName("");
    setAdding(false);
    setCopied(false);
    setCopyError(false);
  }, [open, account, authCode]);
  useEffect(() => {
    if (!open || authCode) return;
    let active = true;
    setProfileStatus("loading");
    void api.GetAccountSignInProfiles().then(
      (values) => {
        if (!active) return;
        setProfiles(values);
        setProfileStatus("ready");
      },
      () => {
        if (active) setProfileStatus("error");
      },
    );
    return () => {
      active = false;
    };
  }, [open, account, loggedIn, authCode, profileRevision]);
  function close() {
    onOpenChange(false);
    if (authenticating) void action(() => api.CancelLogin());
  }
  async function switchProfile(value: string, signIn = false) {
    setBusy(true);
    try {
      await action(async () => {
        await api.SwitchAccount(value);
        if (signIn) await api.Login();
      });
    } finally {
      setBusy(false);
    }
  }
  const savedProfiles = Array.from(new Set([account, ...profiles]));
  const newLabel = name.trim();
  const duplicate = savedProfiles.some(
    (value) => value.toLowerCase() === newLabel.toLowerCase(),
  );
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) close();
      }}
    >
      <DialogContent
        className="account-dialog account-dialog-redesigned"
        resizable={false}
      >
        <DialogHeader>
          <DialogTitle>
            {authCode ? "Sign in with Microsoft" : "Accounts"}
          </DialogTitle>
          <DialogDescription>
            {authCode
              ? "Complete sign-in in your browser"
              : "Manage your CraftBox sign-ins."}
          </DialogDescription>
        </DialogHeader>
        {authCode ? (
          <div className="account-dialog-body account-device-flow">
            <div className="account-signin-brand">
              <img src="/craft-box-icon.png" alt="" width={42} height={42} />
              <div>
                <strong>Connect Xbox to CraftBox</strong>
                <p>Your password stays on Microsoft's website.</p>
              </div>
            </div>
            <ol className="account-signin-steps">
              <li>Open the Microsoft sign-in page.</li>
              <li>Enter this code and choose your Microsoft account.</li>
            </ol>
            <div className="account-device-code">
              <code aria-label="Microsoft sign-in code">{authCode}</code>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Copy sign-in code"
                onClick={() => {
                  void navigator.clipboard.writeText(authCode).then(
                    () => {
                      setCopied(true);
                      setCopyError(false);
                    },
                    () => setCopyError(true),
                  );
                }}
              >
                {copied ? <Check /> : <Copy />}
              </Button>
            </div>
            <span className="account-copy-status" role="status">
              {copyError
                ? "Select the code to copy it manually."
                : copied
                  ? "Code copied"
                  : "Only use this code on Microsoft's sign-in page."}
            </span>
            <Button
              className="account-browser-button"
              onClick={() => void action(() => api.OpenURL(authURI))}
            >
              Open Microsoft sign-in
              <ArrowUpRight size={15} />
            </Button>
            <p className="account-signin-wait" role="status">
              <LoaderCircle className="spin" size={15} />
              Waiting for confirmation in your browser…
            </p>
            <p className="account-security-note">
              {authNotice ||
                "Some servers restrict proxy connections. Consider a separate account for captures."}
            </p>
          </div>
        ) : (
          <div className="account-dialog-body">
            <AccountIdentity
              loggedIn={loggedIn}
              accountKey={account}
              identity={identity}
            />
            {!loggedIn && (
              <div className="account-signin-prompt">
                <p>
                  Sign in to discover friends' worlds, access Realms and use
                  authenticated captures. Local worlds, renders and editing work
                  without an account.
                </p>
                <Button
                  disabled={locked}
                  onClick={() => void action(() => api.Login())}
                >
                  {authenticating ? (
                    <LoaderCircle className="spin" />
                  ) : (
                    <LogIn />
                  )}
                  {authenticating
                    ? "Preparing sign-in…"
                    : "Sign in with Microsoft"}
                </Button>
                <small>
                  <ShieldCheck size={14} />
                  CraftBox never asks for your Microsoft password.
                </small>
              </div>
            )}
            <section
              className="account-saved-signins"
              aria-labelledby="saved-signins-heading"
            >
              <div className="account-section-heading">
                <h2 id="saved-signins-heading">CraftBox sign-ins</h2>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={locked || profileStatus !== "ready"}
                  onClick={() => setAdding((value) => !value)}
                  aria-expanded={adding}
                >
                  <Plus /> Add account
                </Button>
              </div>
              {profileStatus === "loading" && (
                <p role="status">Loading saved sign-ins…</p>
              )}
              {profileStatus === "error" && (
                <div className="account-retry-row">
                  <p role="status">Saved sign-ins could not be loaded.</p>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setProfileRevision((value) => value + 1)}
                  >
                    <RefreshCw /> Retry
                  </Button>
                </div>
              )}
              <ul className="account-profile-list">
                {(profileStatus === "ready" ? savedProfiles : [account]).map(
                  (value) => (
                    <li key={value}>
                      <span translate={value ? "no" : undefined}>
                        {value || "Default account"}
                      </span>
                      {value === account ? (
                        <span className="account-active-label">
                          <Check size={14} /> Active
                        </span>
                      ) : (
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={locked}
                          aria-label={`Switch to ${value || text("Default account")}`}
                          onClick={() => void switchProfile(value)}
                        >
                          Switch
                        </Button>
                      )}
                    </li>
                  ),
                )}
              </ul>
              {adding && (
                <form
                  className="account-add-signin"
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (
                      !locked &&
                      newLabel &&
                      !profileNameError(name) &&
                      !duplicate
                    )
                      void switchProfile(newLabel, true);
                  }}
                >
                  <label htmlFor="new-account-profile">Account label</label>
                  <Input
                    id="new-account-profile"
                    value={name}
                    maxLength={80}
                    validate={(value) =>
                      profileNameError(value) ||
                      (duplicate && newLabel
                        ? "This account label is already in use."
                        : "")
                    }
                    placeholder="e.g. Capture account"
                    disabled={locked}
                    onChange={(event) => setName(event.target.value)}
                  />
                  <Button
                    type="submit"
                    disabled={
                      locked ||
                      !newLabel ||
                      !!profileNameError(name) ||
                      duplicate
                    }
                  >
                    <LogIn /> Add and sign in
                  </Button>
                </form>
              )}
              {running && (
                <p className="account-profile-notice">
                  End the active capture before switching CraftBox sign-ins.
                </p>
              )}
            </section>
          </div>
        )}
        <DialogFooter>
          {authenticating ? (
            <Button
              variant="ghost"
              onClick={() => void action(() => api.CancelLogin())}
            >
              Cancel sign-in
            </Button>
          ) : loggedIn ? (
            <Button
              variant="ghost"
              disabled={locked}
              title="Remove this saved sign-in. Your worlds, assets and recordings are kept."
              onClick={() => void action(() => api.Logout())}
            >
              <LogOut size={14} />
              Sign out
            </Button>
          ) : null}
          <Button variant="outline" onClick={close}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
