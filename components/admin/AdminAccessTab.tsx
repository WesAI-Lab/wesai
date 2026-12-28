import React, { memo } from 'react';
import { Lock, Plus, Trash2 } from 'lucide-react';
import { PRIMARY_OWNER_EMAIL } from '../../services/adminService';
import { useConfirm } from '../../contexts/ConfirmationContext';

interface AdminAccessTabProps {
  userEmail: string;
  allowlistEmails: string[];
  newEmailInput: string;
  onNewEmailInputChange: (value: string) => void;
  isSavingAllowlist: boolean;
  allowlistError: string | null;
  adminEmailInputRef: React.RefObject<HTMLInputElement | null>;
  onAddAllowlistEmail: (e: React.FormEvent) => void;
  onRemoveAllowlistEmail: (email: string) => void | Promise<void>;
}

const AdminAccessTab: React.FC<AdminAccessTabProps> = ({
  userEmail,
  allowlistEmails,
  newEmailInput,
  onNewEmailInputChange,
  isSavingAllowlist,
  allowlistError,
  adminEmailInputRef,
  onAddAllowlistEmail,
  onRemoveAllowlistEmail,
}) => {
  const confirm = useConfirm();

  const handleRequestRemoveEmail = (email: string) => {
    void confirm({
      title: 'Remove admin access?',
      message: `Remove ${email} from authorized admins? They will immediately lose access to the Admin Panel and protected admin APIs.`,
      confirmLabel: 'Remove Admin',
      variant: 'danger',
      onConfirm: () => onRemoveAllowlistEmail(email),
    });
  };

  return (
    <div role="tabpanel" id="admin-panel-access" aria-labelledby="admin-tab-access" tabIndex={0} className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <section className="lg:col-span-7 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] p-5 space-y-5">
        <div>
          <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
            Authorized Admin Emails
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 leading-relaxed">
            Only signed-in Google accounts with verified emails in this list can open this panel, view quota telemetry, or invoke <code className="font-mono text-[11px]">/api/admin/*</code>. Stored and enforced directly in Firestore rules (<code className="font-mono text-[11px]">adminConfig/allowlist</code>).
          </p>
        </div>

        <form onSubmit={onAddAllowlistEmail} className="flex flex-col sm:flex-row gap-2 sm:items-end">
          <div className="flex-1 space-y-1.5">
            <label htmlFor="admin-email" className="block text-xs font-semibold text-zinc-900 dark:text-zinc-100">
              Admin email address
            </label>
            <input
              ref={adminEmailInputRef}
              id="admin-email"
              type="email"
              required
              aria-required="true"
              value={newEmailInput}
              onChange={(e) => onNewEmailInputChange(e.target.value)}
              placeholder="Add another email (e.g. your.backup@gmail.com)"
              autoComplete="email"
              aria-invalid={Boolean(allowlistError)}
              aria-describedby={allowlistError ? 'admin-email-error' : undefined}
              className="w-full px-3.5 py-2 rounded-lg bg-zinc-50 dark:bg-[#1a1a1f] border border-zinc-200 dark:border-white/10 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:border-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            />
          </div>
          <button
            type="submit"
            disabled={isSavingAllowlist}
            className="inline-flex items-center justify-center gap-1.5 min-h-[44px] lg:min-h-0 px-4 py-2 rounded-lg text-xs font-semibold bg-accent-solid hover:opacity-90 disabled:opacity-50 transition-opacity whitespace-nowrap shrink-0"
          >
            <Plus size={14} />
            <span>{isSavingAllowlist ? 'Saving…' : 'Add Email'}</span>
          </button>
        </form>

        {allowlistError && (
          <p id="admin-email-error" role="alert" className="text-xs text-red-600 dark:text-red-400">{allowlistError}</p>
        )}

        <div className="divide-y divide-zinc-200/70 dark:divide-white/[0.06] border-t border-zinc-200/70 dark:border-white/[0.06]">
          {allowlistEmails.map((email) => {
            const isPrimary = email === PRIMARY_OWNER_EMAIL;
            const isCurrentUser = email === userEmail.toLowerCase();
            return (
              <div
                key={email}
                className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3"
              >
                <div className="min-w-0">
                  <div className="text-xs font-mono text-zinc-900 dark:text-zinc-100 truncate">
                    {email}
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                    {isPrimary ? 'Primary Owner (Locked)' : 'Secondary Admin'}
                    {isCurrentUser ? ' · Current session' : ''}
                  </div>
                </div>

                {!isPrimary ? (
                  <button
                    type="button"
                    onClick={() => handleRequestRemoveEmail(email)}
                    disabled={isSavingAllowlist}
                    aria-label={`Remove ${email}`}
                    className="inline-flex items-center self-start sm:self-auto gap-1 min-h-[44px] lg:min-h-0 px-2.5 py-1.5 rounded-lg text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-500/10 transition-colors shrink-0"
                  >
                    <Trash2 size={13} />
                    <span>Remove</span>
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs text-zinc-400 shrink-0">
                    <Lock size={12} />
                    <span>Protected</span>
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <section className="lg:col-span-5 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] p-5 space-y-3 h-fit">
        <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
          How Admin Protection Works
        </h2>
        <ul className="space-y-2.5 text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
          <li>
            <strong>Verified Google Sign-In Required:</strong> Unverified accounts or unauthenticated sessions are rejected before any dashboard or API data loads.
          </li>
          <li>
            <strong>Cryptographic Token Verification:</strong> Every admin request validates your Firebase ID token against Google&apos;s public signing certificates on the server.
          </li>
          <li>
            <strong>Database Rules Lockout:</strong> Your allowlist in Firestore restricts reads and updates solely to verified admins and permanently retains <code className="font-mono text-[11px]">{PRIMARY_OWNER_EMAIL}</code>.
          </li>
          <li>
            <strong>Hidden from Non-Admins:</strong> Other users never see the Admin Panel in the sidebar and receive <code className="font-mono text-[11px]">403 Forbidden</code> on direct API requests.
          </li>
        </ul>
      </section>
    </div>
  );
};

export default memo(AdminAccessTab);
