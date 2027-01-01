import { redirect } from "next/navigation";
import Link from "next/link";
import { PageHeader } from "@/components/PageHeader";
import { NotificationSetting } from "@/components/NotificationSetting";
import { MorningSummarySetting } from "@/components/MorningSummarySetting";
import { LogoutButton } from "@/components/LogoutButton";
import { DeleteAccount } from "@/components/DeleteAccount";
import { ProfilePictureUpload } from "@/components/ProfilePictureUpload";
import { ThemeSetting } from "@/components/ThemeSetting";
import { ClaudeAccess } from "@/components/ClaudeAccess";
import { getCurrentUserId } from "@/lib/currentUser";
import { getUserById } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const userId = await getCurrentUserId();
  if (!userId) redirect("/login");
  const user = await getUserById(userId);

  return (
    <>
      <PageHeader title="Settings" description="Your account, picture, and notifications." />

      <section className="settings-section">
        <div className="text-section-heading">Profile</div>
        <div className="settings-section-body">
          <ProfilePictureUpload initialUrl={user?.profile_picture_url ?? null} />
        </div>
      </section>

      <section className="settings-section">
        <div className="text-section-heading">Appearance</div>
        <div className="settings-section-body">
          <ThemeSetting />
        </div>
      </section>

      <section className="settings-section">
        <div className="text-section-heading">Notifications</div>
        <div className="settings-section-body">
          <NotificationSetting vapidPublicKey={process.env.VAPID_PUBLIC_KEY} />
          <MorningSummarySetting />
        </div>
      </section>

      <section className="settings-section">
        <div className="text-section-heading">Claude</div>
        <div className="settings-section-body">
          <ClaudeAccess />
        </div>
      </section>

      <section className="settings-section">
        <div className="text-section-heading">Admin</div>
        <div className="settings-section-body">
          <Link href="/settings/admin" className="settings-row">
            <div className="settings-row-text">
              <div className="text-body" style={{ fontWeight: 600 }}>
                Go to the admin side →
              </div>
              <p className="text-description">Notification health, and your growth in numbers and graphs.</p>
            </div>
          </Link>
        </div>
      </section>

      <section className="settings-section">
        <div className="text-section-heading">Account</div>
        <div className="settings-section-body">
          <div className="settings-row">
            <div className="settings-row-text">
              <div className="text-body" style={{ fontWeight: 600 }}>
                {user?.email}
              </div>
              <p className="text-description">
                Signed in by email — the phone app signs in with the same email and code.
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
          <div className="settings-row settings-row-wrap">
            <div className="settings-row-text">
              <div className="text-body" style={{ fontWeight: 600 }}>
                Delete account
              </div>
              <p className="text-description">
                Removes your account and all of its data from the server. The phone app can do the same from its Settings.
              </p>
            </div>
            {user && <DeleteAccount email={user.email} />}
          </div>
        </div>
      </section>
    </>
  );
}
