"use client";
import { useState } from "react";
import { ArrowRight, Dices, Target, Terminal, UserCog } from "lucide-react";
import { Button } from "../../_components/_Button";
import { DIALOG_BUTTON, Dialog } from "../../_components/_Dialog";
interface ModalsProps {
  showBackModal: boolean;
  showDevModal: boolean;
  showRestartModal: boolean;
  devCode: string;
  onUnlockDevTools: () => void;
  onCloseBackModal: () => void;
  onCloseDevModal: () => void;
  onCloseRestartModal: () => void;
  onConfirmBack: () => void;
  onConfirmDev: () => void;
  onConfirmRestart: () => void;
  onDevDenomFill: (denomId: string) => void;
  onSetDevCode: (code: string) => void;
  showMultiSelectModal: boolean;
  onCloseMultiSelectModal: () => void;
  onConfirmMultiSelect: () => void;
  backContext?: "progress" | "results";
  resultsSaved: boolean;
  onLeaveKeepingResults: () => void;
  onSaveResultsAndLeave: () => void;
  onLeaveDeletingResults: () => void;
  saveResultsError?: string | null;
  backModalMessage?: string;
}
function DevRow({
  icon: Icon,
  title,
  detail,
  onClick,
}: {
  icon: typeof Dices;
  title: string;
  detail: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex w-full items-start gap-4 py-4 text-left"
    >
      <Icon
        aria-hidden="true"
        className="mt-0.5 h-4 w-4 shrink-0 text-ink-muted transition-colors group-hover:text-accent"
        strokeWidth={1.5}
      />
      <span className="min-w-0 flex-1">
        <span className="block text-body font-medium text-ink">{title}</span>
        <span className="mt-2 block text-body leading-snug text-ink-muted">{detail}</span>
      </span>
      <ArrowRight
        aria-hidden="true"
        className="mt-1 h-4 w-4 shrink-0 text-rule-strong transition-colors group-hover:text-accent"
        strokeWidth={2}
      />
    </button>
  );
}
export function Modals({
  showBackModal,
  showDevModal,
  showRestartModal,
  devCode,
  onUnlockDevTools,
  onCloseBackModal,
  onCloseDevModal,
  onCloseRestartModal,
  onConfirmBack,
  onConfirmDev,
  onConfirmRestart,
  onDevDenomFill,
  onSetDevCode,
  showMultiSelectModal,
  onCloseMultiSelectModal,
  onConfirmMultiSelect,
  backContext = "progress",
  resultsSaved,
  onLeaveKeepingResults,
  onSaveResultsAndLeave,
  onLeaveDeletingResults,
  saveResultsError,
  backModalMessage = "Your progress is saved automatically. You can resume later.",
}: ModalsProps) {
  const [customDenomId, setCustomDenomId] = useState("DENOM_001");
  const [showCustomIdInput, setShowCustomIdInput] = useState(false);
  const [showAccessCode, setShowAccessCode] = useState(false);
  const handleCustomDenomSubmit = () => {
    const trimmed = customDenomId.trim();
    if (trimmed) {
      onDevDenomFill(trimmed);
      setShowCustomIdInput(false);
    }
  };
  const closeRestart = () => {
    onCloseRestartModal();
    onSetDevCode("");
    setShowAccessCode(false);
  };
  return (
    <>
      {/* ── Leave ─────────────────────────────────────────────────────── */}
      {backContext === "results" ? (
        <Dialog
          open={showBackModal}
          onClose={onCloseBackModal}
          eyebrow="Leave"
          title="Leave your results?"
          footer={
            <>
              <button type="button" onClick={onCloseBackModal} className={DIALOG_BUTTON.quiet}>
                Stay
              </button>
              {resultsSaved ? (
                <>
                  <button
                    type="button"
                    onClick={onLeaveDeletingResults}
                    className={DIALOG_BUTTON.danger}
                  >
                    Delete saved results
                  </button>
                  <button
                    type="button"
                    onClick={onLeaveKeepingResults}
                    className={DIALOG_BUTTON.primary}
                  >
                    Leave
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={onLeaveDeletingResults}
                    className={DIALOG_BUTTON.danger}
                  >
                    Leave without saving
                  </button>
                  <button
                    type="button"
                    onClick={onSaveResultsAndLeave}
                    className={DIALOG_BUTTON.primary}
                  >
                    Save results and leave
                  </button>
                </>
              )}
            </>
          }
        >
          {resultsSaved ? (
            <p>
              These results are saved in this browser, so opening the quiz again
              shows them instead of starting over. Leaving keeps them; deleting
              removes them from this browser.
            </p>
          ) : (
            <>
              <p>
                These results are not saved in this browser. Save them to come
                back to them later, or leave without saving.
              </p>
              {saveResultsError && (
                <p role="alert" className="mt-3 text-body text-punch-700">
                  {saveResultsError}
                </p>
              )}
            </>
          )}
        </Dialog>
      ) : (
        <Dialog
          open={showBackModal}
          onClose={onCloseBackModal}
          eyebrow="Leave"
          title="Leave the quiz?"
          footer={
            <>
              <button type="button" onClick={onCloseBackModal} className={DIALOG_BUTTON.quiet}>
                Stay
              </button>
              <button type="button" onClick={onConfirmBack} className={DIALOG_BUTTON.danger}>
                Leave quiz
              </button>
            </>
          }
        >
          <p>{backModalMessage}</p>
        </Dialog>
      )}

      {/* ── Multi-select opt-in ─────────────────────────────────────────
          The reader asked to hold more than one option, so the dialog's job is
          to talk them out of it politely: one answer is the honest default, and
          a wide selection is scored as a spread. It appears on every activation
          because the mode dies with the question. */}
      <Dialog
        open={showMultiSelectModal}
        onClose={onCloseMultiSelectModal}
        eyebrow="Multi-select"
        title="Hold more than one option?"
        footer={
          <>
            <button type="button" onClick={onCloseMultiSelectModal} className={DIALOG_BUTTON.quiet}>
              Keep one
            </button>
            <button type="button" onClick={onConfirmMultiSelect} className={DIALOG_BUTTON.primary}>
              Choose multiple
            </button>
          </>
        }
      >
        <p>
          One answer gives the sharpest match. Use this only if you genuinely
          hold more than one option here.
        </p>
        <p className="mt-3">
          Pick up to{" "}
          <strong className="font-semibold text-ink">three</strong>. A wider
          selection makes every match less sharp. This resets on the next
          question.
        </p>
      </Dialog>

      {/* ── Developer tools ───────────────────────────────────────────── */}
      <Dialog
        open={showDevModal}
        onClose={onCloseDevModal}
        eyebrow="Developer"
        title="Skip to a result"
        footer={
          <button type="button" onClick={onCloseDevModal} className={DIALOG_BUTTON.quiet}>
            Close
          </button>
        }
      >
        <div className="divide-y divide-rule">
          <DevRow
            icon={Dices}
            title="Random answers"
            detail="Answer every question at random, then land on the results."
            onClick={onConfirmDev}
          />

          <DevRow
            icon={Target}
            title="Perfect Catholic"
            detail="Fill in the answers that put DENOM_032 at the top."
            onClick={() => onDevDenomFill("DENOM_032")}
          />

          {!showCustomIdInput ? (
            <DevRow
              icon={UserCog}
              title="Specific tradition"
              detail="Fill in the answers for a tradition ID you name."
              onClick={() => setShowCustomIdInput(true)}
            />
          ) : (
            <div className="py-4">
              <label htmlFor="denom-id" className="meta">
                Tradition ID
              </label>
              <div className="mt-2 flex gap-2">
                <input
                  id="denom-id"
                  type="text"
                  value={customDenomId}
                  onChange={(event) => setCustomDenomId(event.target.value)}
                  placeholder="DENOM_001"
                  autoFocus
                  onKeyDown={(event) => {
                    if (event.key === "Enter") handleCustomDenomSubmit();
                    if (event.key === "Escape") {
                      event.preventDefault();
                      event.stopPropagation();
                      setShowCustomIdInput(false);
                    }
                  }}
                  className="field num h-11 min-w-0 flex-1 bg-paper-raised px-4 text-body text-ink placeholder:text-ink-muted"
                />
                <button
                  type="button"
                  onClick={handleCustomDenomSubmit}
                  className={DIALOG_BUTTON.primary}
                >
                  Test
                </button>
                <button
                  type="button"
                  onClick={() => setShowCustomIdInput(false)}
                  className={DIALOG_BUTTON.quiet}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      </Dialog>

      {/* ── Restart ───────────────────────────────────────────────────── */}
      <Dialog
        open={showRestartModal}
        onClose={closeRestart}
        eyebrow="Restart"
        title="Restart the quiz?"
        footer={
          <>
            <button type="button" onClick={closeRestart} className={DIALOG_BUTTON.quiet}>
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                onConfirmRestart();
                setShowAccessCode(false);
              }}
              className={DIALOG_BUTTON.danger}
            >
              Restart
            </button>
          </>
        }
      >
        <p>
          This deletes your saved answers and results and takes you back to the
          start, where you choose a length and see the walkthrough again.
        </p>

        {/* Below the decision and collapsed: a secret is not a step. */}
        <div className="mt-4 border-t border-rule pt-4">
          {!showAccessCode ? (
            <button
              type="button"
              onClick={() => setShowAccessCode(true)}
              className="meta flex items-center gap-2 transition-colors hover:text-accent-ink"
            >
              <Terminal aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.75} />
              Access code
            </button>
          ) : (
            <div>
              <label htmlFor="access-code" className="meta">
                Access code
              </label>
              <input
                id="access-code"
                type="password"
                autoComplete="new-password"
                data-form-type="other"
                placeholder="Enter code"
                value={devCode}
                onChange={(event) => onSetDevCode(event.target.value)}
                autoFocus
                className="field mt-2 h-11 w-full bg-paper-raised px-4 text-body text-ink placeholder:text-ink-muted"
              />

              {devCode.trim() !== "" && (
                <Button
                  variant="secondary"
                  icon={Terminal}
                  onClick={onUnlockDevTools}
                  className="mt-2 w-full"
                >
                  Open developer tools
                </Button>
              )}
            </div>
          )}
        </div>
      </Dialog>
    </>
  );
}
