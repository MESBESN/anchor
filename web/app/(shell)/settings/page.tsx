import { PageHeader } from "@/components/PageHeader";
import { NotificationSetting } from "@/components/NotificationSetting";
import { LogoutButton } from "@/components/LogoutButton";
import { ProfileIcon } from "@/components/icons";

export default function SettingsPage() {
  return (
    <>
      <PageHeader title="Settings" description="Notifications and account access." />

      <section className="settings-section">
        <div className="text-section-heading">Notifications</div>
        <div className="settings-section-body">
          <NotificationSetting vapidPublicKey={process.env.VAPID_PUBLIC_KEY} />
        </div>
      </section>

      <section className="settings-section">
        <div className="text-section-heading">Account</div>
        <div className="settings-section-body">
          <div className="settings-row">
            <div className="settings-row-icon">
              <ProfileIcon />
            </div>
            <div className="settings-row-text">
              <div className="text-body" style={{ fontWeight: 600 }}>
                Shared passcode
              </div>
              <p className="text-description">
                Anchor uses a single passcode shared with the phone app — there are no separate
                user accounts.
              </p>
            </div>
          </div>
          <div className="settings-row">
            <div className="settings-row-text">
              <div className="text-body" style={{ fontWeight: 600 }}>
                Sign out
              </div>
              <p className="text-description">End this browser session.</p>
            </div>
            <LogoutButton />
          </div>
        </div>
      </section>
    </>
  );
}
