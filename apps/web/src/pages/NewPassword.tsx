import { PasswordForm } from '../components/PasswordForm';
import { useAuth } from '../lib/store';

/** Shown instead of the app after an administrator has reset this account's password. */
export function NewPasswordPage() {
  const { user, logout } = useAuth();
  return (
    <div className="grid min-h-[70vh] place-items-center px-4">
      <div className="w-full max-w-sm space-y-4 rounded-2xl border border-line bg-surface/90 p-7 shadow-2xl backdrop-blur">
        <h1 className="text-2xl font-bold">Choose a new password</h1>
        <p className="text-sm text-mute">
          An administrator reset the password for <strong className="text-ink">{user?.username}</strong>.
          Enter the temporary password they gave you, then pick a password of your own (at least 8
          characters).
        </p>
        <PasswordForm currentLabel="Temporary password" />
        <button onClick={() => void logout()} className="w-full text-center text-sm text-mute hover:text-ink">
          Sign out instead
        </button>
      </div>
    </div>
  );
}
